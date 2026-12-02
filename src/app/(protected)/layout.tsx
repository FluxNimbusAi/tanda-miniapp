import { auth } from "@/auth";
import { FooterTagline } from "@/components/FooterTagline";
import { Navigation } from "@/components/Navigation";
import { Page } from "@/components/PageLayout";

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
    <Page>
      {children}
      {/* DEF-4 [t_1d9b5038]: tab bar is <nav>, not a footer element —
          World mini-app rule bans <footer> on shipped surfaces. */}
      <nav className="fixed bottom-0 inset-x-0 bg-background pb-[env(safe-area-inset-bottom)]">
        {/* M4.5: strip is full-bleed (invisible on the dark bg);
            the tab cluster itself rides the centered max-w-md column. */}
        <div className="mx-auto w-full max-w-md">
          <FooterTagline />
          <Navigation />
        </div>
      </nav>
    </Page>
  );
}
