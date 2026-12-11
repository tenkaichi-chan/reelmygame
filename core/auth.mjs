// Optional Bagu accounts: sign up, log in, log out, "who am I", link a Pro key, count free clips.
// POST /api/auth { action: "signup", email, password } -> { ok, user }   (also sets the session cookie)
// POST /api/auth { action: "login",  email, password } -> { ok, user }
// POST /api/auth { action: "logout" }                  -> { ok }
// POST /api/auth { action: "me" }                      -> { ok, user | null }
// POST /api/auth { action: "link_key", key }           -> { ok, user }    save a validated Pro key on the account
// POST /api/auth { action: "unlink_key" }              -> { ok, user }
// POST /api/auth { action: "claim_free" }               -> { ok, user } | { ok:false, limit|needVerify }  reserve 1 free clip (server-enforced)
// POST /api/auth { action: "verify_send" }              -> { ok }          (re)send the email-confirmation link
// POST /api/auth { action: "verify_confirm", token }    -> { ok, user }    confirm the email from the link
// POST /api/auth { action: "claim_trial" }              -> { ok } | { ok:false, limit }  1 clip a month per network, no account
// The 5 monthly free clips need an account with a confirmed email (Google sign-in counts as confirmed).
// Needs a D1 database bound as DB with migrations/0002_accounts.sql applied.

import { sendMail, mailConfigured } from "./mailer.mjs";
import { logEvent, onSignup } from "./notify.mjs";

const COOKIE = "hc_session";
const SESSION_DAYS = 30;
const ITER = 100000;             // PBKDF2 iterations (Cloudflare Workers' maximum)
export const FREE_MONTHLY = 5;   // free clips per account per month (also shown in try.html)
const MAX_FAILS = 8, FAIL_WINDOW_MIN = 15;

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const fromHex = (h) => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const month = () => new Date().toISOString().slice(0, 7);

async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromHex(saltHex), iterations: ITER }, key, 256);
  return hex(bits);
}
function sameHex(a, b) { // constant-time compare
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function json(body, status = 200, cookie) {
  const h = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
  for (const c of [].concat(cookie || [])) h.append("Set-Cookie", c);
  return new Response(JSON.stringify(body), { status, headers: h });
}

// ---- One login for bagu.in: someone logged in to Bagu Studio (Supabase, same bagu.in cookie jar) is logged in here too ----
// Env: SUPABASE_URL, SUPABASE_ANON_KEY (both public).
const sbCookie = (env) => `sb-${new URL(env.SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
export function studioToken(req, env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;
  const jar = {};
  for (const c of (req.headers.get("Cookie") || "").split(/;\s*/)) { const i = c.indexOf("="); if (i > 0) jar[c.slice(0, i)] = c.slice(i + 1); }
  const name = sbCookie(env);
  let raw = jar[name] ?? (jar[name + ".0"] !== undefined ? [0, 1, 2, 3, 4, 5, 6, 7].map((i) => jar[`${name}.${i}`] ?? "").join("") : null);
  if (!raw) return null;
  try {
    raw = decodeURIComponent(raw);
    const text = raw.startsWith("base64-") ? new TextDecoder().decode(b64url(raw.slice(7))) : raw;
    return JSON.parse(text).access_token || null;
  } catch { return null; }
}
const sbFetch = (env, path, token, init = {}) =>
  fetch(env.SUPABASE_URL + path, { ...init, headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + token } });
async function studioUser(req, env) {
  const token = studioToken(req, env);
  if (!token) return null;
  const r = await sbFetch(env, "/auth/v1/user", token); // Supabase checks the token; the cookie alone is never trusted
  if (!r.ok) return null;
  const u = await r.json();
  const providers = u?.app_metadata?.providers || [u?.app_metadata?.provider];
  return u?.email ? { email: String(u.email).toLowerCase(), google: providers.includes("google"), token } : null;
}
// A licence key activated in Studio (Billing) unlocks Clips too. RLS limits the read to the user's own workspaces.
async function studioKey(env, token) {
  const r = await sbFetch(env, "/rest/v1/subscriptions?select=gumroad_license&gumroad_license=not.is.null&limit=1", token).catch(() => null);
  const rows = r && r.ok ? await r.json() : [];
  return rows[0]?.gumroad_license || null;
}
// Logging out of Clips logs out of Studio too: clear Supabase's cookie (and its chunks).
const studioLogoutCookies = (env, req) => {
  if (!env.SUPABASE_URL) return [];
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  const name = sbCookie(env);
  return [name, ...[0, 1, 2, 3, 4].map((i) => `${name}.${i}`)].map((n) => `${n}=; Path=/; SameSite=Lax; Max-Age=0${secure}`);
};
const sessionCookie = (token, req) => {
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return token
    ? `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`
    : `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
};
const readCookie = (req) => {
  const m = (req.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([a-f0-9]{64})"));
  return m ? m[1] : null;
};

const publicUser = (u) => u && ({
  email: u.email,
  proKey: u.pro_key || null,
  freeUsed: u.free_period === month() ? u.free_used : 0,
  freeLimit: FREE_MONTHLY,
  verified: !!(u.email_verified || u.google_sub),
  created: u.created_at,
});

async function startSession(db, userId) {
  const token = randHex(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400e3).toISOString();
  await db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)").bind(await sha256(token), userId, expires).run();
  return token;
}
export async function currentUser(db, req) {
  const token = readCookie(req);
  if (!token) return null;
  return db.prepare(
    "SELECT u.* FROM sessions s JOIN users u ON u.user_id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2"
  ).bind(await sha256(token), new Date().toISOString()).first();
}

