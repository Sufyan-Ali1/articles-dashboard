# Blog Admin

A responsive React + Vite + TypeScript editorial workspace for the existing Blog API. All production data comes from FastAPI. Test fixtures are confined to test files and are never imported by the application.

## Run locally

Requires Node.js 22.12 or newer (Node 22 LTS is recommended).

```sh
cp -n .env.example .env
npx --yes npm@11 ci
npm run dev
```

If npm 10 fails with `Cannot read properties of null (reading 'edgesOut')`, use a newer npm for this installation without replacing your global npm:

```sh
npx --yes npm@11 install --prefer-online --no-audit --no-fund
npm run dev
```

This is an npm Arborist peer-resolution crash. Vitest is pinned to `4.1.11` so its optional browser-adapter peers use a consistent patch version. Do not use `--force` or `--legacy-peer-deps` to hide dependency conflicts. `vite: command not found` means installation did not complete; Vite is a local development dependency and does not need a global installation.

Tiptap's core and optional menu extensions are pinned to `3.30.1`; Prettier is pinned to `3.9.8`. Use fresh registry metadata rather than `--prefer-offline` after an `ETARGET` failure. If an interrupted install leaves truncated native binaries, rebuild the generated `node_modules` directory. Keep the npm cache so valid downloads can be reused.

Open the Vite URL printed in the terminal. The API must be running separately. Set `VITE_API_BASE_URL` to `/api/v1` when using the Worker proxy, or to its **full API prefix**, for example `http://127.0.0.1:8000/api/v1`. Restart Vite after changing environment variables. A missing or invalid value produces a configuration screen rather than fabricated data.

The initial administrator must already exist in the backend. Follow the backend's administrator bootstrap instructions; this dashboard does not register accounts or modify database configuration.

For local development, have the backend operator allowlist the exact Vite origin (normally `http://127.0.0.1:5173`). `localhost` and `127.0.0.1` are different origins. The dev server may choose a different port if 5173 is occupied; use the printed URL.

The dependency lockfile is now generated from a successful npm 11 installation. Typecheck, lint, formatting, all 40 tests, and the production build have passed. Use `npm ci` (or `npx --yes npm@11 ci` on machines affected by the npm 10 resolver issue) for reproducible reinstalls. Browser QA and authenticated live API verification are still outstanding; see [the implementation report](IMPLEMENTATION_REPORT.md).

## Commands

```sh
npm run dev           # development server
npm run typecheck     # strict TypeScript checks
npm run lint          # ESLint, no warnings allowed
npm run format:check  # Prettier verification
npm test              # Vitest + Testing Library + MSW
npm run build         # typecheck and production build
npm run preview       # serve the production output locally
npm run check         # all required checks
```

The tests run against intercepted API requests, not your development or production database. Live CRUD testing requires an explicitly disposable environment and accounts for all three roles.

## Architecture

- `src/app`: data router, protected layouts, lazy page boundaries.
- `src/components`: shared states, accessible dialogs, table controls, shadcn-style Radix primitives.
- `src/features`: auth, dashboard, articles/editor, classifications, requests, staff, logs, profile, preferences.
- `src/lib`: typed HTTP client, error normalization, permissions, query configuration, utilities.
- `src/hooks`: URL-based list state, identity scopes, and unsaved-change protection.
- `src/types`: backend-derived request and response models.
- `src/test`: fixtures, MSW handlers, and cross-feature workflow tests.
- `docs/openapi.json`: the inspected backend's generated contract, exported without starting services or accessing the database.

The API client accepts only explicit feature parameters. Lists use the backend's `data`/`meta` envelopes; single records use `data`; errors use the safe `error` envelope and correlation ID. Deletions handle empty 204 responses. Query requests are cancellable. Mutations do not automatically retry, including on timeouts where the server may already have committed.

## Authentication and permissions

Access tokens are held only in JavaScript memory. A backend-issued HttpOnly refresh cookie restores authentication after reload and renews access tokens automatically. Startup waits for session verification; temporary failures offer retry. Logout revokes the server session and clears private query caches. The backend must apply migration `0002_refresh_sessions`, enable credentialed CORS for the dashboard origin, and serve production requests over HTTPS. Use the same hostname for frontend and API in development.

