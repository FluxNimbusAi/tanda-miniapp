import clsx from "clsx";
import { ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { DesktopTopNav } from "@/components/DesktopTopNav";

/**
 * This component is a simple page layout component to help with design consistency
 * Feel free to modify this component to fit your needs
 */
export const Page = (props: { children: ReactNode; className?: string }) => {
  return (
    <div className={twMerge(clsx("flex h-dvh w-full max-w-md mx-auto flex-col tb-page-shell min-[640px]:max-w-[720px] min-[960px]:max-w-none", props.className))}>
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
        "bg-transparent text-foreground topbar-clearance flex flex-col justify-center px-4 pt-5 pb-2 z-10 min-[640px]:px-6 min-[960px]:border-b min-[960px]:border-slate-800/70",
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
          "tb-page-main grow overflow-y-auto px-5 pt-4 min-[640px]:mx-auto min-[640px]:w-full min-[640px]:max-w-[720px] min-[960px]:max-w-[1080px] min-[960px]:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden focus:outline-none",
          props.className,
        ),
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
