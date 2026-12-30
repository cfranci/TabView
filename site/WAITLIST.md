# TabView Pro waitlist — deploy steps (run after CF's OK)

Layout: `wrangler.toml`, `functions/`, and `migrations/` live at the
worktree root, next to `site/`. Static assets are served from `site/`
(`pages_build_output_dir = "site"` in `wrangler.toml`). `wrangler.toml`
and `migrations/` are not served as static assets. Run all commands from
the worktree root (`/Users/cf/.claude/worktrees/tabview-pages-site`).

## 1. Create the D1 database (remote — do not run until CF says go)

```bash
wrangler d1 create tabview-waitlist
```

Copy the returned `database_id` into `wrangler.toml` (replace
`REPLACE_AFTER_CREATE` in the `[[d1_databases]]` block).

## 2. Apply the schema

```bash
wrangler d1 migrations apply tabview-waitlist --remote
```

(Fallback: `wrangler d1 execute tabview-waitlist --remote --file=migrations/0001_waitlist.sql`.)

## 3. Bind the database to the Pages project

The `[[d1_databases]]` block in `wrangler.toml` binds `WAITLIST_DB` for
`wrangler pages deploy`. If the project was created in the dashboard
instead, bind it there too: Pages project `tabview` → Settings →
Functions → D1 database bindings → add `WAITLIST_DB` → `tabview-waitlist`.

## 4. Deploy

```bash
wrangler pages deploy site --project-name tabview --branch main
```

Note: deploying publishes `/upgrade`, which is currently held (404 on the
live site). The waitlist page, `site/waitlist.js`, and the
`/api/waitlist` function go live together.

## Rollback

Redeploy the previous deploy folder, which has no upgrade page:

```bash
wrangler pages deploy /Users/cf/Projects/QA/2026-12-30/tabview-site-deploy --project-name tabview --branch main
```

## Local dev (no remote resources)

```bash
wrangler d1 migrations apply tabview-waitlist --local
wrangler pages dev site --d1=WAITLIST_DB=tabview-waitlist
```

Then open http://localhost:8788/upgrade and POST to /api/waitlist.
