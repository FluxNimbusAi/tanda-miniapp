import { NextResponse } from "next/server";

// U4 fold (t_ccafaf9a, owner dispatch 2026-12-13): /welcome is retired
// permanently into /learn ("30s Interactive Demo"). 308 (permanent) so old
// invite links, OG share cards and discovery URLs keep resolving forever;
// query params (door / who / lang) ride along on the redirect target.
// U6-C (owner 12-14): the demo moved from /try into /learn — target follows.
export async function GET(req: Request) {
  const url = new URL(req.url);
  url.pathname = "/learn";
  return NextResponse.redirect(url, 308);
}
