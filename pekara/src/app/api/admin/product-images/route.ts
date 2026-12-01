import { handleUpload } from '@vercel/blob/client';
import { z } from 'zod';
import { requireAdmin } from '@/server/auth/authorization';
import { hasTrustedMutationOrigin } from '@/server/auth/origin';
import { readBoundedJson } from '@/server/http/read-json';
import { mapErrorToResponse } from '@/server/errors/http-error-mapper';
import { AppError } from '@/server/errors/app-error';
import { PRODUCT_IMAGE_LIMITS } from '@/config/limits';
import {
  stagingToken,
  ownsStagedImage,
} from '@/server/images/staged-product-image';

export async function POST(request: Request) {
  try {
    const user = await requireAdmin();
    if (!hasTrustedMutationOrigin(request.headers))
      throw new AppError({ code: 'AUTHORIZATION_DENIED' });
    const parsed = z
      .object({
        type: z.literal('blob.generate-client-token'),
        payload: z.object({
          pathname: z.string().max(300),
          multipart: z.literal(false),
          clientPayload: z.string().nullable(),
        }),
      })
      .safeParse(await readBoundedJson(request, 4096));
    if (!parsed.success) throw new AppError({ code: 'VALIDATION_ERROR' });
    const body = parsed.data;
    const result = await handleUpload({
      request,
      body,
      token: stagingToken(),
      onBeforeGenerateToken: async (pathname, _payload, multipart) => {
        if (multipart || !ownsStagedImage(pathname, user.id))
          throw new AppError({ code: 'VALIDATION_ERROR' });
        return {
          allowedContentTypes: [...PRODUCT_IMAGE_LIMITS.allowedMimeTypes],
          maximumSizeInBytes: PRODUCT_IMAGE_LIMITS.maximumBytes,
          validUntil: Date.now() + PRODUCT_IMAGE_LIMITS.uploadTokenLifetimeMs,
          addRandomSuffix: false,
          allowOverwrite: false,
        };
      },
    });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return mapErrorToResponse(error, crypto.randomUUID());
  }
}
