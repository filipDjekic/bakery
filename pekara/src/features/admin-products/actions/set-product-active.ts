'use server';

import { invalidateProductLists } from '../../../server/cache/invalidate-catalog.ts';

import { toggleProduct } from '../../../server/services/toggle-product.ts';
import { requireAdmin } from '../../../server/auth/authorization.ts';

export async function setProductActive(
  id: string,
  value: boolean,
  expectedUpdatedAt: string,
): Promise<{ updatedAt: string }> {
  await requireAdmin();
  const result = await toggleProduct(
    { id, value, expectedUpdatedAt, field: 'isActive' },
    async () => undefined,
  );
  invalidateProductLists(id);
  return result;
}
