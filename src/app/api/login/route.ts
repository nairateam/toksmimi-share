import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_DAYS, createSession, isCorrectPasscode } from "@/lib/auth";

export async function POST(request: Request) {
  const form = await request.formData();
  if (!isCorrectPasscode(String(form.get("passcode") ?? ""))) {
    return NextResponse.redirect(new URL("/login?wrong=1", request.url), 303);
  }
  const response = NextResponse.redirect(new URL("/", request.url), 303);
  response.cookies.set(SESSION_COOKIE, await createSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return response;
}
