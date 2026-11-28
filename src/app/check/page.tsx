import Link from "next/link";
import { checkConnection } from "@/lib/check";

export const dynamic = "force-dynamic";

/** Connection check: why the store accepts or refuses the app, with what to do about it. */
export default async function CheckPage() {
  const results = await checkConnection();
  const allGood = results.every((r) => r.ok);
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 px-5 py-8">
      <Link href="/" className="text-[14px] font-semibold text-green">
        ← Back
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-[26px] font-bold text-ink">Connection check</h1>
        <p className="text-[15px] text-ink-2">{allGood ? "Everything works. The app can add products." : "Something stops the app reaching the store. The first red step is the one to fix."}</p>
      </div>
      <ol className="flex flex-col gap-3">
        {results.map((r) => (
          <li key={r.title} className={`flex flex-col gap-2 rounded-2xl border bg-white p-4 ${r.ok ? "border-line" : "border-[#E9B4A9]"}`}>
            <p className="flex items-center gap-2 text-[15px] font-bold text-ink">
              <span className={`grid size-6 place-items-center rounded-full text-[13px] text-white ${r.ok ? "bg-green" : "bg-[#B42318]"}`}>{r.ok ? "✓" : "!"}</span>
              {r.title}
            </p>
            <p className="text-[14px] leading-snug text-ink-2">{r.detail}</p>
            {r.fix ? <pre className="rounded-xl bg-cream p-3 font-sans text-[13px] leading-relaxed whitespace-pre-wrap text-ink">{r.fix}</pre> : null}
          </li>
        ))}
      </ol>
      <p className="text-[13px] text-muted">After changing anything, reload this page to check again.</p>
    </main>
  );
}
