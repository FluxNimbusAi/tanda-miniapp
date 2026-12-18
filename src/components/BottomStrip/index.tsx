/* M5 close-out (owner 12-02, Call 4/5 fold): ONE bottom strip everywhere,
   with opaque bg, hairline top border so body copy never visually collides with
   the nav; U4.5c A2 (owner 12-13): credit moved off the fixed strip to Profile. */
import { Navigation } from "@/components/Navigation";

export const BottomStrip = () => (
  /* M6B (t_9d4e6a12): bottom var(--kb-inset) lifts strip clear of the
     iOS keyboard, and min-[960px]:hidden yields to DesktopTopNav on wide screens. */
  <nav data-bottom-strip="" className="tb-bottom-strip fixed bottom-0 inset-x-0 z-50 border-t border-white/5 bg-background pb-[max(var(--kb-inset,0px),env(safe-area-inset-bottom))] min-[960px]:hidden">
    <div className="mx-auto w-full max-w-md tb-bottom-strip-inner min-[640px]:max-w-[720px]">
      <Navigation />
    </div>
  </nav>
);
