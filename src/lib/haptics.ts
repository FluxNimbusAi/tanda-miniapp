// M6-MINIKIT-HAPTICS (t_e914a5c7) G5 — MiniKit haptics BEHIND THE ONE
// capability gate. probeCapability() (lib/capability, merged #232) is the
// single source: 'worldapp' is the ONLY environment where the SDK is touched.
// plain/eip1193 browsers complete with ZERO work here — never a throw, never
// a console.error, never an undefined-global access (m6Haptics.golden stubs a
// bare window and pins an empty console.error spy across the full share flow).
//
// SDK shape verified against vendored @worldcoin/minikit-js 2.0.3 types
// (types-B3FhypWE.d.ts L199-207): sendHapticFeedback({ hapticsType:
// 'notification', style }) | ({ hapticsType: 'selection-changed' }) |
// ({ hapticsType: 'impact', style }). No guessed flags.
import { MiniKit } from "@worldcoin/minikit-js";
import { probeCapability } from "./capability";

export type HapticKind = "success" | "selection" | "impact";

export async function fireHaptic(kind: HapticKind): Promise<void> {
  try {
    if (probeCapability() !== "worldapp") return;
    if (typeof MiniKit.sendHapticFeedback !== "function") return;
    if (kind === "selection") {
      await MiniKit.sendHapticFeedback({ hapticsType: "selection-changed" });
    } else if (kind === "impact") {
      await MiniKit.sendHapticFeedback({ hapticsType: "impact", style: "light" });
    } else {
      await MiniKit.sendHapticFeedback({
        hapticsType: "notification",
        style: "success",
      });
    }
  } catch {
    /* decoration, never a failure path — swallow silently, no console write */
  }
}
