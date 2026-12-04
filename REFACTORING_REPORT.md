# Refactoring and technical debt remediation report

1 December 2026. Application: `pekara/`. All database-changing verification
used guarded loopback test databases. Nothing was deployed, pushed, or applied
to development/production data. The initial uncommitted work, including deleted
instruction files and existing product-management changes, was preserved.

## Executive summary

Checkout now separates availability, submission/recovery, conflict resolution
and contact/recovery presentation. Order creation delegates pickup validation
and pure item/snapshot/total calculation while keeping authoritative reads,
locks and all persistence in its original transaction. Confirmed cart,
ambiguous-response, stale-response, image-completeness and notification retry
defects were fixed. Formatting is enforced in CI. Both Prisma clients remain;
their safe consolidation gates are documented in
[PRISMA_CONSOLIDATION.md](pekara/docs/PRISMA_CONSOLIDATION.md).

No runtime/development dependency was added or upgraded by this remediation.
Sharp was already present in the user's working tree. The lockfile and schema
history remain unchanged from that starting point.

## Initial assessment and review scope

Inspected the repository structure, package/lockfile, Next/Vitest/Playwright and
CI configuration, schemas/generated projections, migration graph/guards,
checkout/cart modules, and the services, repositories, queries, HTTP and error
modules. Reviewed architecture, functional remediation, performance, product
management, image storage, migration and environment documentation. There was
no available `AGENTS.md` or `PROJECT_PLAN.md` in this working tree; the former
was already deleted by the user. No deleted instructions were restored.

Baseline checks: lint and TypeScript passed; **310 tests in 74 unit/component
files** and **122 PostgreSQL integration tests** passed. The original
`format:check` failed on **190 files**, rather than the historical report's 198. Baseline build/coverage/browser checks were not repeated before editing;
their actual final executions are listed below.

The architecture already had strong transaction/locking, idempotency,
authorization, historical pricing and notification fencing guarantees. Debt was
concentrated in large orchestration components, unsafe response narrowing,
duplicated persistence/policy helpers, inconsistent cart validation and format
enforcement. This work extends the current implementation rather than treating
old reports as a description of the current tree.

## Confirmed defects and priorities

| Finding                                                         | Severity | Root cause and implemented correction                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ambiguous checkout errors could lose recovery                   | High     | A type guard accepted any string as a known error code. Unknown codes could clear the pending request. Shared Zod response schemas now enumerate known codes; unknown/malformed errors and all 5xx responses remain recoverable with the original key/payload.                                                          |
| Sale-unit changes could reinterpret quantities                  | High     | Adding an existing product merged quantities while replacing its unit. Different effective units now require removing/re-adding the product; null and `komad` retain their existing equivalence.                                                                                                                        |
| New cart additions could be consumed by an old confirmation     | Medium   | Reconciliation checked only product/price/quantity. It now also checks effective units and a persisted optional line ID, preserving removed/re-added identical products. Legacy carts remain readable.                                                                                                                  |
| Responses from an unmounted checkout could mutate recovery/cart | Medium   | The prior instance retained asynchronous callbacks after remount. Submission results now respect ownership by the mounted instance; its replacement recovers the durable original request. Availability cleanup also invalidates the old controller identity.                                                           |
| Runtime and persisted cart validation differed                  | Medium   | Price updates allowed values that additions rejected, and aggregate arithmetic could become unsafe. Shared predicates enforce the same safe integer, item and aggregate limits across mutations, persistence and recovery snapshots. Invalid recovery storage is removed; valid expired submissions remain recoverable. |
| Truncated PNGs could pass strict Sharp processing               | Medium   | The real decoder tolerated a missing final IEND byte after complete pixels. Require a complete PNG terminator and exact WebP RIFF length as framing checks, in addition to actual strict decoding. No custom decoder was introduced.                                                                                    |
| Parallel image work was insufficiently bounded                  | Medium   | Per-file bounds did not bound simultaneous native allocations or processing time. Allow two active decodes/input reads per runtime and set a 10-second Sharp processing timeout; release capacity on every failure.                                                                                                     |
| Email recovery bypassed a sibling's backoff                     | Medium   | Eligibility was selected per delivery but sending retried all recipients for its order. Cron now sends only the eligible delivery IDs. Staff/cron share terminal, lease, payload, attempt-limit and provider-window rules.                                                                                              |
| Cron budget was checked only between whole batches              | Medium   | A late-order batch could start more transactions after its invocation budget. Check before every candidate transaction and before notification claims; report unfinished late-order work through `hasMore`.                                                                                                             |
| Upload unit fixture depended on outer application origin        | Low      | The fixture sent localhost while CI can set 127.0.0.1. Its trusted origin is now explicitly scoped/restored in the test; authorization/CSRF assertions remain unchanged.                                                                                                                                                |
| Auth generation omitted its historical formatting step          | Low      | Plain pinned CLI output differed from committed generated code in formatting only. The new explicit `prisma:generate:auth` command pins 7.10.0, applies the historical formatter configuration and checks the projection; all 13 generated files reproduce the original bytes.                                          |

