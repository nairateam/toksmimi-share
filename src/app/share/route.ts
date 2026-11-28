import { NextResponse } from "next/server";

/*
 * Shared photos are normally caught by the service worker (public/sw.js) before they reach
 * the server. This only runs if it isn't installed yet: the first open of the app installs it.
 */
export async function POST(request: Request) {
  return NextResponse.redirect(new URL("/?share=retry", request.url), 303);
}
