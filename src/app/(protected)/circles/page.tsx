import { permanentRedirect } from "next/navigation";

// Wave V-SIGNATURE: /circles folded into /create (Multi-Sig Splits).
// Edge redirect in next.config.ts fires before render; this server
// component backstop ensures client navigation also lands cleanly on /create.
export default function CirclesRedirectPage() {
  permanentRedirect("/create");
}
