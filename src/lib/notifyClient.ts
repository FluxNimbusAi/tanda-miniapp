"use client";
// Server-only /api/notify client helper for PingUnfundedSeat (adjudication t_c0bc0ff9).
// Note: MiniKit 2.0.3 exposes read-only MiniKit.isInstalled() / MiniKit.getPermissions()
// ONLY — push notifications always dispatch server-side via POST /api/notify.
import { MiniKit } from "@worldcoin/minikit-js";

export type PingNotifyResult = {
  ok: boolean;
  status: number;
  permissionsGranted: boolean;
  deduped?: boolean;
};

export async function pingUnfundedSeatNotify({
  billAddress,
  seatWallet,
  seatLabel,
  nowMs,
}: {
  billAddress: string;
  seatWallet: string;
  seatLabel: string;
  nowMs?: number;
}): Promise<PingNotifyResult> {
  let permissionsGranted = false;
  try {
    if (MiniKit.isInstalled()) {
      const perm = await MiniKit.getPermissions();
      permissionsGranted =
        perm.data?.status === "success" &&
        (perm.data.permissions as Record<string, unknown> | undefined)?.notifications === true;
    }
  } catch {
    permissionsGranted = false;
  }

  const ts = nowMs ?? Date.now();
  const billLow = billAddress.toLowerCase();
  const seatLow = seatWallet.toLowerCase();
  const windowBucket = Math.floor(ts / 600_000);
  const res = await fetch("/api/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      wallet_addresses: [seatLow],
      mini_app_path: `/bills/${billLow}?src=n2a`,
      idempotency_key: `ping:${billLow.slice(0, 18)}:${seatLow.slice(0, 18)}:${windowBucket}`,
      localisations: [
        {
          language: "en",
          title: "TandaBill: share awaiting funding",
          message: `Still waiting on ${seatLabel} to fund their share on bill ${billLow.slice(0, 10)}…`,
        },
      ],
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; deduped?: boolean };
  return {
    ok: res.ok && body.ok !== false,
    status: res.status,
    permissionsGranted,
    deduped: body.deduped,
  };
}
