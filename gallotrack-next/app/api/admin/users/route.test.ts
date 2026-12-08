import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { DELETE, PATCH } from './route';

const mocks = vi.hoisted(() => ({
  verifyAdmin: vi.fn(),
  logAdminAction: vi.fn(),
}));

vi.mock('@/lib/api/verify-admin', () => ({ verifyAdmin: mocks.verifyAdmin }));
vi.mock('@/lib/api/audit-log', () => ({ logAdminAction: mocks.logAdminAction }));

type Call = {
  table: string;
  op: 'upsert' | 'update' | 'delete';
  payload?: unknown;
  column?: string;
  value?: unknown;
};

const calls: Call[] = [];

function fakeClient(error: string | null = null) {
  return {
    from(table: string) {
      return {
        upsert: async (payload: unknown) => {
          calls.push({ table, op: 'upsert', payload });
          return { error: error ? { message: error } : null };
        },
        update: (payload: unknown) => ({
          eq: async (column: string, value: unknown) => {
            calls.push({ table, op: 'update', payload, column, value });
            return { error: error ? { message: error } : null };
          },
        }),
        delete: () => ({
          eq: async (column: string, value: unknown) => {
            calls.push({ table, op: 'delete', column, value });
            return { error: error ? { message: error } : null };
          },
        }),
      };
    },
  };
}

function patch(body: unknown) {
  return new NextRequest('http://localhost/api/admin/users', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function remove(userId: string) {
  return new NextRequest(`http://localhost/api/admin/users?user_id=${userId}`, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer token' },
  });
}

describe('/api/admin/users writes', () => {
  beforeEach(() => {
    calls.length = 0;
    mocks.verifyAdmin.mockReset();
    mocks.logAdminAction.mockReset();
    mocks.verifyAdmin.mockResolvedValue({
      ok: true,
      adminClient: fakeClient(),
      userId: 'admin-1',
    });
  });

  it('suspends another profile through the service-role client', async () => {
    const response = await PATCH(
      patch({ user_id: 'user-2', action: 'status', value: 'suspended' }),
    );

    expect(response.status).toBe(200);
    expect(calls).toEqual([
      {
        table: 'profiles',
        op: 'upsert',
        payload: expect.objectContaining({
          id: 'user-2',
          is_active: false,
          account_status: 'suspended',
        }),
      },
    ]);
    expect(mocks.logAdminAction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'account_suspended', targetId: 'user-2' }),
    );
  });

  it('verifies another profile', async () => {
    const response = await PATCH(
      patch({ user_id: 'user-2', action: 'verify', value: true }),
    );

    expect(response.status).toBe(200);
    expect(calls[0]).toMatchObject({
      table: 'profiles',
      op: 'update',
      payload: { is_verified: true },
      column: 'id',
      value: 'user-2',
    });
    expect(mocks.logAdminAction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'user_verified' }),
    );
  });

  it('changes another profile role', async () => {
    const response = await PATCH(
      patch({ user_id: 'user-2', action: 'role', value: 'admin' }),
    );

    expect(response.status).toBe(200);
    expect(calls[0]).toMatchObject({
      table: 'profiles',
      op: 'upsert',
      payload: { id: 'user-2', role: 'admin', is_admin: true },
    });
  });

  it('refuses to let an admin deactivate or demote themselves', async () => {
    const deactivate = await PATCH(
      patch({ user_id: 'admin-1', action: 'status', value: 'deactivated' }),
    );
    const demote = await PATCH(
      patch({ user_id: 'admin-1', action: 'role', value: 'owner' }),
    );

    expect(deactivate.status).toBe(400);
    expect(demote.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('rejects unknown actions and bad values', async () => {
    expect((await PATCH(patch({ user_id: 'user-2', action: 'nope' }))).status).toBe(400);
    expect(
      (await PATCH(patch({ user_id: 'user-2', action: 'status', value: 'gone' }))).status,
    ).toBe(400);
    expect(
      (await PATCH(patch({ user_id: 'user-2', action: 'verify', value: 'yes' }))).status,
    ).toBe(400);
    expect(calls).toEqual([]);
  });

  it('deletes match, fowl, farms and profile rows in order', async () => {
    const response = await DELETE(remove('user-2'));

    expect(response.status).toBe(200);
    expect(calls.map((call) => `${call.table}.${call.column}`)).toEqual([
      'match.user_id',
      'fowl.user_id',
      'farms.owner_id',
      'profiles.id',
    ]);
    expect(mocks.logAdminAction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'user_records_deleted', targetId: 'user-2' }),
    );
  });

  it('refuses to delete the signed-in admin and reports write errors', async () => {
    expect((await DELETE(remove('admin-1'))).status).toBe(400);

    mocks.verifyAdmin.mockResolvedValue({
      ok: true,
      adminClient: fakeClient('RLS denied'),
      userId: 'admin-1',
    });
    const failed = await PATCH(
      patch({ user_id: 'user-2', action: 'verify', value: true }),
    );
    expect(failed.status).toBe(500);
    await expect(failed.json()).resolves.toEqual({ error: 'RLS denied' });
  });

  it('returns the verifyAdmin response for non-admins', async () => {
    mocks.verifyAdmin.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    });

    const response = await PATCH(
      patch({ user_id: 'user-2', action: 'status', value: 'suspended' }),
    );
    expect(response.status).toBe(403);
    expect(calls).toEqual([]);
  });
});
