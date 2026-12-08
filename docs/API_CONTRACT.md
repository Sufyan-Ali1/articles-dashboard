# FastAPI integration map

Source inspected: `/Users/macbookm1pro/Personal Projects/Blogs_Backend`, Blog API 1.0.0. `openapi.json` is an export from `create_app().openapi()` using isolated test settings, without backend startup or database access. Backend service code was also inspected because OpenAPI does not describe every permission or transition invariant.

Every path below is relative to `VITE_API_BASE_URL`, which includes `/api/v1`.

| UI                                 | Existing API                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------ |
| Login and identity                 | `POST /auth/login`, `GET /auth/me`                                                   |
| Administrative article list/detail | `GET /admin/articles`, `GET /admin/articles/{id}`                                    |
| Draft creation/edit/delete         | `POST /articles`, `PATCH /articles/{id}`, `DELETE /articles/{id}`                    |
| Publication controls               | `POST /articles/{id}/publish`, `POST /articles/{id}/unpublish`                       |
| Archive and restore                | `PATCH /articles/{id}` with `status=archived` or `status=draft`                      |
| Classifications                    | `GET/POST /categories`, `/tags`, `/article-types`; `PATCH/DELETE /{collection}/{id}` |
| Request review                     | `GET /admin/article-requests`, `GET/PATCH/DELETE /admin/article-requests/{id}`       |
| Staff management                   | `GET/POST /users`, `GET/PATCH/DELETE /users/{id}`; DELETE deactivates                |
| Audit logs                         | `GET /admin-logs`, `GET /admin-logs/{id}`                                            |
| Profile updates for admins         | `PATCH /users/{current_user_id}`                                                     |
| Dashboard                          | Metadata and records from existing article/request administrative lists              |
| Preferences                        | Browser-local, no API                                                                |

## Query contracts

All list endpoints accept `page`, `page_size` (maximum 100), `sort`, and an optional `search` parameter. Search is functional only where a title/name/topic column exists. Audit logs do **not** support search despite sharing the base query schema. User search matches names, not emails; no unsupported role/active user filters are sent.

- Articles: title search; category/tag/type **slugs**; featured boolean; administrative status; timezone-aware publication bounds. Sorts: `title`, `created_at`, `updated_at`, `published_at`, `view_count` with optional `-` prefix.
- Classifications: name search; `include_inactive=true` only for admins. Sorts: `name`, `slug`, `created_at`, `updated_at`. Category trees and parent selections collect all pages before use.
- Requests: topic search; status; sorts `topic`, `status`, `created_at`, `updated_at`.
- Users: name search; sorts `name`, `email`, `role`, `created_at`, `updated_at`.
- Logs: `user_id`, `entity_type`, `entity_id`; sorts `created_at`, `action`, `entity_type`. No action filter or date filter exists.

## Writes and validation

Article payloads use `featured_image`, `featured_image_alt`, `article_type_id`, `category_ids`, `tag_ids`, `content_html`, and `schema` exactly as defined by FastAPI. They never include author IDs, views, or timestamps. Categories/tags replace sets when supplied. Unchanged fields are omitted on PATCH; nullable text and schema fields can be cleared with explicit `null`.

Drafts require title, nonempty serialized HTML, and an article type. Publication additionally validates active author/classifications and content on the backend. Admins/editors can publish archived records through the dedicated endpoint or restore them to draft first. Publishing and published-to-draft transitions never use a generic form PATCH.

Frontend validation covers field lengths, ASCII slug format, safe URLs, JSON validity, Schema.org context/types, bounded JSON-LD, and plain-text notes. It is a usability layer; FastAPI also performs HTML sanitization, encoded-markup validation, reference validation, and permission checks. Server validation errors are shown with safe field location information and request IDs, without echoing inputs.

## Capability boundaries

- Login sets an HttpOnly refresh cookie. `POST /auth/refresh` rotates it and returns the existing token envelope; `POST /auth/logout` revokes the session and returns 204. These three requests include credentials and `X-CSRF-Protection: 1`. Access tokens remain in memory. Reload restores the session before protected routing. The backend requires migration `0002_refresh_sessions` and credentialed CORS for the dashboard origin.
- Only admins can update user records, including their own name/email. Editors/authors have read-only profiles.
- Reviewer and audit actor fields are UUIDs. Admins can resolve them through authorized `/users` reads. Editors see the reviewer ID or their own known name.
- No statistics, backend settings, persistent drafts, revision history, automatic request-to-article generation, or scheduling API exists.
- Authenticated `POST /media/images` accepts raw image bytes and returns `data.secure_url` and `data.public_id`. Featured and inline images upload immediately. Unused managed images are cleaned up after a 24-hour grace period; saved article references protect shared images. Backend Cloudinary credentials and the media migration are required.
- Public article detail increments views. Dashboard preview never calls it.
- No ETag/version/precondition contract exists. The UI cannot promise conflict detection for concurrent editors.
- Backend errors are authoritative for last-admin protection, category cycles, inactive references, and conflicting slugs.
- Live backend smoke checks require a running API, approved CORS origin, and provisioned staff accounts. No backend or database files were modified.

## Reader submissions

Admin-only reader data uses `GET /admin/subscriptions`,
`GET /admin/contact-messages`, and `GET /admin/contact-messages/{id}`.
Both lists use the standard page envelope and `page`, `page_size`, `sort`, and
`search` parameters. Subscriptions support email search and sorting by
`created_at` or `email`. Contact messages search name/email/message and sort by
`created_at`, `name`, `email`, or `reason`. Descending sorts use a `-` prefix.
Contact reasons are `general`, `correction`, and `privacy`. There are no review,
delete, or subscriber mutation controls in the dashboard.

## Updated article contract

Article lists/details and create/update responses include `primary_keywords` and
`secondary_keywords`. POST accepts string arrays (default `[]`); PATCH preserves
omitted groups and clears groups with `[]`. Each group accepts at most 100
trimmed, nonblank strings of at most 300 characters. Legacy responses without
these fields initialize empty inputs. The dashboard never sends a comma-separated
string or null. Admin article responses expose `created_by_id` for ownership;
`author_id` selects an independent author profile. `/admin/authors` is already
integrated in the author picker. Media uploads now default to a 10 MiB input limit
and are converted by the backend to center-cropped 1600×900 WebP images.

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
