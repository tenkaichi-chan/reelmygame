// Free design review with the local AI (Ollama, qwen3.5:9b with vision). No cloud credits.
// Usage: node design-review.mjs [baseUrl]   e.g. node design-review.mjs http://localhost:8788
// Screenshots key pages with headless Chrome, asks the local model to critique each, writes DESIGN-REVIEW.md.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const base = (process.argv[2] || "https://bagu.in").replace(/\/$/, "");
const MODEL = process.env.MODEL || "qwen3.5:9b";
const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"].find(existsSync);
if (!chrome) throw new Error("Chrome not found");
const pages = [["home", "/", 1440, 3200], ["home-phone", "/", 390, 2400], ["try", "/try", 1440, 1600], ["guides", "/guides/", 1440, 1800], ["studio", "/studio", 1440, 2400]];
mkdirSync("review-shots", { recursive: true });

const ASK = `You are a senior web designer reviewing a screenshot of a landing page for gamers and streamers.
List the 5 most important visual problems (colour, contrast, spacing, alignment, typography, hierarchy, anything broken or overlapping),
most serious first, each in one short line with a concrete fix. Then give a score out of 10. Be blunt. No intro.`;

let out = `# Local AI design review of ${base}\n\nModel: ${MODEL}. Screenshots in review-shots/.\n`;
for (const [name, path, w, h] of pages) {
  const file = `review-shots/${name}.png`;
  execFileSync(chrome, ["--headless=new", "--hide-scrollbars", "--disable-gpu", `--window-size=${w},${h}`, "--virtual-time-budget=6000", `--screenshot=${process.cwd()}/${file}`, base + path], { stdio: "ignore" });
  const r = await fetch("http://localhost:11434/api/generate", {
    method: "POST",
    body: JSON.stringify({ model: MODEL, prompt: ASK, images: [readFileSync(file).toString("base64")], stream: false, think: false, options: { temperature: 0.3 } }),
  });
  if (!r.ok) throw new Error(`Ollama ${r.status}: is it running?`);
  const text = (await r.json()).response.trim();
  out += `\n## ${name} (${path}, ${w}px)\n\n${text}\n`;
  console.log(`reviewed ${name}`);
}
writeFileSync("DESIGN-REVIEW.md", out);
console.log("Wrote DESIGN-REVIEW.md");
