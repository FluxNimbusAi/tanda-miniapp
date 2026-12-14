// VP Guru of Users (New & Retention) — Dual-Door Welcome & Personal Lifecycle Concierge.
// Pure, SSR-safe helpers unifying TandaBill (World Chain non-custodial splits) and
// TandaHBS Trust (6-chain behavioral standing) across invited arrivals, active circles,
// payouts/72h self-rescue, repeaters, and closed-loop co-builders.
import {
  SHIPPED_CE_LOOPS,
  VALID_CE_LOCALES,
  type CeFrictionTopic,
  type CeLocale,
  type CePersona,
  type CeReaction,
  type ShippedCeLoop,
} from "@/lib/ceKaizenAirlock";
import { BILL_CTX_KEY, CONTACT_MEM_KEY } from "@/lib/billContextMemory";
import { passWho, WORLD_APP_ID_RE } from "@/lib/inviteLink";
import { PORTAL_APP_ID } from "@/lib/portalAnchors";
import { shareHost } from "@/lib/shareCanonical";
import {
  allocateEqualSplitBigInt,
  formatCentsBigInt,
  parseAmountToCentsBigInt,
} from "@/lib/worldCommunityPulse";

export const CONCIERGE_STORAGE_KEY = "tandabill.concierge.v1";
export const KAIZEN_RECEIPTS_KEY = "tandabill.kaizen.receipts.v1";
const MAX_SAVED_RECEIPTS = 10;

export const VALID_DOORS = ["tandabill", "trust", "both"] as const;
export type WelcomeDoor = (typeof VALID_DOORS)[number];

export const LIFECYCLE_STAGES = [
  "invited_arrival",
  "explored_sandbox",
  "active_circle",
  "claim_or_rescue_ready",
  "trusted_repeater",
  "co_builder_advocate",
] as const;
export type UserLifecycleStage = (typeof LIFECYCLE_STAGES)[number];

export type CulturalPresetId = "practice" | "dinner" | "circle" | "trip";
export type ComfortTier = "guest_b1" | "guest_ceiling" | "verified_circle";
export type TrustBandCode = "B1" | "B2" | "B3" | "B4" | "B5";

export interface CulturalSplitPreset {
  id: CulturalPresetId;
  amount: string;
  seats: number;
  labels: Record<CeLocale, string>;
}

export interface SplitRehearsalResult {
  valid: boolean;
  totalFormatted: string;
  seatCount: number;
  perSeatUsdc: string;
  remainderCents: number;
  remainderFormattedUsdc: string;
  seatSharesUsdc: string[];
  roundOffset: number;
  positiveFrictionMode: "single_tap" | "hold_to_confirm";
  protocolFeeUsdc: "0.00";
  tier: ComfortTier;
  guestReady: boolean;
  minHumanBand: TrustBandCode;
  fitLabel: string;
  fitDetail: string;
}

export interface ConciergeMemory {
  preferredDoor: WelcomeDoor;
  locale: CeLocale;
  invitedBy: string | null;
  exploredSandbox: boolean;
  checkedPeer: boolean;
  firstSeenIso: string;
  updatedAtIso: string;
}

export interface SavedConciergeReceipt {
  receiptId: string;
  reaction: CeReaction;
  persona: CePersona;
  frictionTopic?: CeFrictionTopic | null;
  createdAtIso: string;
  eligibility: string;
}

export interface WelcomeRouteParams {
  door: WelcomeDoor;
  who: string | null;
  lang: CeLocale;
}

export interface DualDoorInviteLinks {
  canonicalWelcomeUrl: string;
  worldAppUniversalUrl: string;
  trustBureauUrl: string;
  shareTitle: string;
  shareText: string;
}

export interface ConciergeStageInput {
  signedIn: boolean;
  locale?: CeLocale;
  preferredDoor?: WelcomeDoor;
  invitedBy?: string | null;
  exploredSandbox?: boolean;
  openBillsCount?: number;
  claimOrRescueCount?: number;
  settledBillsCount?: number;
  savedReceipts?: SavedConciergeReceipt[];
}

export interface ConciergeLifecyclePlan {
  stage: UserLifecycleStage;
  stageNumber: number;
  stageLabel: string;
  shortLabel: string;
  headline: string;
  summary: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
  matchedShippedLoops: ShippedCeLoop[];
}

export interface ConciergeMemorySummary {
  hasConciergeProfile: boolean;
  savedReceiptsCount: number;
  billContextsCount: number;
  contactsCount: number;
  totalLocalItems: number;
}

export interface WelcomeUiCopy {
  navBackHome: string;
  navExplorer: string;
  heroEyebrowDefault: string;
  heroEyebrowInvited: string;
  heroTitleBoth: string;
  heroTitleBill: string;
  heroTitleTrust: string;
  heroSubtitle: string;
  proofSummary: string;
  proofBody: string;
  proofExplorerLink: string;
  door1Title: string;
  door1Badge: string;
  door1Body: string;
  presetHeading: string;
  amountLabel: string;
  seatSliderLabel: string;
  peopleUnit: string;
  perPersonLabel: string;
  protocolFeeLabel: string;
  comfortLabel: string;
  remainderNote: string;
  invalidAmountNote: string;
  tryCtaLabel: string;
  createDefaultLabel: string;
  createPracticeLabel: string;
  createWithPeerPrefix: string;
  door2Title: string;
  door2Badge: string;
  door2Body: string;
  peerInputLabel: string;
  peerInputHint: string;
  peerInvalidError: string;
  sampleLabel: string;
  sampleSettledLabel: string;
  checkBtnIdle: string;
  checkBtnBusy: string;
  trustTimeoutError: string;
  trustUnavailableError: string;
  humanCapLabel: string;
  guestCapLabel: string;
  scoreLabel: string;
  bandScaleLabel: string;
  openTrustBureauLabel: string;
  splitWithPeerLabel: string;
}

export interface ConciergeUiCopy {
  slaBadge: string;
  titleDefault: string;
  titleWithHandle: string;
  titleInvitedBy: string;
  stepperLabel: string;
  previewBanner: string;
  returnToLiveLabel: string;
  openMetric: string;
  readyMetric: string;
  resolvedMetric: string;
  trustedCircleHeading: string;
  inviteSummary: string;
  chooseDoorLabel: string;
  copyInviteBtn: string;
  copiedOk: string;
  copyBlocked: string;
  shareInviteBtn: string;
  sharedWa: string;
  sharedSys: string;
  chatHint: string;
  chatSendBtn: string;
  chatInvalid: string;
  chatSentPrefix: string;
  chatCancelled: string;
  chatUnavailable: string;
  feedbackSummary: string;
  presencePromise: string;
  noteLabel: string;
  noteHint: string;
  notePlaceholder: string;
  noteInvalid: string;
  submitBtnIdle: string;
  submitBtnBusy: string;
  savedReceiptsHeading: string;
  shippedLoopsHeading: string;
  supportCenterLabel: string;
  memoryLabelPrefix: string;
  memoryLabelSuffix: string;
  clearMemoryBtn: string;
  wipedStatus: string;
  doorLabels: Record<WelcomeDoor, string>;
  reactionLabels: Record<CeReaction, string>;
  topicLabels: Record<CeFrictionTopic, string>;
}

const VALID_LOCALE_SET = new Set<string>(VALID_CE_LOCALES);

export const CULTURAL_SPLIT_PRESETS: readonly CulturalSplitPreset[] = [
  {
    id: "practice",
    amount: "0.02",
    seats: 2,
    labels: {
      en: "0.02 Practice",
      es: "0.02 Practica",
      pt: "0.02 Pratica",
      id: "0.02 Latihan",
    },
  },
  {
    id: "dinner",
    amount: "24.00",
    seats: 3,
    labels: {
      en: "24 Dinner · 3",
      es: "24 Cena · 3",
      pt: "24 Jantar · 3",
      id: "24 Makan · 3",
    },
  },
  {
    id: "circle",
    amount: "120.00",
    seats: 4,
    labels: {
      en: "120 Group · 4",
      es: "120 Tanda · 4",
      pt: "120 Vaquinha · 4",
      id: "120 Arisan · 4",
    },
  },
  {
    id: "trip",
    amount: "450.00",
    seats: 5,
    labels: {
      en: "450 House · 5",
      es: "450 Casa · 5",
      pt: "450 Viagem · 5",
      id: "450 Tim · 5",
    },
  },
] as const;

export const TANDAHBS_BAND_SCALE: ReadonlyArray<{
  id: TrustBandCode;
  humanCap: number;
  guestCap: number;
}> = [
  { id: "B1", humanCap: 50, guestCap: 25 },
  { id: "B2", humanCap: 250, guestCap: 100 },
  { id: "B3", humanCap: 1500, guestCap: 300 },
  { id: "B4", humanCap: 5000, guestCap: 500 },
  { id: "B5", humanCap: 15000, guestCap: 500 },
] as const;

