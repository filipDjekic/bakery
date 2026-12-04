# Product image upload refactoring

Date: 2026-12-04. Scope: the `pekara/` Next.js modular monolith. Changes are local;
no push, deployment, production database operation or live Blob operation was run.
Existing local `.env` values, public assets, records, migration history and
unrelated integrations are preserved.

## Confirmed failure and previous architecture

The former preparation action called `stagingToken()` before returning an owned
temporary pathname. That function read `BLOB_STAGING_READ_WRITE_TOKEN` and threw
the untyped error `Private image staging is not configured.` if it was absent
or malformed. A working public-store token could not satisfy that requirement.
The browser depended on this extra action before issuing a scoped upload token
request and uploading an original to a private store. Product actions then read
the private original, optimized it, uploaded the public result and deleted the
temporary object. Abandoned originals required a separate scheduled collector.

## New architecture

```text
Admin file selection + local preview
  → one multipart Server Action
  → ADMIN authorization + product validation + expected-version check
  → server-side signature/MIME/container checks + bounded Sharp decode
  → oriented, metadata-free, aspect-preserving WebP
  → one PUBLIC Vercel Blob store
  → PostgreSQL URL/pathname/dimensions
  → existing cached catalog and next/image rendering
```

The existing `storeProductImage`, Blob adapter and product services are reused.
No dependency, storage provider, schema migration or new architectural layer was
introduced. Sharp, `@vercel/blob`, the 4 MB Server Action budget, public image
remote patterns, transaction locks, version checks, slugs and invalidation remain.

| Concern                            | Previous                                                   | Current                                            |
| ---------------------------------- | ---------------------------------------------------------- | -------------------------------------------------- |
| Blob stores / tokens required      | Public + private                                           | One public store/token                             |
| Browser upload/mutation steps      | Prepare action, token request, private PUT, product action | One multipart product action                       |
| Original limit                     | 10 MiB                                                     | 3 MiB                                              |
| Temporary ownership/token protocol | Required                                                   | Removed                                            |
| Image-specific HTTP routes         | Token endpoint + cleanup cron                              | None                                               |
| Extra image schedule               | Hourly                                                     | None                                               |
| Preview                            | Local object URL                                           | Local object URL with revocation                   |
| Server processing                  | Sharp                                                      | Same Sharp pipeline, strengthened container checks |

## Security and resource guarantees

All mutation entry points authorize ADMIN before reading/processing image data.
Existing Next.js origin/CSRF behavior remains in force. Permanent image URLs and
pathnames supplied by clients are ignored; the `image` entry must be a File.
Only server-generated `products/<uuid>.webp` pathnames are used and overwrites
are disabled. Credentials remain server-only.

Central configuration allows JPEG/PNG/WebP up to 3,145,728 bytes, 6000 px per
side and 24,000,000 decoded pixels. Sharp strictly decodes, corrects EXIF
orientation and produces quality-82 WebP inside 2000 × 2000 without upscaling.
Aspect ratio and transparency are retained; EXIF/GPS/XMP/ICC metadata is removed.
Animation, including single-frame APNG containers, corrupt/truncated content and
MIME/signature mismatch are rejected. JPEG now explicitly requires its final
marker because the real decoder was observed accepting its truncation.

Decoded-image caching stays disabled, with two active decodes per runtime and
a ten-second codec timeout. A maximum input raster is approximately 96 MB as
RGBA before codec overhead; these limits do not cap fleet-wide concurrency.
The recommendation is 1200 × 1200. A maximum-sized image plus conservatively
large Unicode fields, multipart framing and 64 KiB of additional action framing
fits below the unchanged 4 MiB body budget and standard Function payload limit.

The form retains its layout, accessibility, values, validation, local preview,
cancel/removal controls and synchronous submission lock. Standard FormData
contains the File, with no separate upload/progress subsystem. Controlled
Serbian errors cover validation and expected configuration/provider failures.
Transport/body-limit rejection is caught in the client and releases the lock.

## Storage/database consistency

Creation uploads before persistence and attempts reference-aware cleanup after
failed persistence. Replacement rejects already-stale versions before upload,
then retains the transactional compare-and-swap check after upload. A failed
write/conflict cleans only the replacement; a winning write considers the old
object for deletion afterward. Removal persists the inactive product first,
then considers its previous image for deletion. No Blob or codec work occurs
inside database transactions.

