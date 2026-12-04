// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ProductImageInput } from './product-image-input';
import { PRODUCT_IMAGE_LIMITS } from '@/config/limits';

beforeEach(() => {
  URL.createObjectURL = vi.fn().mockReturnValue('blob:preview');
  URL.revokeObjectURL = vi.fn();
});

it('previews, cancels and revokes selected images while retaining the existing image', () => {
  const { unmount } = render(
    <ProductImageInput
      active={false}
      pending={false}
      existingUrl="https://test.public.blob.vercel-storage.com/products/old.webp"
    />,
  );
  const input = screen.getByLabelText('Slika proizvoda');
  const file = new File(['image'], 'photo.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [file] } });
  expect(URL.createObjectURL).toHaveBeenCalledWith(file);
  expect(screen.getByAltText('Pregled slike proizvoda')).toHaveAttribute(
    'src',
    'blob:preview',
  );
  expect(screen.getByLabelText(/Ukloni postojeću/)).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Otkaži novu sliku' }));
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  expect(
    screen.getByAltText('Pregled slike proizvoda').getAttribute('src'),
  ).toContain('old.webp');
  fireEvent.change(input, { target: { files: [file] } });
  unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
});

it('rejects oversized and unsupported selections before creating a preview', () => {
  render(<ProductImageInput active={false} pending={false} />);
  const input = screen.getByLabelText('Slika proizvoda');
  fireEvent.change(input, {
    target: {
      files: [
        new File(
          [new Uint8Array(PRODUCT_IMAGE_LIMITS.maximumBytes + 1)],
          'big.png',
          { type: 'image/png' },
        ),
      ],
    },
  });
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Slika može imati najviše 3 MiB.',
  );
  fireEvent.change(input, {
    target: {
      files: [new File(['svg'], 'photo.svg', { type: 'image/svg+xml' })],
    },
  });
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Podržani formati su JPEG, PNG i WebP.',
  );
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

it('contains previews in a responsive frame and releases each replaced object URL', () => {
  vi.mocked(URL.createObjectURL)
    .mockReturnValueOnce('blob:landscape')
    .mockReturnValueOnce('blob:portrait');
  const { unmount } = render(
    <ProductImageInput active={false} pending={false} />,
  );
  const input = screen.getByLabelText('Slika proizvoda');
  const select = () =>
    fireEvent.change(input, {
      target: {
        files: [new File(['image'], 'photo.png', { type: 'image/png' })],
      },
    });
  select();
  const image = screen.getByAltText('Pregled slike proizvoda');
  expect(image).toHaveAttribute('data-nimg', 'fill');
  expect(image).toHaveClass('object-contain');
  expect(image.parentElement).toHaveClass(
    'relative',
    'w-full',
    'max-w-80',
    'aspect-[4/3]',
  );
  expect(image).not.toHaveAttribute('width');
  expect(image).not.toHaveAttribute('height');
  expect(image).not.toHaveAttribute('srcset');
  select();
  expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:landscape');
  expect(image).toHaveAttribute('src', 'blob:portrait');
  unmount();
  expect(URL.revokeObjectURL).toHaveBeenLastCalledWith('blob:portrait');
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
});

it('allows removal only for inactive products and locks image selection while pending', () => {
  const props = {
    existingUrl:
      'https://test.public.blob.vercel-storage.com/products/old.webp',
    active: false,
    pending: false,
  };
  const { rerender } = render(<ProductImageInput {...props} />);
  fireEvent.click(screen.getByLabelText(/Ukloni postojeću/));
  expect(
    screen.queryByAltText('Pregled slike proizvoda'),
  ).not.toBeInTheDocument();
  rerender(<ProductImageInput {...props} active />);
  expect(screen.getByLabelText(/Ukloni postojeću/)).toBeDisabled();
  expect(screen.getByLabelText(/Ukloni postojeću/)).not.toBeChecked();
  expect(screen.getByAltText('Pregled slike proizvoda')).toBeVisible();
  rerender(<ProductImageInput {...props} pending />);
  expect(screen.getByLabelText('Slika proizvoda')).toBeDisabled();
});