export const WELCOME_UI_COPY: Record<CeLocale, WelcomeUiCopy> = {
  en: {
    navBackHome: "← Back to Home",
    navExplorer: "Live Proofs →",
    heroEyebrowDefault: "Two Open Front Doors · World Chain 480",
    heroEyebrowInvited: "invited you",
    heroTitleBoth: "Welcome to TandaBill & TandaHBS Trust",
    heroTitleBill: "Split Group Bills Safely on TandaBill",
    heroTitleTrust: "Check Any Peer on TandaHBS Trust",
    heroSubtitle:
      "Every split lives in an isolated per-bill lockbox you control—$0.00 protocol fee, pull payouts, and full 72-hour self-refund without asking permission.",
    proofSummary: "Verify smart-contract rules (one-tap claims · 72h automatic refunds)",
    proofBody:
      "Each bill uses 5-minute exact-amount Permit2 approvals, a 1-hour confirmation window, pull payouts with one-tap claims, and penalty-free self-refunds via the 72h automatic refund after 72 hours.",
    proofExplorerLink: "Inspect live settled receipts on Proofs →",
    door1Title: "Door 1 · TandaBill Escrow Splits",
    door1Badge: "$0.00 Fee · 72h Self-Rescue",
    door1Body:
      "Rehearse a group split before locking funds. Verified Humans (50–15,000 USDC) and Guest friends (25–500 USDC) get equal contract protection.",
    presetHeading: "Try a preset or adjust amount & group size",
    amountLabel: "Total bill (USDC)",
    seatSliderLabel: "People splitting",
    peopleUnit: "people",
    perPersonLabel: "Each pays",
    protocolFeeLabel: "Protocol fee",
    comfortLabel: "TandaHBS fit",
    remainderNote: "remainder settles fairly on seat order",
    invalidAmountNote: "Enter an amount between 0.01 and 15,000 USDC.",
    tryCtaLabel: "Try 60s Interactive Guide",
    createDefaultLabel: "Start Split with These Numbers",
    createPracticeLabel: "Create 0.02 USDC Micro-Split",
    createWithPeerPrefix: "Start Split w/",
    door2Title: "Door 2 · TandaHBS 6-Chain Trust",
    door2Badge: "Zero-Wallet Check",
    door2Body:
      "Inspect any World @username or 0x wallet across 6 EVM chains before splitting. Resetting to a fresh wallet gives 0 shortcut.",
    peerInputLabel: "Inspect a peer or inviter",
    peerInputHint: "Format: @username or 0x followed by 40 hex characters.",
    peerInvalidError: "Hmm — that does not look like a World @username or a 42-character 0x address. Try @samaltman, or paste a full 0x address.",
    sampleLabel: "Quick samples:",
    sampleSettledLabel: "Settled Proof Wallet",
    checkBtnIdle: "Check Standing",
    checkBtnBusy: "Checking…",
    trustTimeoutError: "Connection timed out while checking TandaHBS Trust — try again.",
    trustUnavailableError: "Unable to load that TandaHBS standing record right now.",
    humanCapLabel: "Human cap",
    guestCapLabel: "Guest cap",
    scoreLabel: "6-Chain Score",
    bandScaleLabel: "TandaHBS B1–B5 Comfort Scale",
    openTrustBureauLabel: "Open Full Trust Bureau Report →",
    splitWithPeerLabel: "Split w/ Peer →",
  },
  es: {
    navBackHome: "← Volver al inicio",
    navExplorer: "Ver recibos →",
    heroEyebrowDefault: "Dos puertas abiertas · World Chain 480",
    heroEyebrowInvited: "te invito",
    heroTitleBoth: "Bienvenido a TandaBill y TandaHBS Trust",
    heroTitleBill: "Divide cuentas y tandas con seguridad",
    heroTitleTrust: "Consulta el historial en TandaHBS Trust",
    heroSubtitle:
      "Cada cuenta vive en su propio contrato aislado: tarifa de protocolo $0.00, cobro directo y reembolso total tras 72 horas sin pedir permiso.",
    proofSummary: "Verificar reglas del contrato (cobro con un toque · reembolso automatico de 72h)",
    proofBody:
      "Cada cuenta usa autorizaciones Permit2 exactas por 5 minutos, ventana de 1 hora, retiro directo con un toque y rescate sin penalizacion con el reembolso automatico de 72 horas.",
    proofExplorerLink: "Ver recibos reales en Proofs →",
    door1Title: "Puerta 1 · Cuentas en custodia TandaBill",
    door1Badge: "Tarifa $0.00 · Rescate 72h",
    door1Body:
      "Ensaya tu tanda antes de mover fondos. Humanos Verificados (50–15,000 USDC) e Invitados sin World ID (25–500 USDC) comparten la misma seguridad.",
    presetHeading: "Elige un ejemplo o ajusta monto y grupo",
    amountLabel: "Total de la cuenta (USDC)",
    seatSliderLabel: "Personas en el grupo",
    peopleUnit: "personas",
    perPersonLabel: "Cada persona",
    protocolFeeLabel: "Tarifa protocolo",
    comfortLabel: "Nivel TandaHBS",
    remainderNote: "centavo extra ajustado en orden",
    invalidAmountNote: "Ingresa un monto entre 0.01 y 15,000 USDC.",
    tryCtaLabel: "Abrir guia de 60 segundos",
    createDefaultLabel: "Crear cuenta con estos datos",
    createPracticeLabel: "Crear prueba de 0.02 USDC",
    createWithPeerPrefix: "Dividir con",
    door2Title: "Puerta 2 · Confianza TandaHBS en 6 redes",
    door2Badge: "Sin conectar billetera",
    door2Body:
      "Revisa cualquier @username o billetera 0x en 6 redes antes de dividir. Empezar de cero da 0 ventaja.",
    peerInputLabel: "Consultar a un amigo o anfitrion",
    peerInputHint: "Formato: @username o 0x seguido de 40 caracteres hex.",
    peerInvalidError: "Eso no parece un @username de World ni una direccion 0x de 42 caracteres. Prueba @samaltman o pega una direccion 0x completa.",
    sampleLabel: "Ejemplos rapidos:",
    sampleSettledLabel: "Billetera verificada",
    checkBtnIdle: "Consultar",
    checkBtnBusy: "Consultando…",
    trustTimeoutError: "Tiempo agotado al consultar TandaHBS Trust — intenta otra vez.",
    trustUnavailableError: "No se pudo cargar ese registro de TandaHBS ahora.",
    humanCapLabel: "Limite Humano",
    guestCapLabel: "Limite Invitado",
    scoreLabel: "Indice 6 redes",
    bandScaleLabel: "Escala de comodidad B1–B5",
    openTrustBureauLabel: "Abrir reporte completo en Trust →",
    splitWithPeerLabel: "Dividir con esta persona →",
  },
  pt: {
    navBackHome: "← Voltar ao inicio",
    navExplorer: "Ver recibos →",
    heroEyebrowDefault: "Duas portas abertas · World Chain 480",
    heroEyebrowInvited: "convidou voce",
    heroTitleBoth: "Boas-vindas ao TandaBill e TandaHBS Trust",
    heroTitleBill: "Divida vaquinhas com seguranca",
    heroTitleTrust: "Consulte qualquer par no TandaHBS Trust",
    heroSubtitle:
      "Cada conta fica em seu proprio contrato isolado: taxa de protocolo $0.00, saque direto e reembolso proprio apos 72 horas sem pedir permissao.",
    proofSummary: "Verificar regras do contrato (saque com um toque · reembolso automatico de 72h)",
    proofBody:
      "Cada vaquinha usa autorizacao Permit2 exata por 5 minutos, espera de 1 hora, saque com um toque e resgate sem penalidade via o reembolso automatico de 72 horas.",
    proofExplorerLink: "Ver recibos liquidados no Proofs →",
    door1Title: "Porta 1 · Divisoes em custodia TandaBill",
    door1Badge: "Taxa $0.00 · Resgate 72h",
    door1Body:
      "Simule sua vaquinha antes de travar fundos. Humanos Verificados (50–15,000 USDC) e Convidados sem World ID (25–500 USDC) tem a mesma protecao.",
    presetHeading: "Escolha um exemplo ou ajuste valor e grupo",
    amountLabel: "Total da conta (USDC)",
    seatSliderLabel: "Pessoas dividindo",
    peopleUnit: "pessoas",
    perPersonLabel: "Por pessoa",
    protocolFeeLabel: "Taxa protocolo",
    comfortLabel: "Faixa TandaHBS",
    remainderNote: "ajuste de centavo por ordem",
    invalidAmountNote: "Digite um valor entre 0.01 e 15,000 USDC.",
    tryCtaLabel: "Abrir guia de 60 segundos",
    createDefaultLabel: "Criar divisao com esses valores",
    createPracticeLabel: "Criar teste de 0.02 USDC",
    createWithPeerPrefix: "Dividir com",
    door2Title: "Porta 2 · Confianca TandaHBS em 6 redes",
    door2Badge: "Sem conectar carteira",
    door2Body:
      "Confira qualquer @username ou carteira 0x em 6 redes antes de dividir. Comecar do zero nao da atalho.",
    peerInputLabel: "Consultar amigo ou contato",
    peerInputHint: "Formato: @username ou 0x seguido de 40 caracteres hex.",
    peerInvalidError: "Hmm — isso nao parece um @username do World nem um endereco 0x com 42 caracteres. Tente @samaltman ou cole um endereco 0x completo.",
    sampleLabel: "Exemplos rapidos:",
    sampleSettledLabel: "Carteira com recibo",
    checkBtnIdle: "Verificar",
    checkBtnBusy: "Verificando…",
    trustTimeoutError: "Tempo esgotado ao consultar TandaHBS Trust — tente novamente.",
    trustUnavailableError: "Nao foi possivel carregar este registro TandaHBS agora.",
    humanCapLabel: "Limite Humano",
    guestCapLabel: "Limite Convidado",
    scoreLabel: "Pontuacao 6 redes",
    bandScaleLabel: "Escala de conforto B1–B5",
    openTrustBureauLabel: "Abrir relatorio completo no Trust →",
    splitWithPeerLabel: "Dividir com este par →",
  },
  id: {
    navBackHome: "← Kembali ke Beranda",
    navExplorer: "Lihat Bukti →",
    heroEyebrowDefault: "Dua Pintu Terbuka · World Chain 480",
    heroEyebrowInvited: "mengundang Anda",
    heroTitleBoth: "Selamat Datang di TandaBill & TandaHBS Trust",
    heroTitleBill: "Patungan Aman di Kontrak TandaBill",
    heroTitleTrust: "Periksa Rekan di TandaHBS Trust",
    heroSubtitle:
      "Setiap patungan berada di kontrak escrow terpisah milik grup Anda—biaya protokol $0.00, penarikan langsung, dan pengembalian dana penuh setelah 72 jam tanpa izin.",
    proofSummary: "Lihat aturan kontrak pintar (penarikan sekali ketuk · pengembalian otomatis 72 jam)",
    proofBody:
      "Setiap tagihan memakai izin Permit2 tepat 5 menit, jeda aman 1 jam, penarikan sekali ketuk, serta pemulihan tanpa penalti melalui pengembalian otomatis setelah 72 jam.",
    proofExplorerLink: "Lihat bukti nyata di Proofs →",
    door1Title: "Pintu 1 · Patungan Escrow TandaBill",
    door1Badge: "Biaya $0.00 · Pulih 72 Jam",
    door1Body:
      "Latih hitungan patungan sebelum mengunci dana. Manusia Terverifikasi (50–15,000 USDC) dan Tamu (25–500 USDC) mendapat perlindungan kontrak yang setara.",
    presetHeading: "Pilih contoh atau sesuaikan nominal & peserta",
    amountLabel: "Total tagihan (USDC)",
    seatSliderLabel: "Jumlah peserta",
    peopleUnit: "orang",
    perPersonLabel: "Per orang",
    protocolFeeLabel: "Biaya protokol",
    comfortLabel: "Batas TandaHBS",
    remainderNote: "selisih sen dibagi urut",
    invalidAmountNote: "Masukkan nominal antara 0.01 dan 15,000 USDC.",
    tryCtaLabel: "Buka Panduan 60 Detik",
    createDefaultLabel: "Mulai Patungan Ini",
    createPracticeLabel: "Buat Uji 0.02 USDC",
    createWithPeerPrefix: "Patungan dgn",
    door2Title: "Pintu 2 · Kepercayaan 6 Jaringan TandaHBS",
    door2Badge: "Cek Tanpa Dompet",
    door2Body:
      "Periksa @username atau alamat 0x di 6 jaringan sebelum patungan. Membuat dompet baru tidak memberi jalan pintas.",
    peerInputLabel: "Periksa teman atau pengundang",
    peerInputHint: "Format: @username atau 0x diikuti 40 karakter hex.",
    peerInvalidError: "Hmm — itu belum seperti @username World atau alamat 0x 42 karakter. Coba @samaltman atau tempel alamat 0x lengkap.",
    sampleLabel: "Contoh cepat:",
    sampleSettledLabel: "Dompet Bukti Nyata",
    checkBtnIdle: "Cek Riwayat",
    checkBtnBusy: "Memeriksa…",
    trustTimeoutError: "Waktu habis saat memeriksa TandaHBS Trust — coba lagi.",
    trustUnavailableError: "Catatan TandaHBS tidak dapat dimuat saat ini.",
    humanCapLabel: "Batas Manusia",
    guestCapLabel: "Batas Tamu",
    scoreLabel: "Skor 6 Jaringan",
    bandScaleLabel: "Skala Kenyamanan B1–B5",
    openTrustBureauLabel: "Buka Laporan Trust Lengkap →",
    splitWithPeerLabel: "Patungan dgn Rekan →",
  },
};

