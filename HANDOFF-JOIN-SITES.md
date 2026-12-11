# HANDOFF: join bagu.in and Bagu Studio into one complete website

You are a coding assistant. Read this whole file first. Work in small steps, test after each one, and report what you did in plain words. The owner is non-technical and wants simple wording.

## Goal
One complete working website at **https://bagu.in**. A visitor should never feel they left the site or hit a second brand.
- `https://bagu.in/` and `/try` = **Bagu Clips** (turns gameplay into YouTube Shorts and TikToks).
- `https://bagu.in/studio` = **Bagu Studio** (AI YouTube channel manager, formerly called Vidora).

## Current state (already done, do not redo)
Two separate apps, already joined at the address level:

| | Bagu Clips | Bagu Studio |
|---|---|---|
| Code | `D:\Hypecut\reelmygame-site` (static HTML) + `D:\Hypecut\functions` + `D:\Hypecut\core` | zip `C:\Users\sehba\Documents\vidora-code.zip` (Next.js 16, TypeScript, Tailwind 4, Supabase) |
| Host | Cloudflare Pages project `reelmygame` | Vercel project `vidora` (team `vidora9`) |
| Payments / accounts | Gumroad licence keys, Google sign-in | Supabase auth (Stripe is on hold) |
| Look | dark purple, pink and yellow, Chakra Petch font | neutral dark, indigo accent `#818cf8`, Archivo font. The owner chose to KEEP this look for Studio |

- `D:\Hypecut\functions\studio\[[path]].js` forwards everything under `bagu.in/studio/*` to `https://studio.bagu.in` (the Vercel app). So browsers only ever see bagu.in.
- Studio is built with `basePath: "/studio"` (see `next.config.ts`, `src/lib/base.ts`). Plain `fetch()` calls and `<a href="/api/...">` must go through `withBase()`. `<Link>`, `router.push` and `<Image>` get the prefix automatically.
- Env `NEXT_PUBLIC_APP_URL` on Vercel production = `https://bagu.in/studio`.
- Google OAuth redirect `https://bagu.in/studio/api/youtube/callback` and Supabase Site URL `https://bagu.in/studio` are already saved.
- Old addresses `studio.bagu.in/*` and `vidora-smoky.vercel.app/*` redirect into `/studio`. Keep this: the Android and iPhone apps still use the old address.

## What is left to do (in this order)
Each step should be small, tested, and deployed on its own.

1. **One navigation and footer.** Give Studio's header the same top-level links as bagu.in: Clips (`/` or `/try`), Studio (`/studio`), Pricing, FAQ. Keep Studio's own design. Edit `src/components/marketing.tsx` (it already has a "Bagu Clips" link, which should be a relative `/try` link, not `https://bagu.in/try`). Make bagu.in's footer and Studio's footer show the same legal links (Terms, Privacy, Data deletion).
2. **One name everywhere.** Search both code bases for leftover `Vidora` or `vidora` text a visitor can see (page titles, emails, alt text, `listing`-style copy) and change it to Bagu or Bagu Studio. Do NOT change these internal strings: user-agent `VidoraApp`, referrer `android-app://com.vidorahq.app`, package name `com.vidorahq.app`, the Vercel project name, the Supabase project name, the cookie and storage keys.
3. **One sitemap and robots.** Make `https://bagu.in/sitemap.xml` also list Studio's public pages (`/studio`, `/studio/pricing`, `/studio/terms`, `/studio/privacy`, `/studio/data-deletion`). Studio already produces `/studio/sitemap.xml` from `src/app/sitemap.ts`. Check that bagu.in `robots.txt` does not block `/studio`, and that canonical and og:url tags use `https://bagu.in/...`.
4. **Cross-links in the right places.** On bagu.in, the Studio section and the nav link to `/studio`. In Studio, the landing page and the signed-in sidebar get a small "Bagu Clips" link. Keep it small, one link, no new sections.
5. **Same page speed and quality.** Run an accessibility check and a phone-width check (390, 768, 1440) on `/`, `/try`, `/studio`, `/studio/pricing`, `/studio/login`. No sideways scrolling, no console errors.