| Workflow                                    | Admin                  | Editor        | Author        |
| ------------------------------------------- | ---------------------- | ------------- | ------------- |
| Create drafts                               | Yes                    | Yes           | Yes           |
| View articles                               | All                    | All           | Own           |
| Edit articles                               | All                    | All           | Own drafts    |
| Feature, publish/unpublish, archive/restore | Yes                    | Yes           | No            |
| Delete articles                             | Yes                    | No            | No            |
| Classifications                             | Manage active/inactive | Browse active | Browse active |
| Review requests                             | Yes                    | Yes           | No            |
| Delete requests                             | Yes                    | No            | No            |
| Staff and audit logs                        | Yes                    | No            | No            |
| Profile                                     | View/edit name/email   | View only     | View only     |

The interface hides unauthorized controls, but FastAPI is the security authority. A server-side 403 never triggers an unauthorized fallback request; 404 does not reveal whether a hidden record exists.

## Editorial behavior

- New articles are drafts. Creating a draft requires title, article type, and HTML content under the backend contract.
- Save and publish are separate requests. If publication fails after saving, the saved draft remains intact and the error is shown.
- Saving an already published article updates the live article immediately. Publication timestamps are server-owned.
- Optional empty fields become `null`; update payloads omit unchanged fields. Author ID, timestamps, status, and views are not editable through the article form. Dedicated controls handle allowed status transitions.
- Untouched backend HTML is preserved. Existing markup outside the visual editor's supported subset opens in source mode; leaving source mode is blocked until incompatible markup is removed. Preview sanitizes HTML, forbids executable embeds, and never increments public article views.
- Classification selections include previously linked inactive records. New inactive selections are blocked. Publication errors remain authoritative when references have changed.
- Slug collisions, referenced-classification deletion, category cycles, and last-admin conflicts are displayed without silently changing data.
- There is no autosave, scheduling, revision history, or optimistic concurrency contract. Save explicitly. Concurrent edits use the backend's last-write behavior; a dirty form is not replaced by background data.

## Article image uploads

Featured and inline images upload immediately through the authenticated backend to Cloudinary. Save/publish waits for active uploads. Removing an image only changes the editor until you save; unused images are removed after a 24-hour grace period, with shared saved references protected. Abandoned uploads follow the same cleanup rule.

