import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  headers: vi.fn(),
  getSession: vi.fn(),
  findUser: vi.fn(),
}));

vi.mock('next/server', () => ({ connection: mocks.connection }));
vi.mock('next/headers.js', () => ({ headers: mocks.headers }));
vi.mock('./auth.ts', () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock('./prisma.ts', () => ({
  authPrisma: { user: { findUnique: mocks.findUser } },
}));

import { getCurrentUser } from './current-user';

const user = {
  id: 'admin',
  name: 'Admin',
  email: 'admin@example.test',
  role: 'ADMIN' as const,
  isActive: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.headers.mockResolvedValue(new Headers());
  mocks.getSession.mockResolvedValue({ user: { id: user.id } });
  mocks.findUser.mockResolvedValue(user);
});

it('waits for a request before reading headers, resolving a session or querying the user', async () => {
  let connect!: () => void;
  mocks.connection.mockReturnValue(
    new Promise<void>((resolve) => (connect = resolve)),
  );
  const pending = getCurrentUser();
  expect(mocks.connection).toHaveBeenCalledOnce();
  expect(mocks.headers).not.toHaveBeenCalled();
  expect(mocks.getSession).not.toHaveBeenCalled();
  expect(mocks.findUser).not.toHaveBeenCalled();
  connect();
  await expect(pending).resolves.toEqual({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  });
  expect(mocks.getSession).toHaveBeenCalledWith({
    headers: expect.any(Headers),
  });
  expect(mocks.findUser).toHaveBeenCalledWith({
    where: { id: user.id },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });
});

it('leaves injected dependencies independent of Next request APIs and uncached', async () => {
  const dependencies = {
    getSession: vi.fn().mockResolvedValue({ user: { id: user.id } }),
    findUser: vi.fn().mockResolvedValue(user),
  };
  await expect(getCurrentUser(dependencies)).resolves.toMatchObject({
    role: 'ADMIN',
  });
  dependencies.findUser.mockResolvedValue({ ...user, role: 'STAFF' });
  await expect(getCurrentUser(dependencies)).resolves.toMatchObject({
    role: 'STAFF',
  });
  dependencies.findUser.mockResolvedValue({ ...user, isActive: false });
  await expect(getCurrentUser(dependencies)).resolves.toBeNull();
  expect(dependencies.getSession).toHaveBeenCalledTimes(3);
  expect(mocks.connection).not.toHaveBeenCalled();
  expect(mocks.getSession).not.toHaveBeenCalled();
});

it('does not look up users when Better Auth rejects an absent or expired session', async () => {
  mocks.getSession.mockResolvedValue(null);
  await expect(getCurrentUser()).resolves.toBeNull();
  expect(mocks.findUser).not.toHaveBeenCalled();
});
