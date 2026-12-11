// Writes the Bagu "highlight spike" mark over the Android app's PNGs and the Play Store art.
// Run from D:/Hypecut: node tools/make-android-icons.mjs
import sharp from "sharp";
import { readdirSync, existsSync } from "node:fs";
const A = "D:/VidoraApp/android/", RES = A + "app/src/main/res/", BG = "#07080d", FG = "#eef1f8", RED = "#ff3b4e";
const BARS = [[32, 160, "#939cb2"], [128, 260, FG], [224, 448, RED], [320, 300, "#29e6ff"], [416, 180, "#939cb2"]];
const bars = (t, fill) => `<g transform="${t}">${BARS.map(([x, h, c]) => `<rect x="${x}" y="${256 - h / 2}" width="64" height="${h}" rx="32" fill="${fill || c}"/>`).join("")}</g>`;
const word = (y, size) => `<text x="256" y="${y}" text-anchor="middle" font-family="Segoe UI, Arial" font-weight="700" font-size="${size}" fill="${FG}">bagu<tspan fill="${RED}">.in</tspan></text>`;
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="1024" height="1024">${body}</svg>`);
const bg = `<rect width="512" height="512" fill="${BG}"/>`;
const full = svg(bg + bars("translate(120 64) scale(.531)") + word(420, 62));       // bars + bagu.in
const small = svg(bg + bars("translate(97 97) scale(.62)"));                        // bars only
const splash = svg(bars("translate(120 64) scale(.531)") + word(420, 62));          // transparent
const notify = svg(bars("translate(26 26) scale(.9)", "#ffffff"));                  // white silhouette
const put = async (art, file) => {
  const { width, height } = await sharp(file).metadata();
  const out = await sharp(art).resize(width, height).png().toBuffer();
  await sharp(out).toFile(file);
};
let n = 0;
for (const d of readdirSync(RES)) for (const f of existsSync(RES + d) ? readdirSync(RES + d) : []) {
  const art = !f.endsWith(".png") ? null : f === "splash.png" ? splash : f.startsWith("shortcut_") ? small : f === "ic_notification_icon.png" ? notify : /^ic_(launcher|maskable)\.png$/.test(f) ? full : null;
  if (art) { await put(art, `${RES}${d}/${f}`); n++; }
}
for (const f of [A + "store_icon.png", "D:/VidoraApp/play-store/icon-512.png"]) { await put(full, f); n++; }
console.log("replaced", n);
