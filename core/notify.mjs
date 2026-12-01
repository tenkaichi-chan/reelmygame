// Owner alerts: logs site activity to D1 (site_events) and emails the owner through the Gmail sender.
// Instant emails: new sign-ups, site errors (at most one per ERROR_GAP_MIN), site down/up (workers/alerts).
// Everything else goes into the daily digest sent by workers/alerts.
import { sendMail, mailConfigured } from "./mailer.mjs";

export const ownerEmail = (env) => env.ALERT_EMAIL || ""; // set as a Cloudflare secret, never in code (repo is public)
const ERROR_GAP_MIN = 30;
const cut = (s, n) => (s == null ? null : String(s).slice(0, n));

export async function logEvent(env, ev, req) {
  if (!env.DB) return;
  const country = req && req.cf && req.cf.country ? req.cf.country : null;
  try {
    await env.DB.prepare("INSERT INTO site_events (kind, path, ref, country, detail) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(cut(ev.kind, 20), cut(ev.path, 200), cut(ev.ref, 100), country, cut(ev.detail, 500)).run();
  } catch (e) { console.error("logEvent", e && e.message); }
}

// Send an email to the owner now. `throttleKey` + `gapMin`: skip if one with the same key went out recently.
export async function notifyOwner(env, { subject, text, throttleKey, gapMin = 0 }) {
  if (!mailConfigured(env) || !ownerEmail(env)) return false;
  try {
    if (throttleKey && env.DB && gapMin) {
      const claimed = await env.DB.prepare(
        `INSERT INTO alert_state (key, value, at) VALUES (?1, '', datetime('now'))
         ON CONFLICT(key) DO UPDATE SET at = datetime('now') WHERE alert_state.at < datetime('now', ?2)
         RETURNING key`).bind("mail:" + throttleKey, `-${gapMin} minutes`).first();
      if (!claimed) return false;
    }
    const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    await sendMail(env, { to: ownerEmail(env), subject: "[Bagu] " + subject, text,
      html: `<pre style="font:14px/1.5 system-ui,sans-serif;white-space:pre-wrap">${esc(text)}</pre>` });
    return true;
  } catch (e) { console.error("notifyOwner", e && e.message); return false; }
}

export async function onSignup(env, req, email, how) {
  await logEvent(env, { kind: "signup", detail: `${email} (${how})` }, req);
  const country = req && req.cf && req.cf.country ? req.cf.country : "unknown";
  await notifyOwner(env, { subject: `New sign-up: ${email}`,
    text: `Someone just made an account on bagu.in.\n\nEmail: ${email}\nHow: ${how}\nCountry: ${country}\nTime (UTC): ${new Date().toISOString().replace("T", " ").slice(0, 16)}` });
}

export async function onError(env, req, where, message) {
  await logEvent(env, { kind: "error", path: where, detail: message }, req);
  await notifyOwner(env, { subject: `Error on the site (${cut(where, 60)})`, throttleKey: "error", gapMin: ERROR_GAP_MIN,
    text: `A visitor hit an error.\n\nWhere: ${where}\nError: ${message}\n\nMore errors in the next ${ERROR_GAP_MIN} minutes won't email you; they're all listed in tomorrow's daily summary.` });
}
