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
      setLocalError('Izaberite JPEG, PNG ili WebP do 10 MiB.');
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
          Izaberite ili prevucite JPEG, PNG ili WebP do 10 MiB. Preporuka: 1200
          × 1200 (najmanje 600 × 600); najviše 6000 px po strani i 24 miliona
          piksela.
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
        <Image
          unoptimized={Boolean(preview)}
          src={displayed}
          width={320}
          height={240}
          sizes="(max-width: 640px) 100vw, 320px"
          alt="Pregled slike proizvoda"
          className="h-auto max-h-60 w-auto max-w-full rounded-xl object-contain"
        />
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
