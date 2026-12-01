// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
import { CategoryFilter } from './category-filter';
const categories = Array.from({ length: 12 }, (_, i) => ({
  id: String(i),
  name: `Kategorija ${i}`,
  slug: `kategorija-${i}`,
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  push.mockClear();
});
it('uses a labelled select for many categories and preserves URL filters', () => {
  const view = render(
    <CategoryFilter
      categories={categories}
      selectedCategorySlug="kategorija-2"
      query="hleb"
      sort="name"
    />,
  );
  const select = screen.getByRole('combobox', { name: 'Kategorija proizvoda' });
  expect(select).toHaveValue('kategorija-2');
  fireEvent.change(select, { target: { value: '' } });
  expect(push).toHaveBeenCalledWith('/proizvodi?q=hleb&sort=name', {
    scroll: false,
  });
  view.rerender(
    <CategoryFilter
      categories={categories}
      selectedCategorySlug="kategorija-5"
    />,
  );
  expect(select).toHaveValue('kategorija-5');
  expect(screen.queryAllByRole('link')).toHaveLength(0);
});
it('measures label overflow on narrow screens and restores visible tabs on desktop', () => {
  let width = 320;
  let resize = () => {};
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
    () => width,
  );
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(800);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  render(
    <CategoryFilter
      categories={[
        {
          id: 'long',
          name: 'Vrlo dugačak naziv kategorije domaćih peciva',
          slug: 'dugacak',
        },
      ]}
      selectedCategorySlug="dugacak"
    />,
  );
  expect(screen.getByRole('combobox')).toHaveValue('dugacak');
  width = 900;
  act(() => resize());
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Vrlo dugačak/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
});
