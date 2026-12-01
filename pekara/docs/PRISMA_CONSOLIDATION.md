# Prisma consolidation strategy

Reviewed 1 December 2026 against the installed dependencies and adapter source.

The domain runtime/CLI is Prisma `8.0.0-rc.9`. Better Auth's Prisma adapter uses
the committed Prisma `7.10.0` client and `@prisma/adapter-pg`. These are different
client APIs, not duplicate instances that can be replaced by assigning one
object to both entry points. The adapter calls model `findFirst`, `findMany`,
`create`, `updateMany`, `deleteMany` and interactive `$transaction`, and validates
the generated data model. The RC runtime exposes a contract-driven ORM and SQL
plans. A drop-in substitution has not been demonstrated. Both clients remain.

`src/prisma/contract.prisma` remains the only physical schema and migration
owner, including the auth tables. `prisma/schema.prisma` is a projection only.
Neither auth generation nor a future adapter replacement may create a second
migration history. Historical migrations and graph refs must remain intact.

## Current safeguards

- `pnpm schema:check` checks projection fields and the generated inline schema.
- `pnpm prisma:generate` emits the pinned RC contract; CI rejects contract drift.
- Auth generation is explicitly versioned: `pnpm prisma:generate:auth`.
  This runs Prisma 7.10.0, allows only its engine installation hook, applies the
  same Prettier configuration used for the historically committed client, and
  checks the projection. It does not expand the project's lifecycle-script
  allowlist. Plain CLI generation differs from committed artifacts in formatting
  only; this explicit formatting step was verified to reproduce all 13 files
  byte for byte. Normal repository formatting continues to exclude generated code.
  Do not use this CLI's migration or schema-push commands.
- The domain singleton uses the driver's default maximum of 10 connections and
  5-second connection / 10-second idle timeouts. The installed RC's `poolOptions`
  type exposes only those timeouts; do not cast an unsupported `max` option.
  Auth explicitly limits its pool to 5 with the same timeouts. Budget up to
  15 connections per runtime instance, plus operational clients, multiplied by
  deployment concurrency. A provider pooler remains an operational sizing choice.
- Both modules fail immediately if `DATABASE_URL` is absent and reuse their
  clients during development hot reload. No request closes a shared client.
- Checkout settings, hours, products, snapshots, history and notification records
  stay inside the same domain transaction and locks. Auth/domain transactions
  are never composed. Domain snapshots/error types do not require ORM types.

## Prerequisites for consolidation

1. Select an upstream Better Auth adapter with demonstrated support for the
   chosen runtime, or first prove a migration of domain queries to a stable
   Prisma API. Avoid a bespoke compatibility shim merely to remove one client.
2. Pin a candidate version in an isolated branch and frozen lockfile. Record the
   generated schemas and SQL behavior before changing application callers.
3. Restore representative, sanitized data into a uniquely named loopback
   `*_test` database. Replay the existing graph from empty and exercise the
   data-bearing upgrade verifier. Production and development URLs are forbidden.
4. Verify UUIDs, mapped table/column names, enum role values, nullable fields,
   millisecond/timestamptz conversions, generated defaults and auth rate-limit
   keys against the existing tables. Compare generated artifacts byte for byte.
5. Prove Better Auth login/logout, sessions, password resets, disabled accounts,
   STAFF/ADMIN roles, origin/CSRF protections, rate limiting, and conditional
   adapter operations, including transaction rollback and parallel requests.
6. Port domain modules incrementally. Require SQL/result equivalence for cached
   catalog reads, list filters/counts, conditional `updateAll` writes, row lock
   ordering, idempotency races, working-hour replacement, status/lateness updates
   and notification claims/attempt fencing. A find-then-update replacement for
   compare-and-swap is unacceptable.
7. Run unit, coverage, integration, production browser/a11y, build, projection,
   graph and replay checks. Measure pool use, lock waits and latency under parallel
   checkout/auth traffic. Retain one schema owner throughout the transition.

## Release and rollback gate

Remove a client only after its last caller has moved and the full suite and
restored-data rehearsal pass. Review generated diffs, startup behavior, provider
pool limits and deployment instance counts. Roll out during a monitored window
with a verified backup. Keep the previous application/lockfile ready to restore;
do not implement rollback by resetting the database or rewriting migration
history. If candidate SQL or auth behavior differs, retain the existing clients
and resolve the mismatch before release. This refactor performs no ORM upgrade,
schema change, production migration or deployment.
