// Tells bagu.in's owner about page views and errors (no cookies, nothing personal). See functions/api/event.js.
(function () {
  "use strict";
  if (!/^(bagu\.in|www\.bagu\.in)$/.test(location.hostname)) return; // only the live site
  const send = (o) => { try { const b = JSON.stringify(o); navigator.sendBeacon ? navigator.sendBeacon("/api/event", b) : fetch("/api/event", { method: "POST", body: b, keepalive: true }); } catch (_) {} };
  send({ kind: "view", path: location.pathname, ref: document.referrer });
  let n = 0;
  const report = (msg) => { if (n++ < 3) send({ kind: "error", path: location.pathname, msg: String(msg).slice(0, 400) }); };
  window.addEventListener("error", (e) => { if (e.message && !e.message.startsWith("ResizeObserver loop")) report(e.message + (e.filename ? " @ " + e.filename.split("/").pop() + ":" + e.lineno : "")); });
  window.addEventListener("unhandledrejection", (e) => report("Unhandled: " + ((e.reason && (e.reason.message || e.reason)) || "promise rejected")));
  window.bagReportError = report; // used by try.html when a clip fails to render
  const seen = {}; // each funnel step once per page load
  window.bagStep = (s) => { if (!seen[s]) { seen[s] = 1; send({ kind: "step", path: location.pathname, step: s }); } };
})();
