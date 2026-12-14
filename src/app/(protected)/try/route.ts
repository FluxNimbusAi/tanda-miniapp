import { NextResponse } from "next/server";

// U6-C (owner 12-14, card t_9d121030): the /try demo (concierge sandbox +
// 60-second demo quest) moved into /learn. /try 308s there forever — old
// share links, persona chips and practice banners keep resolving — and
// query params (door / who / lang / persona / invited) ride along.
export async function GET(req: Request) {
  const url = new URL(req.url);
  url.pathname = "/learn";
  return NextResponse.redirect(url, 308);
}
