import 'server-only';
import { del, get, list } from '@vercel/blob';
import { PRODUCT_IMAGE_LIMITS } from '../../config/limits.ts';
import { ProductImageValidationError } from './validate-product-image.ts';
import { storeProductImage } from './upload-product-image.ts';

export function stagingToken(): string {
  const token = process.env.BLOB_STAGING_READ_WRITE_TOKEN;
  if (process.env.BLOB_ENABLED !== 'true' || !token || token !== token.trim())
    throw new Error('Private image staging is not configured.');
  return token;
}
export function ownsStagedImage(pathname: string, userId: string): boolean {
  const prefix = `product-staging/${encodeURIComponent(userId)}/`;
  return (
    pathname.startsWith(prefix) &&
    /^[0-9a-f-]{36}$/.test(pathname.slice(prefix.length))
  );
}
export async function deleteStagedImage(pathname: string, userId: string) {
  if (!ownsStagedImage(pathname, userId)) return;
  try {
    await del(pathname, { token: stagingToken() });
  } catch (error) {
    console.error('Temporary product image cleanup failed.', {
      pathname,
      error,
    });
  }
}
export async function storeStagedProductImage(
  pathname: string,
  userId: string,
) {
  if (!ownsStagedImage(pathname, userId))
    throw new ProductImageValidationError(
      'Slika ne pripada vašem otpremanju. Izaberite je ponovo.',
    );
  const blob = await get(pathname, {
    access: 'private',
    token: stagingToken(),
    useCache: false,
  });
  if (!blob || blob.statusCode !== 200)
    throw new ProductImageValidationError(
      'Slika nije pronađena. Izaberite je ponovo.',
    );
  if (blob.blob.size > PRODUCT_IMAGE_LIMITS.maximumBytes) {
    await blob.stream.cancel();
    throw new ProductImageValidationError('Slika može imati najviše 10 MiB.');
  }
  const reader = blob.stream.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > PRODUCT_IMAGE_LIMITS.maximumBytes) {
        await reader.cancel();
        throw new ProductImageValidationError(
          'Slika može imati najviše 10 MiB.',
        );
      }
      parts.push(new Uint8Array(value));
    }
  } finally {
    reader.releaseLock();
  }
  return storeProductImage(
    new File(parts, 'image', { type: blob.blob.contentType }),
    { authorize: async () => undefined },
  );
}
export async function cleanupAbandonedProductImages(now = Date.now()) {
  let cursor: string | undefined;
  let deleted = 0;
  const token = stagingToken();
  for (let page = 0; page < 20; page++) {
    const result = await list({
      prefix: 'product-staging/',
      limit: 100,
      cursor,
      token,
    });
    const expired = result.blobs.filter(
      (blob) =>
        now - blob.uploadedAt.getTime() >
        PRODUCT_IMAGE_LIMITS.stagingLifetimeMs,
    );
    if (expired.length) {
      await del(
        expired.map((blob) => blob.pathname),
        { token },
      );
      deleted += expired.length;
    }
    if (!result.hasMore) return { deleted, hasMore: false };
    cursor = result.cursor;
  }
  return { deleted, hasMore: true };
}