export const CONCIERGE_UI_COPY: Record<CeLocale, ConciergeUiCopy> = {
  en: {
    slaBadge: "24h Swarm reply · $0.00 protocol fee",
    titleDefault: "Personal TandaBill Concierge",
    titleWithHandle: "Personal Concierge",
    titleInvitedBy: "Personal Concierge · Invited by",
    stepperLabel: "Explore your 6 lifecycle milestones",
    previewBanner: "Previewing milestone guidance",
    returnToLiveLabel: "Return to my live stage",
    openMetric: "Open",
    readyMetric: "Action Ready",
    resolvedMetric: "Resolved",
    trustedCircleHeading: "Quick-Split Trusted Circle",
    inviteSummary: "Invite Friends to TandaBill or TandaHBS Trust",
    chooseDoorLabel: "Choose invite door",
    copyInviteBtn: "Copy invite link",
    copiedOk: "Invite link copied",
    copyBlocked: "Copy blocked — select link above",
    shareInviteBtn: "Share invite",
    sharedWa: "Shared inside World App ✓",
    sharedSys: "Shared via system sheet ✓",
    chatHint: "Direct World Chat invite (format: @username)",
    chatSendBtn: "Send Chat",
    chatInvalid: "Error: Enter letters, numbers, dots, underscores, or hyphens.",
    chatSentPrefix: "Invited",
    chatCancelled: "World Chat invite cancelled.",
    chatUnavailable: "World Chat unavailable here — copy or share the invite link instead.",
    feedbackSummary: "Feedback, 24h Support & You Said, We Shipped",
    presencePromise:
      "Real builders & the FluxNimbusAi Swarm read every note, reply within 24 hours with zero ego, and send public GitHub PR links when your report ships.",
    noteLabel: "Personal note to the Swarm (optional)",
    noteHint:
      "Write 12+ characters to qualify your receipt for Swarm PR triage (0 immediate HBS points on submit).",
    notePlaceholder: "Tell us what felt confusing or what would help your group most...",
    noteInvalid: "Error: Add at least 12 characters or clear the text box for a 1-tap pulse.",
    submitBtnIdle: "Send Feedback & Save Receipt",
    submitBtnBusy: "Sending to Gate-0 Airlock…",
    savedReceiptsHeading: "Your Saved Gate-0 Receipts",
    shippedLoopsHeading: "You Said, We Shipped",
    supportCenterLabel: "Support Center",
    memoryLabelPrefix: "Device memory sovereignty:",
    memoryLabelSuffix: "World Chain receipts stay immutable on-chain.",
    clearMemoryBtn: "Clear local concierge memory",
    wipedStatus: "Local concierge and circle memory cleared; World Chain receipts stay intact.",
    doorLabels: {
      both: "TandaBill + Trust",
      tandabill: "TandaBill Escrow",
      trust: "TandaHBS Trust",
    },
    reactionLabels: {
      clear: "Clear flow",
      simpler: "Make simpler",
      idea: "Share idea",
      bot: "Agent / API",
    },
    topicLabels: {
      approvals: "Approvals",
      "refund-72h": "72h Rescue",
      "guest-limits": "Guest Limits",
      "invite-flow": "Invite Flow",
      "agent-json": "Agent / MCP",
      "hbs-progression": "HBS Bands",
    },
  },
  es: {
    slaBadge: "Respuesta < 24h · Tarifa $0.00",
    titleDefault: "Conserje Personal de TandaBill",
    titleWithHandle: "Concierge Personal",
    titleInvitedBy: "Concierge · Invitacion de",
    stepperLabel: "Explora tus 6 etapas de uso",
    previewBanner: "Vista previa de esta etapa",
    returnToLiveLabel: "Volver a mi etapa actual",
    openMetric: "Abiertas",
    readyMetric: "Listas",
    resolvedMetric: "Resueltas",
    trustedCircleHeading: "Dividir rapido con tu circulo",
    inviteSummary: "Invitar amigos a TandaBill o TandaHBS Trust",
    chooseDoorLabel: "Elegir puerta de invitacion",
    copyInviteBtn: "Copiar enlace",
    copiedOk: "Enlace copiado",
    copyBlocked: "Copia bloqueada — selecciona el enlace arriba",
    shareInviteBtn: "Compartir",
    sharedWa: "Compartido en World App ✓",
    sharedSys: "Compartido ✓",
    chatHint: "Invitacion directa por World Chat (@username)",
    chatSendBtn: "Enviar Chat",
    chatInvalid: "Error: Usa letras, numeros, puntos, guiones o guion bajo.",
    chatSentPrefix: "Invitado",
    chatCancelled: "Invitacion cancelada.",
    chatUnavailable: "World Chat no disponible aqui — copia o comparte el enlace.",
    feedbackSummary: "Comentarios, Soporte 24h y Mejoras Publicadas",
    presencePromise:
      "Constructores reales y el Swarm responden en menos de 24 horas sin ego y te avisan con el enlace publico del PR cuando tu reporte se publica.",
    noteLabel: "Nota personal para el Swarm (opcional)",
    noteHint:
      "Escribe 12+ caracteres para triaje de PR (0 puntos HBS inmediatos al enviar).",
    notePlaceholder: "Cuentanos que te confundio o que ayudaria mas a tu grupo...",
    noteInvalid: "Error: Agrega al menos 12 caracteres o deja vacio para envio rapido.",
    submitBtnIdle: "Enviar nota y guardar recibo",
    submitBtnBusy: "Enviando al Gate-0 Airlock…",
    savedReceiptsHeading: "Tus recibos Gate-0 guardados",
    shippedLoopsHeading: "Tu lo dijiste, lo publicamos",
    supportCenterLabel: "Centro de soporte",
    memoryLabelPrefix: "Memoria local del dispositivo:",
    memoryLabelSuffix: "Los recibos en World Chain permanecen inmutables.",
    clearMemoryBtn: "Borrar memoria local",
    wipedStatus: "Memoria local borrada; tus recibos World Chain siguen intactos.",
    doorLabels: {
      both: "TandaBill + Trust",
      tandabill: "Solo TandaBill",
      trust: "Solo TandaHBS Trust",
    },
    reactionLabels: {
      clear: "Flujo claro",
      simpler: "Mas simple",
      idea: "Sugerir idea",
      bot: "Agente / API",
    },
    topicLabels: {
      approvals: "Aprobaciones",
      "refund-72h": "Rescate 72h",
      "guest-limits": "Limites Guest",
      "invite-flow": "Invitaciones",
      "agent-json": "Agente / MCP",
      "hbs-progression": "Bandas HBS",
    },
  },
  pt: {
    slaBadge: "Resposta < 24h · Taxa $0.00",
    titleDefault: "Concierge Pessoal TandaBill",
    titleWithHandle: "Concierge Pessoal",
    titleInvitedBy: "Concierge · Convite de",
    stepperLabel: "Explore suas 6 etapas de uso",
    previewBanner: "Previa desta etapa",
    returnToLiveLabel: "Voltar para minha etapa atual",
    openMetric: "Abertas",
    readyMetric: "Prontas",
    resolvedMetric: "Resolvidas",
    trustedCircleHeading: "Divisao rapida com seu circulo",
    inviteSummary: "Convidar amigos para TandaBill ou TandaHBS Trust",
    chooseDoorLabel: "Escolher porta do convite",
    copyInviteBtn: "Copiar link",
    copiedOk: "Link copiado",
    copyBlocked: "Copia bloqueada — selecione o link acima",
    shareInviteBtn: "Compartilhar",
    sharedWa: "Compartilhado no World App ✓",
    sharedSys: "Compartilhado ✓",
    chatHint: "Convite direto pelo World Chat (@username)",
    chatSendBtn: "Enviar Chat",
    chatInvalid: "Erro: Use letras, numeros, pontos, underlines ou hifens.",
    chatSentPrefix: "Convidado",
    chatCancelled: "Convite cancelado.",
    chatUnavailable: "World Chat indisponivel aqui — copie ou compartilhe o link.",
    feedbackSummary: "Feedback, Suporte 24h e Melhorias Lancadas",
    presencePromise:
      "Pessoas reais e o Swarm respondem em ate 24 horas sem ego e enviam o link publico do PR quando sua sugestao vai ao ar.",
    noteLabel: "Nota pessoal para o Swarm (opcional)",
    noteHint:
      "Escreva 12+ caracteres para triagem de PR (0 pontos HBS imediatos ao enviar).",
    notePlaceholder: "Conte o que ficou confuso ou o que ajudaria mais seu grupo...",
    noteInvalid: "Erro: Digite ao menos 12 caracteres ou deixe em branco para pulso rapido.",
    submitBtnIdle: "Enviar feedback e salvar recibo",
    submitBtnBusy: "Enviando para o Gate-0 Airlock…",
    savedReceiptsHeading: "Seus recibos Gate-0 salvos",
    shippedLoopsHeading: "Voce pediu, nos lancamos",
    supportCenterLabel: "Central de suporte",
    memoryLabelPrefix: "Soberania de memoria local:",
    memoryLabelSuffix: "Recibos na World Chain seguem imutaveis.",
    clearMemoryBtn: "Limpar memoria local",
    wipedStatus: "Memoria local limpa; os recibos da World Chain permanecem intactos.",
    doorLabels: {
      both: "TandaBill + Trust",
      tandabill: "So TandaBill",
      trust: "So TandaHBS Trust",
    },
    reactionLabels: {
      clear: "Fluxo claro",
      simpler: "Simplificar",
      idea: "Ideia",
      bot: "Agente / API",
    },
    topicLabels: {
      approvals: "Aprovacoes",
      "refund-72h": "Resgate 72h",
      "guest-limits": "Limites Guest",
      "invite-flow": "Convites",
      "agent-json": "Agente / MCP",
      "hbs-progression": "Faixas HBS",
    },
  },
  id: {
    slaBadge: "Balasan < 24j · Biaya $0.00",
    titleDefault: "Concierge Pribadi TandaBill",
    titleWithHandle: "Concierge Pribadi",
    titleInvitedBy: "Concierge · Undangan dari",
    stepperLabel: "Jelajahi 6 tahap penggunaan Anda",
    previewBanner: "Pratinjau tahap ini",
    returnToLiveLabel: "Kembali ke tahap aktif saya",
    openMetric: "Aktif",
    readyMetric: "Siap Aksi",
    resolvedMetric: "Selesai",
    trustedCircleHeading: "Patungan cepat dengan lingkar terpercaya",
    inviteSummary: "Undang Teman ke TandaBill atau TandaHBS Trust",
    chooseDoorLabel: "Pilih pintu undangan",
    copyInviteBtn: "Salin tautan",
    copiedOk: "Tautan undangan disalin",
    copyBlocked: "Salin diblokir — pilih tautan di atas",
    shareInviteBtn: "Bagikan",
    sharedWa: "Dibagikan di World App ✓",
    sharedSys: "Dibagikan ✓",
    chatHint: "Undangan langsung World Chat (@username)",
    chatSendBtn: "Kirim Chat",
    chatInvalid: "Galat: Gunakan huruf, angka, titik, garis bawah, atau tanda hubung.",
    chatSentPrefix: "Diundang",
    chatCancelled: "Undangan World Chat dibatalkan.",
    chatUnavailable: "World Chat tidak tersedia di sini — salin atau bagikan tautannya.",
    feedbackSummary: "Masukan, Bantuan 24 Jam & Perbaikan Dirilis",
    presencePromise:
      "Tim pembangun dan Swarm membalas dalam 24 jam tanpa ego serta mengirim tautan PR publik begitu masukan Anda rilis.",
    noteLabel: "Catatan pribadi untuk Swarm (opsional)",
    noteHint:
      "Tulis 12+ karakter untuk triase PR (0 poin HBS instan saat mengirim).",
    notePlaceholder: "Beri tahu bagian yang membingungkan atau membantu kelompok Anda...",
    noteInvalid: "Galat: Tambahkan minimal 12 karakter atau kosongkan untuk sinyal cepat.",
    submitBtnIdle: "Kirim Masukan & Simpan Bukti",
    submitBtnBusy: "Mengirim ke Gate-0 Airlock…",
    savedReceiptsHeading: "Bukti Gate-0 Tersimpan",
    shippedLoopsHeading: "Usulan Anda, Kami Rilis",
    supportCenterLabel: "Pusat Bantuan",
    memoryLabelPrefix: "Kedaulatan memori perangkat:",
    memoryLabelSuffix: "Bukti World Chain tetap kekal di jaringan.",
    clearMemoryBtn: "Hapus memori lokal",
    wipedStatus: "Memori lokal dibersihkan; bukti World Chain tetap aman.",
    doorLabels: {
      both: "TandaBill + Trust",
      tandabill: "TandaBill Saja",
      trust: "TandaHBS Trust Saja",
    },
    reactionLabels: {
      clear: "Alur jelas",
      simpler: "Sederhanakan",
      idea: "Beri ide",
      bot: "Agen / API",
    },
    topicLabels: {
      approvals: "Persetujuan",
      "refund-72h": "Pulih 72 Jam",
      "guest-limits": "Batas Tamu",
      "invite-flow": "Undangan",
      "agent-json": "Agen / MCP",
      "hbs-progression": "Tingkat HBS",
    },
  },
};

