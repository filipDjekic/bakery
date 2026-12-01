'use server';
import { requireAdmin } from '../../../server/auth/authorization.ts';
import { stagingToken } from '../../../server/images/staged-product-image.ts';
export async function prepareProductImage(): Promise<string> {
  const user = await requireAdmin();
  stagingToken();
  return `product-staging/${encodeURIComponent(user.id)}/${crypto.randomUUID()}`;
}
