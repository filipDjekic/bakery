import { timingSafeEqual } from 'node:crypto';
import { cleanupAbandonedProductImages } from '@/server/images/staged-product-image';
export const maxDuration = 60;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const expected = Buffer.from(`Bearer ${secret ?? ''}`);
  const supplied = Buffer.from(request.headers.get('authorization') ?? '');
  if (
    !secret ||
    expected.length !== supplied.length ||
    !timingSafeEqual(expected, supplied)
  )
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (process.env.BLOB_ENABLED !== 'true')
    return Response.json({ skipped: true });
  try {
    return Response.json(await cleanupAbandonedProductImages(), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Abandoned product image cleanup failed.', { error });
    return Response.json({ error: 'Cleanup failed' }, { status: 500 });
  }
}
