import 'server-only';
import { revalidatePath, updateTag } from 'next/cache';
import { productCacheTag, PUBLIC_CACHE_TAGS } from './tags.ts';

/** Server Action invalidation: retain immediate read-after-write semantics. */
export function invalidateProductLists(productId?: string) {
  updateTag(PUBLIC_CACHE_TAGS.catalog);
  if (productId) updateTag(productCacheTag(productId));
  revalidatePath('/');
  revalidatePath('/proizvodi');
  revalidatePath('/admin/products');
}

export function invalidatePickupSettings() {
  updateTag(PUBLIC_CACHE_TAGS.settings);
  revalidatePath('/');
  revalidatePath('/checkout');
  revalidatePath('/api/pickup-slots');
  revalidatePath('/admin/settings');
}
