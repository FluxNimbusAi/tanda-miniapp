// canaryHba.ts: client safe public canary registry (HBS_Pass3.12).
// Canary HBAs are permanently 0 $TANDA (excluded from the River and rewards).
// These are public on chain addresses with zero trust math, so client
// surfaces (BillScreen) may import them without touching server private
// u6Prb confidence math. u6Prb re exports these for server callers.
export const CANARY_HBAS = [
  "0x3339c511143da4c1654d6a5210A1BBACFa10e1f3",
  "0x4edC9dd38117702303fB78Ab0Db8118b28cCfcD1",
] as const;
export const RETIRED_CANARY_HBAS_DEC14 = [
  "0xb8723534bdFe0D2b0b35103d50AE6387839d0e5A",
  "0xf19E3F24040824D96fb95eb904d7c868f2E5db51",
] as const;
export function isCanaryHba(addr: string): boolean {
  const a = (addr || "").toLowerCase();
  return (
    CANARY_HBAS.some((c) => c.toLowerCase() === a) ||
    RETIRED_CANARY_HBAS_DEC14.some((c) => c.toLowerCase() === a)
  );
}