All lifecycle cleanup checks current `imagePathname` references before deleting.
A failed reference check retains the object. Cleanup/provider failures log
operator-reconcilable pathnames without raw provider responses or credentials.
Metadata-only edits preserve the existing references and do no image upload.
Tests also cover shared references and concurrent image replacements.

## Environment and removed infrastructure

Image storage now requires only:

```dotenv
BLOB_ENABLED="true"
BLOB_READ_WRITE_TOKEN="<public-store server token>"
```

With uploads disabled, existing images remain readable, inactive products can
be created without images, metadata edits continue and active-image rules stay
enforced. Removal can succeed with deferred, logged storage cleanup. Enabled
but missing/malformed runtime configuration returns a controlled image error;
production preflight still rejects invalid enabled configuration. Provider
credential failures are safely mapped at upload time.

Removed files:

- `src/server/images/staged-product-image.ts` and its unit tests.
- `src/features/admin-products/actions/prepare-product-image.ts`.
- `src/app/api/admin/product-images/route.ts` and its unit tests.
- `src/app/api/cron/product-images/route.ts`.

Removed the private-token schema/example requirement, temporary ownership and
expiry configuration, browser Blob client imports, private read/delete/list
operations, upload progress handling, image cleanup schedule and direct-upload
CSP connect origins. The late-orders cron, its authentication and shared Blob
dependency are preserved. Repository searches found no remaining staging code,
configuration or tests; historical names appear only in this report.

## Added and modified files

Added this report, `e2e/product-images.spec.ts`, and
`src/features/admin-products/components/product-image-input.test.tsx`.

Modified runtime code:

- `src/config/{limits,env,security-headers}.ts`, `next.config.ts`, `vercel.json`.
- `src/features/admin-products/actions/{create-product,update-product,product-action-error}.ts`.
- `src/features/admin-products/components/{product-form,product-image-input}.tsx`.
- `src/server/images/{blob-storage,validate-product-image}.ts`.
- `src/server/services/{create-product,update-product,replace-product-image}.ts`.

Modified existing tests:

- `src/config/{env,security-headers}.test.ts`.
- `src/features/admin-products/actions/product-actions.test.ts`.
- `src/features/admin-products/components/product-form.test.tsx`.
- `src/server/images/{blob-storage,validate-product-image}.test.ts`.
- `src/server/services/create-product.test.ts`.
- `tests/integration/{admin-products,product-image-upload}.test.ts`.
- `playwright.config.ts`, `scripts/start-e2e-server.mjs`, and
  `e2e/auth-freshness.spec.ts` allow the guarded test server to use an isolated
  `E2E_PORT` while preserving the default port and authentication assertions.

Updated `.env.example`, app/root README files, root `REFACTORING_REPORT.md`, and
`docs/{IMAGE_STORAGE,ARCHITECTURE,PRODUCT_MANAGEMENT_REPORT,VERCEL_ENV}.md`.
The isolated `.env.test` explicitly disables Blob so dotenv cannot inherit an
enabled integration flag from a developer's `.env`; its empty test token remains.
Existing `.env` values, package manifest/lockfile, schema, migrations, catalog
rendering and public storage configuration are unchanged.

## Executed verification

All commands use installed Node 24 and pnpm 12. On this Windows environment,
`pnpm.cmd --config.verify-deps-before-run=false` invokes the package scripts
without changing dependencies. Integration tests use only the guarded loopback
`pekara_integration_test` database on port 55432, with external integrations off.
Storage is mocked; image codec operations use real Sharp.

