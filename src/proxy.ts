import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";

/** Everything sits behind the passcode, apart from what the login page and the installed app need. */
export async function proxy(request: NextRequest) {
  if (await isValidSession(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const login = new URL("/login", request.url);
  return NextResponse.redirect(login, 303);
}

export const config = {
  matcher: ["/((?!login|api/login|share|sw\.js|manifest\.webmanifest|icons/|icon\.svg|_next/).*)"],
};