export interface TryUiCopy {
  topBarTitle: string;
  navBackHome: string;
  navExplorer: string;
}

export const TRY_UI_COPY: Record<CeLocale, TryUiCopy> = {
  en: {
    topBarTitle: "30s Interactive Demo",
    navBackHome: "← Back to Home",
    navExplorer: "Live Proofs →",
  },
  es: {
    topBarTitle: "Demo interactiva de 30 s",
    navBackHome: "← Volver al inicio",
    navExplorer: "Ver recibos →",
  },
  pt: {
    topBarTitle: "Demo interativa de 30 s",
    navBackHome: "← Voltar ao inicio",
    navExplorer: "Ver recibos →",
  },
  id: {
    topBarTitle: "Demo interaktif 30 detik",
    navBackHome: "← Kembali ke Beranda",
    navExplorer: "Lihat Bukti →",
  },
};

export function normalizeWelcomeDoor(raw: unknown): WelcomeDoor {
  if (typeof raw !== "string") return "both";
  const v = raw.trim().toLowerCase();
  if (v === "tandabill" || v === "trust" || v === "both") return v;
  return "both";
}

export function normalizeConciergeLocale(raw: unknown): CeLocale {
  if (typeof raw !== "string") return "en";
  const v = raw.trim().toLowerCase().split("-")[0] ?? "";
  return VALID_LOCALE_SET.has(v) ? (v as CeLocale) : "en";
}

