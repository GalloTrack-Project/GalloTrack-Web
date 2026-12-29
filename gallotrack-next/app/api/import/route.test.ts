import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

const existingCock = {
  id: 10,
  user_id: 'user-1',
  name: 'Old Cock',
  breed: 'Hatch',
  gender: 'Rooster',
  bird_code: '1',
  wing_band: 'WB-1',
  color: 'Brown Red',
  color_category: 'Red',
  growth_stage: 'Cock',
  behavior_trait: 'Calm',
  eye_variant: 'Standard Eye',
  birthdate: '2024-01-15',
  age: '12 Months',
  weight: '2.4',
  height: '48',
  leg_color: 'Yellow',
  sire: 'Foundation Stock',
  dam: 'Foundation Stock',
  sire_pct: 100,
  dam_pct: 100,
  bloodline_pct: 100,
  status: 'Active',
};

function mockQueries(options: { fowls?: Record<string, unknown>[]; matches?: Record<string, unknown>[]; settings?: Record<string, unknown>[] } = {}) {
  mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  mockFrom.mockImplementation((table: string) => {
    if (table === 'profiles') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { is_active: true }, error: null }),
          }),
        }),
      };
    }
    if (table === 'fowl') {
      return {
        select: () => ({
          eq: async () => ({ data: options.fowls ?? [existingCock], error: null }),
        }),
      };
    }
    if (table === 'match') {
      return {
        select: () => ({
          eq: async () => ({ data: options.matches ?? [], error: null }),
        }),
      };
    }
    if (table === 'user_settings') {
      return {
        select: () => ({
          eq: async () => ({ data: options.settings ?? [], error: null }),
        }),
      };
    }
    return {};
  });
}

function post(body: Record<string, unknown>) {
  return POST(
    new NextRequest('http://localhost:3000/api/import', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify(body),
    }),
  );
}

const chickenRow = {
  row: 2,
  code: '2',
  name: 'New Cock',
  sex: 'Cock',
  breed: 'Hatch',
  featherColor: 'Brown Red',
  colorCategory: 'Red',
  growthStage: '',
  trait: 'Calm',
  eyeVariant: 'Standard Eye',
  birthdate: '2024-01-15',
  age: '',
  weight: '',
  height: '',
  legColor: 'Yellow',
  wingBand: '',
  status: 'Active',
  sireName: '',
  damName: '',
  bloodlinePct: '',
  notes: '',
};

const matchRow = {
  row: 2,
  date: '2025-02-01',
  chickenCode: '1',
  chickenName: '',
  opponent: 'Opponent One',
  opponentBreed: 'Kelso',
  opponentBloodline: '',
  opponentHatchDate: '',
  eventType: 'Derby',
  matchType: 'Main Event',
  location: 'Arena',
  outcome: 'Win',
  postFightCondition: 'Fit / Recovered',
  cockCount: '2',
  chickenClass: 'Cock',
  side: '',
  notes: '',
  derbyMatchNumber: '1',
};

describe('POST /api/import', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRpc.mockResolvedValue({ data: { inserted: 1, ids: [99] }, error: null });
  });

  it('returns 401 without a bearer token', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/import', {
        method: 'POST',
        body: JSON.stringify({ kind: 'chickens', rows: [chickenRow] }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it('rejects chicken imports with duplicate codes before calling the RPC', async () => {
    mockQueries();
    const duplicate = { ...chickenRow, row: 3, code: '2' };
    const res = await post({ kind: 'chickens', rows: [chickenRow, duplicate] });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Duplicate chicken code');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('executes chicken import through the transactional RPC using auth user data', async () => {
    mockQueries();
    const res = await post({ kind: 'chickens', rows: [chickenRow] });
    expect(res.status).toBe(200);
    expect(mockRpc).toHaveBeenCalledWith('import_bulk_fowls', {
      p_rows: [expect.objectContaining({ row: 2, name: 'New Cock', gender: 'Rooster', bird_code: '2' })],
    });
    expect(await res.json()).toMatchObject({ ok: true, inserted: 1 });
  });

  it('rejects match rows referencing a Hen before calling the RPC', async () => {
    mockQueries({
      fowls: [
        existingCock,
        {
          ...existingCock,
          id: 11,
          name: 'Old Hen',
          gender: 'Hen',
          bird_code: 'A',
          wing_band: null,
        },
      ],
    });
    const res = await post({
      kind: 'matches',
      rows: [{ ...matchRow, chickenCode: 'A' }],
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('cannot reference a Hen');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('imports a Cock match through the transactional RPC', async () => {
    mockQueries();
    const res = await post({ kind: 'matches', rows: [matchRow] });
    expect(res.status).toBe(200);
    expect(mockRpc).toHaveBeenCalledWith('import_bulk_matches', {
      p_rows: [
        expect.objectContaining({
          row: 2,
          fowl_id: 10,
          date: '2025-02-01',
          outcome: 'Win',
          age_category: 'Cock',
        }),
      ],
    });
  });

  it('surfaces an RPC failure without reporting success', async () => {
    mockQueries();
    mockRpc.mockResolvedValue({ data: null, error: { message: 'Row 2: duplicate key' } });
    const res = await post({ kind: 'chickens', rows: [chickenRow] });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'Row 2: duplicate key' });
  });
});
