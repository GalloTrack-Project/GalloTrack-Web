import { supabase } from '@/lib/registry';
import { recordAdminAction } from '@/lib/api/audit-log';
import { signInRedirectFor } from '@/lib/auth-redirect';

export interface AdminSettings {
  system_name?: string;
  system_status?: string;
  maintenance_message?: string;
  default_strain?: string;
  cloud_logs?: boolean;
  event_alerts?: boolean;
  allow_registrations?: boolean;
  auto_approve_users?: boolean;
  public_fowl_data?: boolean;
  default_user_role?: string;
  default_arena?: string;
  weight_unit?: 'kg' | 'lbs';
  height_unit?: 'cm' | 'inches';
  milestone_alerts?: boolean;
  overdue_alerts?: boolean;
  auto_calculate_age?: boolean;
  theme?: 'light' | 'dark' | 'system';
}

export interface AdminProfileRow {
  id: string;
  user_id?: string | null;
  email?: string | null;
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  farm_name?: string | null;
  phone_number?: string | null;
  contact_number?: string | null;
  avatar_url?: string | null;
  role?: string | null;
  is_admin?: boolean | null;
  is_active?: boolean | null;
  is_verified?: boolean | null;
  account_status?: string | null;
  created_at?: string | null;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
}

export function isAdminProfile(
  profile: Pick<AdminProfileRow, 'is_admin' | 'role'> | null | undefined,
): boolean {
  if (!profile) return false;
  return profile.role === 'admin' || profile.is_admin === true;
}

/**
 * Admin writes go through the service-role API routes so the owner-only RLS
 * policies on `profiles`, `fowl`, `match` and `farms` cannot silently drop
 * another user's rows. `verifyAdmin` re-checks the caller on every request.
 */
async function adminWrite(
  path: string,
  method: 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Not signed in');

  const response = await fetch(path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(payload.error || 'Admin action failed');
  }
}

export function profileDisplayName(p: AdminProfileRow): string {
  if (p.full_name && p.full_name.trim()) return p.full_name;
  const parts = [p.first_name, p.middle_name, p.last_name].filter(Boolean);
  if (parts.length) return parts.join(' ').trim();
  if (p.email) return p.email.split('@')[0];
  return 'Unnamed User';
}

/**
 * Resolves the current user's profile and verifies admin privileges.
 * Signed-out callers are sent to the sign-in screen (with a redirect back to
 * the admin route); signed-in non-admins are sent to their dashboard.
 */
export async function adminGuard(): Promise<AdminProfileRow | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) {
    if (typeof window !== 'undefined') {
      window.location.replace(signInRedirectFor(window.location.pathname + window.location.search));
    }
    return null;
  }
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', session.user.id)
    .maybeSingle();
  if (!isAdminProfile(profile)) {
    if (typeof window !== 'undefined') window.location.replace('/dashboard');
    return null;
  }
  return profile as AdminProfileRow;
}

export async function setUserActive(userId: string, active: boolean): Promise<void> {
  await adminWrite('/api/admin/users', 'PATCH', {
    user_id: userId,
    action: 'status',
    value: active ? 'active' : 'deactivated',
  });
}

export async function setAccountStatus(
  userId: string,
  status: 'active' | 'suspended' | 'deactivated',
): Promise<void> {
  await adminWrite('/api/admin/users', 'PATCH', {
    user_id: userId,
    action: 'status',
    value: status,
  });
}

export async function setUserVerified(userId: string, verified: boolean): Promise<void> {
  await adminWrite('/api/admin/users', 'PATCH', {
    user_id: userId,
    action: 'verify',
    value: verified,
  });
}

export async function setUserRole(userId: string, role: 'owner' | 'admin'): Promise<void> {
  await adminWrite('/api/admin/users', 'PATCH', {
    user_id: userId,
    action: 'role',
    value: role,
  });
}

/**
 * Hard-removes every data row owned by the user. The auth.users row itself
 * cannot be dropped from the client (requires the service role key) - the
 * profile is removed so the account no longer appears in the registry, and
 * is_active is left safe via the profile delete alone.
 */
export async function deleteUserRecords(userId: string): Promise<void> {
  await adminWrite(
    `/api/admin/users?user_id=${encodeURIComponent(userId)}`,
    'DELETE',
  );
}

export async function fetchSystemSettings(): Promise<AdminSettings> {
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', 'app')
    .maybeSingle();
  if (error) throw new Error(error.message);
  const raw = (data?.value || {}) as AdminSettings;
  return {
    system_name: raw.system_name || 'GalloTrack',
    system_status: raw.system_status || 'Operational',
    maintenance_message: raw.maintenance_message || '',
    default_strain: raw.default_strain || 'Sweater',
    cloud_logs: raw.cloud_logs !== false,
    event_alerts: raw.event_alerts !== false,
    allow_registrations: raw.allow_registrations !== false,
    auto_approve_users: raw.auto_approve_users !== false,
    public_fowl_data: raw.public_fowl_data === true,
    default_user_role: raw.default_user_role || 'owner',
    default_arena: raw.default_arena || '',
    weight_unit: raw.weight_unit || 'kg',
    height_unit: raw.height_unit || 'cm',
    milestone_alerts: raw.milestone_alerts !== false,
    overdue_alerts: raw.overdue_alerts !== false,
    auto_calculate_age: raw.auto_calculate_age !== false,
    theme: raw.theme || 'dark',
  };
}

export async function updateSystemSettings(settings: AdminSettings): Promise<void> {
  const { error } = await supabase.from('system_settings').upsert(
    {
      key: 'app',
      value: settings as unknown as Record<string, unknown>,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' },
  );
  if (error) throw new Error(error.message);
  await recordAdminAction({
    action: 'system_settings_updated',
    targetType: 'system_settings',
    targetId: 'app',
    details: { keys: Object.keys(settings).sort() },
  });
}
