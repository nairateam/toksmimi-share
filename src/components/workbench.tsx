"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getAll, put, remove } from "@/lib/client/db";
import { distance, prepare, priceIn } from "@/lib/client/images";

type Category = { id: number; name: string; parent: number };
type Match = { id: number; name: string; price: string; status: string; editUrl: string };
type Suggestion = {
  title: string;
  shortDescription: string;
  description: string;
  weightKg: number | null;
  priceSeen: number | null;
  confidence: "high" | "medium" | "low";
  flags: string[];
  note: string;
};
type Form = { title: string; price: string; weightKg: string; categoryId: string; shortDescription: string; description: string };
type Status = "thinking" | "ready" | "saving" | "done";
type Item = {
  id: string;
  createdAt: number;
  photos: Blob[];
  aiImage: string;
  hash: string;
  message: string;
  status: Status;
  error?: string;
  waiting?: boolean;
  suggestion?: Suggestion;
  form: Form;
  matches?: Match[];
  duplicateOf?: string;
  result?: { id: number; editUrl: string };
};

const EMPTY: Form = { title: "", price: "", weightKg: "", categoryId: "", shortDescription: "", description: "" };

const FLAGS: Record<string, { label: string; tone: "red" | "amber" }> = {
  skin_lightening: { label: "Check before listing: skin-lightening products can be illegal to sell in the UK.", tone: "red" },
  alcohol: { label: "Alcohol: age-restricted product.", tone: "amber" },
  multiple_products: { label: "Several products in one photo: list them separately.", tone: "amber" },
  unclear_photo: { label: "The label is hard to read: check the details.", tone: "amber" },
  handwritten_label: { label: "Handwritten label: check the name and size.", tone: "amber" },
};

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const ready = (item: Item) => item.status === "ready" && item.form.title.trim() && Number(item.form.price) > 0;

