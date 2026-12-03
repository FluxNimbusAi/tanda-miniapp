/* M5 close-out (owner 12-02, Call 4/5 fold): ONE bottom strip everywhere —
   opaque bg, hairline top border so body copy never visually collides with
   the tagline; tagline + 5-tab cluster ride inside it. Replaces the
   duplicated fixed-nav wrapper in (protected)/layout and the bare-flow pair
   in ModeGate (whose marketing branch shipped with NO shell at all). */
import { FooterTagline } from "@/components/FooterTagline";
import { Navigation } from "@/components/Navigation";

export const BottomStrip = () => (
  /* M6B (t_9d4e6a12): bottom: var(--kb-inset) => the strip lifts clear of the
   iOS keyboard (KeyboardInsetWatcher publishes the inset; 0px otherwise).
   Static Tailwind arbitrary value — no client JS here, m5 pins untouched. */
  <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-white/5 bg-background pb-[max(var(--kb-inset,0px),env(safe-area-inset-bottom))]">
    <div className="mx-auto w-full max-w-md">
      <FooterTagline />
      <Navigation />
    </div>
  </nav>
);
