export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const wrong = (await searchParams).wrong;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-[26px] font-bold text-green">Toksmimi Products</h1>
        <p className="text-[15px] text-ink-2">Enter the passcode to add products to the shop.</p>
      </div>
      <form action="/api/login" method="post" className="flex flex-col gap-3">
        <input
          name="passcode"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          aria-label="Passcode"
          placeholder="Passcode"
          className="rounded-xl border border-line bg-white px-4 py-3 text-[16px] outline-none focus:border-green"
        />
        {wrong ? <p className="text-[14px] text-[#8A2414]">That passcode isn’t right.</p> : null}
        <button className="rounded-full bg-green py-3 text-[15px] font-bold text-cream">Unlock</button>
      </form>
    </main>
  );
}
