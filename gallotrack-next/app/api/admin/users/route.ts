import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/api/verify-admin';
import { logAdminAction } from '@/lib/api/audit-log';

const ACCOUNT_STATUSES = ['active', 'suspended', 'deactivated'] as const;
type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export async function GET(request: NextRequest) {
  const result = await verifyAdmin(request);
  if (!result.ok) return result.response;

  const { data: authUsers, error: authError } = await result.adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });

  if (authError) {
    return NextResponse.json({ error: authError.message }, { status: 500 });
  }

  const { data: profiles } = await result.adminClient
    .from('profiles')
    .select('*');

  const profilesMap = new Map((profiles || []).map((p) => [p.id, p]));

  const users = (authUsers.users || []).map((au) => {
    const profile = profilesMap.get(au.id);
    return {
      id: au.id,
      email: au.email || '',
      created_at: au.created_at,
      last_sign_in_at: au.last_sign_in_at,
      email_confirmed_at: au.email_confirmed_at,
      user_metadata: au.user_metadata || {},
      profile: profile || null,
    };
  });

  return NextResponse.json({ users });
}

/**
 * Admin writes for another user's profile. These run with the service-role
 * client only after `verifyAdmin` proves the caller is an admin, because the
 * public `profiles` RLS policies are owner-only.
 */
export async function PATCH(request: NextRequest) {
  const result = await verifyAdmin(request);
  if (!result.ok) return result.response;

  let body: { user_id?: unknown; action?: unknown; value?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const userId = typeof body.user_id === 'string' ? body.user_id.trim() : '';
  if (!userId) {
    return NextResponse.json({ error: 'user_id is required' }, { status: 400 });
  }

  const isSelf = userId === result.userId;

  if (body.action === 'status') {
    const status = body.value as AccountStatus;
    if (!ACCOUNT_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Invalid account status' }, { status: 400 });
    }
    if (isSelf && status !== 'active') {
      return NextResponse.json({ error: 'You cannot deactivate your own account' }, { status: 400 });
    }

    const { error } = await result.adminClient.from('profiles').upsert(
      {
        id: userId,
        is_active: status === 'active',
        account_status: status,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAdminAction(result.adminClient, {
      adminId: result.userId,
      action: `account_${status}`,
      targetType: 'profile',
      targetId: userId,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'verify') {
    if (typeof body.value !== 'boolean') {
      return NextResponse.json({ error: 'value must be a boolean' }, { status: 400 });
    }
    const verified = body.value;
    const { error } = await result.adminClient
      .from('profiles')
      .update({ is_verified: verified, updated_at: new Date().toISOString() })
      .eq('id', userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAdminAction(result.adminClient, {
      adminId: result.userId,
      action: verified ? 'user_verified' : 'user_verification_revoked',
      targetType: 'profile',
      targetId: userId,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'role') {
    const role = body.value;
    if (role !== 'owner' && role !== 'admin') {
      return NextResponse.json({ error: 'Invalid role' }, { status: 400 });
    }
    if (isSelf && role !== 'admin') {
      return NextResponse.json({ error: 'You cannot remove your own admin role' }, { status: 400 });
    }

    const { error } = await result.adminClient.from('profiles').upsert(
      {
        id: userId,
        role,
        is_admin: role === 'admin',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAdminAction(result.adminClient, {
      adminId: result.userId,
      action: `role_changed_to_${role}`,
      targetType: 'profile',
      targetId: userId,
      details: { role },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}

/** Admin delete of a user's farm records. Never deletes the auth user. */
export async function DELETE(request: NextRequest) {
  const result = await verifyAdmin(request);
  if (!result.ok) return result.response;

  const userId = (new URL(request.url).searchParams.get('user_id') || '').trim();
  if (!userId) {
    return NextResponse.json({ error: 'user_id is required' }, { status: 400 });
  }
  if (userId === result.userId) {
    return NextResponse.json({ error: 'You cannot delete your own records' }, { status: 400 });
  }

  const steps: Array<{ table: string; column: string }> = [
    { table: 'match', column: 'user_id' },
    { table: 'fowl', column: 'user_id' },
    { table: 'farms', column: 'owner_id' },
    { table: 'profiles', column: 'id' },
  ];

  for (const step of steps) {
    const { error } = await result.adminClient
      .from(step.table)
      .delete()
      .eq(step.column, userId);
    if (error) {
      return NextResponse.json(
        { error: `Failed to delete ${step.table}: ${error.message}` },
        { status: 500 },
      );
    }
  }

  await logAdminAction(result.adminClient, {
    adminId: result.userId,
    action: 'user_records_deleted',
    targetType: 'profile',
    targetId: userId,
  });

  return NextResponse.json({ ok: true });
}
