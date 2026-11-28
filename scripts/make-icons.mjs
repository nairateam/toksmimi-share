// Builds the app icons from one SVG: node scripts/make-icons.mjs
import sharp from "sharp";
import { writeFileSync } from "node:fs";

const mark = (size, inset) => {
  const s = size, i = inset;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" fill="#1F5B3A"/>
  <circle cx="${s * 0.72}" cy="${s * 0.3}" r="${s * (0.2 - i / 3)}" fill="#F5C242"/>
  <text x="${s * 0.42}" y="${s * (0.74 - i / 2)}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="${s * (0.66 - i)}" fill="#FBF8F2">t</text>
</svg>`;
};

const out = "public/icons/";
await sharp(Buffer.from(mark(512, 0))).png().toFile(out + "icon-512.png");
await sharp(Buffer.from(mark(512, 0))).resize(192, 192).png().toFile(out + "icon-192.png");
await sharp(Buffer.from(mark(512, 0.12))).png().toFile(out + "maskable-512.png");
await sharp(Buffer.from(mark(512, 0))).resize(180, 180).png().toFile("src/app/apple-icon.png");
writeFileSync("src/app/icon.svg", mark(64, 0).replace(/<rect /, '<rect rx="14" '));
console.log("icons written");