| Check                   | Actual result                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `pnpm lint`             | Passed                                                                               |
| `pnpm typecheck`        | Passed after regenerating ignored Next route types                                   |
| `pnpm test`             | 77 files / 353 tests passed                                                          |
| `pnpm test:coverage`    | Passed; 53.32% statements, 52.25% branches, 51.30% functions, 53.70% lines overall   |
| `pnpm test:integration` | 126 tests passed in the final full run; isolated PostgreSQL, mocked storage          |
| `pnpm schema:check`     | Passed                                                                               |
| `pnpm migration:check`  | Passed; existing graph retained                                                      |
| `pnpm format:check`     | Passed across the repository                                                         |
| `pnpm build:local`      | Passed with isolated seeded settings and integrations disabled                       |
| `pnpm build`            | Passed with isolated seeded settings and integrations disabled                       |
| `pnpm test:e2e`         | 26 Chromium tests passed (5.7 minutes), including the six-width screenshot/axe sweep |
| `pnpm test:a11y`        | 3 tests passed separately (24.5 seconds)                                             |
| Client bundle scan      | No Blob credential variable names or browser-upload imports in `.next/static`        |
| `git diff --check`      | Passed; final implementation diff reviewed                                           |

Initial focused failures exposed the missing JPEG completion check and a test
substring that incorrectly matched the word “unpadded”; both were corrected.
The first typecheck found stale generated route types for the removed endpoints;
`next typegen` regenerated them successfully. The initial local build compiled
and typechecked but failed on the existing footer clock read with an empty test
settings table after integration reset. The guarded E2E seed supplies the normal
application settings before production build/browser verification. No unrelated
footer or business logic was changed. An initial formatting run flagged only two
newly edited tests, which were subsequently formatted.
The first browser invocation found an existing server on port 3000 and did not
start tests. The harness now accepts `E2E_PORT`; final browser runs use port 3100
without touching that existing server. The client transport catch explicitly
rethrows Next.js control-flow errors so successful redirects remain intact.

The first partial production browser run exposed empty file-input placeholders
being serialized through React and a constructor-specific File check. The form
now omits empty placeholders, and the server accepts native multipart File values
without depending on one File constructor; string URLs remain rejected and all
content/byte/codec validation is unchanged. A constructor-mismatch regression and
metadata-only form assertion were added. That stale-build run was stopped to
rebuild after its product create/edit failures; it also showed cached navigation
fixtures persisting after those failed writes. The new binary-request assertion
was corrected because Chromium omits file bytes from postDataBuffer: actual
multipart headers, selected file identity and the post-decode server storage
result verify the image path instead. Existing assertions were retained. The final image test uses a visible role-based
price locator after navigation because Next retains the previous form in hidden
DOM; it verifies the persisted price before editing. It subsequently passed.
Windows-managed server teardown stalled, so final browser commands use the
existing E2E_EXTERNAL_SERVER=true mode with a manually owned, loopback-bound
production test server on port 3100. That test server is stopped explicitly after
verification. The final full browser run and separate accessibility run exited 0. Final browser
commands set E2E_PRODUCTION=true, E2E_PORT=3100 and E2E_EXTERNAL_SERVER=true.
The image-input layout screenshot was visually inspected.

## Remaining risks and release instructions

Automated checks do not verify live Vercel Blob credentials, provider availability,
hosted multipart behavior or hosted cache invalidation. Perform the Preview smoke
test in [docs/IMAGE_STORAGE.md](docs/IMAGE_STORAGE.md) with an independent public
store before release. Invalid originals are rejected before storage adapter invocation.

The pinned Next.js framework rejects oversized action bodies before invoking
application code; its fetch-action error path currently uses HTTP 500 for this
framework-level rejection. The form catches that response and displays controlled
feedback. Normal 3 MiB submissions fit the budget. No framework internals or
infrastructure limits were changed to alter that behavior.

A process termination, lost upload response or failed deletion may leave an
orphan. Reconcile logged/candidate pathnames against database references before
manual deletion; never remove a referenced asset. After an ambiguous product
response, refresh and inspect persistence before retrying creation.

Deploy through the normal reviewed owner process with the existing public token
and `BLOB_ENABLED=true`; preserve auth/origin and late-order cron settings.
No migration or reprocessing is required. Verify create, render, replacement,
conflict and removal in Preview, then verify the release. Retire the old private
store/token manually only after old deployments and rollback candidates no
longer require it, its former retention period has elapsed and contents/backups
have been reviewed. Keep the public store and all current references. This work
does not retire or delete remote infrastructure automatically.

The task-owned browser server and isolated PostgreSQL process were stopped after
verification; test database files were retained. No existing development server
was stopped. Final repository formatting and diff checks passed.
