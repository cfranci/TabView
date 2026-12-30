# Deploying the TabView site to Cloudflare Pages

Target: **https://tabview.endpoints.one**

The site is plain HTML/CSS in `site/` — no build step, no framework, no
third-party trackers or analytics. The only files that get published are the
ones in `site/`; the extension code at the repo root is not part of the site.

## Option A — Git-connected Pages project (recommended)

1. Push this branch (or `main`, once CF chooses) to GitHub.
2. In the Cloudflare dashboard: **Workers & Pages → Create → Pages → Connect to Git**.
3. Pick the `TabView` repo.
4. Set the Pages project name to **`tabview`** (this makes the default
   Pages URL `tabview.pages.dev`).
5. Build settings:
   - **Build command:** *(leave empty — no build step)*
   - **Build output directory:** `site`
6. Save and deploy. Cloudflare builds from the repo and publishes `site/`
   as-is, including `index.html`, `privacy.html`, `upgrade.html`, `404.html`,
   `styles.css`, `icon128.png`, and `_headers`.

## Option B — Direct upload (no Git connection)

1. In the Cloudflare dashboard: **Workers & Pages → Create → Pages → Upload assets**.
2. Name the project **`tabview`**.
3. Upload the contents of the `site/` folder (not the folder itself).
4. Deploy. Re-upload the folder on each change.

## DNS — one record, added later

After the Pages project exists, add this single record in the
**endpoints.one** zone (Cloudflare DNS):

| Type  | Name     | Content            | Proxy status |
|-------|----------|---------------------|--------------|
| CNAME | `tabview` | `tabview.pages.dev` | On (proxied) |

Then in the Pages project, add the custom domain
`tabview.endpoints.one` (Pages → Custom domains → Set up a custom domain).
Cloudflare will create/verify the record and issue the certificate. Do not
add a second CNAME for the same name.

## Deploy only index + privacy first (skip upgrade.html)

If CF wants the home and privacy pages live before the upgrade draft is
ready, publish a copy of `site/` without `upgrade.html`:

```bash
# From the repo root, in a scratch folder (not committed):
mkdir -p /tmp/tabview-site-first
cp site/index.html site/privacy.html site/styles.css site/icon128.png site/_headers /tmp/tabview-site-first/
# Upload /tmp/tabview-site-first as the Pages project (Option B above),
# or temporarily move site/upgrade.html out of the repo, deploy, then restore it.
```

The home page links to `upgrade.html`, so that link will 404 (served by
`404.html`) until the full `site/` is deployed. The privacy page has no
dependency on `upgrade.html`. When ready, deploy the full `site/` folder
including `upgrade.html` — no other change is needed.

## Before going live — CF decisions

- Replace the `CWS_URL_PLACEHOLDER` link in `site/index.html` with the real
  Chrome Web Store URL once the listing is published.
- Review `site/upgrade.html` (it is marked **DRAFT, not live**): confirm the
  free/premium split, prices, billing options, and the 30-day trial in
  `PREMIUM.md` before wiring in real Polar.sh checkout.
- Confirm the privacy policy wording against the final extension version.
