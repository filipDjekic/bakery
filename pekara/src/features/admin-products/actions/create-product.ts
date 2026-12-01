'use server';

import { invalidateProductLists } from '../../../server/cache/invalidate-catalog.ts';
import { redirect } from 'next/navigation';
import { setSuccessFlash } from '../../../server/http/flash-toast.ts';
import { productMutationSchema } from '../../../validation/product.ts';
import { ProductDomainError } from '../../../server/services/product-mutation.ts';

import { requireAdmin } from '../../../server/auth/authorization.ts';
import { vercelBlobStorage } from '../../../server/images/blob-storage.ts';
import { createProduct } from '../../../server/services/create-product.ts';
import { productActionError } from './product-action-error.ts';
import type { ProductActionState } from './product-action-state.ts';
import { productValuesFromFormData } from './product-form-values.ts';
import {
  deleteStagedImage,
  storeStagedProductImage,
} from '../../../server/images/staged-product-image.ts';

export async function createProductAction(
  _previous: ProductActionState,
  formData: FormData,
): Promise<ProductActionState> {
  let image = null;
  let userId: string | undefined;
  const stagedPath = String(formData.get('stagedImage') ?? '');
  try {
    userId = (await requireAdmin()).id;
    const values = productValuesFromFormData(formData);
    const validation = productMutationSchema.safeParse(values);
    if (!validation.success)
      throw new ProductDomainError(
        'VALIDATION_ERROR',
        'Proverite podatke proizvoda.',
        validation.error.issues,
      );
    image = stagedPath
      ? await storeStagedProductImage(stagedPath, userId)
      : null;
    await createProduct(
      { ...values, image },
      { authorize: async () => undefined, storage: vercelBlobStorage },
    );
    invalidateProductLists();
    await setSuccessFlash('Proizvod je uspešno kreiran.');
  } catch (error) {
    return productActionError(error);
  } finally {
    if (stagedPath && userId) await deleteStagedImage(stagedPath, userId);
  }
  redirect('/admin/products');
}
