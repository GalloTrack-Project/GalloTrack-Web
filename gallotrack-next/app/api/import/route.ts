import { NextRequest, NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { FowlRecord, MatchRecord } from '@/lib/types';
import { mergeSettings } from '@/lib/settings';
import {
  IMPORT_MAX_ROWS,
  validateChickenImport,
  validateMatchImport,
  type ChickenImportInput,
  type MatchImportInput,
} from '@/lib/bulk-import';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

function getSupabase(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

async function verifyActiveUser(supabase: SupabaseClient) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return { error: 'Unauthorized' as const, status: 401 };
  const { data: profile } = await supabase
    .from('profiles')
    .select('is_active')
    .eq('id', user.id)
    .maybeSingle<{ is_active?: boolean | null }>();
  if (profile?.is_active === false) {
    return { error: 'Account deactivated' as const, status: 403 };
  }
  return { user };
}

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

function normalizeChickenInput(raw: Record<string, unknown>, index: number): ChickenImportInput {
  const rowValue = Number(raw.row);
  return {
    row: Number.isInteger(rowValue) && rowValue > 0 ? rowValue : index + 2,
    code: text(raw.code),
    name: text(raw.name),
    sex: text(raw.sex),
    breed: text(raw.breed),
    featherColor: text(raw.featherColor),
    colorCategory: text(raw.colorCategory),
    growthStage: text(raw.growthStage),
    trait: text(raw.trait),
    eyeVariant: text(raw.eyeVariant),
    birthdate: text(raw.birthdate),
    age: text(raw.age),
    weight: text(raw.weight),
    height: text(raw.height),
    legColor: text(raw.legColor),
    wingBand: text(raw.wingBand),
    status: text(raw.status),
    sireName: text(raw.sireName),
    damName: text(raw.damName),
    bloodlinePct: text(raw.bloodlinePct),
    notes: text(raw.notes),
  };
}

function normalizeMatchInput(raw: Record<string, unknown>, index: number): MatchImportInput {
  const rowValue = Number(raw.row);
  return {
    row: Number.isInteger(rowValue) && rowValue > 0 ? rowValue : index + 2,
    date: text(raw.date),
    chickenCode: text(raw.chickenCode),
    chickenName: text(raw.chickenName),
    opponent: text(raw.opponent),
    opponentBreed: text(raw.opponentBreed),
    opponentBloodline: text(raw.opponentBloodline),
    opponentHatchDate: text(raw.opponentHatchDate),
    eventType: text(raw.eventType),
    matchType: text(raw.matchType),
    location: text(raw.location),
    outcome: text(raw.outcome),
    postFightCondition: text(raw.postFightCondition),
    cockCount: text(raw.cockCount),
    chickenClass: text(raw.chickenClass),
    side: text(raw.side),
    notes: text(raw.notes),
    derbyMatchNumber: text(raw.derbyMatchNumber),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export async function POST(request: NextRequest) {
  const supabase = getSupabase(request);
  if (!supabase) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const auth = await verifyActiveUser(supabase);
  if ('error' in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!isRecord(body) || (body.kind !== 'chickens' && body.kind !== 'matches')) {
    return NextResponse.json({ error: 'Import kind must be chickens or matches.' }, { status: 400 });
  }
  if (!Array.isArray(body.rows) || body.rows.length === 0) {
    return NextResponse.json({ error: 'No rows selected for import.' }, { status: 400 });
  }
  if (body.rows.length > IMPORT_MAX_ROWS) {
    return NextResponse.json(
      { error: `The import limit is ${IMPORT_MAX_ROWS} rows per request.` },
      { status: 400 },
    );
  }
  if (!body.rows.every(isRecord)) {
    return NextResponse.json({ error: 'One or more import rows are invalid.' }, { status: 400 });
  }

  const { data: fowlData, error: fowlError } = await supabase
    .from('fowl')
    .select('*')
    .eq('user_id', auth.user.id);
  if (fowlError) {
    return NextResponse.json({ error: fowlError.message }, { status: 500 });
  }
  const existingFowls = (fowlData || []) as FowlRecord[];

  if (body.kind === 'chickens') {
    const inputs = (body.rows as Record<string, unknown>[]).map(normalizeChickenInput);
    const validation = validateChickenImport(inputs, { existingFowls });
    const blockingIssues = validation.rows.flatMap((row) =>
      row.issues.filter((issue) => issue.severity === 'error'),
    );
    if (blockingIssues.length > 0) {
      return NextResponse.json(
        {
          error: blockingIssues[0].message,
          issues: blockingIssues,
        },
        { status: 400 },
      );
    }
    if (validation.payloadRows.length === 0) {
      return NextResponse.json({ error: 'No valid chickens to import.' }, { status: 400 });
    }

    const { data, error } = await supabase.rpc('import_bulk_fowls', {
      p_rows: validation.payloadRows,
    });
    if (error) {
      const missingFunction =
        error.code === 'PGRST202' || /import_bulk_fowls|schema cache/i.test(error.message);
      return NextResponse.json(
        {
          error: missingFunction
            ? 'Bulk import is not available yet because the database migration has not been applied.'
            : error.message,
        },
        { status: missingFunction ? 503 : 400 },
      );
    }
    const result = (data || {}) as { inserted?: number; ids?: number[] };
    return NextResponse.json({
      ok: true,
      inserted: Number(result.inserted ?? validation.payloadRows.length),
      ids: Array.isArray(result.ids) ? result.ids : undefined,
    });
  }

  const { data: matchData, error: matchError } = await supabase
    .from('match')
    .select('*')
    .eq('user_id', auth.user.id);
  if (matchError) {
    return NextResponse.json({ error: matchError.message }, { status: 500 });
  }
  const { data: settingRows } = await supabase
    .from('user_settings')
    .select('key, value')
    .eq('user_id', auth.user.id);
  const settings = mergeSettings(
    (settingRows || []) as Array<{ key: string; value: unknown }>,
  );
  const inputs = (body.rows as Record<string, unknown>[]).map(normalizeMatchInput);
  const validation = validateMatchImport(inputs, {
    existingFowls,
    existingMatches: (matchData || []) as MatchRecord[],
    matchLocationRequired: Boolean(settings.match_location_required),
  });
  const blockingIssues = validation.rows.flatMap((row) =>
    row.issues.filter((issue) => issue.severity === 'error'),
  );
  if (blockingIssues.length > 0) {
    return NextResponse.json(
      {
        error: blockingIssues[0].message,
        issues: blockingIssues,
      },
      { status: 400 },
    );
  }
  if (validation.payloadRows.length === 0) {
    return NextResponse.json({ error: 'No valid match rows to import.' }, { status: 400 });
  }

  const { data, error } = await supabase.rpc('import_bulk_matches', {
    p_rows: validation.payloadRows,
  });
  if (error) {
    const missingFunction =
      error.code === 'PGRST202' || /import_bulk_matches|schema cache/i.test(error.message);
    return NextResponse.json(
      {
        error: missingFunction
          ? 'Bulk import is not available yet because the database migration has not been applied.'
          : error.message,
      },
      { status: missingFunction ? 503 : 400 },
    );
  }
  const result = (data || {}) as { inserted?: number; ids?: number[] };
  return NextResponse.json({
    ok: true,
    inserted: Number(result.inserted ?? validation.payloadRows.length),
    ids: Array.isArray(result.ids) ? result.ids : undefined,
  });
}
