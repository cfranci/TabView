# Deploying the TabView site (Cloudflare Pages)

Target: **https://tabview.co** (canonical, per CF on Dec 30, 2026). Chrome Web Store privacy URL: **https://tabview.co/privacy**.
Zone: `tabview.co` (Cloudflare zone `bee8e995a4823b35fde980e7aaa5e5ed`, CF's personal account).

## 1. Create the Pages project
1. Cloudflare dashboard > Workers & Pages > Create > Pages > Upload assets (or connect cfranci/TabView once the branch is pushed).
2. Project name `tabview`, no build command, output directory `site`. Default URL `tabview.pages.dev`.
3. Pages serves `privacy.html` at `/privacy` and `upgrade.html` at `/upgrade` automatically, so https://tabview.co/privacy works with no rewrite.

## 2. DNS records to ADD in the tabview.co zone
| Type | Name | Content | Proxy |
|---|---|---|---|
| CNAME | `tabview.co` (`@`, flattened at apex) | `tabview.pages.dev` | Proxied |
| CNAME | `www` | `tabview.pages.dev` | Proxied |

Add both through Pages > tabview > Custom domains (`tabview.co`, then `www.tabview.co`), which creates the records and the certificate. Optionally add a Redirect Rule from `www.tabview.co/*` to `https://tabview.co/${1}` (301) so the apex stays canonical.

**Leave alone:** the 3 MX records `route1/2/3.mx.cloudflare.net`, the SPF TXT `v=spf1 include:_spf.mx.cloudflare.net ~all`, and the DKIM TXT `cf2024-1._domainkey` (Cloudflare Email Routing: support@tabview.co forwards to That LLC Gmail). There are no A/AAAA/CNAME records on the apex or www today, so nothing gets replaced.

## 3. Ship home + privacy first (optional)
Upload `site/` without `upgrade.html` (and remove the upgrade links from index.html for that deploy), then add the upgrade page after CF reviews PREMIUM.md.

## 4. Verify
`curl -sI https://tabview.co/` returns 200, `curl -sI https://tabview.co/privacy` returns 200, `curl -sI https://www.tabview.co/` returns 200 or 301, and `dig MX tabview.co` still shows the route1-3 records. Then set the CWS listing's privacy URL to https://tabview.co/privacy.

## Apex redirect: endpoints.one -> tabview (OLD PLAN, pending CF)

> Written when tabview.endpoints.one was the target. Now that tabview.co is canonical, CF needs to decide whether endpoints.one should redirect to https://tabview.co instead, or not at all. If it redirects, swap the target URL below for https://tabview.co. Leave tabview.endpoints.one unused.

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
