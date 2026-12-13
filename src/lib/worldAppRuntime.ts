import { MiniKit } from '@worldcoin/minikit-js';
import { probeCapability } from './capability';

// Wave U1 (#415, Card T1): single shared World-App runtime probe.
// BillScreen used to own a file-local copy; the <Verify> mounts had no
// runtime guard at all, so IDKit.request() threw outside World App and the
// card landed in its "Failed to verify" red state. Extracted here so
// BillScreen, TandaBill, and any future mount share one definition.
// SSR-safe (false on the server); never auto-fires IDKit — it only gates
// the affordance.
export function isWorldAppRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if (probeCapability() === 'worldapp') return true;
  try {
    return typeof MiniKit?.isInstalled === 'function' && MiniKit.isInstalled();
  } catch {
    return false;
  }
}
