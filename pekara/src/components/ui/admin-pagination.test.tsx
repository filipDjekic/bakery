// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
import { AdminPagination, pageLinks } from './admin-pagination';
import { paginationFor } from '@/lib/list-query';
it('shows bounded numbered links, ranges and preserved filters', () => {
  render(
    <AdminPagination
      pathname="/admin/products"
      pagination={paginationFor(20000, 500)}
      filters={{ q: 'burek', active: 'false' }}
    />,
  );
  expect(screen.getByRole('status')).toHaveTextContent('9981–10000 od 20000');
  expect(screen.getAllByRole('link')).toHaveLength(7);
  expect(screen.getByRole('link', { name: 'Strana 500' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(screen.getByRole('link', { name: 'Sledeća' })).toHaveAttribute(
    'href',
    '/admin/products?q=burek&active=false&page=501&pageSize=20',
  );
  fireEvent.change(screen.getByLabelText('Broj rezultata po stranici'), {
    target: { value: '50' },
  });
  expect(push).toHaveBeenCalledWith(
    '/admin/products?q=burek&active=false&page=1&pageSize=50',
    { scroll: false },
  );
  expect(pageLinks(500, 1000)).toHaveLength(7);
});
it('keeps empty ranges and disabled controls accessible', () => {
  render(
    <AdminPagination
      pathname="/admin/categories"
      pagination={paginationFor(0, 999)}
    />,
  );
  expect(screen.getByRole('status')).toHaveTextContent('0–0 od 0');
  expect(screen.getByText('Prethodna')).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(screen.getByText('Sledeća')).toHaveAttribute('aria-disabled', 'true');
});
