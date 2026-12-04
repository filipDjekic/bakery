// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ connection: vi.fn(), settings: vi.fn() }));
vi.mock('next/server', () => ({ connection: mocks.connection }));
vi.mock('@/server/queries/public-settings', () => {
  mocks.settings.mockResolvedValue({
    bakeryName: 'Test pekara',
    address: 'Glavna 1, Beograd',
    phone: '+381111234567',
    timezone: 'Europe/Belgrade',
    todayHoursLabel: '08:00–16:00',
    isOpen: true,
    businessHours: [
      { weekday: 1, openMinute: 480, closeMinute: 960 },
      { weekday: 6, openMinute: 540, closeMinute: 780 },
    ],
  });
  return { getPublicChromeSettings: mocks.settings };
});

import { PublicFooter } from './public-footer';

describe('public footer', () => {
  it('links phone and address and exposes today and full weekly hours', async () => {
    render(await PublicFooter());
    expect(screen.getByRole('link', { name: '+381111234567' })).toHaveAttribute(
      'href',
      'tel:+381111234567',
    );
    expect(
      screen.getByRole('link', { name: 'Glavna 1, Beograd' }),
    ).toHaveAttribute(
      'href',
      expect.stringContaining('google.com/maps/search'),
    );
    expect(screen.getByText('Danas: 08:00–16:00')).toBeInTheDocument();
    expect(screen.getByText('Pogledaj radno vreme')).toBeInTheDocument();
    expect(screen.getByText('Ponedeljak')).toBeInTheDocument();
    expect(screen.getAllByText('Zatvoreno')).toHaveLength(5);
  });
});

it('keeps its clock read at request time even without bakery settings', async () => {
  mocks.settings.mockResolvedValueOnce(null);
  let connect!: () => void;
  mocks.connection.mockReturnValue(
    new Promise<void>((resolve) => (connect = resolve)),
  );
  let rendered = false;
  const pending = PublicFooter().then((footer) => {
    rendered = true;
    return footer;
  });
  await Promise.resolve();
  await Promise.resolve();
  expect(mocks.connection).toHaveBeenCalledOnce();
  expect(rendered).toBe(false);
  connect();
  render(await pending);
  expect(screen.getByText(/Sva prava/)).toHaveTextContent(
    String(new Date().getFullYear()),
  );
});
