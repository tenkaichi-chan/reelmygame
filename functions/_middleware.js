// Sends visitors on the old reelmygame.pages.dev address (and www.bagu.in) to https://bagu.in (same path and query).
// /api/* is left alone so sign-in, licence checks and any webhooks on the old host keep working.
// Preview deployments (<hash>.reelmygame.pages.dev) are not redirected.
const OLD_HOST = "reelmygame.pages.dev";
const NEW_ORIGIN = "https://bagu.in";

export async function onRequest({ request, next }) {
  const url = new URL(request.url);
  const oldHost = url.hostname === OLD_HOST || url.hostname === "www.bagu.in";
  if (oldHost && !url.pathname.startsWith("/api/")) {
    return Response.redirect(NEW_ORIGIN + url.pathname + url.search, 301);
  }
  return next();
}
