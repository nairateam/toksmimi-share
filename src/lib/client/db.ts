/*
 * On-device storage (IndexedDB), shared with public/sw.js: "inbox" holds photos the share
 * sheet delivered, "items" holds products being prepared, so a refresh never loses work.
 */
const DB_NAME = "toksmimi-share";
const DB_VERSION = 1;

function open(): Promise<IDBDatabase> {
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

async function run<T>(store: "inbox" | "items", mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const request = work(tx.objectStore(store));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const getAll = <T>(store: "inbox" | "items") => run<T[]>(store, "readonly", (s) => s.getAll()).then((v) => v ?? []);
export const put = <T>(store: "inbox" | "items", value: T) => run(store, "readwrite", (s) => void s.put(value));
export const remove = (store: "inbox" | "items", id: string) => run(store, "readwrite", (s) => void s.delete(id));
