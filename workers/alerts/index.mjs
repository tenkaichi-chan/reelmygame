// bagu-alerts: scheduled Worker.
//  - every 5 min: checks https://bagu.in/ and /try; emails when the site goes down (2 failed checks in a row) and when it's back.
//  - 02:30 UTC (08:00 IST): emails a summary of the last 24 hours from site_events, then deletes events older than 90 days.
import { notifyOwner } from "../../core/notify.mjs";

const PAGES = ["https://bagu.in/", "https://bagu.in/try"];

async function check() {
  const bad = [];
  for (const url of PAGES) {
    try {
      const r = await fetch(url, { cf: { cacheTtl: 0 }, headers: { "user-agent": "bagu-alerts uptime" }, signal: AbortSignal.timeout(15000) });
      if (r.status !== 200) bad.push(`${url} answered ${r.status}`);
    } catch (e) { bad.push(`${url} didn't answer (${(e && e.message) || e})`); }
  }
  return bad;
}

async function uptime(env) {
  const bad = await check();
  const prev = await env.DB.prepare("SELECT value, at FROM alert_state WHERE key = 'uptime'").first();
  const [state, fails] = (prev ? prev.value : "up:0").split(":");
  let next;
  if (bad.length) {
    const n = Number(fails || 0) + 1;
    next = (state === "down" ? "down" : n >= 2 ? "down" : "up") + ":" + n;
    if (state !== "down" && n >= 2) {
      await notifyOwner(env, { subject: "SITE DOWN: bagu.in isn't loading",
        text: `bagu.in failed two checks in a row (5 minutes apart).\n\n${bad.join("\n")}\n\nYou'll get another email when it's back up.\nCloudflare status: https://www.cloudflarestatus.com/` });
    }
  } else {
    next = "up:0";
    if (state === "down") {
      await notifyOwner(env, { subject: "Back up: bagu.in is loading again",
        text: `bagu.in is answering normally again.\nIt was first reported down at ${prev.at} UTC.` });
    }
  }
  if (!prev || next !== prev.value) {
    await env.DB.prepare("INSERT INTO alert_state (key, value, at) VALUES ('uptime', ?1, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = ?1, at = CASE WHEN alert_state.value LIKE 'down%' AND ?1 LIKE 'down%' THEN alert_state.at ELSE datetime('now') END")
      .bind(next).run();
  }
}

const top = (rows, label, n = 8) => rows.length ? rows.slice(0, n).map((r) => `  ${String(r.c).padStart(5)}  ${r.k || label}`).join("\n") : "  (none)";

async function digest(env) {
  const q = (sql) => env.DB.prepare(sql).all().then((r) => r.results);
  const since = "datetime('now', '-1 day')";
  const counts = Object.fromEntries((await q(`SELECT kind, COUNT(*) c FROM site_events WHERE at > ${since} GROUP BY kind`)).map((r) => [r.kind, r.c]));
  const pages = await q(`SELECT path k, COUNT(*) c FROM site_events WHERE kind='view' AND at > ${since} GROUP BY path ORDER BY c DESC`);
  const refs = await q(`SELECT ref k, COUNT(*) c FROM site_events WHERE kind='view' AND ref <> '' AND at > ${since} GROUP BY ref ORDER BY c DESC`);
  const countries = await q(`SELECT country k, COUNT(*) c FROM site_events WHERE kind='view' AND at > ${since} GROUP BY country ORDER BY c DESC`);
  const signups = await q(`SELECT detail k, at FROM site_events WHERE kind='signup' AND at > ${since} ORDER BY at`);
  const errors = await q(`SELECT detail k, path, COUNT(*) c FROM site_events WHERE kind='error' AND at > ${since} GROUP BY detail, path ORDER BY c DESC`);
  const users = await env.DB.prepare("SELECT COUNT(*) c FROM users").first().catch(() => ({ c: "?" }));
  const up = await env.DB.prepare("SELECT value FROM alert_state WHERE key='uptime'").first();
  const v = (k) => counts[k] || 0;
  const text = [
    `Bagu daily summary (last 24 hours, to ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC)`,
    "",
    `Page views:        ${v("view")}`,
    `New sign-ups:      ${v("signup")}   (total accounts: ${users ? users.c : "?"})`,
    `Free clips made:   ${v("clip_free")}`,
    `Pro clips made:    ${v("clip_pro")}`,
    `Top-ups redeemed:  ${v("topup")}`,
    `Errors:            ${v("error")}`,
    `Site status now:   ${up && up.value.startsWith("down") ? "DOWN" : "up"}`,
    "",
    "Top pages:", top(pages, "/"),
    "", "Where visitors came from:", top(refs, "?"),
    "", "Countries:", top(countries, "unknown"),
    "", "New sign-ups:", signups.length ? signups.map((s) => `  ${s.at}  ${s.k}`).join("\n") : "  (none)",
    "", "Errors:", errors.length ? errors.slice(0, 10).map((e) => `  ${e.c}x  ${e.path}: ${String(e.k).split("\n")[0]}`).join("\n") : "  (none)",
    "",
    "Sales and payouts are emailed by Gumroad separately. Full visitor stats: Cloudflare dashboard > Web analytics.",
  ].join("\n");
  await notifyOwner(env, { subject: `Daily summary: ${v("view")} views, ${v("signup")} sign-ups, ${v("clip_free") + v("clip_pro")} clips, ${v("error")} errors`, text });
  await env.DB.prepare("DELETE FROM site_events WHERE at < datetime('now', '-90 days')").run();
}

export default {
  async scheduled(event, env, ctx) {
    if (event.cron === "30 2 * * *") ctx.waitUntil(digest(env));
    else ctx.waitUntil(uptime(env));
  },
  // Manual test hook is off by default; deploy has no public route (workers_dev = false).
};
