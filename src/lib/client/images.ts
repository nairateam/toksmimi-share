/*
 * Photo preparation, done on the phone so nothing large is uploaded:
 * - listing image: upright, centred on white, 1200 × 1200, WebP (JPEG where WebP isn't supported)
 * - AI copy: the same frame at 768 px as JPEG, small enough to send quickly
 * - fingerprint: a 64-bit difference hash, to spot the same photo sent twice
 */
const SIZE = 1200;
const AI_SIZE = 768;
const MARGIN = 0.06;

function frame(bitmap: ImageBitmap, size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, size, size);
  const room = size * (1 - MARGIN * 2);
  const scale = Math.min(room / bitmap.width, room / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn’t process this photo."))), type, quality));

async function toBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fingerprint(bitmap: ImageBitmap) {
  const canvas = document.createElement("canvas");
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, 9, 8);
  const { data } = ctx.getImageData(0, 0, 9, 8);
  const grey = (x: number, y: number) => {
    const i = (y * 9 + x) * 4;
    return data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
  };
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += grey(x, y) > grey(x + 1, y) ? "1" : "0";
  return bits;
}

/** Number of differing bits; under ~10 of 64 means it's very likely the same photo. */
export const distance = (a: string, b: string) => [...a].reduce((n, bit, i) => n + (bit === b[i] ? 0 : 1), 0);

export type Prepared = { photo: Blob; aiImage: string; hash: string };

export async function prepare(file: Blob): Promise<Prepared> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    let photo = await toBlob(frame(bitmap, SIZE), "image/webp", 0.82);
    if (photo.type !== "image/webp") photo = await toBlob(frame(bitmap, SIZE), "image/jpeg", 0.86);
    const aiImage = await toBase64(await toBlob(frame(bitmap, AI_SIZE), "image/jpeg", 0.85));
    return { photo, aiImage, hash: fingerprint(bitmap) };
  } finally {
    bitmap.close();
  }
}

/** Pulls a price like "£4.99", "4.99" or "£17" out of a message. */
export function priceIn(message: string) {
  const match = message.match(/£\s?(\d{1,4}(?:\.\d{1,2})?)|\b(\d{1,4}\.\d{2})\b/);
  const value = match?.[1] ?? match?.[2];
  return value ? Number(value).toFixed(2) : "";
}
