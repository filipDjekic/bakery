# Product management implementation report

Date: 2026-11-27. All database execution described here used the guarded
loopback `pekara_integration_test` database. No production data, deployment or
live Blob store was modified.

## 1. Initial status and findings

The repository already had role authorization, shared product schemas, exact
integer price parsing, preserved forms, transactional catalog locks, optimistic
versions, stable generated slugs, public cache invalidation, safe image
replacement and database offset pagination. These were retained.

Missing/inconsistent behavior included Cyrillic slug transliteration; image
checks that inspected headers without decoding; a 3 MiB image ceiling with no
optimization; fixed 25-row catalog admin pages; product ordering by update time;
order search limited to order number; incomplete pagination controls; category
counts materialized as product arrays; and public chips without adaptive mobile
selection. `PROJECT_PLAN.md` was absent and has been added as an architecture
reference describing the actual implementation.

## 2. Product creation: before and after

The existing ADMIN-only action/service flow remains. Creation now validates the
same Zod schema in the browser and server before publishing. Missing/empty
numeric fields and markup names are rejected. RSD still uses integer/BigInt
conversion, including `0,29` → 29 minor units. Serbian Latin/Cyrillic names
normalize into URL-safe slugs; existing numeric collision suffix allocation is
retained, with bounded retries and a readable slug field error on exhaustion.
Renames preserve the stored slug.

Only owned staged uploads can enter product mutations; arbitrary existing image
URLs are not accepted. Active products require an image and active category.
Unavailable products retain disabled ordering and fresh checkout validation.
Create success invalidates public catalog tags/paths and redirects with the
existing flash feedback. Validation/upload/database failures preserve form
values and show field errors; the existing synchronous submission lock prevents
repeated clicks. Image removal is permitted only on inactive products. Editing,
activation, availability, version conflicts and safe replacement remain covered
by regression tests.

Actual PostgreSQL tests verify persistence of all supported fields, exact price,
Cyrillic slug generation, visibility through the public query, deactivation
hiding, and stable slugs after rename. Public-query integration tests use the
existing Next cache adapter; hosted cache behavior is a separate release check.

## 3. Pagination strategy

| List       | Default | Filters                                     | Stable sorting                        |
| ---------- | ------- | ------------------------------------------- | ------------------------------------- |
| Products   | 20      | name, category, active, available           | category sort, product sort, name, ID |
| Categories | 20      | name, active                                | sort, name, ID                        |
| Orders     | 25      | number/name/phone, status, local date range | createdAt descending, ID descending   |

All use PostgreSQL offset pagination with Prisma Next's `offset`/`limit` (the
installed equivalent of skip/take), filtered counts and a server maximum of 100. Allowed sizes are 10/20/25/50/100. Results expose the requested flat typed
metadata and `items`; existing nested pagination/order aliases are retained.
Malformed parameters normalize safely; out-of-range pages clamp to the last
page; empty results use page one and a 0–0 range.

The reusable `AdminPagination` supplies previous/next, first/last numbered
links, bounded ellipses, current-page labels, size selection, totals and ranges.
URLs preserve filters, history and refresh state. Filter/size changes reset the
page; search is debounced and unchanged queries avoid navigation. The active
operational queue preserves its existing ten-order pickup-first workflow, with
shared navigation but no size selector. Historical return links retain page
size. Polling refreshes the current URL every 15 seconds; a fresh NEW-order count
links to new work from any history page. Full formatted phone inputs are
normalized using the existing phone helper.

## 4. Public categories

Desktop keeps visible chips through ten categories with bounded horizontal
scrolling; larger lists use an accessible native select. A ResizeObserver uses
actual chip overflow on narrow containers, so long labels also trigger a
select. Both provide `Sve kategorije`. Selected category remains derived from
server/URL props, including browser back/forward; local state controls layout
only. Active categories, configured ordering, server rendering/filtering,
empty categories, invalid/inactive-slug 404 behavior, details and cart controls
are retained. No public catalog pagination or client catalog request was added.

Screenshots from the browser suite were visually inspected at 320/375 px public catalog, 1440 px public catalog with many categories, and 1440 px admin product widths. The full existing screenshot/axe sweep
also exercised 320/360/390/768/1024/1440 px across 13 routes.

## 5. Final image architecture

Originals upload browser → PRIVATE Blob staging using short-lived scoped tokens
issued by an ADMIN-only same-origin route. Tokens enforce formats, 10 MiB,
ownership, 15-minute expiry and no overwrite; multipart is rejected. The action
receives only fields/pathnames. The server checks ownership and bounded private
reads, signatures, MIME agreement and actual Sharp decoding before public
storage. No original is publicly served.