Added regression coverage includes unknown/5xx transport envelopes, remount races,
expired recovery snapshots, same-product re-addition/persistence, unit changes,
unsafe prices/totals, corrupt/truncated JPEG/PNG/WebP pixel data, readable
metadata with corrupt PNG content, concurrent decoder capacity release, pure
snapshot/conflict/overflow rules, exact PostgreSQL constraints, notification
policy boundaries, sibling backoff and expired cron deadlines. Existing
checkout/concurrency/auth/catalog/lateness/retry assertions were retained.

## Findings not reproduced and preserved behavior

- Header-only image validation was **not** the current implementation: the
  existing uncommitted change already performed Sharp decode/re-encode,
  metadata stripping and orientation correction. The missing-PNG-tail test
  exposed a narrower real defect, which is now fixed.
- Existing baseline tests already covered same-key concurrent order creation,
  duplicate/ambiguous requests, recovery after slot expiry, lock-delayed pickup
  validation, unavailable/price/unit conflicts, catalog optimistic versions,
  lateness/status transitions and notification attempt fencing. Those guarantees
  were preserved and exercised again against PostgreSQL.
- No public-order customer contact exposure or request-controlled authorization
  bypass was reproduced. Public confirmation still projects order/item/bakery
  data without customer contacts, note or internal notification payloads.
  Injectable authorizers remain server-side test/internal dependencies, with
  authenticated entry points and production defaults unchanged.
- Customer names retain the documented **1–100 trimmed-character** rule. The
  functional report explicitly records it; no available plan established a
  two-character minimum. No unresolved business rule was silently changed.

## Implementation and architectural decisions

The checkout form keeps React Hook Form/Zod form state, accessible field/root
errors and composition. `use-pickup-availability` owns fetching, cancellation,
stale response checks and focus/periodic refresh. `use-checkout-submission`
owns synchronous submission locking, keys, persisted pending requests,
rate-limit delays, recovery and confirmation navigation. `use-checkout-conflicts`
owns cart conflict acceptance/removal. Contact fields and recovery UI have small
presentation components. Serbian Latin copy, public URLs, layouts and ARIA
relationships are retained.

Order pickup validation takes the caller's transaction explicitly. Settings,
hours and product reads remain after the same locks; immutable snapshots,
integer totals, order/items/history and notification snapshots still commit
together. Scheduling remains after commit, with the durable pending-notification
fallback. `OrderDomainError` and `OrderItemSnapshot` are independent of service/
repository initialization, with compatibility re-exports for existing callers.

