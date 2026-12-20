import { auth } from "@/auth";
import { BottomStrip } from "@/components/BottomStrip";

export default async function TabsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  // If the user is not authenticated, redirect to the login page
  if (!session) {
    console.log("Not authenticated");
    // redirect('/');
  }

  return (
    <div className="min-h-[100dvh] w-full bg-[#070A10] text-[#F1F5F9]">
      <a
        href="#main-content"
        className="skip-link sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-lg focus:border focus:border-sky-400 focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-sky-400"
      >
        Skip to content
      </a>
      {/* M-1 fix-forward: inset publisher lives at the ROOT shell (public routes included). */}
      {children}
      {/* DEF-4 [t_1d9b5038]: tab bar is <nav>, not a footer element:
          World mini-app rule bans <footer> on shipped surfaces. */}
      <BottomStrip />
    </div>
  );
}