Inputs: JPEG/PNG/WebP, 10 MiB, at most 6000 px per side and 24 million decoded
pixels; animated/corrupt/unsupported input is rejected. Recommended 1200 × 1200,
minimum recommended 600 × 600. Output: WebP quality 82 within 2000 × 2000,
preserving aspect/alpha, no upscaling, corrected EXIF orientation and stripped
metadata/GPS. The decoded-image cache is disabled.

New images upload before DB writes. Failed writes clean the new asset; old
images delete only after successful update/removal. Private staging cleanup runs
in `finally`; interrupted/abandoned objects older than 24 hours are collected by
an authenticated hourly job, bounded to 2000 listed objects per invocation.
Failures log pathname candidates for operator reconciliation. The legacy raw
file Server Action was removed, reusing the existing server storage service
behind the staging flow.

The Server Action body budget stays 4 MB. Direct Blob upload avoids relying on
Vercel's default 4.5 MB payload budget or its opt-in 20 MiB public beta requiring
4 GB performance memory. Sources:
[Function limits](https://vercel.com/docs/functions/limitations),
[20 MiB beta](https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib),
[supported client uploads](https://vercel.com/docs/vercel-blob/client-upload).

## 6. File inventory

### Created (19)

- `PROJECT_PLAN.md`
- `docs/PRODUCT_MANAGEMENT_REPORT.md`
- `e2e/catalog-management.spec.ts`
- `e2e/fixtures/catalog-navigation.ts`
- `src/app/api/admin/product-images/route.test.ts`
- `src/app/api/admin/product-images/route.ts`
- `src/app/api/cron/product-images/route.ts`
- `src/components/ui/admin-pagination.test.tsx`
- `src/components/ui/admin-pagination.tsx`
- `src/features/admin-products/actions/prepare-product-image.ts`
- `src/features/admin-products/actions/product-actions.test.ts`
- `src/features/admin-products/components/product-form.test.tsx`
- `src/features/admin-products/components/product-image-input.tsx`
- `src/features/catalog/components/category-filter.test.tsx`
- `src/lib/list-query.test.ts`
- `src/server/images/staged-product-image.test.ts`
- `src/server/images/staged-product-image.ts`
- `src/server/images/validate-product-image.test.ts`
- `src/server/services/create-product.test.ts`

### Modified (48)

- `.env.example`
- `README.md`
- `docs/ARCHITECTURE.md`
- `docs/IMAGE_STORAGE.md`
- `docs/VERCEL_ENV.md`
- `e2e/customer-order.spec.ts`
- `next.config.ts`
- `package.json`
- `pnpm-lock.yaml`
- `src/app/(public)/porudzbina/[orderId]/page.tsx`
- `src/app/admin/(protected)/categories/page.tsx`
- `src/app/admin/(protected)/orders/page.tsx`
- `src/app/admin/(protected)/products/page.tsx`
- `src/components/ui/list-filters.tsx`
- `src/components/ui/list-pagination.tsx`
- `src/config/env.test.ts`
- `src/config/env.ts`
- `src/config/limits.ts`
- `src/config/security-headers.ts`
- `src/features/admin-orders/components/active-order-queue.tsx`
- `src/features/admin-orders/components/admin-orders-views.test.tsx`
- `src/features/admin-orders/components/order-filters.tsx`
- `src/features/admin-orders/components/orders-history.tsx`
- `src/features/admin-orders/components/orders-pagination.tsx`
- `src/features/admin-orders/lib/order-return.ts`
- `src/features/admin-products/actions/create-product.ts`
- `src/features/admin-products/actions/product-action-error.ts`
- `src/features/admin-products/actions/product-form-values.ts`
- `src/features/admin-products/actions/update-product.ts`
- `src/features/admin-products/components/product-form.tsx`
- `src/features/catalog/components/catalog-browser.tsx`
- `src/features/catalog/components/catalog-components.test.tsx`
- `src/features/catalog/components/category-filter.tsx`
- `src/lib/list-query.ts`
- `src/lib/slug.test.ts`
- `src/lib/slug.ts`
- `src/server/images/validate-product-image.ts`
- `src/server/queries/admin-categories.ts`
- `src/server/queries/admin-orders.ts`
- `src/server/queries/admin-products.ts`
- `src/server/services/update-product.ts`
- `src/validation/product.test.ts`
- `src/validation/product.ts`
- `tests/integration/admin-list-search.test.ts`
- `tests/integration/admin-order-queries.test.ts`
- `tests/integration/admin-products.test.ts`
- `tests/integration/product-image-upload.test.ts`
- `vercel.json`

### Removed (1)

- `src/features/admin-products/actions/upload-product-image.ts`

## 7. Migrations and indexes

No schema/index changes or new migrations were needed. Existing category
active/sort/name/ID, product category/active/available/sort, and order
status/date/ID indexes were reviewed. Parameterized SQL is used locally for the
product/category sort join because Prisma Next ORM cannot order by a related
field. Category product counts use scalar reduction and a single grouped query
for active counts rather than loading product arrays. No N+1 query, client
slice pagination, Redis, external search or WebSockets were added.

The local cluster began at an older committed migration marker; the existing
guarded test migration script applied the repository's pending migrations to
that test database. No production migration command or db push was run.

## 8. Regression tests

New unit/component coverage includes bounded pagination and controls; URL/size
changes; measured long-label overflow and many-category dropdowns; Cyrillic
slugs; exact-price/preserved/repeated product form submission; ADMIN/STAFF/
anonymous upload authorization; same-origin/token policies; ownership and
bounded stream reads; staging expiration; valid JPEG/PNG/WebP, >3 MiB input,
dimensions/pixels/corruption/spoofing/unsupported input; WebP resize/metadata/
orientation/alpha/no-upscale; DB-failure cleanup; duplicate-slug retry limits;
and replacement ordering.

PostgreSQL tests extend all three list page sizes/counts/sorting/search,
formatted phone lookup, aggregate category counts, all-field product
persistence, public visibility and stable rename behavior. Existing authorization,
checkout, concurrency and order workflow tests remain enabled. The new
Playwright fixture creates only guarded test data and covers list sizes/history,
refresh, polling URL preservation, mobile keyboard category selection and
overflow. Existing customer checkout now waits for its actual slot response,
avoiding a cold-development compile race. Order confirmation explicitly waits
for a request before querying live data, fixing an observed Next prerender error.

## 9. Executed checks

Completed verification:

- `pnpm lint` and `pnpm typecheck`.
- `pnpm test`: 74 files / 310 tests passed.
- `pnpm test:integration`: 122 tests passed against real isolated PostgreSQL.
- `pnpm build`: successful optimized production build, explicitly launched with
  the guarded localhost test DB and integrations disabled.
- `pnpm schema:check` and `pnpm migration:check`.
- `E2E_PRODUCTION=true pnpm test:e2e`: all 25 Chromium tests passed (4.1 minutes), including the six-width screenshot/axe sweep and checkout.
- Final screenshot-artifact path rerun: `playwright test e2e/catalog-management.spec.ts`, 1 test passed. Screenshots use the standard ignored Playwright output directory.
- Changed-file Prettier check: passed.
- `git diff --check`: passed.
- Full `pnpm format:check`: failed on 192 unchanged existing files; none of the
  changed files were flagged. Unrelated files were left untouched.

The isolated PostgreSQL cluster started for these checks was stopped after
verification; its files were retained. The final changed-file formatter check
covered all 65 formatter-supported changed files.

Earlier runs found and resolved incorrect order defaults, component router test
fixtures and an isolated DB test lacking settings. The first complete dev
Playwright run finished 23 passed / 2 failed (new success-message locator matched
both toast and inline message; cold checkout slot response had not arrived).
Those tests have been corrected without removing assertions. The dev server
also stalled during Windows teardown and its verified test-owned process tree
was stopped. The final production browser run passed all 25 tests, and the final database run passed all 122 tests. Initial failed runs are retained here for transparency and are superseded by these completed checks.

## 10. Remaining unverified operations

No live Blob credentials were used. Actual private/public store access, scoped
upload roundtrip, provider-side limits, CORS/CSP under hosted origins, live Blob
delete, scheduled cleanup invocation and Preview/Production cache behavior
require the documented Preview smoke test. Storage tests use adapters; decoded
image tests execute the real Sharp codec. No real emails were sent. No deployment
was attempted. Existing format debt is outside this change.

## 11. Decisions and reasoning

Preserve Prisma Next and service transactions instead of introducing another
repository/ORM layer. Use database offsets at the current scale. Preserve
existing working unique suffix allocation and slug immutability. Reuse the
existing safe storage/replacement services, adding private staging rather than
sending 10 MiB through a small Function payload budget. Sharp is the sole new
runtime dependency, needed for authoritative decode, safe pixel limits,
orientation, metadata stripping and optimization. Use a native accessible
select because no Radix/shadcn select dependency currently exists; retain chips
where labels fit. Reuse polling with route refresh instead of new infrastructure.

## 12. Deployment requirements

Set server-only `BLOB_STAGING_READ_WRITE_TOKEN` for a separate PRIVATE store in
both Production and Preview, alongside each environment's PUBLIC
`BLOB_READ_WRITE_TOKEN`. `BLOB_ENABLED=true` now validates both. Never prefix
these secrets with NEXT_PUBLIC. Keep origins correctly configured and retain
`CRON_SECRET` for the new hourly `/api/cron/product-images` schedule. Preview
scheduling must be exercised manually/externally if not supplied by the host.
Production and Preview must use independent databases and stores. Install from
the updated lockfile including Sharp's platform package. No larger Function
payload flag, memory-tier change, schema migration or destructive reset is
required for this change. Complete the hosted smoke checks before enabling
uploads for real administrators.
