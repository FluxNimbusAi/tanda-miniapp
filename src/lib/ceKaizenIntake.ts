// Lane-2 intake forwarder (kanban t_b35e8415, Gate A conditional-approve 2026-12-13):
// fresh VALID CE-kaizen submissions -> AgentMail sink -> lane-1 intake_wire.py ingests
// BOTH sources through one body-sha dedupe ledger + PoC receipt tagging.
//
// Laws honored (Gate A conditions):
// - (d) Secrets server-side only: AGENTMAIL_KEY_KZN read from process.env at request
//   time; no NEXT_PUBLIC_ prefix, so it is never bundled client-side.
// - (c) Never throws: send failure is logged and reported via the response's additive
//   `intake` field; the drawer endpoint never 500s on intake failure.
// - (b) Route calls this ONLY on fresh VALID verdicts (ok && !deduped); rejected or
//   garbage submissions never forward (amplification guard).
// - (a) Sender class proven live 2026-12-13: AgentMail stamps API-sent mail as
//   "ValorEthosBot <tandabill@agentmail.to>" , zero lane-1 BOT_DOMAINS collision.
//   The KZ-FEEDBACK subject prefix is belt-and-suspenders (lane-1 allowlist entry).
import type { CeKaizenRecord } from "@/lib/ceKaizenAirlock";

const AGENTMAIL_BASE = "https://api.agentmail.to/v0";
const INBOX_EMAIL = process.env.AGENTMAIL_INBOX_KZN || "tandabill@agentmail.to";
const SEND_TIMEOUT_MS = 5000;

export type CeKaizenIntakeStatus = "forwarded" | "failed" | "skipped_no_key";

export interface CeKaizenIntakeResult {
  status: CeKaizenIntakeStatus;
  message_id?: string;
  error?: string;
}

export async function forwardCeKaizenToAgentMail(
  record: CeKaizenRecord,
): Promise<CeKaizenIntakeResult> {
const key = process.env.AGENTMAIL_KEY_KZN || process.env.AGENTMAIL_API_KEY;
  if (!key) {
    console.warn(
      "[ce-kaizen-intake] AGENTMAIL_KEY_KZN unset , submission logged by airlock, not forwarded to lane 1",
    );
    return { status: "skipped_no_key" };
  }

  const subject = `KZ-FEEDBACK ${record.receiptId} (${record.reaction}/${record.track}/${record.persona})`;
  const text = [
    "Source: tanda-miniapp /api/ce-kaizen (lane 2 in-app CE pulse)",
    `Receipt: ${record.receiptId}`,
    `Evidence-SHA256: ${record.evidenceSha256}`,
    `Track: ${record.track} · Persona: ${record.persona} · Reaction: ${record.reaction} · FocusStep: ${record.focusStep}`,
    `FrictionTopic: ${record.frictionTopic ?? "(none)"} · Locale: ${record.locale}`,
    `Handle: ${record.handle}`,
    `Note: ${record.note || "(quick radial signal — no extra text)"}`,
    `Telemetry: steps=${record.interaction.stepsVisited} chapters=${record.interaction.chaptersVisited} rescue=${record.interaction.testedRescue} boss=${record.interaction.testedBoss ?? false} peer=${record.interaction.checkedPeer ?? false} hbsSim=${record.interaction.simulatedHbsGrowth ?? false} personaSwitches=${record.interaction.personaSwitches} dwell=${record.interaction.dwellBucket}`,
    `Created: ${record.createdAtIso}`,
    "untrustedDataOnly=true · immediateHbsPoints=0 (credit gated post-Gate-B)",
  ].join("\n");

  try {
    const res = await fetch(
      `${AGENTMAIL_BASE}/inboxes/${encodeURIComponent(INBOX_EMAIL)}/messages/send`,
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ to: [INBOX_EMAIL], subject, text, labels: ["kz-feedback"] }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      console.error(
        `[ce-kaizen-intake] AgentMail send failed http_${res.status} receipt=${record.receiptId}`,
      );
      return { status: "failed", error: `http_${res.status}` };
    }
    const data = (await res.json().catch(() => ({}))) as { message_id?: string };
    const messageId = (data.message_id ?? "").replace(/[<>]/g, "");
    console.info(
      `[ce-kaizen-intake] forwarded ${record.receiptId} -> lane 1 (message_id=${messageId || "unknown"})`,
    );
    return { status: "forwarded", message_id: messageId || undefined };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(
      `[ce-kaizen-intake] AgentMail send error receipt=${record.receiptId}: ${msg.slice(0, 160)}`,
    );
    return { status: "failed", error: msg.slice(0, 160) };
  }
}
