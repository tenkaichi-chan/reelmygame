// POST /api/event  { kind: "view", path, ref }  or  { kind: "error", path, msg }
// Page views go to the daily summary email; errors also email the owner (throttled). No cookies or IPs stored.
import { logEvent, onError } from "../../core/notify.mjs";

export const onRequestPost = async ({ request, env, waitUntil }) => {
  let b = {};
  try { b = JSON.parse(await request.text()); } catch { return new Response(null, { status: 400 }); }
  if (!b || typeof b !== "object") return new Response(null, { status: 400 });
  // Only count beacons sent by the site itself; sendBeacon always sets Origin.
  if (!/^https:\/\/(www\.)?bagu\.in$/.test(request.headers.get("origin") || "")) return new Response(null, { status: 403 });
  const ua = request.headers.get("user-agent") || "";
  if (/bot|crawl|spider|preview|headless/i.test(ua)) return new Response(null, { status: 204 });
  const path = String(b.path || "").slice(0, 200);
  if (b.kind === "view") {
    let ref = "";
    try { ref = b.ref ? new URL(b.ref).hostname : ""; } catch {}
    if (/(^|\.)bagu\.in$|pages\.dev$/.test(ref)) ref = "";
    waitUntil(logEvent(env, { kind: "view", path, ref }, request));
  } else if (b.kind === "step") {
    // funnel step on /try (file chosen, analysed, clip made, downloaded); fixed list so nobody can fill the table with junk
    const s = String(b.step || "");
    if (/^(file|sample|analyzed|made|download)(_sample)?$/.test(s)) waitUntil(logEvent(env, { kind: "step", path, detail: s }, request));
  } else if (b.kind === "error") {
    const msg = String(b.msg || "unknown error").slice(0, 400);
    waitUntil(onError(env, request, path, msg + (ua ? `\nBrowser: ${ua.slice(0, 150)}` : "")));
  }
  return new Response(null, { status: 204 });
};