export function parseWelcomeParams(sp: {
  [k: string]: string | string[] | undefined;
}): WelcomeRouteParams {
  const rawDoor = Array.isArray(sp.door) ? undefined : sp.door;
  const rawWho = Array.isArray(sp.who)
    ? undefined
    : sp.who ?? (Array.isArray(sp.invited_by) ? undefined : sp.invited_by);
  const rawLang = Array.isArray(sp.lang) ? undefined : sp.lang;
  return {
    door: normalizeWelcomeDoor(rawDoor),
    who: passWho(rawWho),
    lang: normalizeConciergeLocale(rawLang),
  };
}

export function buildWelcomePath(opts: {
  door?: WelcomeDoor;
  who?: string | null;
  lang?: CeLocale;
}): string {
  const door = normalizeWelcomeDoor(opts.door);
  const lang = normalizeConciergeLocale(opts.lang);
  const cleanWho = opts.who ? passWho(opts.who) : null;
  const params = new URLSearchParams();
  params.set("door", door);
  params.set("lang", lang);
  if (cleanWho) params.set("who", `@${cleanWho}`);
  return `/try?${params.toString()}`;
}

export function rehearseGroupSplit(opts: {
  totalAmount: string | number;
  seatCount: number;
  locale?: CeLocale;
  roundOffset?: number;
}): SplitRehearsalResult {
  const lang = normalizeConciergeLocale(opts.locale);
  const seats = Math.max(2, Math.min(8, Math.round(Number(opts.seatCount) || 2)));
  const normOffset = ((Math.trunc(opts.roundOffset ?? 0) % seats) + seats) % seats;
  const minCents = BigInt(1);
  const maxCents = BigInt(1_500_000);
  const totalCents = parseAmountToCentsBigInt(opts.totalAmount, minCents, maxCents);

  if (totalCents === null) {
    return {
      valid: false,
      totalFormatted: "0.02",
      seatCount: seats,
      perSeatUsdc: "0.01",
      remainderCents: 0,
      remainderFormattedUsdc: "0.00",
      seatSharesUsdc: Array.from({ length: seats }, () => "0.01"),
      roundOffset: normOffset,
      positiveFrictionMode: "single_tap",
      protocolFeeUsdc: "0.00",
      tier: "guest_b1",
      guestReady: true,
      minHumanBand: "B1",
      fitLabel: "Band 1 Starter (<= 25 USDC Guest · <= 50 USDC Human)",
      fitDetail: WELCOME_UI_COPY[lang].invalidAmountNote,
    };
  }

  const totalFormatted = formatCentsBigInt(totalCents);
  const alloc = allocateEqualSplitBigInt(totalCents, seats, normOffset);
  const perSeatUsdc = formatCentsBigInt(alloc.baseSeatCents);

  let tier: ComfortTier = "guest_b1";
  let guestReady = true;
  let minHumanBand: TrustBandCode = "B1";

  if (totalCents <= BigInt(2_500)) {
    tier = "guest_b1";
    guestReady = true;
    minHumanBand = "B1";
  } else if (totalCents <= BigInt(50_000)) {
    tier = "guest_ceiling";
    guestReady = true;
    minHumanBand =
      totalCents <= BigInt(5_000) ? "B1" : totalCents <= BigInt(25_000) ? "B2" : "B3";
  } else {
    tier = "verified_circle";
    guestReady = false;
    minHumanBand =
      totalCents <= BigInt(150_000) ? "B3" : totalCents <= BigInt(500_000) ? "B4" : "B5";
  }

  const positiveFrictionMode =
    totalCents >= BigInt(10_000) ? "hold_to_confirm" : "single_tap";

  const fitCopy: Record<CeLocale, Record<ComfortTier, { label: string; detail: string }>> = {
    en: {
      guest_b1: {
        label: "Guest B1 Ready · Zero World ID Needed",
        detail: "Fits both Guest (25 USDC) and Verified Human B1 (50 USDC) starter bounds.",
      },
      guest_ceiling: {
        label: `Guest Ceiling Friendly (<= 500 USDC) · Human ${minHumanBand}`,
        detail: `Guests can participate up to 500 USDC (B4+); Verified Humans unlock ${minHumanBand} comfort.`,
      },
      verified_circle: {
        label: `Verified Human ${minHumanBand} Circle (<= 15,000 USDC)`,
        detail: "Unverified Guest seats cap calmly at 500 USDC per bill; verify World ID for higher group totals.",
      },
    },
    es: {
      guest_b1: {
        label: "Apto para Invitado B1 · Sin World ID",
        detail: "Entra dentro de Invitado B1 (25 USDC) y Humano Verificado B1 (50 USDC).",
      },
      guest_ceiling: {
        label: `Dentro del tope Invitado (<= 500 USDC) · Humano ${minHumanBand}`,
        detail: `Invitados operan hasta 500 USDC (B4+); Humanos Verificados alcanzan ${minHumanBand}.`,
      },
      verified_circle: {
        label: `Circulo Humano Verificado ${minHumanBand} (<= 15,000 USDC)`,
        detail: "Las cuentas sin verificar tienen tope de 500 USDC; World ID habilita montos mayores.",
      },
    },
    pt: {
      guest_b1: {
        label: "Pronto para Convidado B1 · Sem World ID",
        detail: "Cabe em Convidado B1 (25 USDC) e Humano Verificado B1 (50 USDC).",
      },
      guest_ceiling: {
        label: `Dentro do teto Convidado (<= 500 USDC) · Humano ${minHumanBand}`,
        detail: `Convidados participam ate 500 USDC (B4+); Humanos Verificados desbloqueiam ${minHumanBand}.`,
      },
      verified_circle: {
        label: `Circulo Humano Verificado ${minHumanBand} (<= 15,000 USDC)`,
        detail: "Contas sem World ID ficam no teto de 500 USDC; verificacao libera valores maiores.",
      },
    },
    id: {
      guest_b1: {
        label: "Siap untuk Tamu B1 · Tanpa World ID",
        detail: "Masuk batas awal Tamu B1 (25 USDC) dan Manusia Terverifikasi B1 (50 USDC).",
      },
      guest_ceiling: {
        label: `Masuk Batas Tamu (<= 500 USDC) · Manusia ${minHumanBand}`,
        detail: `Tamu dapat ikut hingga 500 USDC (B4+); Manusia Terverifikasi membuka batas ${minHumanBand}.`,
      },
      verified_circle: {
        label: `Lingkar Manusia Terverifikasi ${minHumanBand} (<= 15,000 USDC)`,
        detail: "Akun Tamu dibatasi tenang di 500 USDC; verifikasi World ID membuka batas lebih tinggi.",
      },
    },
  };

  return {
    valid: true,
    totalFormatted,
    seatCount: seats,
    perSeatUsdc,
    remainderCents: alloc.remainderCents,
    remainderFormattedUsdc: alloc.remainderFormatted,
    seatSharesUsdc: [...alloc.seatSharesFormatted],
    roundOffset: normOffset,
    positiveFrictionMode,
    protocolFeeUsdc: "0.00",
    tier,
    guestReady,
    minHumanBand,
    fitLabel: fitCopy[lang][tier].label,
    fitDetail: fitCopy[lang][tier].detail,
  };
}

