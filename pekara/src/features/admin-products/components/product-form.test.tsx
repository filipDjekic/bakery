// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  prepare: vi.fn(),
  upload: vi.fn(),
  push: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('../actions/create-product', () => ({
  createProductAction: mocks.create,
}));
vi.mock('../actions/update-product', () => ({
  updateProductAction: mocks.update,
}));
vi.mock('../actions/prepare-product-image', () => ({
  prepareProductImage: mocks.prepare,
}));
vi.mock('@vercel/blob/client', () => ({ upload: mocks.upload }));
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
  expect(mocks.upload).not.toHaveBeenCalled();
});
