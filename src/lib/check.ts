import "server-only";
import { loginHeaders } from "./woo";

/*
 * Works out, step by step and in plain language, why the store might refuse the app.
 * Shown on the /check page.
 */

export type CheckResult = { ok: boolean; title: string; detail: string; fix?: string };

const LOGIN_FIX = `This host removes the login header, so install the small "Toksmimi App Login" plugin, which lets the app sign in another way:
WP admin → Plugins → Add New → Upload Plugin → choose toksmimi-app-login.zip → Install → Activate.
Then reload this page. If it still fails, ask the host to "pass the Authorization header through to PHP".`;

const strip = (text: unknown) => String(text ?? "").replace(/<[^>]+>/g, "");

export async function checkConnection(): Promise<CheckResult[]> {
  const url = process.env.WP_URL?.replace(/\/+$/, "");
  const user = process.env.WP_USER;
  const password = process.env.WP_APP_PASSWORD?.replace(/\s+/g, "");
  if (!url || !user || !password) {
    return [
      {
        ok: false,
        title: "Settings",
        detail: "WP_URL, WP_USER or WP_APP_PASSWORD is missing.",
        fix: "Add them in Vercel → Settings → Environment Variables, then redeploy.",
      },
    ];
  }
  const auth = `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
  const results: CheckResult[] = [{ ok: true, title: "Settings", detail: `Store ${url}, user “${user}”, application password set (${password.length} characters).` }];

  const index = await fetch(`${url}/wp-json/`, { cache: "no-store" })
    .then((r) => r.json())
    .catch(() => null);
  if (!index) {
    results.push({ ok: false, title: "Store", detail: `Couldn’t reach ${url}/wp-json/.`, fix: "Check WP_URL is the shop’s address, e.g. https://toksmimifoods.co.uk" });
    return results;
  }
  const appPasswords = Boolean(index.authentication?.["application-passwords"]);
  results.push(
    appPasswords
      ? { ok: true, title: "Application passwords", detail: "The store accepts application passwords." }
      : {
          ok: false,
          title: "Application passwords",
          detail: "The store doesn’t offer application passwords.",
          fix: "A security plugin (often Wordfence) has switched them off. Turn application passwords back on in its settings.",
        },
  );

  const me = await fetch(`${url}/wp-json/wp/v2/users/me?context=edit`, { headers: loginHeaders(auth), cache: "no-store" });
  const meBody = await me.json().catch(() => null);
  const code = String(meBody?.code ?? "");

  if (!me.ok) {
    if (code === "rest_not_logged_in") {
      results.push({
        ok: false,
        title: "Login",
        detail: "WordPress got the request but no login with it: the web server removes the login header before WordPress sees it, even with the .htaccess rule. This happens on some LiteSpeed and Apache hosting.",
        fix: LOGIN_FIX,
      });
    } else if (code === "invalid_username" || code === "incorrect_password") {
      results.push({
        ok: false,
        title: "Login",
        detail: `WordPress refused the username or password (${code}).`,
        fix: "WP_USER must be the WordPress username (or email), and WP_APP_PASSWORD an application password, not the normal login password. If unsure, create a new one.",
      });
    } else {
      results.push({ ok: false, title: "Login", detail: `Unexpected reply: ${me.status} ${code} ${strip(meBody?.message)}`.trim() });
    }
    return results;
  }

  const roles: string[] = meBody?.roles ?? [];
  results.push({ ok: true, title: "Login", detail: `Signed in as ${meBody?.name ?? user}.` });
  if (!roles.includes("administrator") && !roles.includes("shop_manager")) {
    results.push({
      ok: false,
      title: "Permissions",
      detail: `Role: ${roles.join(", ") || "none"}. This user can’t manage products.`,
      fix: "Use an Administrator or Shop manager account: set WP_USER to that user and create the application password while logged in as them.",
    });
    return results;
  }
  results.push({ ok: true, title: "Permissions", detail: `Role: ${roles.join(", ")}. Can manage products.` });

  const cats = await fetch(`${url}/wp-json/wc/v3/products/categories?per_page=1`, { headers: loginHeaders(auth), cache: "no-store" });
  const catsBody = await cats.json().catch(() => null);
  results.push(
    cats.ok
      ? { ok: true, title: "WooCommerce", detail: "Products and categories can be read. You’re ready to go." }
      : {
          ok: false,
          title: "WooCommerce",
          detail: `WooCommerce refused: ${cats.status} ${catsBody?.code ?? ""} ${strip(catsBody?.message)}`.trim(),
          fix: "Check WooCommerce is active and its REST API isn’t blocked by a security plugin.",
        },
  );
  return results;
}
