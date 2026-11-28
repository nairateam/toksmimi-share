import "server-only";

/*
 * Drafts a product listing from a photo with Google Gemini (free tier works:
 * https://aistudio.google.com/apikey). The reply is constrained to a JSON schema.
 */

export type Suggestion = {
  title: string;
  shortDescription: string;
  description: string;
  category: string;
  weightKg: number | null;
  priceSeen: number | null;
  confidence: "high" | "medium" | "low";
  flags: string[];
  note: string;
};

export class AiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const RULES = `You write product listings for Toksmimi Foods, an African and Caribbean grocery store in Rochdale, UK.
You are given one product photo, sometimes a message the shop owner sent with it, and the store's category list.

Title
- Follow the store's style: "Brand Product – Size", with an en dash before the size. Examples: "Peak Evaporated Milk – 410g", "Ola-Ola Poundo Iyan – 1.8kg", "Indomie Chicken Flavour – Pack of 5", "Braiding Hair Extensions – B36".
- Use the exact brand and product name printed on the pack. Size and pack count only if visible or in the message.

Descriptions
- shortDescription: one sentence (max 25 words) saying what it is and what it's for.
- description: 2 short paragraphs, warm and practical, UK English. Common ways the product is used in African or Caribbean cooking are fine.
- Only state facts you can read on the pack or in the message. Never invent ingredients, allergens, nutrition, health benefits, country of origin, halal status or storage instructions. If something matters but isn't legible, leave it out.

Other fields
- category: exactly one name from the category list, the most specific that fits.
- weightKg: estimated shipping weight in kg (net weight plus packaging), e.g. 410g tin -> 0.48. null if you can't tell.
- priceSeen: a price in pounds if one is clearly shown in the photo or the message, else null. Never guess.
- confidence: how sure you are of the product's identity.
- flags: any that apply, from: "skin_lightening" (whitening, lightening, bleaching or fade products; these may be illegal in the UK), "alcohol" (age-restricted), "multiple_products" (several different products in one photo), "unclear_photo" (blurry, dark or label unreadable), "handwritten_label".
- note: one short sentence for the shop owner about anything to check, or "".`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    shortDescription: { type: "STRING" },
    description: { type: "STRING" },
    category: { type: "STRING" },
    weightKg: { type: "NUMBER", nullable: true },
    priceSeen: { type: "NUMBER", nullable: true },
    confidence: { type: "STRING", enum: ["high", "medium", "low"] },
    flags: { type: "ARRAY", items: { type: "STRING" } },
    note: { type: "STRING" },
  },
  required: ["title", "shortDescription", "description", "category", "weightKg", "priceSeen", "confidence", "flags", "note"],
};

export async function suggestListing(input: { image: string; mimeType: string; message: string; categories: string[] }): Promise<Suggestion> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiError("The AI isn’t connected yet: set GEMINI_API_KEY.", 500);
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  // GEMINI_API_BASE is optional, for routing through a proxy (or a local mock in tests).
  const base = process.env.GEMINI_API_BASE?.replace(/\/+$/, "") || "https://generativelanguage.googleapis.com";
  const response = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: RULES }] },
      contents: [
        {
          role: "user",
          parts: [
            { inline_data: { mime_type: input.mimeType, data: input.image } },
            { text: `Categories: ${input.categories.join(" | ")}\nMessage from the shop owner: ${input.message.trim() || "(none)"}` },
          ],
        },
      ],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.4 },
    }),
  });

  if (response.status === 429) throw new AiError("The free AI limit was reached for now; it will try again shortly.", 429);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new AiError(`AI error: ${body?.error?.message ?? response.statusText}`, response.status);

  const text: string | undefined = body?.candidates?.[0]?.content?.parts?.find((p: { text?: string }) => p.text)?.text;
  if (!text) throw new AiError("The AI didn’t return a listing for this photo.", 502);
  return JSON.parse(text) as Suggestion;
}