export function buildDualDoorInviteLinks(opts: {
  door?: WelcomeDoor;
  inviterHandle?: string | null;
  locale?: CeLocale;
  appId?: string;
  shareHost?: string;
}): DualDoorInviteLinks {
  const door = normalizeWelcomeDoor(opts.door);
  const lang = normalizeConciergeLocale(opts.locale);
  const cleanInviter = opts.inviterHandle ? passWho(opts.inviterHandle) : null;
  const host = shareHost(opts.shareHost);
  const path = buildWelcomePath({ door, who: cleanInviter, lang });
  const canonicalWelcomeUrl = `https://${host}${path}`;

  const rawAppId = (opts.appId ?? process.env.NEXT_PUBLIC_APP_ID ?? PORTAL_APP_ID).trim();
  const safeAppId = WORLD_APP_ID_RE.test(rawAppId) ? rawAppId : PORTAL_APP_ID;
  const worldAppUniversalUrl = `https://world.org/mini-app?app_id=${safeAppId}&path=${encodeURIComponent(path)}`;

  // Counterparty / shareable Trust Bureau links remain clean (never append self-check flags).
  const trustParams = new URLSearchParams();
  trustParams.set("lang", lang);
  if (cleanInviter) trustParams.set("q", `@${cleanInviter}`);
  const trustBureauUrl = `https://fluxnimbusai.com/tandabill/trust/?${trustParams.toString()}`;

  const whoPrefix = cleanInviter ? `@${cleanInviter}` : null;
  const titles: Record<CeLocale, Record<WelcomeDoor, string>> = {
    en: {
      tandabill: "Join a shared bill on TandaBill",
      trust: "Check standing on TandaHBS Trust",
      both: "Explore TandaBill & TandaHBS Trust",
    },
    es: {
      tandabill: "Unete a una cuenta compartida en TandaBill",
      trust: "Consulta el historial en TandaHBS Trust",
      both: "Explora TandaBill y TandaHBS Trust",
    },
    pt: {
      tandabill: "Entre em uma vaquinha no TandaBill",
      trust: "Verifique o historico no TandaHBS Trust",
      both: "Explore TandaBill e TandaHBS Trust",
    },
    id: {
      tandabill: "Gabung patungan di TandaBill",
      trust: "Cek riwayat di TandaHBS Trust",
      both: "Jelajahi TandaBill dan TandaHBS Trust",
    },
  };

  const bodies: Record<CeLocale, Record<WelcomeDoor, string>> = {
    en: {
      tandabill:
        `${whoPrefix ?? "A friend"} invited you to split bills in isolated World Chain escrow: $0.00 protocol fee, direct one-tap payouts, and 72h automatic refund.`,
      trust:
        `${whoPrefix ?? "A friend"} shared TandaHBS Trust: inspect calm 6-chain behavioral standing for any @username or wallet without connecting yours first.`,
      both:
        `${whoPrefix ?? "A friend"} invited you to TandaBill ($0.00 fee escrow with one-tap claims & 72h automatic refund) and TandaHBS Trust (6-chain standing checks without connecting a wallet).`,
    },
    es: {
      tandabill:
        `${whoPrefix ?? "Un amigo"} te invito a dividir tandas y cuentas en deposito aislado sobre World Chain: tarifa $0.00, cobro con un toque y rescate automatico de 72 horas.`,
      trust:
        `${whoPrefix ?? "Un amigo"} compartio TandaHBS Trust: revisa el historial en 6 redes de cualquier @username o billetera sin conectar la tuya primero.`,
      both:
        `${whoPrefix ?? "Un amigo"} te invito a TandaBill (deposito $0.00 con cobro con un toque y rescate automatico de 72 horas) y TandaHBS Trust (consulta en 6 redes sin conectar billetera).`,
    },
    pt: {
      tandabill:
        `${whoPrefix ?? "Um amigo"} convidou voce para dividir vaquinhas em custodia isolada na World Chain: taxa $0.00, saque com um toque e resgate automatico em 72 horas.`,
      trust:
        `${whoPrefix ?? "Um amigo"} compartilhou o TandaHBS Trust: consulte o historico em 6 redes de qualquer @username ou carteira sem conectar a sua.`,
      both:
        `${whoPrefix ?? "Um amigo"} convidou voce para o TandaBill (custodia taxa $0.00 com saque imediato e resgate automatico de 72 horas) e o TandaHBS Trust (consulta em 6 redes sem conectar carteira).`,
    },
    id: {
      tandabill:
        `${whoPrefix ?? "Teman Anda"} mengajak patungan di escrow terpisah World Chain: biaya protokol $0.00, tarik sekali ketuk, dan pemulihan otomatis 72 jam.`,
      trust:
        `${whoPrefix ?? "Teman Anda"} membagikan TandaHBS Trust: periksa rekam jejak 6 jaringan untuk @username atau dompet mana saja tanpa menghubungkan dompet Anda.`,
      both:
        `${whoPrefix ?? "Teman Anda"} mengajak Anda ke TandaBill (escrow biaya $0.00 dengan penarikan sekali ketuk dan pemulihan otomatis 72 jam) serta TandaHBS Trust (cek 6 jaringan tanpa koneksi dompet).`,
    },
  };

  return {
    canonicalWelcomeUrl,
    worldAppUniversalUrl,
    trustBureauUrl,
    shareTitle: titles[lang][door],
    shareText: bodies[lang][door],
  };
}

const STAGE_COPY: Record<
  CeLocale,
  Record<
    UserLifecycleStage,
    { label: string; shortLabel: string; headline: string; summary: string; primary: string; secondary: string }
  >
