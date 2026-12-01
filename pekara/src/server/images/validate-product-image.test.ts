import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
  validateProductImage,
  ProductImageValidationError,
} from './validate-product-image';
import { PRODUCT_IMAGE_LIMITS } from '@/config/limits';
const file = (bytes: Uint8Array, type = 'image/png') =>
  new File([Buffer.from(bytes)], 'image', { type });
const source = () =>
  sharp({
    create: {
      width: 64,
      height: 32,
      channels: 4,
      background: { r: 50, g: 100, b: 150, alpha: 0.4 },
    },
  });
describe('authoritative image decoder', () => {
  it.each(['jpeg', 'png', 'webp'] as const)(
    'rejects truncated %s pixel content',
    async (format) => {
      const input = await sharp(randomBytes(128 * 128 * 3), {
        raw: { width: 128, height: 128, channels: 3 },
      })
        .toFormat(format)
        .toBuffer();
      for (const end of [
        input.length - 1,
        input.length - 16,
        input.length - 64,
        Math.floor(input.length / 2),
      ]) {
        await expect(
          validateProductImage(file(input.subarray(0, end), `image/${format}`)),
        ).rejects.toBeInstanceOf(ProductImageValidationError);
      }
    },
  );
  it('rejects corrupt PNG pixel data even when its metadata is readable', async () => {
    const input = await source().png().toBuffer();
    const corrupt = Buffer.from(input);
    corrupt[Math.floor(corrupt.length / 2)] ^= 0xff;
    expect((await sharp(corrupt).metadata()).width).toBe(64);
    await expect(validateProductImage(file(corrupt))).rejects.toBeInstanceOf(
      ProductImageValidationError,
    );
  });
  it('bounds concurrent input reads and releases capacity after a failed read', async () => {
    const release = Promise.withResolvers<ArrayBuffer>();
    const busyFile = () =>
      Object.assign(file(new Uint8Array([1])), {
        arrayBuffer: () => release.promise,
      });
    const pending = Array.from(
      { length: PRODUCT_IMAGE_LIMITS.maximumConcurrentDecodes },
      () => validateProductImage(busyFile()),
    );
    await expect(
      validateProductImage(file(new Uint8Array([1]))),
    ).rejects.toThrow('zauzeta');
    release.resolve(new ArrayBuffer(1));
    await Promise.all(
      pending.map((result) =>
        expect(result).rejects.toBeInstanceOf(ProductImageValidationError),
      ),
    );
    const png = await source().png().toBuffer();
    await expect(validateProductImage(file(png))).resolves.toMatchObject({
      mimeType: 'image/webp',
    });
  });
  it.each(['jpeg', 'png', 'webp'] as const)(
    'decodes %s, strips metadata, preserves aspect ratio without upscaling',
    async (format) => {
      const input = await source().withMetadata().toFormat(format).toBuffer();
      const output = await validateProductImage(file(input, `image/${format}`));
      const meta = await sharp(output.bytes).metadata();
      expect([output.width, output.height]).toEqual([64, 32]);
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
      expect(meta.icc).toBeUndefined();
      if (format !== 'jpeg') expect(meta.hasAlpha).toBe(true);
    },
  );
  it('accepts a valid original above 3 MiB and reduces output dimensions', async () => {
    const input = await sharp(randomBytes(2200 * 800 * 3), {
      raw: { width: 2200, height: 800, channels: 3 },
    })
      .png()
      .toBuffer();
    expect(input.length).toBeGreaterThan(3 * 1024 * 1024);
    const output = await validateProductImage(file(input));
    expect(output.width).toBe(2000);
    expect(output.height).toBe(727);
    expect(output.bytes.length).toBeLessThan(input.length);
  });
  it('corrects EXIF orientation', async () => {
    const input = await source()
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const output = await validateProductImage(file(input, 'image/jpeg'));
    expect([output.width, output.height]).toEqual([32, 64]);
  });
  it('rejects oversize, spoofed, unsupported, corrupt and excessive dimensions', async () => {
    const png = await source().png().toBuffer();
    const wide = await sharp({
      create: { width: 6001, height: 1, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer();
    const bomb = await sharp({
      create: { width: 6000, height: 6000, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer();
    for (const invalid of [
      file(new Uint8Array(PRODUCT_IMAGE_LIMITS.maximumBytes + 1)),
      file(png, 'image/jpeg'),
      file(png, 'image/svg+xml'),
      file(png.subarray(0, 40)),
      file(wide),
      file(bomb),
      file(Buffer.from('MZ executable')),
    ])
      await expect(validateProductImage(invalid)).rejects.toBeInstanceOf(
        ProductImageValidationError,
      );
  });
});
