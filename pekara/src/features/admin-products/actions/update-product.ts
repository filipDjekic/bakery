'use server';

import { revalidatePath, updateTag } from 'next/cache';

import { requireAdmin } from '../../../server/auth/authorization.ts';
import {
  productCacheTag,
  PUBLIC_CACHE_TAGS,
} from '../../../server/cache/tags.ts';
import { vercelBlobStorage } from '../../../server/images/blob-storage.ts';
import { replaceProductImage } from '../../../server/services/replace-product-image.ts';
import { updateProduct } from '../../../server/services/update-product.ts';
import { productActionError } from './product-action-error.ts';
import type { ProductActionState } from './product-action-state.ts';
import { productValuesFromFormData } from './product-form-values.ts';
import {
  deleteStagedImage,
  storeStagedProductImage,
} from '../../../server/images/staged-product-image.ts';

export async function updateProductAction(
  _previous: ProductActionState,
  formData: FormData,
): Promise<ProductActionState> {
  let userId: string | undefined;
  const stagedPath = String(formData.get('stagedImage') ?? '');
  try {
    userId = (await requireAdmin()).id;
    const id = String(formData.get('id') ?? '');
    const expectedUpdatedAt = String(formData.get('expectedUpdatedAt') ?? '');
    const values = productValuesFromFormData(formData);
    const removeImage = formData.get('removeImage') === 'on';
    const result = stagedPath
      ? await replaceProductImage({
          upload: () => storeStagedProductImage(stagedPath, userId!),
          updateDatabase: async (image) => {
            const updated = await updateProduct(
              { ...values, id, expectedUpdatedAt, image },
              async () => undefined,
            );
            return { value: updated, oldPathname: updated.oldImagePathname };
          },
          storage: vercelBlobStorage,
        })
      : await updateProduct(
          {
            ...values,
            id,
            expectedUpdatedAt,
            ...(removeImage ? { image: null } : {}),
          },
          async () => undefined,
        );
    if (removeImage && !stagedPath && result.oldImagePathname) {
      try {
        await vercelBlobStorage.delete(result.oldImagePathname);
      } catch (error) {
        console.error('Old product image cleanup failed after removal.', {
          pathname: result.oldImagePathname,
          error,
        });
      }
    }
    updateTag(PUBLIC_CACHE_TAGS.catalog);
    updateTag(productCacheTag(id));
    revalidatePath('/');
    revalidatePath('/proizvodi');
    revalidatePath(`/proizvodi/${result.slug}`);
    revalidatePath('/admin/products');
    revalidatePath(`/admin/products/${id}`);
    return { status: 'success', message: 'Proizvod je sačuvan.' };
  } catch (error) {
    return productActionError(error);
  } finally {
    if (stagedPath && userId) await deleteStagedImage(stagedPath, userId);
  }
}
