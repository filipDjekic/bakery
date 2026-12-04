# Product image storage

## One public store

Product forms submit a `File` and product fields together as multipart data to
an ADMIN-only Next.js Server Action. The action authorizes, validates fields
(and the expected version before replacement), then calls the existing image
service. Sharp validates and optimizes the file before the server uploads it
to one public Vercel Blob store. PostgreSQL stores URL, pathname and dimensions.
No original image is uploaded to public storage.

```dotenv
BLOB_ENABLED="true"
BLOB_READ_WRITE_TOKEN="<server-only token for the PUBLIC store>"
```

These are the only image-storage settings. Never prefix the token with
`NEXT_PUBLIC_`. Production and Preview must have independent stores/tokens.
Keep the existing public store and its `products/` assets; no data migration,
reupload, memory increase or large-payload opt-in is required.

Local development can use an isolated public development store with the same
settings. With `BLOB_ENABLED=false` (the default), uploads return a controlled
Serbian error; inactive products can be created without images, existing
products can be edited without reuploading their images, and existing image
URLs remain readable. Active products still require an image. Removal from an
inactive product can persist while storage is disabled; deferred deletion is
logged for manual reconciliation. Production preflight continues to reject an
enabled integration without a non-empty token with no outer whitespace. Invalid provider
credentials are detected at upload time and return a safe application error.

## Validation and processing

`src/config/limits.ts` centralizes the limits:

| Setting                         | Value                               |
| ------------------------------- | ----------------------------------- |
| Input formats                   | JPEG, PNG, WebP                     |
| Maximum file bytes              | 3 MiB (3,145,728 bytes)             |
| Maximum input width / height    | 6000 / 6000 px                      |
| Maximum decoded pixels          | 24,000,000                          |
| Recommended resolution          | 1200 × 1200                         |
| Maximum output width / height   | 2000 / 2000 px                      |
| Output                          | WebP, quality 82                    |
| Upscaling                       | Disabled                            |
| EXIF orientation                | Corrected                           |
| EXIF / GPS / XMP / ICC metadata | Stripped                            |
| Transparency / aspect ratio     | Preserved                           |
| Animation                       | Rejected, including APNG containers |

Server validation enforces actual length, MIME/signature agreement, complete
containers and strict Sharp decoding. Empty, truncated, corrupt, animated and
unsupported input is rejected before storage. Sharp bounds pixels/channels,
uses a 10-second processing timeout, disables its decoded-image cache and
permits two active decodes per runtime. A 24-million-pixel RGBA raster is about
96 MB before codec overhead; these are per-runtime bounds, so monitor concurrency.
Default metadata removal follows [Sharp output behavior](https://sharp.pixelplumbing.com/api-output/).

Pathnames are always server-generated `products/<uuid>.webp`; overwrites are
disabled. Browser-supplied permanent URLs/pathnames cannot be attached. Existing
auth, trusted-origin/CSRF checks, cache invalidation and `next/image` public
remote patterns are retained. The browser uses revocable object URLs for
previews; unchanged images retain their database references without an upload.

## Request budget and failures

The [Next.js Server Action body limit](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions#bodysizelimit)
remains `4mb` (4,194,304 bytes). A 3 MiB file leaves 1 MiB for multipart framing
and validated product fields, whose normal UTF-8 content totals only a few KiB.
This stays below the standard [Vercel Function payload limit](https://vercel.com/docs/functions/limitations#request-body-size).
No browser upload SDK or separate progress subsystem is required.

Expected validation/storage errors use the existing Server Action result pattern
with Serbian Latin messages. Transport errors, including requests rejected by
Next before the action runs, are caught by the form, which retains values and
releases the submission lock. After a lost response, refresh and check whether
the product was saved before retrying. Oversized raw HTTP submissions are still
rejected by the framework; the action cannot catch a body it never receives.
Production startup/preflight remains strict.

## Persistence and recovery

- Creation uploads first, then persists; a failed write cleans the new object.
- Replacement validates the expected version before upload and checks it again
  in the existing transaction. A failed write/conflict cleans the replacement;
  the old object is considered for deletion only after successful persistence.
- Removal is permitted only when the resulting product is inactive. It updates
  PostgreSQL before considering deletion of the old object.
- Cleanup checks for any product referencing a pathname before deleting it.
  Reference-check or delete failures retain the object and log its pathname for
  operator reconciliation. No provider response or token is logged. No storage
  network calls or image processing occur inside database transactions.

A process termination or lost upload response can leave an unreferenced public
object. Compare candidate pathnames against current `product.imagePathname`
references in the correct environment, then manually delete confirmed orphans
using an authorized operator tool. Restore credentials before retrying failed
cleanup. Never delete solely because an object is old, and never delete a
referenced object. There is no new cleanup schedule.

## Verification and release

Automated tests use real Sharp with mocked storage and a guarded loopback
`*_test` PostgreSQL database. Browser tests run with uploads disabled; they
exercise actual multipart submission, local preview, controlled storage errors,
request-body rejection and metadata-only product persistence. Automated success
does not verify live Blob credentials or hosting behavior.

In an isolated Preview store: sign in as admin, create an inactive product with
a valid image, activate it, verify catalog/details rendering, replace it, and
confirm the old object is deleted after the winning update. Deactivate and remove
the image; verify database references clear before deletion. Exercise invalid
input and missing credentials, confirm readable errors, inspect logs and check
that browser requests contain no token or direct Blob upload. Record deployment,
product ID, pathname, operator and timestamp without credentials.

## Retire the previous private store manually

1. Deploy this version, verify the Preview flow, then verify the release through
   the normal owner-controlled deployment process.
2. Stop old deployments/workers and remove the old image-only schedule from any
   external scheduler. Keep the late-orders schedule and its `CRON_SECRET`.
3. Confirm no active deployment or rollback candidate still requires the old
   private store; wait out its former retention period and review its contents.
4. Confirm PostgreSQL image references point to permanent public assets. Retain
   backups/rollback materials required by your policy.
5. An operator may then revoke the obsolete private token and retire that store
   and its contents explicitly. Keep the public store and its token untouched.

This refactor never lists, deletes or provisions remote private storage.
