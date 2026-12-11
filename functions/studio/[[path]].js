// Serves Bagu Studio under bagu.in/studio by forwarding to the Studio app (hosted on Vercel).
// Browsers only ever see bagu.in, so Studio's login cookie belongs to bagu.in.
const UPSTREAM = "https://studio.bagu.in";

export async function onRequest({ request }) {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  headers.set("x-bagu-proxy", "1"); // Studio sends anyone arriving without this marker to bagu.in/studio
  const res = await fetch(UPSTREAM + url.pathname + url.search, {
    method: request.method,
    headers,
    body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
    redirect: "manual",
  });
  const out = new Headers(res.headers);
  const loc = out.get("location");
  if (loc) out.set("location", loc.replace(UPSTREAM, url.origin)); // keep redirects on bagu.in
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
}
