// Cloudflare Pages Function: /api/checkout.
// GET returns { ready, provider: "gumroad", urls } and the page links straight to Gumroad's checkout.
// One Gumroad membership ("Bagu: Clips + Studio") with tiers Starter/Pro/Agency; option = Gumroad tier id (public).
const TIERS = { starter: "LrA5XLpj-Rdic2oO1al96g==", pro: "a9R7NDG7y9VibLlH5wBZDg==", agency: "vWXCdUs8f4lqegFQasfe0Q==" };
export const onRequest = ({ env }) => {
  const base = env.GUMROAD_PRO_URL || "https://sehbag.gumroad.com/l/bagu";
  const urls = { topup: env.GUMROAD_TOPUP_URL };
  for (const [tier, id] of Object.entries(TIERS))
    for (const per of ["monthly", "yearly"]) urls[`${tier}_${per}`] = `${base}?wanted=true&option=${encodeURIComponent(id)}&recurrence=${per}`;
  return new Response(JSON.stringify({ ready: !!env.GUMROAD_PRO_PRODUCT_ID, provider: "gumroad", urls }),
    { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
};
