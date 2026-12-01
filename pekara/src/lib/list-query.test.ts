import { describe, expect, it } from 'vitest';
import {
  pageNumber,
  pageSizeNumber,
  paginationFor,
  listFilters,
} from './list-query';

describe('bounded pagination', () => {
  it.each([
    undefined,
    '',
    'bad',
    '-1',
    '0',
    '1.2',
    '1e3',
    '0x10',
    Infinity,
    '9'.repeat(30),
  ])('normalizes invalid page %s', (value) => {
    expect(pageNumber(value)).toBe(1);
  });
  it.each([0, 1, 19, 20, 21, 40, 87])('handles dataset size %s', (total) => {
    const last = paginationFor(total, 999999);
    expect(last.page).toBe(Math.max(1, Math.ceil(total / 20)));
    expect(last.hasNextPage).toBe(false);
    expect(last.hasPreviousPage).toBe(last.page > 1);
    expect(paginationFor(total, 1).page).toBe(1);
  });
  it.each([10, 20, 25, 50, 100])('supports size %s', (size) =>
    expect(pageSizeNumber(String(size))).toBe(size),
  );
  it.each(['1000', '1', '1.5', 'bad', '1e2', '-1', '0'])(
    'bounds invalid size %s',
    (size) => expect(pageSizeNumber(size, 25)).toBe(25),
  );
  it('keeps per-resource defaults and middle-page metadata', () => {
    expect(paginationFor(87, 2)).toEqual({
      page: 2,
      pageSize: 20,
      totalItems: 87,
      totalPages: 5,
      hasPreviousPage: true,
      hasNextPage: true,
    });
    expect(paginationFor(87, 2, undefined, 25).pageSize).toBe(25);
    expect(listFilters({ search: ' burek ', active: 'bad' })).toMatchObject({
      q: 'burek',
      active: undefined,
    });
  });
});
