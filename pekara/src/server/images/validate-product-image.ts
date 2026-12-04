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

export function productImageFile(formData: FormData): File | null {
  const value = formData.get('image');
  if (
    value === null ||
    (typeof value !== 'string' && !value.size && !value.name)
  )
    return null;
  // Next's multipart parser can use a different File constructor. FormData
  // entries are strings or Files; content validation below remains authoritative.
  if (typeof value === 'string')
    throw new ProductImageValidationError('Izabrana slika nije ispravna.');
  return value;
}
// Originals are processed once. Do not retain decoded images in a global cache.
sharp.cache(false);
let activeDecodes = 0;
export async function validateProductImage(
  file: File,
): Promise<ValidatedProductImage> {
  const limits = PRODUCT_IMAGE_LIMITS;
  if (!file.size)
    throw new ProductImageValidationError('Izabrana slika nije ispravna.');
  if (file.size > limits.maximumBytes)
    throw new ProductImageValidationError('Slika može imati najviše 3 MiB.');
  if (!limits.allowedMimeTypes.some((type) => type === file.type))
    throw new ProductImageValidationError(
      'Podržani formati su JPEG, PNG i WebP.',
    );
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
      mime === 'image/jpeg' &&
      !bytes.subarray(-2).equals(Buffer.from([0xff, 0xd9]))
    )
      throw new Error('Incomplete JPEG container');
    if (
      mime === 'image/png' &&
      !bytes
        .subarray(-12)
        .equals(Buffer.from([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]))
    )
      throw new Error('Incomplete PNG container');
    if (mime === 'image/webp' && bytes.readUInt32LE(4) + 8 !== bytes.length)
      throw new Error('Incomplete WebP container');
    // Sharp can decode only the default APNG frame. Reject the animation
    // container explicitly rather than silently publishing that frame.
    if (mime === 'image/png') {
      for (let offset = 8; offset < bytes.length;) {
        if (offset + 12 > bytes.length) throw new Error('Incomplete PNG chunk');
        const length = bytes.readUInt32BE(offset);
        if (offset + 12 + length > bytes.length)
          throw new Error('Incomplete PNG chunk');
        if (bytes.toString('ascii', offset + 4, offset + 8) === 'acTL')
          throw new Error('Animated PNG');
        offset += length + 12;
      }
    }
    if (
      mime === 'image/webp' &&
      bytes.toString('ascii', 12, 16) === 'VP8X' &&
      bytes[20] & 0x02
    )
      throw new Error('Animated WebP');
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
      (metadata.pages ?? 1) > 1 ||
      metadata.loop !== undefined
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
  } catch (error) {
    if (error instanceof ProductImageValidationError) throw error;
    throw new ProductImageValidationError(
      'Slika je oštećena, animirana ili prelazi 6000 px po strani / 24 miliona piksela.',
    );
  } finally {
    activeDecodes--;
  }
}
