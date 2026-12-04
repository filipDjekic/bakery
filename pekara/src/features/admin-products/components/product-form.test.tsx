// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  push: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('../actions/create-product', () => ({
  createProductAction: mocks.create,
}));
vi.mock('../actions/update-product', () => ({
  updateProductAction: mocks.update,
}));
import { ProductForm } from './product-form';
const category = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Peciva',
  isActive: true,
};
function fill() {
  fireEvent.change(screen.getByLabelText('Naziv', { exact: true }), {
    target: { value: 'Ђеврек' },
  });
  fireEvent.change(screen.getByLabelText('Opis', { exact: true }), {
    target: { value: 'Domaći đevrek' },
  });
  fireEvent.change(screen.getByLabelText('Cena (RSD)', { exact: true }), {
    target: { value: '0,29' },
  });
  fireEvent.change(screen.getByLabelText('Kategorija', { exact: true }), {
    target: { value: category.id },
  });
  fireEvent.click(screen.getByLabelText('Aktivan', { exact: true }));
}
beforeEach(() => {
  vi.clearAllMocks();
});
it('preserves values and field errors, converts exact minor units and blocks repeat submission', async () => {
  const gate = Promise.withResolvers<{
    status: 'error';
    message: string;
    fieldErrors: { categoryId: string };
  }>();
  mocks.create.mockReturnValue(gate.promise);
  render(<ProductForm categories={[category]} />);
  fill();
  const form = screen
    .getByRole('button', { name: 'Kreiraj proizvod' })
    .closest('form')!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('button', { name: /Čuvanje/ })).toBeDisabled();
  expect(mocks.create.mock.calls[0]![1].get('priceRsd')).toBe('0,29');
  expect(mocks.create.mock.calls[0]![1].has('image')).toBe(false);
  expect(screen.getByLabelText('Slug', { exact: true })).toHaveValue('djevrek');
  gate.resolve({
    status: 'error',
    message: 'Proverite kategoriju',
    fieldErrors: { categoryId: 'Kategorija nije aktivna' },
  });
  await waitFor(() =>
    expect(screen.getByText('Kategorija nije aktivna')).toBeVisible(),
  );
  expect(screen.getByLabelText('Naziv', { exact: true })).toHaveValue('Ђеврек');
  expect(screen.getByLabelText('Cena (RSD)', { exact: true })).toHaveValue(
    '0,29',
  );
  expect(screen.getByLabelText('Kategorija', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
});
it('validates before upload and mutation', async () => {
  render(<ProductForm categories={[category]} />);
  fill();
  fireEvent.change(screen.getByLabelText('Cena (RSD)', { exact: true }), {
    target: { value: '1.234' },
  });
  fireEvent.submit(
    screen.getByRole('button', { name: 'Kreiraj proizvod' }).closest('form')!,
  );
  await waitFor(() =>
    expect(
      screen.getByLabelText('Cena (RSD)', { exact: true }),
    ).toHaveAttribute('aria-invalid', 'true'),
  );
  expect(mocks.create).not.toHaveBeenCalled();
});

it('sends the selected File in multipart form data and preserves the preview on a controlled error', async () => {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn().mockReturnValue('blob:local-preview'),
      revokeObjectURL: vi.fn(),
    }),
  );
  mocks.create.mockResolvedValue({
    status: 'error',
    message: 'Otpremanje slika trenutno nije dostupno.',
    fieldErrors: { image: 'Otpremanje slika trenutno nije dostupno.' },
  });
  render(<ProductForm categories={[category]} />);
  fill();
  const file = new File(['png'], 'photo.png', { type: 'image/png' });
  const input = screen.getByLabelText('Slika proizvoda');
  fireEvent.change(input, { target: { files: [file] } });
  const form = screen
    .getByRole('button', { name: 'Kreiraj proizvod' })
    .closest('form')!;
  // jsdom does not copy input.files set by fireEvent into native FormData.
  const NativeFormData = globalThis.FormData;
  const capture = vi
    .spyOn(globalThis, 'FormData')
    .mockImplementation(function (element) {
      const result = new NativeFormData(element as HTMLFormElement);
      result.set('image', file);
      return result;
    });
  expect(form).toHaveAttribute('enctype', 'multipart/form-data');
  fireEvent.submit(form);
  await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
  expect(mocks.create.mock.calls[0]![1].get('image')).toBe(file);
  expect(screen.getByAltText('Pregled slike proizvoda')).toHaveAttribute(
    'src',
    'blob:local-preview',
  );
  await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
  capture.mockRestore();
});

it('handles rejected Server Action requests without losing field values', async () => {
  mocks.create.mockRejectedValueOnce(new Error('Body exceeded 4mb limit'));
  render(<ProductForm categories={[category]} />);
  fill();
  fireEvent.submit(
    screen.getByRole('button', { name: 'Kreiraj proizvod' }).closest('form')!,
  );
  await waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Slika može imati najviše 3 MiB.',
    ),
  );
  expect(screen.getByLabelText('Naziv', { exact: true })).toHaveValue('Ђеврек');
  expect(
    screen.getByRole('button', { name: 'Kreiraj proizvod' }),
  ).toBeEnabled();
});
