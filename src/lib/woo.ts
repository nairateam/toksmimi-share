import "server-only";

/*
 * The store's WordPress + WooCommerce REST API, authenticated with a WordPress application
 * password (Users → Profile → Application passwords). It never leaves the server.
 */

export class StoreError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function config() {
  const url = process.env.WP_URL?.replace(/\/+$/, "");
  const user = process.env.WP_USER;
  const password = process.env.WP_APP_PASSWORD?.replace(/\s+/g, "");
  if (!url || !user || !password) throw new StoreError("The store isn’t connected yet: set WP_URL, WP_USER and WP_APP_PASSWORD.", 500);
  return { url, auth: `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}` };
}

/**
 * The login, sent twice: the standard header, and X-Toksmimi-Auth for hosts that strip it
 * (the "Toksmimi App Login" plugin in wordpress/ hands that one to WordPress).
 */
export const loginHeaders = (auth: string) => ({ Authorization: auth, "X-Toksmimi-Auth": auth });

// Replies that mean "the login didn't work", whatever WooCommerce's wording.
const LOGIN_REFUSED = new Set(["rest_not_logged_in", "woocommerce_rest_cannot_view", "woocommerce_rest_cannot_create", "rest_cannot_create", "invalid_username", "incorrect_password"]);

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { url, auth } = config();
  const response = await fetch(`${url}/wp-json${path}`, {
    ...init,
    headers: { ...loginHeaders(auth), Accept: "application/json", ...init.headers },
    cache: "no-store",
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const code = body && typeof body === "object" && "code" in body ? String(body.code) : "";
    if (response.status === 401 || LOGIN_REFUSED.has(code)) {
      throw new StoreError("WordPress didn’t accept the app’s login. Open the connection check to see why.", response.status);
    }
    const message = (body && typeof body === "object" && "message" in body && String(body.message)) || response.statusText;
    throw new StoreError(`Store said: ${message.replace(/<[^>]+>/g, "")}`, response.status);
  }
  return body as T;
}

const decode = (text: string) =>
  text
    .replace(/&amp;/g, "&")
    .replace(/&#8211;/g, "–")
    .replace(/&#8217;/g, "’")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'");

export type Category = { id: number; name: string; parent: number };

let categoryCache: { at: number; list: Category[] } | null = null;

/** Every product category, cached for ten minutes. */
export async function categories(): Promise<Category[]> {
  if (categoryCache && Date.now() - categoryCache.at < 10 * 60 * 1000) return categoryCache.list;
  const list: Category[] = [];
  for (let page = 1; page < 10; page++) {
    const batch = await request<{ id: number; name: string; parent: number }[]>(`/wc/v3/products/categories?per_page=100&page=${page}&hide_empty=false`);
    list.push(...batch.map((c) => ({ id: c.id, name: decode(c.name), parent: c.parent })));
    if (batch.length < 100) break;
  }
  categoryCache = { at: Date.now(), list };
  return list;
}

export type Match = { id: number; name: string; price: string; status: string; editUrl: string; image: string | null };

/** Products (any status) whose name matches, to catch duplicates before they're created. */
export async function findProducts(query: string): Promise<Match[]> {
  const { url } = config();
  const found = await request<{ id: number; name: string; price: string; status: string; images: { src: string }[] }[]>(
    `/wc/v3/products?search=${encodeURIComponent(query)}&per_page=5&status=any&_fields=id,name,price,status,images`,
  );
  return found.map((p) => ({
    id: p.id,
    name: decode(p.name),
    price: p.price,
    status: p.status,
    editUrl: `${url}/wp-admin/post.php?post=${p.id}&action=edit`,
    image: p.images?.[0]?.src ?? null,
  }));
}

/** Uploads one image to the media library and returns its id. */
export async function uploadImage(file: Blob, filename: string, alt: string): Promise<number> {
  const form = new FormData();
  form.append("file", file, filename);
  form.append("alt_text", alt);
  form.append("title", alt);
  const media = await request<{ id: number }>("/wp/v2/media", { method: "POST", body: form });
  return media.id;
}

export type DraftInput = {
  title: string;
  shortDescription: string;
  description: string;
  price: string;
  categoryId: number | null;
  weightKg: string;
  imageIds: number[];
};

/** Creates the product as a draft, so nothing goes live until someone publishes it. */
export async function createDraft(input: DraftInput) {
  const { url } = config();
  const product = await request<{ id: number; permalink: string }>("/wc/v3/products", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: input.title,
      type: "simple",
      status: "draft",
      regular_price: input.price,
      short_description: input.shortDescription,
      description: input.description,
      categories: input.categoryId ? [{ id: input.categoryId }] : [],
      weight: input.weightKg || undefined,
      images: input.imageIds.map((id) => ({ id })),
    }),
  });
  return { id: product.id, editUrl: `${url}/wp-admin/post.php?post=${product.id}&action=edit` };
}
