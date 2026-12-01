import 'server-only';
import sharp from 'sharp';
import { PRODUCT_IMAGE_LIMITS } from '../../config/limits.ts';

export type ValidatedProductImage = {
  bytes: Uint8Array;
  mimeType: 'image/webp';
  extension: 'webp';
  width: number;
  height: number;
};
export class ProductImageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProductImageValidationError';
  }
}
// Originals are processed once. Do not retain decoded images in a global cache.
sharp.cache(false);
let activeDecodes = 0;
export async function validateProductImage(
  file: File,
): Promise<ValidatedProductImage> {
  const limits = PRODUCT_IMAGE_LIMITS;
  if (!file.size || file.size > limits.maximumBytes)
    throw new ProductImageValidationError(
      'Slika mora imati između 1 bajta i 10 MiB.',
    );
  if (!limits.allowedMimeTypes.some((type) => type === file.type))
    throw new ProductImageValidationError('Dozvoljeni su JPEG, PNG i WebP.');
  // Bound simultaneous native allocations in this runtime, including input reads.
  if (activeDecodes >= limits.maximumConcurrentDecodes)
    throw new ProductImageValidationError(
      'Obrada slika je zauzeta. Pokušajte ponovo.',
    );
  activeDecodes++;
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.length !== file.size || bytes.length > limits.maximumBytes)
      throw new Error('Invalid image byte length');
    const signature = bytes.subarray(0, 12);
    const mime =
      signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff
        ? 'image/jpeg'
        : signature
              .subarray(0, 8)
              .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          ? 'image/png'
          : signature.toString('ascii', 0, 4) === 'RIFF' &&
              signature.toString('ascii', 8, 12) === 'WEBP'
            ? 'image/webp'
            : null;
    if (mime !== file.type)
      throw new ProductImageValidationError(
        'Sadržaj slike ne odgovara prijavljenom formatu.',
      );
    // libpng tolerates a missing IEND after complete pixel data, even in strict
    // decoder mode. Require the complete container as well as a successful decode.
    if (
      mime === 'image/png' &&
      !bytes
        .subarray(-12)
        .equals(Buffer.from([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]))
    )
      throw new Error('Incomplete PNG container');
    if (mime === 'image/webp' && bytes.readUInt32LE(4) + 8 !== bytes.length)
      throw new Error('Incomplete WebP container');
    const image = sharp(bytes, {
      failOn: 'warning',
      limitInputPixels: limits.maximumPixels,
      limitInputChannels: 4,
      sequentialRead: true,
    }).timeout({ seconds: limits.processingTimeoutSeconds });
    const metadata = await image.metadata();
    if (
      !['jpeg', 'png', 'webp'].includes(metadata.format ?? '') ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > limits.maximumDimension ||
      metadata.height > limits.maximumDimension ||
      metadata.width * metadata.height > limits.maximumPixels ||
      (metadata.pages ?? 1) > 1
    )
      throw new Error('Invalid dimensions or animated image');
    // Fully decode, orient, fit without upscaling, and strip EXIF/GPS metadata.
    const output = await image
      .rotate()
      .resize({
        width: limits.outputDimension,
        height: limits.outputDimension,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: limits.quality, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    return {
      bytes: output.data,
      mimeType: 'image/webp',
      extension: 'webp',
      width: output.info.width,
      height: output.info.height,
    };
  } catch {
    throw new ProductImageValidationError(
      'Slika je oštećena, animirana ili prelazi 6000 px po strani / 24 miliona piksela.',
    );
  } finally {
    activeDecodes--;
  }
}