> = {
  en: {
    invited_arrival: {
      label: "Stage 1 · Welcome",
      shortLabel: "Welcome",
      headline: "Start with zero commitment",
      summary:
        "Walk through the 60-second sandbox or inspect any @username on TandaHBS Trust before ever locking funds.",
      primary: "Open 60s Try TandaBill",
      secondary: "Check @peer on TandaHBS Trust",
    },
    explored_sandbox: {
      label: "Stage 2 · Ready to Try",
      shortLabel: "Practice",
      headline: "Rehearse a 0.02 USDC split or check your circle",
      summary:
        "Live bills carry a $0.00 protocol fee, exact 5-minute approvals, and 72h automatic refund recovery.",
      primary: "Start 0.02 USDC Micro-Split",
      secondary: "Open Welcome Door",
    },
    active_circle: {
      label: "Stage 3 · Active Circle",
      shortLabel: "Active",
      headline: "Keep your open bill moving calmly",
      summary:
        "Review seat confirmations, check the 1h safety hold, or send a functional nudge to an unfunded seat.",
      primary: "Open My Active Bills",
      secondary: "Invite Another Friend",
    },
    claim_or_rescue_ready: {
      label: "Stage 4 · Action Ready",
      shortLabel: "Claim",
      headline: "Funds ready to claim or rescue",
      summary:
        "Pull settled payouts directly with one-tap claims or recover expired escrow 100% penalty-free via the 72h automatic refund.",
      primary: "Claim or Rescue Now",
      secondary: "Verify Receipts in Proofs",
    },
    trusted_repeater: {
      label: "Stage 5 · Trusted Circle",
      shortLabel: "Trusted",
      headline: "Your World Chain splits are verified",
      summary:
        "Reuse your trusted circle with smart prefill amounts or share your TandaHBS Trust report with new peers.",
      primary: "Start Next Group Split",
      secondary: "Share TandaBill & Trust",
    },
    co_builder_advocate: {
      label: "Stage 6 · Co-Builder",
      shortLabel: "Builder",
      headline: "Your feedback helps shape TandaBill",
      summary:
        "Track your Gate-0 Kaizen receipts and see public improvements shipped from community notes below.",
      primary: "Start a New Split",
      secondary: "View Contributions Portal",
    },
  },
  es: {
    invited_arrival: {
      label: "Etapa 1 · Bienvenida",
      shortLabel: "Inicio",
      headline: "Comienza sin compromiso ni billetera",
      summary:
        "Recorre la guia de 60 segundos o consulta cualquier @username en TandaHBS Trust antes de bloquear fondos.",
      primary: "Abrir guia de 60s",
      secondary: "Consultar TandaHBS Trust",
    },
    explored_sandbox: {
      label: "Etapa 2 · Listo para probar",
      shortLabel: "Prueba",
      headline: "Prueba una division de 0.02 USDC",
      summary:
        "Las cuentas tienen tarifa $0.00, aprobacion exacta por 5 minutos y rescate a las 72h via the 72h automatic refund.",
      primary: "Crear prueba de 0.02 USDC",
      secondary: "Abrir puerta de bienvenida",
    },
    active_circle: {
      label: "Etapa 3 · Circulo activo",
      shortLabel: "Activo",
      headline: "Sigue tu cuenta abierta sin presion",
      summary:
        "Revisa confirmaciones, la espera de seguridad de 1h o envia un aviso funcional a quien falta por fondear.",
      primary: "Ver mis cuentas activas",
      secondary: "Invitar a un amigo",
    },
    claim_or_rescue_ready: {
      label: "Etapa 4 · Accion disponible",
      shortLabel: "Cobro",
      headline: "Tienes fondos listos para cobrar o rescatar",
      summary:
        "Retira tu parte con one-tap claim o recupera tu deposito tras 72h sin penalizacion con 72h automatic refunds.",
      primary: "Cobrar o rescatar ahora",
      secondary: "Ver recibos en Proofs",
    },
    trusted_repeater: {
      label: "Etapa 5 · Circulo verificado",
      shortLabel: "Circulo",
      headline: "Tus tandas en World Chain estan verificadas",
      summary:
        "Vuelve a dividir con tu circulo habitual o comparte tu historial TandaHBS Trust con nuevos participantes.",
      primary: "Crear nueva tanda",
      secondary: "Compartir TandaBill y Trust",
    },
    co_builder_advocate: {
      label: "Etapa 6 · Co-constructor",
      shortLabel: "Aportes",
      headline: "Tu opinion mejora TandaBill",
      summary:
        "Consulta tus recibos Gate-0 y las mejoras publicadas a partir de notas reales de la comunidad.",
      primary: "Crear una nueva cuenta",
      secondary: "Abrir portal de aportes",
    },
  },
  pt: {
    invited_arrival: {
      label: "Etapa 1 · Boas-vindas",
      shortLabel: "Inicio",
      headline: "Comece sem conectar carteira",
      summary:
        "Faca o tour de 60 segundos ou consulte qualquer @username no TandaHBS Trust antes de depositar.",
      primary: "Abrir guia de 60s",
      secondary: "Consultar TandaHBS Trust",
    },
    explored_sandbox: {
      label: "Etapa 2 · Pronto para testar",
      shortLabel: "Teste",
      headline: "Teste uma divisao de 0.02 USDC",
      summary:
        "Vaquinhas tem taxa $0.00, aprovacao exata de 5 minutos e resgate de 72h via the 72h automatic refund.",
      primary: "Criar teste de 0.02 USDC",
      secondary: "Abrir pagina de boas-vindas",
    },
    active_circle: {
      label: "Etapa 3 · Grupo ativo",
      shortLabel: "Ativo",
      headline: "Acompanhe seu grupo com calma",
      summary:
        "Veja confirmacoes, a espera de seguranca de 1h ou envie um lembrete funcional a quem ainda nao depositou.",
      primary: "Ver minhas contas",
      secondary: "Convidar um amigo",
    },
    claim_or_rescue_ready: {
      label: "Etapa 4 · Acao disponivel",
      shortLabel: "Saque",
      headline: "Valores prontos para saque ou resgate",
      summary:
        "Saque sua parte com one-tap claim ou recupere 100% apos 72h sem penalidade com the 72h automatic refund.",
      primary: "Sacar ou resgatar agora",
      secondary: "Ver recibos no Proofs",
    },
    trusted_repeater: {
      label: "Etapa 5 · Circulo confiavel",
      shortLabel: "Circulo",
      headline: "Seu historico na World Chain esta ativo",
      summary:
        "Repita uma vaquinha com amigos habituais ou compartilhe sua consulta TandaHBS Trust com novos pares.",
      primary: "Iniciar proxima divisao",
      secondary: "Compartilhar TandaBill e Trust",
    },
    co_builder_advocate: {
      label: "Etapa 6 · Co-construtor",
      shortLabel: "Builder",
      headline: "Seu feedback ajuda a evoluir o TandaBill",
      summary:
        "Acompanhe seus recibos Gate-0 e melhorias publicadas em aberto a partir de sugestoes reais.",
      primary: "Criar nova divisao",
      secondary: "Ver portal de contribuicoes",
    },
  },
  id: {
    invited_arrival: {
      label: "Tahap 1 · Selamat Datang",
      shortLabel: "Awal",
      headline: "Mulai tanpa koneksi dompet",
      summary:
        "Coba panduan 60 detik atau periksa @username mana saja di TandaHBS Trust sebelum mengunci dana.",
      primary: "Buka panduan 60 detik",
      secondary: "Cek TandaHBS Trust",
    },
    explored_sandbox: {
      label: "Tahap 2 · Siap Mencoba",
      shortLabel: "Latih",
      headline: "Latih patungan mikro 0.02 USDC",
      summary:
        "Patungan bebas biaya protokol $0.00, izin tepat 5 menit, dan pemulihan 72 jam via the 72h automatic refund.",
      primary: "Buat uji 0.02 USDC",
      secondary: "Buka pintu sambutan",
    },
    active_circle: {
      label: "Tahap 3 · Lingkar Aktif",
      shortLabel: "Aktif",
      headline: "Pantau patungan terbuka Anda",
      summary:
        "Cek konfirmasi peserta, jeda aman 1 jam, atau kirim pengingat fungsional ke anggota yang belum menyetor.",
      primary: "Lihat patungan aktif",
      secondary: "Undang teman lain",
    },
    claim_or_rescue_ready: {
      label: "Tahap 4 · Siap Tindakan",
      shortLabel: "Tarik",
      headline: "Dana siap ditarik atau dipulihkan",
      summary:
        "Tarik bagian Anda langsung lewat one-tap claim atau pulihkan 100% dana kedaluwarsa tanpa penalti via the 72h automatic refund.",
      primary: "Tarik atau pulihkan",
      secondary: "Lihat bukti di Proofs",
    },
    trusted_repeater: {
      label: "Tahap 5 · Lingkar Terpercaya",
      shortLabel: "Lingkar",
      headline: "Riwayat World Chain Anda terverifikasi",
      summary:
        "Ulangi patungan dengan teman langganan atau bagikan profil TandaHBS Trust Anda kepada rekan baru.",
      primary: "Mulai patungan baru",
      secondary: "Bagikan TandaBill & Trust",
    },
    co_builder_advocate: {
      label: "Tahap 6 · Rekan Pembangun",
      shortLabel: "Rekan",
      headline: "Masukan Anda membentuk TandaBill",
      summary:
        "Pantau tanda terima Gate-0 Anda dan lihat perbaikan publik yang lahir dari laporan komunitas.",
      primary: "Buat patungan baru",
      secondary: "Buka portal kontribusi",
    },
  },
};

export function matchShippedLoopsForReceipts(
  receipts: SavedConciergeReceipt[],
): ShippedCeLoop[] {
  if (!receipts.length) return SHIPPED_CE_LOOPS.slice(0, 3);
  const topics = new Set(
    receipts
      .map((r) => r.frictionTopic)
      .filter((t): t is CeFrictionTopic => Boolean(t)),
  );
  const prioritized: ShippedCeLoop[] = [];
  for (const loop of SHIPPED_CE_LOOPS) {
    const id = loop.id;
    const match =
      (topics.has("invite-flow") && id === "KZ-SHIPPED-01") ||
      (topics.has("guest-limits") && (id === "KZ-SHIPPED-02" || id === "KZ-SHIPPED-05")) ||
      (topics.has("approvals") && id === "KZ-SHIPPED-04") ||
      (topics.has("agent-json") && id === "KZ-SHIPPED-03") ||
      (topics.has("refund-72h") && id === "KZ-SHIPPED-05");
    if (match) prioritized.push(loop);
  }
  for (const loop of SHIPPED_CE_LOOPS) {
    if (!prioritized.some((p) => p.id === loop.id) && prioritized.length < 3) {
      prioritized.push(loop);
    }
  }
  return prioritized;
}

