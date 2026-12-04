import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createVercelBlobStorage,
  ProductImageStorageError,
} from './blob-storage';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Vercel Blob storage', () => {
  it('uses the server-only token for upload and delete', async () => {
    const put = vi.fn().mockResolvedValue({
      url: 'https://store.public.blob.vercel-storage.com/products/test.webp',
      pathname: 'products/test.webp',
    });
    const del = vi.fn().mockResolvedValue(undefined);
    const storage = createVercelBlobStorage(
      { put, del } as never,
      () => 'server-only-blob-token',
    );

    await storage.upload(
      'products/test.webp',
      new Uint8Array([1, 2, 3]),
      'image/webp',
    );
    await storage.delete('products/test.webp');

    expect(put).toHaveBeenCalledWith(
      'products/test.webp',
      expect.any(Buffer),
      expect.objectContaining({
        token: 'server-only-blob-token',
        access: 'public',
        contentType: 'image/webp',
        allowOverwrite: false,
        addRandomSuffix: false,
      }),
    );
    expect(del).toHaveBeenCalledWith('products/test.webp', {
      token: 'server-only-blob-token',
    });
  });

  it.each([undefined, '', ' padded '])(
    'reports enabled but missing/malformed configuration safely (%s)',
    async (token) => {
      vi.stubEnv('BLOB_ENABLED', 'true');
      vi.stubEnv('BLOB_READ_WRITE_TOKEN', token);
      const log = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      const put = vi.fn();
      await expect(
        createVercelBlobStorage({ put, del: vi.fn() } as never).upload(
          'products/test.webp',
          new Uint8Array(),
          'image/webp',
        ),
      ).rejects.toMatchObject({
        safeMessage: 'Otpremanje slika trenutno nije dostupno.',
        status: 503,
      });
      expect(put).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('BLOB_READ_WRITE_TOKEN'),
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain(' padded ');
    },
  );
  it('disables writes gracefully without a token', async () => {
    vi.stubEnv('BLOB_ENABLED', 'false');
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', undefined);
    const put = vi.fn();
    await expect(
      createVercelBlobStorage({ put, del: vi.fn() } as never).upload(
        'products/test.webp',
        new Uint8Array(),
        'image/webp',
      ),
    ).rejects.toBeInstanceOf(ProductImageStorageError);
    expect(put).not.toHaveBeenCalled();
  });
  it('maps provider upload failure to a safe error and logs only the orphan pathname', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const storage = createVercelBlobStorage(
      {
        put: vi.fn().mockRejectedValue(new Error('secret token response')),
        del: vi.fn(),
      } as never,
      () => 'secret-token',
    );
    await expect(
      storage.upload('products/test.webp', new Uint8Array(), 'image/webp'),
    ).rejects.toMatchObject({
      safeMessage: 'Otpremanje slike nije uspelo. Pokušajte ponovo.',
    });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('upload failed'), {
      pathname: 'products/test.webp',
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
  });

  it('does not call the provider when the token is invalid', async () => {
    const put = vi.fn();
    const storage = createVercelBlobStorage(
      { put, del: vi.fn() } as never,
      () => {
        throw new Error('invalid token');
      },
    );

    await expect(
      storage.upload('products/test.webp', new Uint8Array(), 'image/webp'),
    ).rejects.toThrow('invalid token');
    expect(put).not.toHaveBeenCalled();
  });
});