Five equivalent varchar helpers now share one persistence codec helper. The
status-change helper intentionally retains its distinct AppError semantics.
Unique-constraint detection shares structured PostgreSQL code/name handling,
with exact constraint-specific domain mapping. Shared status tuples drive
schemas, and one timestamp helper preserves strictly increasing millisecond
versions. Identical product-list and pickup-settings invalidations are shared;
update-product/category/profile invalidation paths retain their distinct scopes.
Unused order-item loading in staff retry and the action's ignored slug input
were removed. The legacy service slug option remains explicitly documented for
callers; stored slugs are still immutable.

The Prisma 8 RC domain pool retains the driver's default maximum of 10 and its
5-second connection/10-second idle timeouts; auth explicitly limits its pool to 5. The RC's current type only supports those timeout options, so an unsupported
max option was not cast into it. Missing database URLs now fail immediately in
both client entry points. Both clients remain because the installed Better Auth
adapter uses model methods/metadata and interactive `$transaction` that the
contract ORM does not expose. No cross-client transaction was introduced.

### Entry-point size measurements

| File                 | Before                  | After                  |
| -------------------- | ----------------------- | ---------------------- |
| Checkout form        | 659 lines / 21695 bytes | 223 lines / 6789 bytes |
| Create-order service | 311 lines / 9588 bytes  | 160 lines / 5166 bytes |

These are entry-point sizes, not a claim that extracted code disappeared or
that runtime latency improved. Aggregate code includes explicit module contracts
and additional regression tests. Standard varchar implementations went from five
copies to one; staff/cron notification eligibility now has one policy source.

## Image security and resource bounds

JPEG, PNG and WebP inputs remain supported with MIME/content agreement, a 3 MiB
input limit, 6000 px per side and 24 million decoded pixels. Actual byte length,
format and channels are bounded before decode/output. Strict warning failures,
no decoded-image cache, orientation correction, stripped metadata and the
existing 2000 px/WebP quality-82 output behavior remain. Native processing has a
10-second timeout and two active decodes per runtime, with immediate Serbian
feedback when busy. These limits bound work per runtime; they are not an OS-level
process memory cap or a fleet-wide concurrency limit.

