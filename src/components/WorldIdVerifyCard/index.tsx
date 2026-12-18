"use client";

import { useEffect, useState } from "react";
import { Verify } from "@/components/Verify";
import { probeCapability } from "@/lib/capability";

/**
 * Owner directive 12-14 (World ID V4, item 1c-i): the one-tap
 * "Verify Human with World ID" upgrade card, mounted at the TOP of the
 * signed-in /profile Passport — the place where verification unlocks value.
 *
 * Account-level one-time verification: the portal + server ledger are the
 * source of truth (verify-proof now tolerates duplicate/nullifier-reuse
 * responses with alreadyVerified), and the localStorage flag only carries
 * the "Verified Human ✓" badge between visits. Reusing <Verify/> keeps one
 * IDKit flow: action = the live portal wire action, no seat context, so the
 * proof lands on the account-level leg instead of a seat grant.
 */
const LS_KEY = "tanda:worldid-verified";

export function WorldIdVerifyCard() {
  const [verified, setVerified] = useState(false);
  const [desktopQrMode, setDesktopQrMode] = useState(false);

  useEffect(() => {
    setDesktopQrMode(probeCapability() !== "worldapp");
    try {
      if (localStorage.getItem(LS_KEY) === "1") setVerified(true);
    } catch {
      // private mode / SSR — badge starts unverified, flow still works
    }
  }, []);

  return (
    <div
      id="worldid-verify"
      data-testid="profile-worldid-verify"
      className="tb-instrument-card rounded-2xl border border-line bg-[#0B0B0F] p-4"
    >
      <p className="text-sm font-semibold text-neutral-100">
        {verified ? "Verified Human ✓" : "Verify Human with World ID"}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-neutral-400">
        {verified
          ? "Account-level proof on record: your band caps and $TANDA credit are live."
          : "Verified Human · World ID (PoH): unlocks $50 Verified B1 up to $15,000 split caps ($25 to $500 Guest). Private, never a seed phrase."}
      </p>
      {!verified && desktopQrMode && (
        <p
          data-testid="profile-worldid-desktop-hint"
          className="mt-1.5 text-[11px] leading-relaxed text-sky-300/90"
        >
          Desktop browser detected: tap Verify below to open a QR code and scan with World App on your phone.
        </p>
      )}
      {!verified && (
        <div className="mt-3">
          <Verify
            action="tanda_bill_settlement"
            compact
            onVerified={(ok) => {
              if (!ok) return;
              try {
                localStorage.setItem(LS_KEY, "1");
              } catch {
                // badge persistence is best-effort; server ledger rules
              }
              setVerified(true);
            }}
          />
        </div>
      )}
    </div>
  );
}
