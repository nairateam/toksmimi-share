import { NextResponse } from "next/server";
import { StoreError, findProducts } from "@/lib/woo";

/** Store products whose name matches ?q=, so a product isn't added twice. */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim();
  if (!query) return NextResponse.json({ matches: [] });
  try {
    return NextResponse.json({ matches: await findProducts(query) });
  } catch (error) {
    if (error instanceof StoreError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