Authorization still precedes reads/uploads. Blob pathname generation, public
storage, failed-database cleanup and deletion of unreferenced old images only
after the winning write are retained. The image flow was simplified to one public
store and multipart Server Actions; see [the current image report](pekara/IMAGE_UPLOAD_REFACTORING_REPORT.md). Tests use the
real Sharp codecs and controlled storage/provider boundaries. Constructor safety
options follow [Sharp's documentation](https://sharp.pixelplumbing.com/api-constructor/).

## Formatting, reproducibility and review separation

Prettier, root/app EditorConfig and Git attributes agree on LF/2-space source
formatting. Generated clients/contracts, migration bundles/snapshots, lockfiles
and recorded performance output are excluded from formatting. Hand-authored
Prisma runtime/seed code is included. CI now runs `pnpm format:check`, covering
application files, root report/README and GitHub workflows.

No existing changes were staged, reset or committed. The initial working files
and patch are saved under `pekara/.cache/refactoring-baseline/`; the functional
stage was also captured before bulk formatting. Separately reviewable patches
are under `pekara/.cache/refactoring-final/formatting.patch` and
`functional.patch`. They are relative to the initial **working tree**, which
already included the user's edits: apply formatting first, then functional
changes, to that exact baseline. The functional patch uses a normalized baseline
to keep formatting noise out of semantic review. These local evidence files are
ignored, not application source. No migration or generated-client formatting
changes were retained. **74 protected schema/generated/migration/lock files
match their initial bytes.**

Both patches were checked and applied to an isolated copy of the starting tree.
The result matches all 207 changed/added files with the configured LF
normalization. Git canonicalizes text line endings, so line-ending-only changes
can be represented by the attributes rather than separate text hunks.

Active README/architecture/performance links to unavailable plan/performance
reports were corrected. Older remediation reports retain their historical
execution figures; this report supersedes their description of current format
debt. Playwright now ignores generated/cache directories: local backup copies
are not tests. Discovery verifies exactly 25 intended browser tests in 7 files.

## Actual verification

Commands were executed from `pekara/` with Node 24.21.0 / pnpm 12.4.1. pnpm
uses `--config.verify-deps-before-run=false` for the installed environment.
Unit and coverage runs use `--maxWorkers=2`. Build/browser environments explicitly
use the guarded test database and disable live email/Blob/Sentry integrations.

| Check                         | Actual final result                                                                                                         |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                   | Passed (24.5 s)                                                                                                             |
| `pnpm typecheck`              | Passed (15.4 s)                                                                                                             |
| `pnpm format:check`           | Passed (11.1 s)                                                                                                             |
| `pnpm test`                   | Passed (184.2 s); 337 tests in 78 files, no skips                                                                           |
| `pnpm test:coverage`          | Passed (192.8 s); 337 tests; statements 52.63%, branches 50.68%, functions 51.05%, lines 52.99%                             |
| `pnpm test:integration`       | Passed (181.6 s); 124 tests, no failures/skips                                                                              |
| `pnpm test:e2e`               | Passed (298.2 s); all 25 intended tests, no skips                                                                           |
| `pnpm test:a11y`              | Passed (19.8 s); all 3 tests, no skips                                                                                      |
| `pnpm build`                  | Passed (111.0 s); optimized Turbopack production build                                                                      |
| `pnpm schema:check`           | Passed (2.4 s)                                                                                                              |
| `pnpm migration:check`        | Passed (12.2 s)                                                                                                             |
| `pnpm migration:replay`       | Passed (34.0 s); fresh unique test DB created, verified, removed                                                            |
| Data-bearing upgrade verifier | Passed; preparation stages, missing history, terminal totals, readiness, item snapshots, legacy leases and repeat execution |
| `pnpm prisma:generate`        | Passed (5.7 s); emitted contract matches initial artifacts                                                                  |
| `pnpm prisma:generate:auth`   | Passed (4.9 s); pinned 7.10.0 plus the historical formatting step reproduces all 13 original files                          |

The mobile (320 px) and desktop (1440 px) checkout screenshots from the final
six-width browser sweep were also visually inspected. The coverage figures
describe instrumented unit/component execution; PostgreSQL
integration and browser suites are separate and are not included in those
percentages. No coverage threshold was lowered or assertions removed. No latency,
heap or throughput improvement is inferred from successful tests or smaller
orchestration files.

Raw logs, command exit codes/durations, inventory, patches and coverage output
are in ignored local evidence directories. Earlier failed runs were retained:
the cart arithmetic regression initially had an unsafe fixture setup; truncation
tests exposed the real PNG-tail issue; CI-like origin variables exposed the
upload test's implicit origin. Each was corrected and rerun. The first browser
run was interrupted after discovering cache backup copies; the final run uses
only intended tests. None of these earlier attempts is counted as a pass.

## Remaining debt, business decisions and release considerations

- Unit-only coverage remains roughly 53% of lines; database services have real
  integration coverage but are not all instrumented in the unit report. Add
  meaningful behavior coverage as those services change; no claim of exhaustive
  security/path coverage is made.
- Prisma RC compatibility and per-instance connection budgets remain operational
  risks. Follow the linked consolidation strategy before removing either client,
  changing adapters or upgrading ORM dependencies. Never rewrite history or use
  schema push/reset on production.
- Uncertain checkout requests and their keys intentionally have no arbitrary
  age-based eviction: slot expiry does not prove that an order failed. A future
  retention/pruning policy requires an explicit server receipt/retention contract.
  Blocked/quota-exhausted sessionStorage still cannot guarantee refresh recovery;
  mounted recovery remains available. Independent browser sessions have separate
  submission contexts. No server order/idempotency records were purged.
- Notification attempts outside the existing conservative 23-hour retry window,
  missing original payloads and exhausted attempts require operator/provider-log
  review. Original emails remain snapshots. Deadline checks bound new work
  between items; an already-running SQL lock wait or provider call can outlive
  the soft invocation budget. A hard runtime cancellation design was not added.
- Preserve the existing 15% missed-pickup policy, including customer lateness
  after preparation completed. Whether to limit compensation to bakery delay
  remains a business decision. The customer-name minimum remains one character
  unless a new documented requirement explicitly changes it.
- Local verification uses PostgreSQL 18 rather than CI's PostgreSQL 17 image.
  Docker was not needed. Windows required an approved test-cluster launch and
  explicit ownership/cleanup of the hidden production test server and interrupted
  test process tree. Tests never used a development/production database.
- Live Blob/Resend/Sentry, hosted cache invalidation, scheduler delivery and
  provider credentials were not exercised. Use the existing Preview smoke
  procedures before production enablement; no real messages were sent.
- Before release, review both semantic and formatting patches, run CI on a clean
  checkout, retain the frozen lockfile/platform Sharp binary, size database pools,
  and monitor image-busy feedback, checkout recovery and notification backlogs.
  This change requires no new schema migration or infrastructure. No deployment
  or production migration was performed.

## Exact file inventory relative to the starting working tree

This excludes pre-existing user edits that this task did not change. Pure
formatting is determined by comparing the final files to the initial files
normalized with the final formatter configuration. Files with semantic changes
may also have formatting changes; the separate patches isolate those layers.

### Added (23)

```text
.editorconfig
.gitattributes
REFACTORING_REPORT.md
pekara/docs/PRISMA_CONSOLIDATION.md
pekara/src/features/cart/lib/cart-validation.ts
pekara/src/features/checkout/components/checkout-contact-fields.tsx
pekara/src/features/checkout/components/checkout-recovery.tsx
pekara/src/features/checkout/hooks/use-checkout-conflicts.ts
pekara/src/features/checkout/hooks/use-checkout-submission.ts
pekara/src/features/checkout/hooks/use-pickup-availability.ts
pekara/src/features/checkout/lib/pending-submission.test.ts
pekara/src/lib/version.ts
pekara/src/server/cache/invalidate-catalog.ts
pekara/src/server/database/constraint-error.test.ts
pekara/src/server/database/constraint-error.ts
pekara/src/server/database/varchar.ts
pekara/src/server/email/notification-policy.test.ts
pekara/src/server/email/notification-policy.ts
pekara/src/server/errors/order-domain-error.ts
pekara/src/server/services/order-items.test.ts
pekara/src/server/services/order-items.ts
pekara/src/server/services/order-pickup.ts
pekara/src/validation/checkout-responses.ts
```

### Functionally/configurationally modified (50)

```text
.github/workflows/ci.yml
pekara/.gitignore
pekara/.prettierignore
pekara/.prettierrc
pekara/README.md
pekara/docs/ARCHITECTURE.md
pekara/docs/PERFORMANCE.md
pekara/package.json
pekara/playwright.config.ts
pekara/src/app/api/cron/late-orders/route.ts
pekara/src/config/limits.ts
pekara/src/features/admin-products/actions/create-product.ts
pekara/src/features/admin-products/actions/set-product-active.ts
pekara/src/features/admin-products/actions/set-product-available.ts
pekara/src/features/admin-products/actions/update-product.ts
pekara/src/features/cart/store/cart-storage.ts
pekara/src/features/cart/store/cart-store.test.ts
pekara/src/features/cart/store/cart-store.ts
pekara/src/features/cart/types.ts
pekara/src/features/checkout/api/create-order.test.ts
pekara/src/features/checkout/api/create-order.ts
pekara/src/features/checkout/components/checkout-form.tsx
pekara/src/features/checkout/components/checkout-recovery.test.tsx
pekara/src/features/checkout/lib/pending-submission.ts
pekara/src/features/settings/actions/update-order-settings.ts
pekara/src/features/settings/actions/update-working-hours.ts
pekara/src/prisma/db.ts
pekara/src/server/email/delivery-tracking.ts
pekara/src/server/email/order-email-data.ts
pekara/src/server/errors/http-error-mapper.ts
pekara/src/server/errors/prisma-error-mapper.ts
pekara/src/server/images/validate-product-image.test.ts
pekara/src/server/images/validate-product-image.ts
pekara/src/server/queries/admin-orders.ts
pekara/src/server/repositories/orders.ts
pekara/src/server/services/catalog-locks.ts
pekara/src/server/services/categories.ts
pekara/src/server/services/create-order.ts
pekara/src/server/services/create-product.ts
pekara/src/server/services/process-late-orders.ts
pekara/src/server/services/product-mutation.ts
pekara/src/server/services/recover-order-notifications.ts
pekara/src/server/services/retry-order-notifications.ts
pekara/src/server/services/settings.ts
pekara/src/server/services/update-product.ts
pekara/src/server/services/update-working-hours.ts
pekara/src/types/order.ts
pekara/src/validation/order.ts
pekara/tests/integration/email-delivery.test.ts
```

### Formatting only (134)

```text
.github/workflows/integration-e2e.yml
README.md
pekara/.editorconfig
pekara/.env.example
pekara/.env.test
pekara/.gitattributes
pekara/docker-compose.yml
pekara/docs/DOMAIN_HTTPS.md
pekara/docs/PRODUCTION_DATABASE.md
pekara/e2e/fixtures/auth.ts
pekara/pnpm-workspace.yaml
pekara/postcss.config.mjs
pekara/prisma.auth.config.ts
pekara/prisma.config.ts
pekara/scripts/check-production-env.ts
pekara/scripts/create-admin.ts
pekara/src/app/(public)/checkout/page.tsx
pekara/src/app/(public)/korpa/page.tsx
pekara/src/app/(public)/loading.tsx
pekara/src/app/(public)/not-found.tsx
pekara/src/app/(public)/proizvodi/loading.tsx
pekara/src/app/admin/(protected)/categories/[id]/page.tsx
pekara/src/app/admin/(protected)/categories/new/page.tsx
pekara/src/app/admin/(protected)/loading.tsx
pekara/src/app/admin/(protected)/orders/loading.tsx
pekara/src/app/admin/(protected)/products/[id]/page.tsx
pekara/src/app/admin/(protected)/products/new/page.tsx
pekara/src/app/admin/(protected)/settings/loading.tsx
pekara/src/app/admin/layout.tsx
pekara/src/app/admin/login/page.tsx
pekara/src/app/api/auth/[...all]/route.ts
pekara/src/app/robots.ts
pekara/src/app/sitemap.ts
pekara/src/components/layout/admin-header.tsx
pekara/src/components/layout/admin-navigation.test.ts
pekara/src/components/layout/admin-navigation.ts
pekara/src/components/layout/container.tsx
pekara/src/components/layout/page-shell.tsx
pekara/src/components/layout/public-footer.test.tsx
pekara/src/components/ui/button.tsx
pekara/src/components/ui/card.tsx
pekara/src/components/ui/empty-state.tsx
pekara/src/components/ui/focus.ts
pekara/src/components/ui/skeleton.tsx
pekara/src/components/ui/typography.tsx
pekara/src/components/ui/ui-primitives.test.tsx
pekara/src/config/security-headers.test.ts
pekara/src/config/seo.test.ts
pekara/src/features/admin-orders/components/manual-refresh-button.tsx
pekara/src/features/admin-orders/components/revenue-card.tsx
pekara/src/features/admin-orders/lib/order-time.test.ts
pekara/src/features/cart/components/add-to-cart-button.tsx
pekara/src/features/cart/components/cart-count.tsx
pekara/src/features/cart/components/cart-empty-state.tsx
pekara/src/features/cart/components/cart-trigger.tsx
pekara/src/features/cart/components/cart.tsx
pekara/src/features/cart/components/clear-cart-dialog.tsx
pekara/src/features/cart/components/public-cart-ux.test.tsx
pekara/src/features/cart/lib/cart-drawer-events.ts
pekara/src/features/cart/lib/cart-totals.ts
pekara/src/features/catalog/components/catalog-empty-state.tsx
pekara/src/features/catalog/components/catalog-grid.tsx
pekara/src/features/catalog/components/compact-cart-control.tsx
pekara/src/features/catalog/components/home-featured-products.tsx
pekara/src/features/catalog/components/product-image-placeholder.tsx
pekara/src/features/catalog/lib/product-image.test.ts
pekara/src/features/catalog/lib/product-image.ts
pekara/src/features/categories/actions/category-form-values.ts
pekara/src/features/checkout/components/checkout-submit-button.tsx
pekara/src/features/checkout/types.ts
pekara/src/features/home/components/home-benefits.tsx
pekara/src/features/home/components/home-components.test.tsx
pekara/src/features/home/components/home-cta-banner.tsx
pekara/src/features/home/components/home-how-it-works.tsx
pekara/src/features/home/components/home-info-bar.tsx
pekara/src/features/orders/components/copy-order-number.test.tsx
pekara/src/features/orders/components/copy-order-number.tsx
pekara/src/features/settings/actions/update-bakery-profile.ts
pekara/src/features/settings/actions/update-notification-settings.ts
pekara/src/features/settings/components/settings-form-actions.test.tsx
pekara/src/features/settings/components/settings-form-actions.tsx
pekara/src/features/settings/components/todays-hours.tsx
pekara/src/lib/business-state.test.ts
pekara/src/lib/cn.ts
pekara/src/lib/money.test.ts
pekara/src/lib/money.ts
pekara/src/lib/order-number.test.ts
pekara/src/lib/order-number.ts
pekara/src/lib/payload-hash.test.ts
pekara/src/lib/payload-hash.ts
pekara/src/lib/phone.test.ts
pekara/src/lib/phone.ts
pekara/src/lib/site-metadata.test.ts
pekara/src/lib/site-metadata.ts
pekara/src/lib/structured-data.test.ts
pekara/src/lib/structured-data.ts
pekara/src/prisma/seed.ts
pekara/src/server/auth/auth-client.ts
pekara/src/server/auth/authorization.ts
pekara/src/server/auth/origin.ts
pekara/src/server/cache/tags.ts
pekara/src/server/errors/app-error.test.ts
pekara/src/server/errors/app-error.ts
pekara/src/server/errors/safe-action-result.ts
pekara/src/server/errors/sentry.test.ts
pekara/src/server/errors/sentry.ts
pekara/src/server/images/blob-storage.test.ts
pekara/src/server/images/upload-product-image.ts
pekara/src/server/logging/logger.test.ts
pekara/src/server/logging/logger.ts
pekara/src/server/logging/request-id.test.ts
pekara/src/server/logging/request-id.ts
pekara/src/server/queries/admin-route-authorization.test.ts
pekara/src/server/queries/admin-settings.ts
pekara/src/server/queries/product.test.ts
pekara/src/server/queries/public-settings.ts
pekara/src/server/rate-limit/fingerprint.ts
pekara/src/server/rate-limit/order-rate-limit.ts
pekara/src/server/repositories/rate-limit.ts
pekara/src/server/services/idempotency.ts
pekara/src/server/services/replace-product-image.ts
pekara/src/validation/settings.test.ts
pekara/tests/fixtures/orders.ts
pekara/tests/helpers/db.ts
pekara/tests/integration/authorization.test.ts
pekara/tests/integration/idempotency.test.ts
pekara/tests/integration/order-creation.test.ts
pekara/tests/integration/product-query.test.ts
pekara/tests/integration/rate-limit.test.ts
pekara/tests/mocks/server-only.ts
pekara/tests/unit/integration-db-guard.test.ts
pekara/tests/unit/test-environment.test.tsx
pekara/tsconfig.json
pekara/vitest.config.ts
```

### Removed

None. The user's pre-existing deletions remain untouched.