## NOT allowed without the owner saying yes in chat
Stop and ask the owner before doing any of these. They can lose money or lock people out.
- Merging the two login systems (Gumroad/Google on Clips vs Supabase on Studio) or the two payment systems.
- Changing DNS, Cloudflare settings, Vercel domains, Supabase or Google Cloud settings, or environment variables.
- Deleting any page, redirect, domain or user data.
- Changing prices, plans, or anything about Gumroad or Stripe.
- Touching the Android app (`D:\VidoraApp\android`), the iPhone app (`D:\VidoraApp\ios-app`) or the Play Store folder.
- Publishing anything to the live site without showing the owner the change first (use the preview deploy below).

## How to work
### Studio (Next.js)
1. Unzip `vidora-code.zip` into a NEW empty folder (never run tools inside the unzip folder you did not create). Run `npm install` there.
2. Run locally under the prefix: `NEXT_PUBLIC_APP_URL=http://127.0.0.1:3123/studio npx next dev -p 3123`, then open `http://127.0.0.1:3123/studio`. The site root `/` redirects to `/studio` on purpose.
3. Before any deploy run `npx tsc --noEmit` and `npx eslint src`. Both must show 0 errors.
4. Deploy to production from the project folder: `npx --yes vercel@68.6.0 deploy --prod --yes < /dev/null 2>&1 | grep -E '"message"|rror'`. Wait for the owner's yes first.

### bagu.in (Cloudflare Pages)
1. Edit the files in `D:\Hypecut\reelmygame-site` and `D:\Hypecut\functions`.
2. Stage in `D:\Hypecut\.deploy` (git-ignored): copy `reelmygame-site/` (delete `account.html`), `core/`, `wrangler.toml`. Copy only `functions/api/{auth,license,checkout,event}.js`, `functions/_lib/kv-store.js`, `functions/_middleware.js`, and `functions/studio/[[path]].js`.
3. **Preview first:** from `.deploy` run `npx wrangler pages deploy reelmygame-site --project-name reelmygame --branch staging --commit-dirty=true`. Test at `https://staging.reelmygame.pages.dev`. Show the owner.
4. Only after the owner says yes, deploy live with `--branch main`.
5. Wrangler is already logged in.

### Checks after every deploy
```
curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" https://bagu.in/
curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" https://bagu.in/try
curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" https://bagu.in/studio
curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" https://bagu.in/studio/login
curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" https://bagu.in/studio/app
```
Expected: 200, 200, 200, 200, and a 307 that points to `https://bagu.in/studio/login?...` (never to `studio.bagu.in`).

## Known quirks
- Shell is Git Bash on Windows. `node -e` with single quotes breaks, so put scripts in files. The working folder resets between commands, so use absolute paths.
- The proxy in `src/proxy.ts` sees paths WITHOUT `/studio` (Next removes the prefix). Do not add `/studio` there.
- Server redirects in Studio use `appUrl()` (= `https://bagu.in/studio`), not `req.url`, because behind the forwarder the host is `studio.bagu.in`.
- `bagu.in` has a middleware that redirects `reelmygame.pages.dev` and `www.bagu.in` to `https://bagu.in`. Keep it.
- Google sign-in and YouTube connect and email links on the new address have NOT been tested with a real login yet. If the owner is logged in, test them: sign up, log in, connect a YouTube channel, password reset email.
- The git repo `D:\Hypecut` is on branch `main` with uncommitted changes. Do not commit or push unless the owner asks.

## Definition of done
A first-time visitor can go bagu.in to Studio to sign up to dashboard and back to Clips with working links, one brand name, one set of legal pages and footer, correct page titles, no console errors, and no sideways scrolling on a phone. Report what you changed, what you tested, and what you skipped.
