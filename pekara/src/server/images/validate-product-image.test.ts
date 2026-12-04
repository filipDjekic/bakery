import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import {
  validateProductImage,
  ProductImageValidationError,
  productImageFile,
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
  it('accepts multipart Files from another constructor and treats only empty placeholders as absent', () => {
    const form = new FormData();
    form.set('image', new File([], ''));
    expect(productImageFile(form)).toBeNull();
    const selected = new File(['image'], 'photo.png', { type: 'image/png' });
    form.set('image', selected);
    const OriginalFile = File;
    vi.stubGlobal('File', class extends OriginalFile {});
    try {
      expect(selected instanceof File).toBe(false);
      expect(productImageFile(form)).toBe(selected);
    } finally {
      vi.unstubAllGlobals();
    }
    form.set('image', 'https://attacker.test/photo.png');
    expect(() => productImageFile(form)).toThrow(ProductImageValidationError);
    const empty = new File([], 'selected-empty.png', { type: 'image/png' });
    form.set('image', empty);
    expect(productImageFile(form)).toBe(empty);
  });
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
  it('accepts a bounded original and reduces output dimensions', async () => {
    const input = await sharp(randomBytes(2200 * 400 * 3), {
      raw: { width: 2200, height: 400, channels: 3 },
    })
      .png()
      .toBuffer();
    expect(input.length).toBeLessThanOrEqual(PRODUCT_IMAGE_LIMITS.maximumBytes);
    const output = await validateProductImage(file(input));
    expect(output.width).toBe(2000);
    expect(output.height).toBe(364);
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
  it('retains the alpha channel values and strips GPS/XMP metadata', async () => {
    const input = await source()
      .withExif({
        IFD0: { Artist: 'Private author' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '44/1 48/1 0/1' },
      })
      .withXmp(
        '<x:xmpmeta xmlns:x="adobe:ns:meta/">private metadata</x:xmpmeta>',
      )
      .png()
      .toBuffer();
    const output = await validateProductImage(file(input));
    const metadata = await sharp(output.bytes).metadata();
    expect(metadata.exif).toBeUndefined();
    expect(metadata.xmp).toBeUndefined();
    const { data, info } = await sharp(output.bytes)
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    expect(data[3]).toBeCloseTo(102, -1);
  });
  it('rejects animated WebP and APNG containers instead of keeping only the first frame', async () => {
    const animated = await sharp(
      Buffer.concat([Buffer.alloc(4 * 4 * 3, 0), Buffer.alloc(4 * 4 * 3, 255)]),
      {
        raw: { width: 4, height: 8, channels: 3, pageHeight: 4 },
      },
    )
      .webp({ loop: 0, delay: [100, 100] })
      .toBuffer();
    expect((await sharp(animated).metadata()).pages).toBe(2);
    await expect(
      validateProductImage(file(animated, 'image/webp')),
    ).rejects.toBeInstanceOf(ProductImageValidationError);
    const png = await source().png().toBuffer();
    const chunk = (name: string, payload: Buffer) => {
      const result = Buffer.alloc(payload.length + 12);
      result.writeUInt32BE(payload.length, 0);
      result.write(name, 4);
      payload.copy(result, 8);
      let crc = 0xffffffff;
      for (const byte of result.subarray(4, -4)) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++)
          crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
      result.writeUInt32BE((crc ^ 0xffffffff) >>> 0, result.length - 4);
      return result;
    };
    // A complete single-frame APNG is animated even if Sharp decodes its default frame.
    const control = Buffer.alloc(8);
    control.writeUInt32BE(1, 0);
    const frame = Buffer.alloc(26);
    frame.writeUInt32BE(64, 4);
    frame.writeUInt32BE(32, 8);
    frame.writeUInt16BE(1, 20);
    frame.writeUInt16BE(10, 22);
    const apng = Buffer.concat([
      png.subarray(0, 33),
      chunk('acTL', control),
      chunk('fcTL', frame),
      png.subarray(33),
    ]);
    expect((await sharp(apng).png().toBuffer()).length).toBeGreaterThan(0);
    await expect(validateProductImage(file(apng))).rejects.toBeInstanceOf(
      ProductImageValidationError,
    );
  });
  it('rejects empty files and valid images one byte above the upload budget', async () => {
    await expect(validateProductImage(file(new Uint8Array()))).rejects.toThrow(
      'nije ispravna',
    );
    const input = await sharp(randomBytes(1100 * 1000 * 3), {
      raw: { width: 1100, height: 1000, channels: 3 },
    })
      .png()
      .toBuffer();
    expect(input.length).toBeGreaterThan(PRODUCT_IMAGE_LIMITS.maximumBytes);
    await expect(validateProductImage(file(input))).rejects.toThrow('3 MiB');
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
