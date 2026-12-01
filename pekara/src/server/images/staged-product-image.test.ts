import { beforeEach, expect, it, vi } from 'vitest';
const blob = vi.hoisted(() => ({
  get: vi.fn(),
  del: vi.fn(),
  list: vi.fn(),
  store: vi.fn(),
}));
vi.mock('@vercel/blob', () => blob);
vi.mock('./upload-product-image.ts', () => ({ storeProductImage: blob.store }));
import {
  cleanupAbandonedProductImages,
  deleteStagedImage,
  ownsStagedImage,
  storeStagedProductImage,
} from './staged-product-image';
import { PRODUCT_IMAGE_LIMITS } from '@/config/limits';
const pathname = `product-staging/admin/${crypto.randomUUID()}`;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('BLOB_ENABLED', 'true');
  vi.stubEnv('BLOB_STAGING_READ_WRITE_TOKEN', 'private-test-token');
});
it('rejects foreign paths and arbitrary URLs before storage access', async () => {
  expect(ownsStagedImage(pathname, 'another-admin')).toBe(false);
  for (const invalid of [
    pathname,
    'https://evil.test/a',
    'products/known.webp',
    'product-staging/another-admin/../admin/image',
  ])
    await expect(
      storeStagedProductImage(invalid, 'another-admin'),
    ).rejects.toThrow();
  expect(blob.get).not.toHaveBeenCalled();
  await deleteStagedImage(pathname, 'another-admin');
  expect(blob.del).not.toHaveBeenCalled();
});
it('bounds streamed bytes even when metadata lies', async () => {
  blob.get.mockResolvedValue({
    statusCode: 200,
    blob: { size: 1, contentType: 'image/png' },
    stream: new ReadableStream({
      start(controller) {
        controller.enqueue(
          new Uint8Array(PRODUCT_IMAGE_LIMITS.maximumBytes + 1),
        );
        controller.close();
      },
    }),
  });
  await expect(storeStagedProductImage(pathname, 'admin')).rejects.toThrow(
    '10 MiB',
  );
  expect(blob.store).not.toHaveBeenCalled();
});
it('removes abandoned private originals with pagination while retaining live uploads', async () => {
  const now = Date.now();
  blob.list
    .mockResolvedValueOnce({
      blobs: [
        {
          pathname,
          uploadedAt: new Date(
            now - PRODUCT_IMAGE_LIMITS.stagingLifetimeMs - 1,
          ),
        },
        { pathname: 'live', uploadedAt: new Date(now) },
      ],
      hasMore: true,
      cursor: 'next',
    })
    .mockResolvedValueOnce({ blobs: [], hasMore: false });
  blob.del.mockResolvedValue(undefined);
  expect(await cleanupAbandonedProductImages(now)).toEqual({
    deleted: 1,
    hasMore: false,
  });
  expect(blob.del).toHaveBeenCalledWith([pathname], {
    token: 'private-test-token',
  });
  expect(blob.list.mock.calls[1]![0].cursor).toBe('next');
});
