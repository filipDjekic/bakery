import 'server-only';

import type {
  BlobStorage,
  StoredProductImage,
} from '../images/blob-storage.ts';
import { vercelBlobStorage } from '../images/blob-storage.ts';
import { db } from '../../prisma/db.ts';

// Permanent pathnames are server-generated and cannot be reattached by clients.
// Check legacy/shared references too; a failed check must retain the object.
export async function deleteUnreferencedProductImage(
  pathname: string,
  storage: BlobStorage = vercelBlobStorage,
): Promise<void> {
  try {
    const referenced = await db.orm.public.Product.select('id')
      .where({ imagePathname: pathname })
      .first();
    if (!referenced) await storage.delete(pathname);
  } catch {
    console.error(
      'Product image orphan candidate: reference check or deletion failed; reconcile against product imagePathname references before retrying.',
      { pathname },
    );
  }
}

export async function replaceProductImage<T>(options: {
  upload: () => Promise<StoredProductImage>;
  updateDatabase: (
    image: StoredProductImage,
  ) => Promise<{ value: T; oldPathname: string | null }>;
  storage?: BlobStorage;
}): Promise<T> {
  const storage = options.storage ?? vercelBlobStorage;
  const image = await options.upload();
  let result: { value: T; oldPathname: string | null };
  try {
    result = await options.updateDatabase(image);
  } catch (error) {
    await deleteUnreferencedProductImage(image.pathname, storage);
    throw error;
  }
  if (result.oldPathname && result.oldPathname !== image.pathname) {
    await deleteUnreferencedProductImage(result.oldPathname, storage);
  }
  return result.value;
}
