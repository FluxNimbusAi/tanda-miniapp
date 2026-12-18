import clsx from "clsx";
import { ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { DesktopTopNav } from "@/components/DesktopTopNav";
import { RouteTitleSync } from "@/components/RouteTitleSync";

/**
 * This component is a simple page layout component to help with design consistency
 * Feel free to modify this component to fit your needs
 */
export const Page = (props: { children: ReactNode; className?: string }) => {
  return (
    <div className={twMerge(clsx("flex h-dvh w-full max-w-md mx-auto flex-col tb-page-shell min-[640px]:max-w-[720px] min-[960px]:max-w-none", props.className))}>
      <RouteTitleSync />
      {props.children}
    </div>
  );
};

const Header = (props: { children: ReactNode; className?: string }) => {
  return (
    <header
      className={twMerge(
        /* BATON-C-8 (t_860e8e63): dark trio background-transparent, text-foreground,
           topbar-clearance preserved while centering header content at 720px tablet / 1080px desktop.
           Zero light literals in CSS classes. */
        "bg-transparent text-foreground topbar-clearance flex flex-col justify-center px-4 pt-3 pb-1.5 z-10 min-[640px]:px-6 min-[640px]:pt-5 min-[640px]:pb-2 min-[960px]:pt-2 min-[960px]:pb-2 min-[960px]:border-b min-[960px]:border-slate-800/70",
        clsx(props.className),
      )}
    >
      <div className="tb-page-band flex w-full flex-col min-[640px]:mx-auto min-[640px]:max-w-[720px] min-[960px]:max-w-[1080px] min-[960px]:px-8">
        {props.children}
        <DesktopTopNav />
      </div>
    </header>
  );
};

const Main = (props: { children: ReactNode; className?: string; id?: string }) => {
  return (
    <main
      id={props.id ?? "main-content"}
      tabIndex={-1}
      className={twMerge(
        clsx(
          "tb-page-main grow overflow-y-auto px-4 pt-2 min-[640px]:mx-auto min-[640px]:w-full min-[640px]:max-w-[720px] min-[640px]:px-6 min-[640px]:pt-4 min-[960px]:max-w-[1080px] min-[960px]:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden focus:outline-none",
          props.className,
        ),
        "pb-[calc(7rem+env(safe-area-inset-bottom))]",
      )}
      data-b6-scroller=""
    >
      {props.children}
      <div
        role="contentinfo"
        data-testid="page-signature-footer"
        className="mx-auto mt-8 flex min-h-[36px] w-full max-w-[1080px] items-center justify-center border-t border-slate-400/10 px-4 py-2 text-center text-xs text-slate-400"
      >
        <span>
          ~brought to you by{" "}
          <a
            href="https://fluxnimbusai.com"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="page-signature-footer-link"
            className="font-medium text-slate-300 underline-offset-2 transition hover:text-sky-300 hover:underline"
          >
            FluxNimbusAi.com
          </a>
        </span>
      </div>
    </main>
  );
};

Page.Header = Header;
Page.Main = Main;
