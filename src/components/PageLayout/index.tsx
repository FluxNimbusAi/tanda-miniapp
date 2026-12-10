import clsx from "clsx";
import { ReactNode } from "react";
import { twMerge } from "tailwind-merge";

/**
 * This component is a simple page layout component to help with design consistency
 * Feel free to modify this component to fit your needs
 */
export const Page = (props: { children: ReactNode; className?: string }) => {
  return (
    <div className={twMerge(clsx("flex h-dvh w-full max-w-md mx-auto flex-col", props.className))}>
      {props.children}
    </div>
  );
};

const Header = (props: { children: ReactNode; className?: string }) => {
  return (
    <header
      className={twMerge(
        /* BATON-C-8 (t_860e8e63): band was vendor `bg-white` + inherited
           black text — full-width white stripe over the Night Ledger canvas
           on all 6 Page.Header routes (run755/756 CDP: rgb(255,255,255), h=72).
           Dark trio: bg-transparent (canvas shows through), text-foreground
           (--foreground #F1F5F9), topbar-clearance (the C-Polish class that
           shipped with zero DOM consumers — this is its wiring point).
           NOTE: census strips block comments only — keep light literals
           quoted inside THIS style, never // line comments. */
        "bg-transparent text-foreground topbar-clearance flex flex-col justify-center px-6 pt-6 pb-3 z-10",
        clsx(props.className),
      )}
    >
      {props.children}
    </header>
  );
};

const Main = (props: { children: ReactNode; className?: string; id?: string }) => {
  return (
    <main
      id={props.id ?? "main-content"}
      tabIndex={-1}
      className={twMerge(
        clsx("grow overflow-y-auto p-6 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden focus:outline-none", props.className),
        "pb-[calc(7rem+env(safe-area-inset-bottom))]",
      )}
      data-b6-scroller=""
    >
      {props.children}
    </main>
  );
};

Page.Header = Header;
Page.Main = Main;