// ---- Google sign-in: verify the ID token (a JWT signed by Google) ourselves with WebCrypto ----
const GOOGLE_ISS = new Set(["accounts.google.com", "https://accounts.google.com"]);
let jwksCache = { keys: null, until: 0 };
const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function googleKeys() {
  if (jwksCache.keys && Date.now() < jwksCache.until) return jwksCache.keys;
  const r = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!r.ok) throw new Error("google certs " + r.status);
  const maxAge = Number((r.headers.get("Cache-Control") || "").match(/max-age=(\d+)/)?.[1] || 3600);
  jwksCache = { keys: (await r.json()).keys, until: Date.now() + Math.min(maxAge, 6 * 3600) * 1000 };
  return jwksCache.keys;
}
export async function verifyGoogleIdToken(token, clientId) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const header = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
  if (header.alg !== "RS256") return null;
  const jwk = (await googleKeys()).find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(parts[2]), enc.encode(parts[0] + "." + parts[1]));
  if (!ok) return null;
  const p = JSON.parse(new TextDecoder().decode(b64url(parts[1])));
  const now = Math.floor(Date.now() / 1000);
  if (!GOOGLE_ISS.has(p.iss) || p.aud !== clientId || !(p.exp > now - 60) || !p.sub) return null;
  if (!p.email || p.email_verified !== true) return null; // only trust emails Google has verified
  return { sub: String(p.sub), email: String(p.email).toLowerCase() };
}

// one inbox = one free account: drop +tags, and dots for Gmail
export function canonEmail(e) {
  let [local, domain] = String(e).toLowerCase().split("@");
  if (!domain) return String(e).toLowerCase();
  local = local.split("+")[0];
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return local + "@" + domain;
}

async function sendVerifyMail(db, env, req, u) {
  if (!mailConfigured(env)) return false;
  const hourAgo = new Date(Date.now() - 3600e3).toISOString().replace("T", " ").slice(0, 19);
  const recent = await db.prepare("SELECT COUNT(*) AS n FROM email_verifications WHERE user_id = ?1 AND created_at > ?2").bind(u.user_id, hourAgo).first();
  if (recent && recent.n >= 3) return true; // at most 3 emails an hour per account
  const token = randHex(32);
  await db.prepare("INSERT INTO email_verifications (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)")
    .bind(await sha256(token), u.user_id, new Date(Date.now() + 24 * 3600e3).toISOString()).run();
  const link = new URL("/login?verify=" + token, req.url).toString();
  await sendMail(env, {
    to: u.email,
    subject: "Confirm your email for Bagu",
    text: `Hi,\n\nConfirm your email to start making your ${FREE_MONTHLY} free clips a month on Bagu:\n${link}\n\nThe link works for 24 hours. If you didn't sign up, you can ignore this email.\n\nBagu`,
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#1a1530"><h2 style="margin:0 0 12px">Confirm your email</h2><p>Confirm your email to start making your ${FREE_MONTHLY} free clips a month on Bagu.</p><p><a href="${link}" style="display:inline-block;background:#ffd23f;color:#1a1030;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Confirm my email</a></p><p style="color:#666;font-size:13px">The link works for 24 hours. If you didn't sign up, you can ignore this email.</p></div>`,
  });
  return true;
}

const validEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);

export async function handleAuth(req, env, waitUntil = (p) => p) {
  if (req.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const db = env.DB;
  if (!db) return json({ ok: false, error: "Accounts aren't set up yet." }, 503);
  // Only accept requests from our own pages (blocks cross-site form posts).
  const origin = req.headers.get("Origin");
  if (origin && origin !== new URL(req.url).origin) return json({ ok: false, error: "Bad origin." }, 403);
  let body;
  try { body = await req.json(); } catch { return json({ ok: false, error: "Bad request." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false, error: "Bad request." }, 400);
  const action = String(body.action || "");

  try {
    // public settings for the log-in page (the Google client id is public by design)
    if (action === "config") return json({ ok: true, googleClientId: env.GOOGLE_CLIENT_ID || null });

    if (action === "google") {
      if (!env.GOOGLE_CLIENT_ID) return json({ ok: false, error: "Google sign-in isn't switched on yet." }, 503);
      const g = await verifyGoogleIdToken(body.credential, env.GOOGLE_CLIENT_ID).catch(() => null); // malformed token -> null
      if (!g) return json({ ok: false, error: "Google sign-in didn't work. Try again." }, 401);
      let u = await db.prepare("SELECT * FROM users WHERE google_sub = ?").bind(g.sub).first()
           || await db.prepare("SELECT * FROM users WHERE email = ?").bind(g.email).first();
      if (u && !u.google_sub) { // same verified email as an existing account: link Google to it
        await db.prepare("UPDATE users SET google_sub = ?1, email_verified = 1 WHERE user_id = ?2").bind(g.sub, u.user_id).run();
        u = { ...u, google_sub: g.sub, email_verified: 1 }; // so the reply shows the account as confirmed
      }
      if (!u) {
        const userId = "usr_" + randHex(12);
        await db.prepare("INSERT INTO users (user_id, email, pass_hash, pass_salt, google_sub, email_verified, email_canon) VALUES (?1, ?2, '', '', ?3, 1, ?4)")
          .bind(userId, g.email, g.sub, canonEmail(g.email)).run();
        u = await db.prepare("SELECT * FROM users WHERE user_id = ?").bind(userId).first();
        waitUntil(onSignup(env, req, g.email, "Google sign-in")); // owner email must not slow sign-up
      }
      const token = await startSession(db, u.user_id);
      return json({ ok: true, user: publicUser(u) }, 200, sessionCookie(token, req));
    }

    if (action === "signup" || action === "login") {
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (!validEmail(email)) return json({ ok: false, error: "Enter a valid email address." }, 400);
      if (password.length > 200) return json({ ok: false, error: "That password is too long." }, 400);

      if (action === "signup") {
        if (password.length < 8) return json({ ok: false, error: "Use at least 8 characters for your password." }, 400);
        const exists = await db.prepare("SELECT 1 FROM users WHERE email = ?").bind(email).first();
        if (exists) return json({ ok: false, error: "There's already an account with that email. Log in instead." }, 409);
        const canon = canonEmail(email);
        const twin = await db.prepare("SELECT 1 FROM users WHERE email_canon = ?1 OR email = ?1").bind(canon).first();
        if (twin) return json({ ok: false, error: "There's already an account for this inbox. Log in instead." }, 409);
        const salt = randHex(16);
        const userId = "usr_" + randHex(12);
        await db.prepare("INSERT INTO users (user_id, email, pass_hash, pass_salt, email_canon) VALUES (?1, ?2, ?3, ?4, ?5)")
          .bind(userId, email, await hashPassword(password, salt), salt, canon).run();
        const token = await startSession(db, userId);
        const u = await db.prepare("SELECT * FROM users WHERE user_id = ?").bind(userId).first();
        let mailed = false;
        try { mailed = await sendVerifyMail(db, env, req, u); } catch (e) { console.error("verify mail failed", e && e.message); }
        waitUntil(onSignup(env, req, email, "email + password"));
        return json({ ok: true, user: publicUser(u), verifySent: mailed }, 200, sessionCookie(token, req));
      }

      // login, with a simple per-email lockout after repeated failures
      const now = new Date();
      const f = await db.prepare("SELECT count, window_at FROM login_failures WHERE email = ?").bind(email).first();
      const inWindow = f && (now - new Date(f.window_at)) < FAIL_WINDOW_MIN * 60e3;
      if (inWindow && f.count >= MAX_FAILS) return json({ ok: false, error: `Too many attempts. Try again in ${FAIL_WINDOW_MIN} minutes.` }, 429);
      const u = await db.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
      if (u && !u.pass_hash) return json({ ok: false, error: "This account uses Google sign-in. Use the Google button." }, 401);
      const salt = u ? u.pass_salt : "00".repeat(16); // hash anyway so timing doesn't reveal which emails exist
      const h = await hashPassword(password, salt);
      if (!u || !sameHex(h, u.pass_hash)) {
        await db.prepare(
          `INSERT INTO login_failures (email, count, window_at) VALUES (?1, 1, ?2)
           ON CONFLICT(email) DO UPDATE SET count = CASE WHEN ?3 THEN login_failures.count + 1 ELSE 1 END,
             window_at = CASE WHEN ?3 THEN login_failures.window_at ELSE ?2 END`
        ).bind(email, now.toISOString(), inWindow ? 1 : 0).run();
        return json({ ok: false, error: "Wrong email or password." }, 401);
      }
      await db.prepare("DELETE FROM login_failures WHERE email = ?").bind(email).run();
      await db.prepare("DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?").bind(u.user_id, now.toISOString()).run();
      const token = await startSession(db, u.user_id);
      return json({ ok: true, user: publicUser(u) }, 200, sessionCookie(token, req));
    }

    // ---- forgotten password: email a one-time link (same answer whether or not the email has an account) ----
    if (action === "reset_request") {
      const email = String(body.email || "").trim().toLowerCase();
      if (!validEmail(email)) return json({ ok: false, error: "Enter a valid email address." }, 400);
      if (!mailConfigured(env)) return json({ ok: false, error: "Password reset emails aren't switched on yet. Email sehbag11@gmail.com for help." }, 503);
      const done = json({ ok: true, message: "If there's an account for that email, a reset link is on its way. Check your inbox (and spam) in a minute." });
      const u = await db.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
      if (!u) return done;
      const hourAgo = new Date(Date.now() - 3600e3).toISOString();
      const recent = await db.prepare("SELECT COUNT(*) AS n FROM password_resets WHERE user_id = ?1 AND created_at > ?2")
        .bind(u.user_id, hourAgo.replace("T", " ").slice(0, 19)).first();
      if (recent && recent.n >= 3) return done; // at most 3 emails an hour per account
      const token = randHex(32);
      await db.prepare("DELETE FROM password_resets WHERE user_id = ?1 AND expires_at <= ?2").bind(u.user_id, new Date().toISOString()).run();
      await db.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)")
        .bind(await sha256(token), u.user_id, new Date(Date.now() + 3600e3).toISOString()).run();
      const link = new URL("/reset?token=" + token, req.url).toString();
      const google = u.google_sub && !u.pass_hash ? "\n\nYou normally sign in with Google. Setting a password lets you log in with email too." : "";
      try {
        await sendMail(env, {
          to: email,
          subject: "Reset your Bagu password",
          text: `Hi,\n\nSomeone (hopefully you) asked to reset the password for your Bagu account.\n\nSet a new password here (the link works once, for 1 hour):\n${link}${google}\n\nIf you didn't ask for this, ignore this email. Your password won't change.\n\nBagu · https://bagu.in`,
          html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#1a1530"><h2 style="margin:0 0 12px">Reset your Bagu password</h2><p>Someone (hopefully you) asked to reset the password for your Bagu account.</p><p style="margin:24px 0"><a href="${link}" style="background:#ffd23f;color:#1a1300;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Set a new password</a></p><p style="font-size:14px;color:#555">The link works once, for 1 hour.${google ? " You normally sign in with Google. Setting a password lets you log in with email too." : ""}</p><p style="font-size:14px;color:#555">If you didn't ask for this, ignore this email. Your password won't change.</p><p style="font-size:12px;color:#888">Bagu · <a href="https://bagu.in" style="color:#888">bagu.in</a></p></div>`,
        });
      } catch (e) {
        console.error("reset mail failed", e && e.message);
        return json({ ok: false, error: "We couldn't send the email just now. Try again in a few minutes." }, 502);
      }
      return done;
    }
    if (action === "reset_confirm") {
      const token = String(body.token || "");
      const password = String(body.password || "");
      if (!/^[a-f0-9]{64}$/.test(token)) return json({ ok: false, error: "This reset link isn't valid. Ask for a new one." }, 400);
      if (password.length < 8) return json({ ok: false, error: "Use at least 8 characters for your password." }, 400);
      if (password.length > 200) return json({ ok: false, error: "That password is too long." }, 400);
      const th = await sha256(token);
      const r = await db.prepare("SELECT * FROM password_resets WHERE token_hash = ?1 AND expires_at > ?2").bind(th, new Date().toISOString()).first();
      if (!r) return json({ ok: false, error: "This reset link has expired or was already used. Ask for a new one." }, 400);
      const salt = randHex(16);
      await db.batch([
        db.prepare("UPDATE users SET pass_hash = ?1, pass_salt = ?2, email_verified = 1 WHERE user_id = ?3").bind(await hashPassword(password, salt), salt, r.user_id),
        db.prepare("DELETE FROM password_resets WHERE user_id = ?").bind(r.user_id),   // all links for this account stop working
        db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(r.user_id),          // log out everywhere else
      ]);
      const u = await db.prepare("SELECT * FROM users WHERE user_id = ?").bind(r.user_id).first();
      await db.prepare("DELETE FROM login_failures WHERE email = ?").bind(u.email).run();
      const sess = await startSession(db, u.user_id);
      return json({ ok: true, user: publicUser(u) }, 200, sessionCookie(sess, req));
    }

    if (action === "verify_confirm") {
      const token = String(body.token || "");
      if (!/^[a-f0-9]{64}$/.test(token)) return json({ ok: false, error: "This confirmation link isn't valid. Ask for a new one." }, 400);
      const r = await db.prepare("SELECT * FROM email_verifications WHERE token_hash = ?1 AND expires_at > ?2").bind(await sha256(token), new Date().toISOString()).first();
      if (!r) return json({ ok: false, error: "This confirmation link has expired or was already used. Log in and ask for a new one." }, 400);
      await db.batch([
        db.prepare("UPDATE users SET email_verified = 1 WHERE user_id = ?").bind(r.user_id),
        db.prepare("DELETE FROM email_verifications WHERE user_id = ?").bind(r.user_id),
      ]);
      const u = await db.prepare("SELECT * FROM users WHERE user_id = ?").bind(r.user_id).first();
      const sess = await startSession(db, u.user_id);
      return json({ ok: true, user: publicUser(u) }, 200, sessionCookie(sess, req));
    }

    if (action === "logout") {
      const token = readCookie(req);
      if (token) await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
      const st = studioToken(req, env);
      if (st) await sbFetch(env, "/auth/v1/logout?scope=local", st, { method: "POST" }).catch(() => {});
      return json({ ok: true }, 200, [sessionCookie(null, req), ...studioLogoutCookies(env, req)]);
    }

    if (action === "claim_trial") {
      // Only a salted hash of the network address is stored. IPv6 is cut to /64: one home gets many addresses.
      const ip = req.headers.get("CF-Connecting-IP") || "";
      if (!env.TRIAL_SALT || !ip) return json({ ok: false, error: "The no-account clip isn't available right now. Sign up for free clips." }, 503);
      const net = ip.includes(":") ? new URL("http://[" + ip + "]").hostname.slice(1, -1).replace("::", ":0:0:0:0:").split(":").slice(0, 4).join(":") : ip;
      const claimed = await db.prepare("INSERT INTO free_trials (ip_hash, period) VALUES (?1, ?2) ON CONFLICT DO NOTHING RETURNING ip_hash")
        .bind(await sha256(env.TRIAL_SALT + net), month()).first();
      if (!claimed) return json({ ok: false, limit: true, error: "The free clip without an account has been used on this network this month." }, 429);
      await logEvent(env, { kind: "clip_trial" }, req);
      return json({ ok: true });
    }

    const u = await currentUser(db, req);
    if (action === "me") {
      if (u) {
        if (!u.pro_key) { // picks up a key activated in Studio since
          const st = studioToken(req, env), key = st && await studioKey(env, st);
          if (key) { await db.prepare("UPDATE users SET pro_key = ?1 WHERE user_id = ?2").bind(key, u.user_id).run(); return json({ ok: true, user: publicUser({ ...u, pro_key: key }) }); }
        }
        return json({ ok: true, user: publicUser(u) });
      }
      const s = await studioUser(req, env).catch(() => null);
      if (!s) return json({ ok: true, user: null });
      let du = await db.prepare("SELECT * FROM users WHERE email = ?").bind(s.email).first();
      // Studio doesn't confirm emails, so only a Google sign-in may enter an existing Clips account.
      if (du && !s.google) return json({ ok: true, user: null });
      if (!du) {
        const userId = "usr_" + randHex(12);
        await db.prepare("INSERT INTO users (user_id, email, pass_hash, pass_salt, email_verified, email_canon) VALUES (?1, ?2, '', '', ?3, ?4)")
          .bind(userId, s.email, s.google ? 1 : 0, canonEmail(s.email)).run();
        du = await db.prepare("SELECT * FROM users WHERE user_id = ?").bind(userId).first();
        waitUntil(onSignup(env, req, s.email, "Bagu Studio login"));
      } else if (!du.email_verified) {
        await db.prepare("UPDATE users SET email_verified = 1 WHERE user_id = ?").bind(du.user_id).run();
        du = { ...du, email_verified: 1 };
      }
      if (!du.pro_key) {
        const key = await studioKey(env, s.token);
        if (key) { await db.prepare("UPDATE users SET pro_key = ?1 WHERE user_id = ?2").bind(key, du.user_id).run(); du = { ...du, pro_key: key }; }
      }
      const token = await startSession(db, du.user_id); // Clips' own 30-day session from here on
      return json({ ok: true, user: publicUser(du) }, 200, sessionCookie(token, req));
    }
    if (!u) return json({ ok: false, error: "Please log in." }, 401);

    if (action === "link_key") {
      const key = String(body.key || "").trim().toUpperCase().replace(/\s+/g, "");
      if (!/^HC-[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(key) && !/^[A-F0-9]{8}(-[A-F0-9]{8}){3}$/.test(key)) return json({ ok: false, error: "That doesn't look like a Pro key." }, 400);
      await db.prepare("UPDATE users SET pro_key = ?1 WHERE user_id = ?2").bind(key, u.user_id).run();
      return json({ ok: true, user: publicUser({ ...u, pro_key: key }) });
    }
    if (action === "unlink_key") {
      await db.prepare("UPDATE users SET pro_key = NULL WHERE user_id = ?").bind(u.user_id).run();
      return json({ ok: true, user: publicUser({ ...u, pro_key: null }) });
    }
    if (action === "verify_send") {
      if (u.email_verified || u.google_sub) return json({ ok: true, user: publicUser(u) });
      if (!mailConfigured(env)) return json({ ok: false, error: "Confirmation emails aren't switched on yet. Email sehbag11@gmail.com for help." }, 503);
      try { await sendVerifyMail(db, env, req, u); } catch (e) { console.error("verify mail failed", e && e.message); return json({ ok: false, error: "We couldn't send the email just now. Try again in a few minutes." }, 502); }
      return json({ ok: true, message: "Sent. Check your inbox (and spam) for the confirmation link." });
    }
    if (action === "claim_free") {
      if (!(u.email_verified || u.google_sub)) return json({ ok: false, needVerify: true, error: "Confirm your email first: click the link we sent you." }, 403);
      const m = month();
      const used = u.free_period === m ? u.free_used : 0;
      if (used >= FREE_MONTHLY) return json({ ok: false, limit: true, user: publicUser(u), error: `You've used your ${FREE_MONTHLY} free clips this month.` }, 429);
      // guarded update so two tabs can't both take the last clip
      const res = await db.prepare("UPDATE users SET free_period = ?1, free_used = ?2 WHERE user_id = ?3 AND COALESCE(free_period, '') = ?4 AND COALESCE(free_used, 0) = ?5")
        .bind(m, used + 1, u.user_id, u.free_period || "", u.free_used || 0).run();
      if (!res.meta || !res.meta.changes) return json({ ok: false, error: "Try again." }, 409);
      await logEvent(env, { kind: "clip_free", detail: u.email }, req);
      return json({ ok: true, user: publicUser({ ...u, free_period: m, free_used: used + 1 }) });
    }
    return json({ ok: false, error: "Unknown action." }, 400);
  } catch (e) {
    console.error("auth error", e && e.message);
    return json({ ok: false, error: "Something went wrong. Try again." }, 500);
  }
}
