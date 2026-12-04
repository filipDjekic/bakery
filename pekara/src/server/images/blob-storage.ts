import 'server-only';

import { del, put } from '@vercel/blob';
import { AppError } from '../errors/app-error.ts';

export class ProductImageStorageError extends AppError {
  constructor(message: string) {
    super({ code: 'INTERNAL_ERROR', status: 503, safeMessage: message });
    this.name = 'ProductImageStorageError';
  }
}

export type StoredProductImage = {
  url: string;
  pathname: string;
  width: number;
  height: number;
};

export type BlobStorage = {
  upload(
    pathname: string,
    bytes: Uint8Array,
    contentType: string,
  ): Promise<{ url: string; pathname: string }>;
  delete(pathname: string): Promise<void>;
};

type BlobClient = {
  put: typeof put;
  del: typeof del;
};

function productionBlobToken(
  environment: NodeJS.ProcessEnv = process.env,
): string {
  if (environment.BLOB_ENABLED !== 'true')
    throw new ProductImageStorageError(
      'Otpremanje slika trenutno nije dostupno.',
    );
  const token = environment.BLOB_READ_WRITE_TOKEN;
  if (!token || token !== token.trim()) {
    console.error(
      'Product image storage unavailable: configure a non-empty, unpadded BLOB_READ_WRITE_TOKEN for the public store.',
    );
    throw new ProductImageStorageError(
      'Otpremanje slika trenutno nije dostupno.',
    );
  }
  return token;
}

export function createVercelBlobStorage(
  client: BlobClient = { put, del },
  tokenProvider: () => string = productionBlobToken,
): BlobStorage {
  return {
    async upload(pathname, bytes, contentType) {
      const token = tokenProvider();
      try {
        const blob = await client.put(pathname, Buffer.from(bytes), {
          access: 'public',
          addRandomSuffix: false,
          allowOverwrite: false,
          contentType,
          token,
        });
        return { url: blob.url, pathname: blob.pathname };
      } catch {
        // Provider errors can contain credentials or internal responses.
        console.error(
          'Product image upload failed. Check public-store credentials, access level and provider availability; reconcile this pathname if the response was lost.',
          { pathname },
        );
        throw new ProductImageStorageError(
          'Otpremanje slike nije uspelo. Pokušajte ponovo.',
        );
      }
    },
    async delete(pathname) {
      await client.del(pathname, { token: tokenProvider() });
    },
  };
}

export const vercelBlobStorage = createVercelBlobStorage();
