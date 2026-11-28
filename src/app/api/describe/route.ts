import { NextResponse } from "next/server";
import { AiError, suggestListing } from "@/lib/ai";
import { StoreError, categories } from "@/lib/woo";

/** Drafts a listing for one photo: { image (base64 JPEG), message } → suggestion + matching category id. */
export async function POST(request: Request) {
  const { image, message } = (await request.json()) as { image?: string; message?: string };
  if (!image) return NextResponse.json({ error: "No photo was sent." }, { status: 400 });
  try {
    const list = await categories();
    const suggestion = await suggestListing({ image, mimeType: "image/jpeg", message: message ?? "", categories: list.map((c) => c.name) });
    const category = list.find((c) => c.name.toLowerCase() === suggestion.category.toLowerCase()) ?? null;
    return NextResponse.json({ suggestion, categoryId: category?.id ?? null });
  } catch (error) {
    if (error instanceof AiError || error instanceof StoreError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