export function Workbench({ categories, storeError }: { categories: Category[]; storeError: string | null }) {
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(0);
  const [installPrompt, setInstallPrompt] = useState<(Event & { prompt: () => Promise<void> }) | null>(null);
  const itemsRef = useRef<Item[]>([]);
  const thinking = useRef(false);

  // Every change is mirrored to the phone's storage, so closing the app loses nothing.
  const commit = useCallback((next: Item[], changed: Item[] = [], removed: string[] = []) => {
    itemsRef.current = next;
    setItems(next);
    changed.forEach((item) => void put("items", item));
    removed.forEach((id) => void remove("items", id));
  }, []);

  const update = useCallback(
    (id: string, patch: Partial<Item> | ((item: Item) => Partial<Item>)) => {
      const current = itemsRef.current.find((i) => i.id === id);
      if (!current) return;
      const changed = { ...current, ...(typeof patch === "function" ? patch(current) : patch) };
      commit(itemsRef.current.map((i) => (i.id === id ? changed : i)), [changed]);
    },
    [commit],
  );

  const addPhotos = useCallback(
    async (files: Blob[], message = "") => {
      setAdding((n) => n + files.length);
      for (const file of files) {
        try {
          const { photo, aiImage, hash } = await prepare(file);
          const twin = itemsRef.current.find((i) => i.status !== "done" && distance(i.hash, hash) < 10);
          const item: Item = {
            id: newId(),
            createdAt: Date.now(),
            photos: [photo],
            aiImage,
            hash,
            message,
            status: "thinking",
            duplicateOf: twin?.id,
            form: { ...EMPTY, price: priceIn(message) },
          };
          commit([...itemsRef.current, item], [item]);
        } catch {
          setNotice("One photo couldn’t be read and was skipped.");
        } finally {
          setAdding((n) => n - 1);
        }
      }
    },
    [commit],
  );

  // Load saved work, then pick up anything shared from WhatsApp.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = (await getAll<Item>("items")).sort((a, b) => a.createdAt - b.createdAt);
      if (cancelled) return;
      // A product interrupted mid-save goes back to ready; nothing was created for it.
      const restored = saved.map((i) => (i.status === "saving" ? { ...i, status: "ready" as Status } : i));
      itemsRef.current = restored;
      setItems(restored);
      setLoaded(true);
      const params = new URLSearchParams(window.location.search);
      if (params.get("share") === "retry") setNotice("The app wasn’t ready for that share. Please share the photos again.");
      if (params.has("shared") || params.has("share")) window.history.replaceState(null, "", "/");
      for (const entry of await getAll<{ id: string; files: Blob[]; message: string }>("inbox")) {
        await remove("inbox", entry.id);
        if (entry.files.length) setNotice(`${entry.files.length} photo${entry.files.length === 1 ? "" : "s"} received from WhatsApp.`);
        await addPhotos(entry.files, entry.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [addPhotos]);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as Event & { prompt: () => Promise<void> });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  // The AI drafts one product at a time, which keeps within the free tier's rate limit.
  useEffect(() => {
    const next = items.find((i) => i.status === "thinking" && !i.waiting);
    if (!next || thinking.current) return;
    thinking.current = true;
    (async () => {
      try {
        const response = await fetch("/api/describe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: next.aiImage, message: next.message }),
        });
        const body = await response.json();
        if (response.status === 429) {
          update(next.id, { waiting: true });
          setTimeout(() => update(next.id, { waiting: false }), 20000);
          return;
        }
        if (!response.ok) throw new Error(body.error ?? "The AI couldn’t draft this product.");
        const s: Suggestion = body.suggestion;
        update(next.id, (item) => ({
          status: "ready",
          suggestion: s,
          error: undefined,
          form: {
            title: item.form.title || s.title,
            price: item.form.price || (s.priceSeen ? s.priceSeen.toFixed(2) : ""),
            weightKg: item.form.weightKg || (s.weightKg ? String(s.weightKg) : ""),
            categoryId: item.form.categoryId || (body.categoryId ? String(body.categoryId) : ""),
            shortDescription: item.form.shortDescription || s.shortDescription,
            description: item.form.description || s.description,
          },
        }));
        const matches = await fetch(`/api/match?q=${encodeURIComponent(s.title.split("–")[0].trim())}`).then((r) => (r.ok ? r.json() : { matches: [] }));
        update(next.id, { matches: matches.matches ?? [] });
      } catch (error) {
        update(next.id, { status: "ready", error: `${error instanceof Error ? error.message : "Something went wrong."} Fill in the details by hand.` });
      } finally {
        thinking.current = false;
        setItems([...itemsRef.current]);
      }
    })();
  }, [items, update]);

  const save = useCallback(
    async (id: string) => {
      const item = itemsRef.current.find((i) => i.id === id);
      if (!item) return;
      update(id, { status: "saving", error: undefined });
      try {
        const form = new FormData();
        Object.entries(item.form).forEach(([key, value]) => form.append(key, value));
        item.photos.forEach((photo, i) => form.append("photos", photo, `photo-${i + 1}.${photo.type === "image/webp" ? "webp" : "jpg"}`));
        const response = await fetch("/api/create", { method: "POST", body: form });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "The draft couldn’t be created.");
        update(id, { status: "done", result: body });
      } catch (error) {
        update(id, { status: "ready", error: error instanceof Error ? error.message : "The draft couldn’t be created." });
      }
    },
    [update],
  );

  /** Moves this card's photos into another product: the given one, or the nearest one above. */
  const combine = (id: string, targetId?: string) => {
    const list = itemsRef.current;
    const index = list.findIndex((i) => i.id === id);
    const target = targetId ? list.find((i) => i.id === targetId && i.status !== "done") : list.slice(0, index).reverse().find((i) => i.status !== "done");
    if (!target) return;
    const item = list[index];
    const merged = { ...target, photos: [...target.photos, ...item.photos] };
    commit(
      list.filter((i) => i.id !== id).map((i) => (i.id === target.id ? merged : i)),
      [merged],
      [id],
    );
  };

  const discard = (id: string) => commit(itemsRef.current.filter((i) => i.id !== id), [], [id]);
  const clearDone = () => {
    const done = itemsRef.current.filter((i) => i.status === "done").map((i) => i.id);
    commit(itemsRef.current.filter((i) => i.status !== "done"), [], done);
  };

  const readyItems = items.filter(ready);
  const doneCount = items.filter((i) => i.status === "done").length;
  const sortedCategories = useMemo(() => [...categories].sort((a, b) => a.name.localeCompare(b.name)), [categories]);

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col pb-28">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-cream/95 px-4 py-3 backdrop-blur">
        <div>
          <h1 className="text-[17px] font-bold text-green">Toksmimi Products</h1>
          <p className="text-[12px] text-muted">
            {items.length ? `${items.length - doneCount} to review · ${doneCount} drafted` : "Share photos from WhatsApp to start"}
          </p>
        </div>
        <label className="cursor-pointer rounded-full bg-green px-4 py-2.5 text-[14px] font-semibold text-cream active:scale-[0.98]">
          Add photos
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void addPhotos(files);
            }}
          />
        </label>
      </header>

      <main className="flex flex-col gap-4 px-4 pt-4">
        {storeError ? (
          <Banner tone="red">
            <span>{storeError}</span>
            <a href="/check" className="ml-auto shrink-0 font-semibold underline">
              Check
            </a>
          </Banner>
        ) : null}
        {notice ? (
          <Banner tone="green" onClose={() => setNotice(null)}>
            {notice}
          </Banner>
        ) : null}
        {installPrompt ? (
          <Banner tone="sun">
            <span>Install the app to share photos straight from WhatsApp.</span>
            <button className="ml-auto shrink-0 rounded-full bg-ink px-3 py-1.5 text-[13px] font-semibold text-white" onClick={() => void installPrompt.prompt().then(() => setInstallPrompt(null))}>
              Install
            </button>
          </Banner>
        ) : null}
        {adding ? <Banner tone="green">Preparing {adding} photo{adding === 1 ? "" : "s"}…</Banner> : null}

        {loaded && !items.length ? <EmptyState /> : null}

        {items.map((item, index) => (
          <ProductCard
            key={item.id}
            item={item}
            number={index + 1}
            categories={sortedCategories}
            duplicateNumber={item.duplicateOf ? items.findIndex((i) => i.id === item.duplicateOf) + 1 : 0}
            canCombine={items.slice(0, index).some((i) => i.status !== "done")}
            onChange={(form) => update(item.id, (i) => ({ form: { ...i.form, ...form } }))}
            onSave={() => void save(item.id)}
            onCombine={() => combine(item.id)}
            onCombineDuplicate={() => combine(item.id, item.duplicateOf)}
            onKeep={() => update(item.id, { duplicateOf: undefined })}
            onDiscard={() => discard(item.id)}
            onRetry={() => update(item.id, { status: "thinking", error: undefined })}
          />
        ))}

        {doneCount ? (
          <button onClick={clearDone} className="self-center text-[13px] font-semibold text-muted underline underline-offset-4">
            Clear {doneCount} drafted product{doneCount === 1 ? "" : "s"}
          </button>
        ) : null}
      </main>

      {readyItems.length > 1 ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-cream/95 p-4 backdrop-blur">
          <button
            className="mx-auto block w-full max-w-xl rounded-full bg-green py-3.5 text-[15px] font-bold text-cream"
            onClick={async () => {
              for (const item of readyItems) await save(item.id);
            }}
          >
            Create {readyItems.length} drafts
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Banner({ tone, children, onClose }: { tone: "red" | "green" | "sun" | "amber"; children: React.ReactNode; onClose?: () => void }) {
  const tones = {
    red: "bg-[#FBE7E3] text-[#8A2414]",
    amber: "bg-[#FFF3D6] text-[#6B4A00]",
    green: "bg-[#E4EFE7] text-green",
    sun: "bg-sun/30 text-ink",
  };
  return (
    <div className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-[14px] leading-snug ${tones[tone]}`}>
      {children}
      {onClose ? (
        <button aria-label="Dismiss" className="ml-auto text-[18px] leading-none opacity-60" onClick={onClose}>
          ×
        </button>
      ) : null}
    </div>
  );
}

function EmptyState() {
  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-line bg-white p-6">
      <h2 className="text-[20px] font-bold text-ink">Photos in, draft products out.</h2>
      <ol className="flex flex-col gap-3 text-[15px] leading-snug text-ink-2">
        <li>
          <b className="text-ink">1.</b> In WhatsApp, press and hold the product photos to select them.
        </li>
        <li>
          <b className="text-ink">2.</b> Tap <b>Share</b> and choose <b>Toksmimi Products</b>. (On iPhone, save them and use Add photos.)
        </li>
        <li>
          <b className="text-ink">3.</b> Check what the AI wrote, add the price, and tap <b>Create draft</b>.
        </li>
      </ol>
      <p className="text-[13px] text-muted">Drafts aren’t visible in the shop until you publish them in WordPress.</p>
    </section>
  );
}

function Thumb({ blob }: { blob: Blob }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  // eslint-disable-next-line @next/next/no-img-element -- local object URLs, not optimisable
  return <img src={url} alt="" className="size-24 shrink-0 rounded-xl border border-line bg-white object-contain" />;
}

type CardProps = {
  item: Item;
  number: number;
  categories: Category[];
  duplicateNumber: number;
  canCombine: boolean;
  onChange: (form: Partial<Form>) => void;
  onSave: () => void;
  onCombine: () => void;
  onCombineDuplicate: () => void;
  onKeep: () => void;
  onDiscard: () => void;
  onRetry: () => void;
};

function ProductCard({ item, number, categories, duplicateNumber, canCombine, onChange, onSave, onCombine, onCombineDuplicate, onKeep, onDiscard, onRetry }: CardProps) {
  const { form, status, suggestion } = item;
  const locked = status === "saving" || status === "done";
  const field = "w-full rounded-xl border border-line bg-white px-3 py-2.5 text-[15px] text-ink outline-none focus:border-green disabled:opacity-60";
  const label = "flex flex-col gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted";
  const statusLabel = { thinking: item.waiting ? "Waiting for AI…" : "Writing…", ready: "Ready", saving: "Creating…", done: "Draft created" }[status];

  return (
    <article className={`flex flex-col gap-4 rounded-3xl border bg-white p-4 ${status === "done" ? "border-green/40" : "border-line"}`}>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-muted">#{number}</span>
        <span
          className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${
            status === "done" ? "bg-green text-cream" : status === "ready" ? "bg-[#E4EFE7] text-green" : "animate-pulse bg-sun/40 text-ink"
          }`}
        >
          {statusLabel}
        </span>
      </div>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1">
        {item.photos.map((photo, i) => (
          <Thumb key={i} blob={photo} />
        ))}
      </div>

      {duplicateNumber && status !== "done" ? (
        <Banner tone="amber">
          <span>Looks like the same photo as #{duplicateNumber}.</span>
          <span className="ml-auto flex shrink-0 gap-2">
            <button className="font-semibold underline" onClick={onCombineDuplicate}>
              Combine
            </button>
            <button className="font-semibold underline" onClick={onKeep}>
              Keep
            </button>
          </span>
        </Banner>
      ) : null}

      {suggestion?.flags.map((flag) => (FLAGS[flag] ? <Banner key={flag} tone={FLAGS[flag].tone}>{FLAGS[flag].label}</Banner> : null))}
      {suggestion?.confidence === "low" && status !== "done" ? <Banner tone="amber">The AI isn’t sure what this is. Check the title.</Banner> : null}
      {item.error ? (
        <Banner tone="red">
          <span>{item.error}</span>
          {!suggestion && status === "ready" ? (
            <button className="ml-auto shrink-0 font-semibold underline" onClick={onRetry}>
              Retry AI
            </button>
          ) : null}
        </Banner>
      ) : null}
      {suggestion?.note && status !== "done" ? <p className="text-[13px] text-muted">AI: {suggestion.note}</p> : null}

      {item.matches?.length && status !== "done" ? (
        <div className="flex flex-col gap-1.5 rounded-2xl bg-cream p-3 text-[13px]">
          <p className="font-semibold text-ink">Already in the store?</p>
          {item.matches.slice(0, 3).map((m) => (
            <a key={m.id} href={m.editUrl} target="_blank" rel="noreferrer" className="flex justify-between gap-3 text-ink-2 underline-offset-2 hover:underline">
              <span className="truncate">{m.name}</span>
              <span className="shrink-0">
                {m.price ? `£${m.price}` : "no price"}
                {m.status !== "publish" ? ` · ${m.status}` : ""}
              </span>
            </a>
          ))}
        </div>
      ) : null}

      <label className={label}>
        Title
        <input className={field} value={form.title} disabled={locked} placeholder={status === "thinking" ? "Writing…" : "Brand Product – Size"} onChange={(e) => onChange({ title: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          Price
          <span className="relative">
            <span className="absolute top-1/2 left-3 -translate-y-1/2 text-[15px] text-muted">£</span>
            <input
              className={`${field} pl-7`}
              inputMode="decimal"
              value={form.price}
              disabled={locked}
              placeholder="0.00"
              onChange={(e) => onChange({ price: e.target.value.replace(/[^\d.]/g, "") })}
            />
          </span>
        </label>
        <label className={label}>
          Weight (kg)
          <input className={field} inputMode="decimal" value={form.weightKg} disabled={locked} placeholder="0.5" onChange={(e) => onChange({ weightKg: e.target.value.replace(/[^\d.]/g, "") })} />
        </label>
      </div>
      <label className={label}>
        Category
        <select className={field} value={form.categoryId} disabled={locked} onChange={(e) => onChange({ categoryId: e.target.value })}>
          <option value="">Choose a category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Short description
        <textarea className={field} rows={2} value={form.shortDescription} disabled={locked} onChange={(e) => onChange({ shortDescription: e.target.value })} />
      </label>
      <label className={label}>
        Description
        <textarea className={field} rows={5} value={form.description} disabled={locked} onChange={(e) => onChange({ description: e.target.value })} />
      </label>

      {status === "done" && item.result ? (
        <a href={item.result.editUrl} target="_blank" rel="noreferrer" className="rounded-full bg-green py-3 text-center text-[15px] font-bold text-cream">
          Open the draft in WordPress ↗
        </a>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="flex-1 rounded-full bg-green py-3 text-[15px] font-bold text-cream disabled:opacity-40"
            disabled={status !== "ready" || !form.title.trim() || !(Number(form.price) > 0)}
            onClick={onSave}
          >
            {status === "saving" ? "Creating…" : Number(form.price) > 0 ? "Create draft" : "Add a price"}
          </button>
          {canCombine && status !== "saving" ? (
            <button className="rounded-full border border-line px-4 py-3 text-[14px] font-semibold text-ink" onClick={onCombine}>
              Add to previous
            </button>
          ) : null}
          {status !== "saving" ? (
            <button className="px-2 text-[14px] font-semibold text-muted" onClick={onDiscard}>
              Remove
            </button>
          ) : null}
        </div>
      )}
    </article>
  );
}