export function buildLifecycleStagePlan(
  stage: UserLifecycleStage,
  opts: {
    locale?: CeLocale;
    preferredDoor?: WelcomeDoor;
    invitedBy?: string | null;
    savedReceipts?: SavedConciergeReceipt[];
  } = {},
): ConciergeLifecyclePlan {
  const locale = normalizeConciergeLocale(opts.locale);
  const door = normalizeWelcomeDoor(opts.preferredDoor);
  const savedReceipts = Array.isArray(opts.savedReceipts) ? opts.savedReceipts : [];
  const stageNumber = LIFECYCLE_STAGES.indexOf(stage) + 1;
  const copy = STAGE_COPY[locale][stage];
  const inviterQuery = opts.invitedBy
    ? `&to=${encodeURIComponent(`@${passWho(opts.invitedBy) ?? opts.invitedBy}`)}`
    : "";

  let primaryCtaHref = `/try?invited=1&lang=${locale}`;
  let secondaryCtaHref = `https://fluxnimbusai.com/tandabill/trust/?lang=${locale}`;

  if (stage === "invited_arrival") {
    primaryCtaHref = door === "trust" ? `/try?door=trust&lang=${locale}` : `/try?invited=1&lang=${locale}`;
    secondaryCtaHref = `https://fluxnimbusai.com/tandabill/trust/?lang=${locale}`;
  } else if (stage === "explored_sandbox") {
    primaryCtaHref = `/create?preset=micro${inviterQuery}`;
    secondaryCtaHref = `/try?door=${door}&lang=${locale}`;
  } else if (stage === "active_circle" || stage === "claim_or_rescue_ready") {
    primaryCtaHref = "/bills";
    secondaryCtaHref = stage === "claim_or_rescue_ready" ? "/proofs" : `/try?door=${door}&lang=${locale}`;
  } else if (stage === "trusted_repeater") {
    primaryCtaHref = `/create${inviterQuery ? `?${inviterQuery.slice(1)}` : ""}`;
    secondaryCtaHref = `/try?door=both&lang=${locale}`;
  } else {
    primaryCtaHref = "/create";
    secondaryCtaHref = "https://fluxnimbusai.com/tandabill/rewards/#contribute";
  }

  return {
    stage,
    stageNumber,
    stageLabel: copy.label,
    shortLabel: copy.shortLabel,
    headline: copy.headline,
    summary: copy.summary,
    primaryCtaLabel: copy.primary,
    primaryCtaHref,
    secondaryCtaLabel: copy.secondary,
    secondaryCtaHref,
    matchedShippedLoops: matchShippedLoopsForReceipts(savedReceipts),
  };
}

export function previewLifecycleStagePlan(
  stage: UserLifecycleStage,
  opts: {
    locale?: CeLocale;
    preferredDoor?: WelcomeDoor;
    invitedBy?: string | null;
    savedReceipts?: SavedConciergeReceipt[];
  } = {},
): ConciergeLifecyclePlan {
  return buildLifecycleStagePlan(stage, opts);
}

export function getAllLifecycleStages(locale?: CeLocale): Array<{
  stage: UserLifecycleStage;
  stageNumber: number;
  label: string;
  shortLabel: string;
}> {
  const lang = normalizeConciergeLocale(locale);
  return LIFECYCLE_STAGES.map((stage, idx) => ({
    stage,
    stageNumber: idx + 1,
    label: STAGE_COPY[lang][stage].label,
    shortLabel: STAGE_COPY[lang][stage].shortLabel,
  }));
}

export function deriveUserLifecyclePlan(input: ConciergeStageInput): ConciergeLifecyclePlan {
  const claimOrRescueCount = Math.max(0, Number(input.claimOrRescueCount ?? 0));
  const openBillsCount = Math.max(0, Number(input.openBillsCount ?? 0));
  const settledBillsCount = Math.max(0, Number(input.settledBillsCount ?? 0));
  const savedReceipts = Array.isArray(input.savedReceipts) ? input.savedReceipts : [];

  let stage: UserLifecycleStage = "invited_arrival";
  if (claimOrRescueCount > 0) {
    stage = "claim_or_rescue_ready";
  } else if (openBillsCount > 0) {
    stage = "active_circle";
  } else if (savedReceipts.length > 0) {
    stage = "co_builder_advocate";
  } else if (settledBillsCount >= 1) {
    stage = "trusted_repeater";
  } else if (input.exploredSandbox || input.signedIn) {
    stage = "explored_sandbox";
  }

  return buildLifecycleStagePlan(stage, {
    locale: input.locale,
    preferredDoor: input.preferredDoor,
    invitedBy: input.invitedBy,
    savedReceipts,
  });
}

export function readConciergeMemory(): ConciergeMemory | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CONCIERGE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConciergeMemory>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      preferredDoor: normalizeWelcomeDoor(parsed.preferredDoor),
      locale: normalizeConciergeLocale(parsed.locale),
      invitedBy: parsed.invitedBy ? passWho(parsed.invitedBy) : null,
      exploredSandbox: Boolean(parsed.exploredSandbox),
      checkedPeer: Boolean(parsed.checkedPeer),
      firstSeenIso: typeof parsed.firstSeenIso === "string" ? parsed.firstSeenIso : new Date().toISOString(),
      updatedAtIso: typeof parsed.updatedAtIso === "string" ? parsed.updatedAtIso : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeConciergeMemory(patch: Partial<ConciergeMemory>): ConciergeMemory {
  const nowIso = new Date().toISOString();
  const prev = readConciergeMemory();
  const next: ConciergeMemory = {
    preferredDoor: normalizeWelcomeDoor(patch.preferredDoor ?? prev?.preferredDoor ?? "both"),
    locale: normalizeConciergeLocale(patch.locale ?? prev?.locale ?? "en"),
    invitedBy:
      patch.invitedBy !== undefined
        ? patch.invitedBy
          ? passWho(patch.invitedBy)
          : null
        : prev?.invitedBy ?? null,
    exploredSandbox: Boolean(patch.exploredSandbox ?? prev?.exploredSandbox ?? false),
    checkedPeer: Boolean(patch.checkedPeer ?? prev?.checkedPeer ?? false),
    firstSeenIso: prev?.firstSeenIso ?? nowIso,
    updatedAtIso: nowIso,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CONCIERGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* fail-soft when storage blocked */
    }
  }
  return next;
}

export function readSavedKaizenReceipts(): SavedConciergeReceipt[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KAIZEN_RECEIPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (r): r is SavedConciergeReceipt =>
          Boolean(r) &&
          typeof r.receiptId === "string" &&
          r.receiptId.startsWith("KZ-"),
      )
      .slice(0, MAX_SAVED_RECEIPTS);
  } catch {
    return [];
  }
}

export function recordSavedKaizenReceipt(
  receipt: SavedConciergeReceipt,
): SavedConciergeReceipt[] {
  const existing = readSavedKaizenReceipts();
  const deduped = [
    receipt,
    ...existing.filter((r) => r.receiptId !== receipt.receiptId),
  ].slice(0, MAX_SAVED_RECEIPTS);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(KAIZEN_RECEIPTS_KEY, JSON.stringify(deduped));
    } catch {
      /* fail-soft */
    }
  }
  return deduped;
}

export function summarizePersonalConciergeMemory(): ConciergeMemorySummary {
  if (typeof window === "undefined") {
    return {
      hasConciergeProfile: false,
      savedReceiptsCount: 0,
      billContextsCount: 0,
      contactsCount: 0,
      totalLocalItems: 0,
    };
  }
  const hasConciergeProfile = Boolean(readConciergeMemory());
  const savedReceiptsCount = readSavedKaizenReceipts().length;
  let billContextsCount = 0;
  let contactsCount = 0;
  try {
    const rawCtx = window.localStorage.getItem(BILL_CTX_KEY);
    if (rawCtx) {
      const obj = JSON.parse(rawCtx);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        billContextsCount = Object.keys(obj).length;
      }
    }
  } catch {
    billContextsCount = 0;
  }
  try {
    const rawContacts = window.localStorage.getItem(CONTACT_MEM_KEY);
    if (rawContacts) {
      const obj = JSON.parse(rawContacts);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        contactsCount = Object.keys(obj).length;
      }
    }
  } catch {
    contactsCount = 0;
  }
  return {
    hasConciergeProfile,
    savedReceiptsCount,
    billContextsCount,
    contactsCount,
    totalLocalItems:
      (hasConciergeProfile ? 1 : 0) +
      savedReceiptsCount +
      billContextsCount +
      contactsCount,
  };
}

export function clearPersonalConciergeMemory(): ConciergeMemorySummary {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CONCIERGE_STORAGE_KEY);
      window.localStorage.removeItem(KAIZEN_RECEIPTS_KEY);
      window.localStorage.removeItem(BILL_CTX_KEY);
      window.localStorage.removeItem(CONTACT_MEM_KEY);
    } catch {
      /* fail-soft */
    }
  }
  return summarizePersonalConciergeMemory();
}
