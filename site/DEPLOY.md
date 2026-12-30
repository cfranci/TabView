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

- Replace the `https://chromewebstore.google.com/detail/tabview/amckklnjhhkfaaenlfegbgpgfleamlgb` link in `site/index.html` with the real
  Chrome Web Store URL once the listing is published.
- Review `site/upgrade.html` (it is marked **DRAFT, not live**): confirm the
  free/premium split, prices, billing options, and the 30-day trial in
  `PREMIUM.md` before wiring in real Polar.sh checkout.
- Confirm the privacy policy wording against the final extension version.

## Apex redirect: endpoints.one -> tabview.endpoints.one

Do this **only after** https://tabview.endpoints.one is live and verified
(Option A/B above, DNS CNAME in place, custom domain attached, page loads
with the real content). Do not redirect the apex before the TabView site is
confirmed working, or every existing `endpoints.one` link breaks.

### What exists today

The apex `endpoints.one` is a proxied AAAA record pointing at `100::` and
serves an "Endpoints AI, Ask your business anything" page, probably from a
Worker route on `endpoints.one/*`. The redirect below replaces that page
with a 302 to the TabView site, preserving the path and query string.

### 1. Remove only the Worker route (keep the Worker)

1. In the Cloudflare dashboard: **Workers & Pages → Workers → Routes**
   (or **Workers & Pages → your Worker → Routes**).
2. Find the route matching `endpoints.one/*` (and `www.endpoints.one/*` if
   one exists) and **remove only that route**.
3. Do **not** delete the Endpoints AI Worker or its project — the Worker
   code stays, it just stops being invoked for the apex. If you need to
   undo, re-add the route exactly as it was (same pattern, same Worker).

### 2. Add the Redirect Rule

1. In the Cloudflare dashboard: **Rules → Redirect Rules → Create rule**.
2. **When:** hostname is `endpoints.one` (add `www.endpoints.one` too,
   if a `www` DNS record exists).
3. **Then:** **Dynamic redirect** to:

   ```
   concat("https://tabview.endpoints.one", http.request.uri.path)
   ```

   `http.request.uri.path` includes the query string, so
   `https://endpoints.one/foo?x=1` becomes
   `https://tabview.endpoints.one/foo?x=1`.
4. **Status code:** `302` (temporary — easy to undo, and search engines
   keep treating the apex as the canonical source until you switch to 301).
5. Deploy the rule. Keep the proxied AAAA `100::` record for `endpoints.one`
   in place — the rule fires on the proxied request before the origin is
   contacted, so the record must stay proxied (orange cloud) and must not
   be deleted.

Equivalent API shape (no real tokens — substitute your own zone/rule
values; `ZONE_ID` and `ACCOUNT_ID` are placeholders):

```bash
# Create the redirect rule (Rules API, dynamic redirect)
curl -X POST "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/rulesets" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "apex-redirect",
    "kind": "zone",
    "phase": "dynamic_redirect",
    "rules": [
      {
        "description": "endpoints.one -> tabview.endpoints.one",
        "expression": "(http.host eq \"endpoints.one\" or http.host eq \"www.endpoints.one\")",
        "action": "redirect",
        "action_parameters": {
          "type": "dynamic",
          "from_value": {
            "type": "expression",
            "value": "concat(\"https://tabview.endpoints.one\", http.request.uri.path)"
          },
          "status_code": 302,
          "preserve_query_string": true
        }
      }
    ]
  }'
```

### 3. Leave everything else untouched

- **Do not touch** the MX, SPF, DKIM, and DMARC records (email keeps
  working exactly as before).
- **Do not touch** the `admin` record (Vercel) or the `tesla` record
  (Pages) — only the apex hostname is redirected.

### 4. Verify

```bash
curl -sI https://endpoints.one/foo?x=1
```

Expected: `HTTP/2 302` with

```
Location: https://tabview.endpoints.one/foo?x=1
```

Also spot-check `https://endpoints.one/` (no path) and
`https://www.endpoints.one/` if `www` was included.

### Undo

1. Disable (or delete) the Redirect Rule in **Rules → Redirect Rules**.
2. Re-add the Worker route removed in step 1 (`endpoints.one/*` → the
   Endpoints AI Worker). The AAAA `100::` record was never changed, so
   the original page comes straight back.
