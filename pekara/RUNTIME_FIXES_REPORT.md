# Runtime fixes — 2026-12-04

## Root causes and changes

1. **Authentication could run during page prerendering.** The request boundary
   existed in the protected layout, login and dashboard pages, while other pages
   called authorization through their own query branches. Next.js renders these
   branches independently. The default session dependency now awaits
   `connection()` before accessing Better Auth, headers, or the session. Redundant
   layout/login/dashboard boundaries were removed. Injected dependencies still
   work without a Next request context. React's existing request-scoped `cache()`
   remains the only auth memoization; no shared session cache was added.
2. **Session expiration was shifted by database timezone.** The new browser
   expiration regression failed before the additional fix: an expiry written by
   PostgreSQL appeared one hour later to Prisma. The installed adapter-pg 7.10
   emits offsetless DateTime parameters and replaces result offsets with UTC
   without converting the instant. Auth connections now append `TimeZone=UTC` to
   startup options, preserving other provider options. A raw PostgreSQL/Prisma
   interoperability test verifies summer writes, winter reads, and the effective
   connection settings. Existing stored timestamps are not rewritten or extended.
3. **The dashboard read its clock before authorization.** Its default argument
   evaluated `DateTime.utc()` before the function body. The default clock now runs
   after authorization; callers can still inject a fixed instant.
4. **The footer depended on an optional request boundary.** Missing bakery
   settings bypassed the live opening-hours calculation, leaving its own
   `new Date()` eligible for prerendering. The footer now establishes its own
   boundary immediately before reading the clock, inside its existing Suspense
   boundary. Cached public content, metadata, tags and lifetimes remain intact.
5. **Preview dimensions conflicted with real image dimensions.** Arbitrary images
   declared 320×240 intrinsic dimensions while CSS independently constrained
   their dimensions. Both creation and editing use the shared input, which now
   renders `Image fill` in a responsive, bounded frame with `object-contain`.
   Portrait and landscape pixels retain their natural ratio without cropping.
   Blob previews remain unoptimized. Replacement, cancellation, rejection and
   unmount cleanup continue to revoke temporary object URLs.

Cache Components stays enabled. Authentication, active-user checks, ADMIN/STAFF
authorization, Better Auth expiry validation, CSRF/origin checks and the single
public Blob store architecture remain in place. No dependency or schema migration
is required.

## Protected-route audit

