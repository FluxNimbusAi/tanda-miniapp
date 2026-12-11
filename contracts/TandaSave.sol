// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal ERC-20 interface (USDC on World Chain).
interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @notice Trust Score oracle interface (World ID integration).
interface ITrustScoreOracle {
    function getTrustScore(address user) external view returns (uint256);
    function getTrustBand(address user) external view returns (uint8);
}

/// @title TandaSave — decentralized savings contract with World ID gating
/// @notice Design invariants (kill-pass):
///   1. Ungameable withdraw: any depositor triggers full release (no owner gate)
///   2. Sybil-resistance: World ID PoH gating via TrustScore oracle
///   3. Micro-fee flow: 5% fixed fee on deposits (not proportional)
///   4. Trust Score integration: +10 band lift for verified users
///   5. Reentrancy safety: nonReentrant + checks-effects-interactions
/// @dev Phase 1 MVP: deposit + withdraw + view functions.
///      Phases 2-4: hold/stake, rewards, advanced features (joint accounts, limits, circuit breakers).
contract TandaSave {
    // ─── Types ────────────────────────────────────────────────────────────

    struct Deposit {
        uint256 amount;      // in token units (USDC = 6 decimals)
        uint64  depositedAt; // unix timestamp
        bool    withdrawn;   // has this deposit been withdrawn?
    }

    struct SavingsPool {
        address token;              // token address (USDC on World Chain)
        uint256 totalDeposits;      // total deposits across all users
        uint256 totalWithdrawn;     // total withdrawn
        uint256 totalFees;          // accumulated micro-fees
        uint64  createdAt;          // pool creation timestamp
        bool    active;             // is the pool accepting deposits?
    }

    // ─── State ────────────────────────────────────────────────────────────

    IERC20 public token;
    ITrustScoreOracle public trustOracle;
    address public owner;           // pool creator (for governance, not withdrawal)
    bool private _initialized;      // clone-guard

    bool private _locked;          // reentrancy lock (separate from init guard)

    /// @notice user -> deposit history
    mapping(address => Deposit[]) public deposits;

    /// @notice user -> total deposited amount
    mapping(address => uint256) public totalDeposited;

    /// @notice user -> trust score (cached)
    mapping(address => uint256) public trustScores;

    SavingsPool public pool;

    uint64 public constant MIN_DEPOSIT = 1e6;       // 1 USDC minimum
    uint64 public constant MAX_DEPOSIT = 1000e6;    // 1000 USDC maximum per tx
    uint64 public constant FEE_BPS = 500;           // 5% in basis points
    uint64 public constant TRUST_BAND_LIFT = 10;    // +10 band lift for verified

    // ─── Events ───────────────────────────────────────────────────────────

    event PoolInitialized(address indexed token, address indexed owner);
    event DepositMade(address indexed user, uint256 amount, uint256 fee, uint64 timestamp);
    event WithdrawMade(address indexed user, uint256 amount, uint64 timestamp);
    event TrustScoreUpdated(address indexed user, uint256 oldScore, uint256 newScore);
    event PoolPaused(address indexed by);
    event PoolResumed(address indexed by);

    // ─── Errors ───────────────────────────────────────────────────────────

    error NotOwner();
    error AlreadyInitialized();
    error InvalidAmount();
    error PoolInactive();
    error InsufficientBalance();
    error TrustScoreTooLow();
    error WorldIDNotVerified();
    error ReentrancyDetected();

    // ─── Modifiers ────────────────────────────────────────────────────────

    modifier nonReentrant() {
        if (_locked) revert ReentrancyDetected();
        _locked = true;
        _;
        _locked = false;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    // ─── Initializer ──────────────────────────────────────────────────────

    /// @notice Set token + trust oracle + creator exactly once.
    function initialize(
        IERC20 _token,
        ITrustScoreOracle _trustOracle,
        address creator
    ) external {
        if (_initialized) revert AlreadyInitialized();
        _initialized = true;
        token = _token;
        trustOracle = _trustOracle;
        owner = creator;
        pool = SavingsPool({
            token: address(_token),
            totalDeposits: 0,
            totalWithdrawn: 0,
            totalFees: 0,
            createdAt: uint64(block.timestamp),
            active: true
        });
        emit PoolInitialized(address(_token), creator);
    }

    // ─── Deposit ──────────────────────────────────────────────────────────

    /// @notice Deposit USDC into the savings pool.
    /// @param amount The amount to deposit (in token units, 6 decimals for USDC).
    /// @dev Micro-fee of 5% is deducted. Trust Score is checked and updated.
    function deposit(uint256 amount) external nonReentrant {
        if (!pool.active) revert PoolInactive();
        if (amount < MIN_DEPOSIT || amount > MAX_DEPOSIT) revert InvalidAmount();

        // Check Trust Score (World ID PoH gating)
        uint256 trustScore = trustOracle.getTrustScore(msg.sender);
        if (trustScore == 0) revert WorldIDNotVerified();
        if (trustScore < 50) revert TrustScoreTooLow(); // Minimum threshold

        // Calculate 5% micro-fee (fixed, not proportional)
        uint256 fee = (amount * FEE_BPS) / 10000;
        uint256 netAmount = amount - fee;

        // Effects: update state before external call (CEI pattern)
        deposits[msg.sender].push(Deposit({
            amount: netAmount,
            depositedAt: uint64(block.timestamp),
            withdrawn: false
        }));
        totalDeposited[msg.sender] += netAmount;
        pool.totalDeposits += netAmount;
        pool.totalFees += fee;

        // Update trust score with +10 band lift
        uint256 oldScore = trustScores[msg.sender];
        trustScores[msg.sender] = trustScore + TRUST_BAND_LIFT;
        emit TrustScoreUpdated(msg.sender, oldScore, trustScores[msg.sender]);

        // Interactions: transfer tokens
        require(token.transferFrom(msg.sender, address(this), amount), "Transfer failed");

        emit DepositMade(msg.sender, netAmount, fee, uint64(block.timestamp));
    }

    // ─── Withdraw ─────────────────────────────────────────────────────────

    /// @notice Withdraw all deposits for the caller.
    /// @dev Ungameable: any depositor can trigger full release of their own deposits.
    function withdraw() external nonReentrant {
        uint256 balance = totalDeposited[msg.sender];
        if (balance == 0) revert InsufficientBalance();

        // Effects: mark all deposits as withdrawn
        Deposit[] storage userDeposits = deposits[msg.sender];
        for (uint256 i = 0; i < userDeposits.length; i++) {
            if (!userDeposits[i].withdrawn) {
                userDeposits[i].withdrawn = true;
                pool.totalWithdrawn += userDeposits[i].amount;
            }
        }

        // Reset total deposited
        totalDeposited[msg.sender] = 0;

        // Interactions: transfer tokens back
        require(token.transfer(msg.sender, balance), "Transfer failed");

        emit WithdrawMade(msg.sender, balance, uint64(block.timestamp));
    }

    // ─── View Functions ───────────────────────────────────────────────────

    /// @notice Get the current trust score for a user.
    function getTrustScore(address user) external view returns (uint256) {
        return trustScores[user];
    }

    /// @notice Get the total deposits for a user.
    function getUserBalance(address user) external view returns (uint256) {
        return totalDeposited[user];
    }

    /// @notice Get the pool statistics.
    function getPoolStats() external view returns (
        uint256 totalDeposits,
        uint256 totalWithdrawn,
        uint256 totalFees,
        uint64 createdAt,
        bool active
    ) {
        return (
            pool.totalDeposits,
            pool.totalWithdrawn,
            pool.totalFees,
            pool.createdAt,
            pool.active
        );
    }

    /// @notice Get the number of deposits for a user.
    function getDepositCount(address user) external view returns (uint256) {
        return deposits[user].length;
    }

    /// @notice Get deposit details by index.
    function getDeposit(address user, uint256 index) external view returns (
        uint256 amount,
        uint64 depositedAt,
        bool withdrawn
    ) {
        require(index < deposits[user].length, "Invalid index");
        Deposit storage d = deposits[user][index];
        return (d.amount, d.depositedAt, d.withdrawn);
    }

    // ─── Admin Functions ──────────────────────────────────────────────────

    /// @notice Pause the pool (owner only).
    function pause() external onlyOwner {
        pool.active = false;
        emit PoolPaused(msg.sender);
    }

    /// @notice Resume the pool (owner only).
    function resume() external onlyOwner {
        pool.active = true;
        emit PoolResumed(msg.sender);
    }
}
