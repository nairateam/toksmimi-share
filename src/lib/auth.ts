/*
 * A single shared passcode (APP_PASSCODE) unlocks the app. The session is a cookie holding
 * the time it was issued, signed with APP_SECRET, so nothing is stored on the server.
 * Web Crypto only, so this also runs in proxy.ts.
 */
export const SESSION_COOKIE = "tk_session";
export const SESSION_DAYS = 30;

const encoder = new TextEncoder();

function secret() {
  const value = process.env.APP_SECRET;
  if (!value || value.length < 16) throw new Error("APP_SECRET must be set (16+ characters).");
  return value;
}

const toBase64Url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

async function hmac(value: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

/** Compares without stopping at the first difference, so timing doesn't leak the answer. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSession() {
  const issued = String(Date.now());
  return `${issued}.${await hmac(issued)}`;
}

export async function isValidSession(token: string | undefined) {
  if (!token) return false;
  const [issued, signature] = token.split(".");
  if (!issued || !signature || !same(signature, await hmac(issued))) return false;
  return Date.now() - Number(issued) < SESSION_DAYS * 24 * 60 * 60 * 1000;
}

export function isCorrectPasscode(input: string) {
  const expected = process.env.APP_PASSCODE;
  if (!expected) throw new Error("APP_PASSCODE must be set.");
  return same(input.trim(), expected);
}
