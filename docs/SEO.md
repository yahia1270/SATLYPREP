# Share image, sitemap and robots.txt

## What is served

| Address | What it is | Where it comes from |
| --- | --- | --- |
| `/og-image.png` | 1200 x 630 picture shown when a link is shared (WhatsApp, Facebook, X, LinkedIn) | `public/og-image.png` |
| `/robots.txt` | Lets search engines crawl the site, keeps `/payment-result` out, points to the sitemap | `src/server/seo.ts` |
| `/sitemap.xml` | The public pages for search engines | `src/server/seo.ts` |

`index.html` also has `og:url`, `og:image`, `twitter:image` and a canonical link.

## SITE_URL: the site's own address

Every absolute link above is built from `SITE_URL` (see `src/lib/siteUrl.ts`). When it is not set,
or not a clean `https://` address, the default `https://satlyprep.ai.studio` is used.

When the site moves to its own domain, do one of these:

- **Simplest:** change `DEFAULT_SITE_URL` in `src/lib/siteUrl.ts` and deploy. This covers both places.
- **Or** set `SITE_URL=https://your-domain.com` in **both** places it is read:
  1. when the site is built (`npm run build`), because the links in `index.html` are written at
     build time;
  2. on Cloud Run, because `robots.txt` and `sitemap.xml` are built by the running server.

Also update `APP_URL` and the other settings listed in `docs/security/CLOUD_RUN_HARDENING.md`.

## Why the sitemap lists only the home page

Every screen of the app, including Terms, Privacy, Refund Policy and Contact, lives after a `#` in
the address (`/#terms`). Search engines ignore everything after `#`, so they see the whole site as
the home page, and a sitemap entry such as `/#terms` would only repeat it. Typed paths such as
`/terms` redirect to `/#terms`, and search engines advise against listing redirects. To make those
screens appear in search results on their own, they would need real addresses, which is a larger
change.

Signed-in screens, Admin and the checkout return page are never listed.

## Changing the share image

Replace `public/og-image.png` with another 1200 x 630 PNG under about 300 KB. WhatsApp and Facebook
keep their own copy for a while; Facebook's Sharing Debugger can refresh it.
