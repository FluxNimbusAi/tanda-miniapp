/* M5 close-out (owner 12-02, Call 4/5 fold): ONE bottom strip everywhere —
   opaque bg, hairline top border so body copy never visually collides with
   the nav; U4.5c A2 (owner 12-13): the "brought to life by" credit moved OFF
   the fixed strip to Profile (CreditLine) — the 5-tab cluster rides alone.
   Replaces the
   duplicated fixed-nav wrapper in (protected)/layout and the bare-flow pair
   in ModeGate (whose marketing branch shipped with NO shell at all). */
import { Navigation } from "@/components/Navigation";

export const BottomStrip = () => (
  /* M6B (t_9d4e6a12): bottom: var(--kb-inset) => the strip lifts clear of the
   iOS keyboard (KeyboardInsetWatcher publishes the inset; 0px otherwise).
   Static Tailwind arbitrary value — no client JS here, m5 pins untouched. */
  <nav data-bottom-strip="" className="fixed bottom-0 inset-x-0 z-50 border-t border-white/5 bg-background pb-[max(var(--kb-inset,0px),env(safe-area-inset-bottom))]">
    <div className="mx-auto w-full max-w-md">
      <Navigation />
    </div>
  </nav>
);
