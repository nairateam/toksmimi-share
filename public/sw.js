/*
 * Toksmimi Products service worker.
 * When photos are shared to the installed app (WhatsApp → Share → Toksmimi Products), Android
 * POSTs them to /share. We keep them on the phone (IndexedDB "inbox") and open the app, which
 * picks them up. Nothing is uploaded until a product is created.
 * The database layout must match src/lib/client/db.ts.
 */
const DB_NAME = "toksmimi-share";
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("inbox")) db.createObjectStore("inbox", { keyPath: "id" });
      if (!db.objectStoreNames.contains("items")) db.createObjectStore("items", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function keep(entry) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction("inbox", "readwrite");
    tx.objectStore("inbox").put(entry);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function receiveShare(request) {
  const form = await request.formData();
  const files = form.getAll("photos").filter((file) => file && typeof file === "object" && String(file.type).startsWith("image/"));
  const message = ["title", "text", "url"].map((name) => form.get(name)).filter(Boolean).join("\n");
  if (files.length || message) await keep({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, files, message, at: Date.now() });
  return Response.redirect(`/?shared=${files.length}`, 303);
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === "POST" && url.pathname === "/share") event.respondWith(receiveShare(event.request));
});
