# Product management implementation report

Date: 2026-11-27; image architecture updated 2026-12-04. All database execution described here used the guarded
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

Only server-validated multipart image files can enter product mutations; arbitrary
permanent image URLs and pathnames are not accepted. Active products require an image and active category.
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

## 5. Final image architecture (updated 2026-12-04)

An authenticated ADMIN submits product fields and a File together through a
multipart Next.js Server Action. Authorization and field/version validation
precede image work. The existing image service validates byte length,
MIME/signature agreement and strict Sharp decoding, then uploads only optimized
WebP to one public Blob store. Permanent pathnames are server-generated UUIDs;
clients cannot attach arbitrary image URLs or storage paths.

Inputs: JPEG/PNG/WebP, at most 3 MiB, 6000 px per side and 24 million decoded
pixels. Animated/corrupt/truncated/unsupported files are rejected. Recommended
resolution is 1200 ? 1200. Output: WebP quality 82 inside 2000 ? 2000, retaining
aspect ratio/transparency, correcting EXIF orientation, removing metadata and
never upscaling. Native decode cache is disabled; decode concurrency and timeout
remain bounded. The action body budget remains 4 MB with ample multipart room.

Creation cleans new images after failed writes. Replacement checks the version
before upload and again in the transaction; failure cleans the replacement,
and success considers the previous object for cleanup. Removal persists first
and requires an inactive resulting product. Cleanup checks database references
before deleting; failures log pathnames for manual reconciliation. Codec and
storage operations run outside transactions. Existing URLs/pathnames/rendering
and catalog invalidation are retained; no schema migration is required.

The form uses local revocable object URLs, standard file selection, cancellation,
existing-image removal controls and a synchronous submission lock. Expected
storage/configuration errors return controlled Serbian feedback; transport and
body-limit rejection preserve the form and release the lock. Unchanged images
are not uploaded again. See [IMAGE_STORAGE.md](IMAGE_STORAGE.md) for setup and
recovery and [the image refactoring report](../IMAGE_UPLOAD_REFACTORING_REPORT.md)
for current verification and removed infrastructure.

## 6. File inventory

### Created in the original catalog update (retained files)

- `PROJECT_PLAN.md`
- `docs/PRODUCT_MANAGEMENT_REPORT.md`
- `e2e/catalog-management.spec.ts`
- `e2e/fixtures/catalog-navigation.ts`
- `src/components/ui/admin-pagination.test.tsx`
- `src/components/ui/admin-pagination.tsx`
- `src/features/admin-products/actions/product-actions.test.ts`
- `src/features/admin-products/components/product-form.test.tsx`
- `src/features/admin-products/components/product-image-input.tsx`
- `src/features/catalog/components/category-filter.test.tsx`
- `src/lib/list-query.test.ts`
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
anonymous upload authorization; same-origin/CSRF policies; valid JPEG/PNG/WebP,
3 MiB input bounds,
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

## 9. Historical checks from the original catalog update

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

No live Blob credentials were used. Actual public-store credentials, hosted
multipart limits, live upload/delete and Preview/Production cache behavior
require the Preview smoke test in IMAGE_STORAGE.md. Codec tests use real Sharp;
storage tests use adapters. No real email, deployment or production mutation was
performed. Current automated results are in
[IMAGE_UPLOAD_REFACTORING_REPORT.md](../IMAGE_UPLOAD_REFACTORING_REPORT.md).

## 11. Decisions and deployment requirements

Keep the Next.js modular monolith, current Prisma services, stable slugs,
transactional locks, optimistic versions and database pagination. Reuse the
existing Sharp and server Blob dependency without new packages. Images now use
one public store with server-only BLOB_READ_WRITE_TOKEN and BLOB_ENABLED=true.
No extra image schedule, payload flag, memory-tier increase or schema change is
needed. Existing local environment values and unrelated integrations are retained.
Production/Preview remain isolated. CRON_SECRET is still required for scheduled
late-order processing. Follow IMAGE_STORAGE.md to retire the former private
store manually after release verification and retirement of older deployments.
