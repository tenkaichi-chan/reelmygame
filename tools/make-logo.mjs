// Builds every Bagu logo file from one design: the "highlight spike" (5 waveform bars, the tallest in rec red).
// Run: node tools/make-logo.mjs   (writes into reelmygame-site/)
import sharp from "sharp";
import { writeFileSync } from "node:fs";

const OUT = "reelmygame-site/";
const BG = "#07080d", RED = "#ff3b4e", CYAN = "#29e6ff", FG = "#eef1f8", MUTED = "#939cb2";
// bars in a 512 box: x, height, colour (centred on y=256)
const BARS = [[32, 160, MUTED], [128, 260, FG], [224, 448, RED], [320, 300, CYAN], [416, 180, MUTED]];
const bars = (t = "") => `<g${t ? ` transform="${t}"` : ""}>${BARS.map(([x, h, c]) => `<rect x="${x}" y="${256 - h / 2}" width="64" height="${h}" rx="32" fill="${c}"/>`).join("")}</g>`;
const word = (x, y, size, anchor = "middle") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${size}" letter-spacing="${size * 0.04}" fill="${FG}">bagu<tspan fill="${RED}">.in</tspan></text>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;

// small sizes: bars only (text would be unreadable)
const mark = svg(512, 512, bars());
const tile = svg(512, 512, `<rect width="512" height="512" rx="112" fill="${BG}"/>${bars("translate(84 84) scale(.672)")}`);
// large sizes: bars + "bagu.in" in small letters underneath
const lockup = svg(512, 600, `${bars()}${word(256, 580, 78)}`);
const appIcon = (rounded) => svg(512, 512, `<rect width="512" height="512"${rounded ? ' rx="112"' : ""} fill="${BG}"/>${bars("translate(120 64) scale(.531)")}${word(256, 420, 62)}`);
const og = svg(1200, 630, `<rect width="1200" height="630" fill="${BG}"/>${bars("translate(110 165) scale(.586)")}
  <text x="470" y="270" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="92" fill="${FG}">Your channel,</text>
  <text x="470" y="370" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="92" fill="${RED}">read.</text>
  <text x="470" y="440" font-family="Segoe UI, Arial, sans-serif" font-size="34" fill="${MUTED}">Analytics for YouTube, Instagram and Twitch.</text>
  ${word(170, 520, 44)}`);

writeFileSync(OUT + "logo-mark.svg", mark);
writeFileSync(OUT + "favicon.svg", tile);
writeFileSync(OUT + "logo.svg", lockup);
const png = (s, size, file) => sharp(Buffer.from(s)).resize(size, size).png().toFile(OUT + file);
await png(tile, 48, "favicon-48.png");
await png(tile, 96, "favicon-96.png");
await png(appIcon(false), 180, "apple-touch-icon.png");
await png(appIcon(true), 192, "icon-192.png");
await png(appIcon(true), 512, "icon-512.png");
await sharp(Buffer.from(og)).png().toFile(OUT + "og.png");
await sharp(Buffer.from(lockup)).resize(512).png().toFile(OUT + "logo.png");

// favicon.ico holding 16, 32 and 48 px PNGs
const imgs = await Promise.all([16, 32, 48].map((s) => sharp(Buffer.from(tile)).resize(s, s).png().toBuffer()));
const head = Buffer.alloc(6 + 16 * imgs.length);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
let off = head.length;
imgs.forEach((b, i) => {
  const s = [16, 32, 48][i], e = 6 + 16 * i;
  head.writeUInt8(s, e); head.writeUInt8(s, e + 1); head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(b.length, e + 8); head.writeUInt32LE(off, e + 12); off += b.length;
});
writeFileSync(OUT + "favicon.ico", Buffer.concat([head, ...imgs]));
console.log("logo files written");
