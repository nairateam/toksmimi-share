import { NextResponse } from "next/server";
import { StoreError, createDraft, uploadImage } from "@/lib/woo";

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60) || "product";

/** Uploads the optimised photos and creates a draft product. Multipart: fields + photos[]. */
export async function POST(request: Request) {
  const form = await request.formData();
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const title = field("title");
  const price = field("price");
  const photos = form.getAll("photos").filter((p): p is File => p instanceof File && p.size > 0);

  if (!title) return NextResponse.json({ error: "Add a title first." }, { status: 400 });
  if (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0) return NextResponse.json({ error: "Add a price, e.g. 4.99." }, { status: 400 });
  if (!photos.length) return NextResponse.json({ error: "This product has no photo." }, { status: 400 });

  try {
    const imageIds: number[] = [];
    for (const [i, photo] of photos.entries()) {
      const extension = photo.type === "image/webp" ? "webp" : "jpg";
      imageIds.push(await uploadImage(photo, `${slug(title)}${i ? `-${i + 1}` : ""}.${extension}`, title));
    }
    const product = await createDraft({
      title,
      price,
      shortDescription: field("shortDescription"),
      description: field("description"),
      categoryId: Number(field("categoryId")) || null,
      weightKg: field("weightKg"),
      imageIds,
    });
    return NextResponse.json(product);
  } catch (error) {
    if (error instanceof StoreError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