In `Blogs_Backend`, configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`, run `alembic upgrade head`, and restart the API. Uploads support JPEG, PNG, GIF, and WebP up to 10 MiB. Keep all Cloudinary credentials in the backend environment. See the backend's `docs/MEDIA_UPLOADS.md` for cleanup and deployment details.

## Dashboard metrics

Counts use existing filtered administrative list metadata. Total views loads all article-summary pages in batches of 100, at most three concurrent page requests, and caches the completed sum for five minutes. Partial/inconsistent results are never presented as a complete total. These are nontransactional snapshots of raw API request counts, including bots—not unique visitors. Authors see only their own article metrics; request information is restricted to admins/editors.

## Cloudflare Workers deployment and persistent login

The dashboard and Render API are on different sites. Direct cross-site refresh cookies may be blocked by browsers, especially Safari. The included Worker proxies `/api/v1/*` to Render so the refresh cookie belongs to the dashboard origin.

1. Deploy using the checked-in `wrangler.toml`, with deploy command `npx wrangler deploy` rather than an assets-only deployment. Its build command sets `VITE_API_BASE_URL=/api/v1`, including when an older absolute URL exists in `.env`.
2. If Cloudflare runs `npm run build` separately, set its build environment variable `VITE_API_BASE_URL=/api/v1`. `API_ORIGIN=https://articles-management.onrender.com` is a server-side Worker variable, defined in `wrangler.toml`.
3. Keep the exact dashboard origin in the backend `CORS_ORIGINS`, set `ENVIRONMENT=production`, and use `REFRESH_COOKIE_SAMESITE=lax` with this same-origin proxy. Restart Render after changing its environment. Do not add a cookie Domain: the existing host-only cookie is correct.
4. Redeploy the dashboard, sign in once, then reload. Browser requests must go to `https://<dashboard-host>/api/v1/auth/refresh`, rather than directly to `onrender.com`. Login should set `blog_refresh` on the dashboard host with `HttpOnly`, `Secure`, and `Path=/api/v1/auth`; refreshing should send that cookie and return 200.

The Worker streams API request/response bodies (including image uploads), preserves Set-Cookie, and disables API caching. Unknown application routes serve `index.html`; API failures remain API failures. Access tokens stay in memory and refresh cookies remain HttpOnly.

For local Vite development, keep an absolute local API URL and use the same hostname for frontend/backend (both `127.0.0.1` or both `localhost`). Deploying to Cloudflare Pages instead of Workers requires an equivalent API proxy or API/dashboard custom domains on the same site.

`public/_headers` supplies anti-framing, no-sniff, referrer, permission, and noindex policies. The UI self-hosts Inter. All `VITE_` values are public build-time configuration; keep database, JWT, and Cloudinary secrets on the backend.

## Remaining backend capabilities

There are no non-admin self-profile update, settings, analytics aggregate, reviewer-name lookup for editors, or conditional-update endpoints. Their absence is handled explicitly. See [API integration notes](docs/API_CONTRACT.md) and the [verification report](IMPLEMENTATION_REPORT.md).

## Traffic Sources

Admins and editors can open Traffic Sources to see lifetime views, tracked views,
distinct browsing sessions, and every configured source (including zero-count
sources). Filters support all time or the last 7/30/90 days. The same cards appear
on the overview and on saved article detail/edit pages.

Administrators create/edit sources and their optional referring hostnames, activate
or deactivate them, and delete unused sources. Source keys are permanent. Sources
referenced by tracking links or events return 409 on deletion; deactivate them to
preserve historical attribution. Deactivation stops new short-link redirects and
new referrer matching, while existing short-link sessions keep their source. Referrer-only sessions use the current registry for each new event.

An article's Share & track panel creates links from active managed sources, with
optional campaign and placement labels. Publish the article first, then copy a
link such as `https://askandexplore.com/r/linkedin-comment-01`. Readers are redirected
to the clean article URL. Links can be enabled/disabled. `VITE_SITE_URL`
configures the website origin and defaults to `https://askandexplore.com`.

Source metrics use `/admin/analytics/sources` and `/admin/traffic-sources`;
link controls use `/admin/tracking-links`. The existing API client provides session
authentication, cancellation, rate-limit feedback, and private cache scopes.
Traffic errors show an unavailable state instead of fabricated zero counts.
Older counter-only views appear under lifetime views and are explained separately.
Direct visits and unmatched referrers remain visible in their own card. Sessions
are browsing sessions, not unique people, and grouped sessions should not be added
to calculate unique visitors.

Deploy the matching backend and website. The backend's single unapplied
`0005_pending_features` migration includes the source registry and analytics.
No migration was run for this dashboard work. Browser traffic collection still
requires the website/backend server-side analytics key configured as documented
in the backend's `docs/TRAFFIC_TRACKING.md`.

## Scheduled publication

Admins/editors can choose Schedule from a draft or new article, or Reschedule from
an existing scheduled article. The dialog uses the browser timezone, previews the
UTC timestamp, and accepts future times only. Edits are saved before the dedicated
schedule endpoint is called. A failed scheduling request preserves the saved draft
and shows the error; it does not claim the article was scheduled. New-article partial
failures reopen the schedule dialog on the saved draft.

Scheduled articles show their planned time on detail/edit pages and in article
lists. A Scheduled tab filters the list; the overview includes a Scheduled count.
Lists and counts refresh every 30 seconds. On the editor, use Refresh status to
load the latest server publication state after a scheduled article becomes due.
Unsaved edits must be saved or discarded before refreshing or cancelling, so they
are not overwritten. Authors can see the schedule but cannot change it.

Cancel schedule returns the article to draft through DELETE /articles/{id}/schedule.
Save & publish now overrides the schedule through the existing publish endpoint.
Saving ordinary edits keeps the existing schedule. Archived articles must be
restored to draft before scheduling; published articles must first be unpublished.

The dashboard uses POST /articles/{id}/schedule with scheduled_publish_at as an
ISO UTC timestamp. It never writes status=scheduled through the article PATCH API.
Automatic publication runs in the backend worker, not the browser; the default
poll interval is 30 seconds and requires a running backend process. Apply the
existing combined pending backend migration only when ready. No new migration is
needed for these dashboard controls and no migrations were run.

The website-link variable is VITE_SITE_URL. Do not configure API_USER/API_KEY in the dashboard: staff calls continue to use bearer authentication, including shared taxonomy reads. Keep consumer credentials only in the backend and public website server environments.

## Subscribers and contact messages

Administrators can open **Subscribers** and **Contact messages** from the sidebar.
Both lists support search, sorting, pagination, and manual refresh. Subscriber
search matches email; contact search matches name, email, or message text. Open
**Read message** to see the complete submission, reason, sender, related article
URL, and received time. The overview shows totals and the latest three records
for each list. Editors and authors cannot access these screens or overview cards.

These read-only views use the existing bearer-authenticated
`GET /admin/subscriptions`, `GET /admin/contact-messages`, and
`GET /admin/contact-messages/{id}` endpoints. The backend owns storage and access
control; no migration is introduced by this dashboard change.

## Article keywords

The SEO section on both create and edit pages includes Primary keywords and
Secondary keywords. Enter one phrase per line; each group supports up to 100
phrases of 1–300 characters. The dashboard sends `primary_keywords` and
`secondary_keywords` as separate arrays, loads saved values on edit, preserves
unchanged groups on PATCH, and sends `[]` to clear a group. These are separate
from tags. The backend must have its existing `0007_article_keywords` migration
applied before using the updated API; this dashboard change runs no migrations.

Author draft access follows the API's `created_by_id`, independently of the
selected byline author. Image uploads allow up to the backend default of 10 MiB;
server-side configured limits remain authoritative.

## Tool Analytics

Administrators and editors can open `/tool-analytics`; authors cannot access the
route or its navigation item. The overview includes an aggregate last-30-days
panel. Reports use the existing authenticated, uncached
`GET /admin/analytics/tools` endpoint and private user/role query scopes.

The report includes events, distinct browsing sessions, opens, successful
`generated` events, download clicks, and failures. Download clicks are attempts,
not verified file saves. Sessions are not unique people; grouped sessions can
overlap and must not be summed. API failures show unavailable states rather than
zero counts. The response is validated and unknown report fields are discarded.
No QR payloads, passwords, contact details, logo images, or raw event records are
requested or displayed.

Periods are rolling 7/30/90/365 days with explicit UTC timestamps, within the
backend's maximum 366-day window. Each refresh recomputes the rolling bounds.
Groups are paginated on the server; summary totals come directly from the API,
not from summing the visible page. Tool-option discovery follows all group pages.

`src/features/tool-analytics/registry.ts` owns labels, tool-specific filters, and
available breakdowns. Unknown tool IDs discovered in aggregate reports appear
automatically with common tool/action/day breakdowns and a readable fallback
label. A registry entry adds richer labels and filters without a new report page.
New metrics or new backend grouping dimensions still require a matching API
contract update. The current backend accepts `qr-generator` ingestion/filter IDs
only; adding another tool requires backend ingestion support as well as website
events. The dashboard alone cannot enable unsupported backend events.

QR breakdowns cover QR type, action, UTC day, PNG/SVG download format, error code,
logo usage, error correction, and export size. QR filters support type, download
format, and logo presence; choosing a download format selects the download action.

Deploy the matching backend with its existing `0008_tool_usage_events` migration
and website ingestion configuration. This dashboard change runs no migrations,
creates no database objects, and does not use or expose an ingestion secret.