| Routes                              | Authorization and rendering                                                                                                                   |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin/login`, protected layout    | Shared request-time user resolver; anonymous protected requests redirect to login                                                             |
| `/admin`, orders list/active/detail | STAFF queries authorize before data access; dashboard clock now follows authorization                                                         |
| Products list/new/edit              | Every query authorizes ADMIN through the shared resolver                                                                                      |
| Categories list/edit                | ADMIN query boundaries; the new-category page contains only a form behind the protected layout, and its mutations independently require ADMIN |
| Settings                            | ADMIN query and mutation boundaries                                                                                                           |

Existing admin `instant = false` opt-outs intentionally permit blocking protected
navigation. Existing loading/Suspense boundaries remain appropriate; no root-wide
dynamic switch or auth cache directive was introduced. Public pages keep cached
content and static shells, with request-time footer/hours and checkout details.

## Files changed in this follow-up

- Runtime: `src/server/auth/current-user.ts`, `src/server/auth/prisma.ts`,
  `src/server/queries/admin-dashboard.ts`, admin protected layout/dashboard and
  login pages, `src/components/layout/public-footer.tsx`, and
  `src/features/admin-products/components/product-image-input.tsx`.
- Regressions: `src/server/auth/current-user.test.ts`,
  `src/server/queries/admin-route-authorization.test.ts`, existing footer and image
  input tests, `tests/integration/auth-timestamps.test.ts`,
  `e2e/auth-freshness.spec.ts`, `e2e/product-images.spec.ts`, and
  `e2e/runtime-regressions.spec.ts`.
- Test isolation: `next.config.ts`, `scripts/start-e2e-server.mjs`,
  `playwright.config.ts`, `tsconfig.json`, `.gitignore`, `.prettierignore`, and
  `eslint.config.mjs`. Development browser tests use `.next-e2e`, leaving an open
  IDE server's build lock alone; production uses `.next`. Development timeouts
  allow first-route compilation. Generated output is excluded from source checks.
- Documentation: this report, `README.md`, and `docs/ARCHITECTURE.md`.

The earlier image-upload refactor's existing working-tree changes are preserved.

## Verification

| Check                                      | Actual result                                                                                                                |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                                | Passed                                                                                                                       |
| `pnpm typecheck`                           | Passed                                                                                                                       |
| `pnpm test`                                | 78 files, 359 tests passed                                                                                                   |
| `pnpm test:integration`                    | 127 tests passed                                                                                                             |
| Targeted development Playwright            | All five scenarios passed; the preview scenario was rerun after waiting for client hydration through dependent form controls |
| `pnpm build`                               | Passed with an empty database, including absent bakery settings; 26 static-page generation entries completed                 |
| `pnpm build:local`                         | Passed with seeded test data                                                                                                 |
| `pnpm test:e2e` through `pnpm start:local` | 29 tests passed in 5.2 minutes, including three dedicated accessibility checks and the six-width screenshot/axe sweep        |
| `pnpm format:check`, `git diff --check`    | Passed                                                                                                                       |

The production build retains partial prerendering for `/`, `/proizvodi`, product
details, cart and checkout, plus static robots/sitemap output. Protected admin
content remains request-rendered. The route table's public content revalidation
and expiry remain 1 hour and 1 day.

All database resets and mutations use the guarded loopback `*_test` database.
Development checks use an isolated server on port 3100. Real credentials in
`.env` and the existing IDE development server are untouched. Integration image
tests use real Sharp processing and real database transactions with injected Blob
storage. Browser image tests cover local previews, successful metadata creation
and editing, controlled disabled-upload failures, replacement preservation,
multipart transport and the unchanged framework body limit.

The final production run exited successfully after a clean reseed/build/restart.
Earlier development runs needed cold-compilation timeouts, and direct file-input
automation could run before hydration. Preview/replacement tests now establish
client readiness through the form's dependent controls and scroll lazy images
into view before measuring them. The expiration failure exposed the real adapter
timezone bug described above; it passed in both modes after the UTC fix.

Raw logs are retained locally under `.test-postgres/runtime-fixes-*.log`, notably
`integration-final`, `dev-e2e-final` plus `dev-previews-final`, `build`,
`build-local-final`, and `production-e2e-final`. Preview screenshots are retained
under `.test-postgres/runtime-fixes-previews` and the final Playwright
`test-results` directory. These generated artifacts are ignored by Git.

## Limits and operational notes

- Live Vercel Blob uploads are disabled in the isolated test configuration. The
  browser tests do not claim a successful remote Blob upload/replacement; storage
  success and cleanup ordering are covered through injected storage integration
  tests. No production object was uploaded or deleted.
- Restart existing development processes to load the UTC auth pool configuration;
  hot reload retains their current pool. Existing auth timestamps created under a
  non-UTC session remain their stored instants, so some old sessions may require
  login again. No guessed timestamp backfill or session extension is performed.
- Deliberate anonymous/forbidden requests and oversized-body tests produce
  expected authorization/limit errors in server logs. The positive navigation
  and preview regressions assert no browser warnings or page errors. An external
  CLI environment color-setting conflict (`NO_COLOR`/`FORCE_COLOR`) is unrelated
  to application rendering and was not suppressed.
- The Prisma RC CLI also reports that its optional agent skills have not been
  synced. This tooling notice does not affect runtime checks; no generated agent
  instructions or dependency upgrades were added to suppress it.
- Builds use isolated test configuration, not deployment credentials. No release
  or production deployment was performed.

References: installed Next.js 16.3.4 guides under `node_modules/next/dist/docs`,
[Next.js connection](https://nextjs.org/docs/app/api-reference/functions/connection),
[React request cache](https://react.dev/reference/react/cache),
[Next.js Image sizing](https://nextjs.org/docs/app/api-reference/components/image),
and the [Prisma adapter timezone issue](https://github.com/prisma/orm/issues/28629).
