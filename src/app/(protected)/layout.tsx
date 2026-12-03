import { auth } from "@/auth";
import { BottomStrip } from "@/components/BottomStrip";
import { Page } from "@/components/PageLayout";
import { KeyboardInsetWatcher } from "@/components/KeyboardInsetWatcher";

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
      {/* M6B: keyboard-inset publisher for the iOS webview (renders nothing). */}
      <KeyboardInsetWatcher />
      {children}
      {/* DEF-4 [t_1d9b5038]: tab bar is <nav>, not a footer element —
          World mini-app rule bans <footer> on shipped surfaces. */}
      <BottomStrip />
    </Page>
  );
}
