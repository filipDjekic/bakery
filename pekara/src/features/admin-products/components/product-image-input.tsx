'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { PRODUCT_IMAGE_LIMITS } from '@/config/limits';

export function ProductImageInput({
  existingUrl,
  active,
  error,
  pending,
}: {
  existingUrl?: string | null;
  active: boolean;
  error?: string;
  pending: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [localError, setLocalError] = useState('');
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  function select(file?: File) {
    setLocalError('');
    if (
      file &&
      (file.size > PRODUCT_IMAGE_LIMITS.maximumBytes ||
        !PRODUCT_IMAGE_LIMITS.allowedMimeTypes.some(
          (mime) => mime === file.type,
        ))
    ) {
      setLocalError(
        file.size > PRODUCT_IMAGE_LIMITS.maximumBytes
          ? 'Slika može imati najviše 3 MiB.'
          : 'Podržani formati su JPEG, PNG i WebP.',
      );
      if (input.current) input.current.value = '';
      setPreview(null);
      return;
    }
    setRemoved(false);
    setPreview(file ? URL.createObjectURL(file) : null);
  }
  const displayed = preview ?? (removed && !active ? null : existingUrl);
  return (
    <div className="space-y-3">
      <label
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (pending || !input.current) return;
          const file = event.dataTransfer.files[0];
          if (!file) return;
          const transfer = new DataTransfer();
          transfer.items.add(file);
          input.current.files = transfer.files;
          select(file);
        }}
        className="border-border block space-y-2 rounded-xl border border-dashed p-4"
      >
        <span className="font-semibold">
          Slika (obavezna za aktivan proizvod)
        </span>
        <Input
          ref={input}
          required={active && !existingUrl}
          disabled={pending}
          type="file"
          name="image"
          aria-label="Slika proizvoda"
          aria-invalid={Boolean(localError || error)}
          aria-describedby="image-help image-error"
          accept={PRODUCT_IMAGE_LIMITS.allowedMimeTypes.join(',')}
          onChange={(event) => select(event.target.files?.[0])}
        />
        <span id="image-help" className="text-muted block text-sm">
          Izaberite ili prevucite JPEG, PNG ili WebP do 3 MiB. Preporuka:{' '}
          {PRODUCT_IMAGE_LIMITS.recommendedDimension}
          {' × '}
          {PRODUCT_IMAGE_LIMITS.recommendedDimension}; najviše 6000 px po strani
          i 24 miliona piksela.
        </span>
      </label>
      <span
        id="image-error"
        className="block text-sm text-red-800"
        role={localError ? 'alert' : undefined}
      >
        {localError || error}
      </span>
      {displayed ? (
        <div className="relative aspect-[4/3] w-full max-w-80">
          <Image
            unoptimized={Boolean(preview)}
            src={displayed}
            fill
            sizes="(max-width: 320px) 100vw, 320px"
            alt="Pregled slike proizvoda"
            className="rounded-xl object-contain"
          />
        </div>
      ) : null}
      {preview ? (
        <button
          type="button"
          disabled={pending}
          className="text-primary min-h-11 text-sm font-semibold"
          onClick={() => {
            if (input.current) input.current.value = '';
            setPreview(null);
          }}
        >
          Otkaži novu sliku
        </button>
      ) : null}
      {existingUrl ? (
        <label className="flex items-center gap-2 text-sm">
          <Input
            type="checkbox"
            name="removeImage"
            disabled={active || pending || Boolean(preview)}
            checked={removed && !active}
            onChange={(event) => setRemoved(event.target.checked)}
          />
          Ukloni postojeću sliku (samo neaktivan proizvod)
        </label>
      ) : null}
    </div>
  );
}
