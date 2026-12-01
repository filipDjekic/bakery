# Production image storage

## Configuration

1. Create or connect a Vercel Blob store owned by the production team/project.
2. Scope its `BLOB_READ_WRITE_TOKEN` to Production. Use a separate Preview
   store/token.
   This store is PUBLIC and contains optimized `products/*.webp` assets only.
   Connect an additional PRIVATE store for originals and configure its
   `BLOB_STAGING_READ_WRITE_TOKEN` in each environment. `BLOB_ENABLED=true`
   requires both tokens. Never reuse Production stores in Preview.
3. Confirm the token never has a `NEXT_PUBLIC_` prefix.
4. Product objects must use the `products/` prefix. `next/image` accepts only
   HTTPS URLs matching `*.public.blob.vercel-storage.com/products/**`.

The storage adapter passes the server token explicitly for upload and delete and
rejects missing or whitespace-padded values.

## Smoke test

1. Sign in as admin and create an inactive product with a small valid image.
2. Activate it and confirm the optimized image renders on catalog and details.
3. Replace the image and verify the new object renders after cache invalidation.
4. Confirm the old object was deleted in Blob storage.
5. Delete/clean up the test product according to the data policy.
6. Review browser Network: image delivery must go through `next/image` and no
   Blob token may appear in HTML, JavaScript, URLs, or requests.

Record deployment URL, product ID, object path, operator, and timestamp without
recording the token.

Image uploads are disabled unless BLOB_ENABLED=true; enabling requires both public and private server-only store tokens. Existing image URLs remain readable while uploads are disabled. Verify upload/delete/replacement in a separate Preview store before release.

## Upload and optimization

The browser uploads originals directly using `@vercel/blob/client` to the private
store; `/api/admin/product-images` issues scoped tokens after ADMIN and trusted
Origin checks. Tokens bind `product-staging/<encoded-user-id>/<uuid>` to that
administrator, allow JPEG/PNG/WebP up to 10 MiB, expire after 15 minutes, prohibit
overwrites and prohibit multipart issuance. No upload-completion webhook is
required, so local development does not need a public webhook tunnel.

Only product fields and a staged pathname reach the Server Action. The server
accepts no browser-supplied permanent URL/pathname. It checks pathname ownership,
uses authenticated private Blob reads, bounds both declared and streamed size,
checks the actual file signature/MIME pair and fully decodes using Sharp.
Corrupt/animated/unsupported input is rejected before a public image is created.

Original input is limited to 10 MiB, 6000 pixels per side and 24 million decoded
pixels. Recommend 1200 × 1200 (minimum recommended 600 × 600). Sharp corrects EXIF
orientation, strips metadata including GPS, and produces WebP quality 82 inside
2000 × 2000 without upscaling or changing aspect ratio. Alpha is retained.
The decoded image cache is disabled. A 24-million-pixel RGBA raster is at most 96 MB before codec overhead. These bounds constrain per-request memory
and codec work; concurrency/cost should still be monitored on the deployment.

The Next Server Action request budget remains 4 MB because originals bypass the
Function request body. Vercel's default Function payload limit is 4.5 MB; its
[20 MiB public beta](https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib)
requires an explicit environment opt-in and 4 GB performance memory. This
implementation uses the supported
[direct client upload flow](https://vercel.com/docs/vercel-blob/client-upload)
without requiring that beta or increasing memory settings.

## Cleanup and recovery

Private originals are deleted best-effort in the action's `finally`, including
validation/database failure. If the browser abandons an upload or loses the
response, an hourly authenticated `/api/cron/product-images` run deletes staged
objects older than 24 hours. The job scans up to twenty 100-object pages per
invocation and reports `hasMore`; monitor backlog and cleanup logs. Preview cron
is not assumed to run: invoke that endpoint with `CRON_SECRET` during Preview
smoke checks or use an external scheduler for non-Vercel hosting.

Creation failures clean newly stored optimized assets through the existing
service. Replacement stores the optimized new object first, updates the DB with
optimistic concurrency, then deletes the old object. Failed updates delete only
the new object. Removal is accepted only when the resulting product is inactive,
and deletes the old object after the DB update. Cleanup errors log the pathname;
public orphan candidates from failed deletion require operator reconciliation
against DB imagePathname references before removal.

Inspect both private and public stores in Preview, including failed creation,
failed replacement, abandoned upload expiry, EXIF removal and CSP/CORS/network
behavior. Unit tests use storage adapters; they cannot verify live credentials,
store access levels, scheduled invocation or provider deployment behavior.
