import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { FowlRecord, MatchRecord } from '@/lib/types';
import {
  CHICKEN_TEMPLATE_CSV,
  MATCH_TEMPLATE_CSV,
  matrixToTable,
  matchDuplicateKey,
  parseChickenImportTable,
  parseCsvMatrix,
  parseMatchImportTable,
  parseXlsxMatrix,
  validateChickenImport,
  validateMatchImport,
} from './index';
import type { ChickenImportInput, MatchImportInput } from './types';

function fowl(overrides: Partial<FowlRecord> & { id: number; name: string }): FowlRecord {
  return {
    breed: 'Hatch',
    gender: 'Rooster',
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
    ...overrides,
  };
}

const existingFowls = [
  fowl({ id: 10, name: 'Old Cock', gender: 'Rooster', bird_code: '1', wing_band: 'WB-OLD' }),
  fowl({ id: 11, name: 'Old Hen', gender: 'Hen', bird_code: 'A' }),
];

function chickenInput(overrides: Partial<ChickenImportInput>): ChickenImportInput {
  return {
    row: 2,
    code: '',
    name: 'Imported Chicken',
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
    ...overrides,
  };
}

function matchInput(overrides: Partial<MatchImportInput>): MatchImportInput {
  return {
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
    ...overrides,
  };
}

function matchFixture(overrides: Partial<MatchRecord>): MatchRecord {
  return {
    id: 50,
    user_id: 'user-1',
    fowl_id: 10,
    date: '2025-02-01',
    entry_name: 'Old Cock',
    breed: 'Hatch',
    opponent: 'Opponent One',
    opponent_breed: 'Kelso',
    location: 'Arena',
    type: 'Main Event',
    outcome: 'Win',
    status: 'Verified',
    post_fight_condition: 'Fit / Recovered',
    event_type: 'Derby',
    cock_count: 2,
    age_category: 'Cock',
    derby_match_number: 1,
    ...overrides,
  };
}

describe('bulk import templates', () => {
  it('ships parseable chicken and match CSV templates', () => {
    const chickenParsed = parseChickenImportTable(matrixToTable(parseCsvMatrix(CHICKEN_TEMPLATE_CSV)));
    expect(chickenParsed.fileIssues).toEqual([]);
    expect(chickenParsed.inputs).toHaveLength(3);
    const matchParsed = parseMatchImportTable(matrixToTable(parseCsvMatrix(MATCH_TEMPLATE_CSV)));
    expect(matchParsed.fileIssues).toEqual([]);
    expect(matchParsed.inputs).toHaveLength(1);
    expect(matchParsed.inputs[0]).toMatchObject({
      date: '2025-02-01',
      chickenCode: '1',
      opponent: 'Opponent Entry',
      outcome: 'Win',
    });
  });

  it('validates the chicken template including same-file parents', () => {
    const parsed = parseChickenImportTable(matrixToTable(parseCsvMatrix(CHICKEN_TEMPLATE_CSV)));
    const result = validateChickenImport(parsed.inputs, {
      existingFowls: [],
      today: '2026-12-29',
    });
    expect(result.rows.every((row) => row.issues.length === 0)).toBe(true);
    expect(result.payloadRows).toHaveLength(3);
    const offspring = result.payloadRows.find((row) => row.name === 'Sample Offspring');
    expect(offspring).toMatchObject({
      sire: 'Sample Cock',
      dam: 'Sample Hen',
      bird_code: '1A1',
      sire_row: 2,
      dam_row: 3,
      gender: 'Rooster',
    });
    expect(result.rows[2].display).toMatchObject({
      code: '1A1',
      birthdate: '2025-01-15',
      sire: 'Sample Cock',
      dam: 'Sample Hen',
    });
  });
});

describe('chicken bulk import validation', () => {
  it('accepts Cock, Hen, and Rooster case-insensitively and rejects other sex values', () => {
    const result = validateChickenImport(
      [
        chickenInput({ row: 2, name: 'A', sex: 'Cock' }),
        chickenInput({ row: 3, name: 'B', sex: 'hen' }),
        chickenInput({ row: 4, name: 'C', sex: 'Rooster' }),
        chickenInput({ row: 5, name: 'D', sex: 'Pullet' }),
      ],
      { existingFowls: [], today: '2026-12-29' },
    );
    expect(result.payloadRows.find((row) => row.name === 'A')?.gender).toBe('Rooster');
    expect(result.payloadRows.find((row) => row.name === 'B')?.gender).toBe('Hen');
    expect(result.payloadRows.find((row) => row.name === 'C')?.gender).toBe('Rooster');
    expect(result.rows[3].issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'invalid_sex', severity: 'error' }),
      ]),
    );
  });

  it('detects duplicate chicken codes, names, and wing bands in file and against existing records', () => {
    const result = validateChickenImport(
      [
        chickenInput({ row: 2, code: '2', name: 'Dup One', wingBand: 'WB-1' }),
        chickenInput({ row: 3, code: '2', name: 'Dup Two', wingBand: 'WB-1' }),
        chickenInput({ row: 4, code: '1', name: 'Old Cock', wingBand: 'WB-OLD' }),
      ],
      { existingFowls, today: '2026-12-29' },
    );
    expect(result.rows[0].issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['duplicate_code_in_file', 'duplicate_wing_band_in_file']),
    );
    expect(result.rows[1].issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['duplicate_code_in_file', 'duplicate_wing_band_in_file']),
    );
    expect(result.rows[2].issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'duplicate_code_existing',
        'duplicate_name_existing',
        'duplicate_wing_band_existing',
      ]),
    );
  });

  it('resolves same-file parents by Code or Name, links ids, and warns for external parents', () => {
    const result = validateChickenImport(
      [
        chickenInput({ row: 2, code: '7', name: 'New Cock', sex: 'Cock' }),
        chickenInput({ row: 3, code: 'H', name: 'New Hen', sex: 'Hen' }),
        chickenInput({ row: 4, name: 'Child By Code', sex: 'Cock', sireName: '7', damName: 'H' }),
        chickenInput({ row: 5, name: 'Child By Name', sex: 'Hen', sireName: 'New Cock', damName: 'New Hen' }),
        chickenInput({ row: 6, name: 'External Child', sex: 'Cock', sireName: 'Unknown Cock' }),
      ],
      { existingFowls, today: '2026-12-29' },
    );
    expect(result.rows.every((row) => row.issues.every((issue) => issue.severity !== 'error'))).toBe(true);
    const childByCode = result.payloadRows.find((row) => row.name === 'Child By Code');
    expect(childByCode).toMatchObject({ sire_row: 2, dam_row: 3, bird_code: '7H1' });
    const externalChild = result.payloadRows.find((row) => row.name === 'External Child');
    expect(externalChild).toMatchObject({ sire: 'Unknown Cock', sire_row: null });
    expect(result.rows[4].issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'external_parent_sire', severity: 'warning' }),
      ]),
    );
  });

  it('rejects wrong-sex parents, self-parenting, and cycles', () => {
    const result = validateChickenImport(
      [
        chickenInput({ row: 2, name: 'Hen Mother', sex: 'Hen', code: '2' }),
        chickenInput({ row: 3, name: 'Bad Father', sex: 'Cock', sireName: 'Hen Mother' }),
        chickenInput({ row: 4, name: 'Self Parent', sex: 'Cock', code: '4', sireName: 'Self Parent' }),
        chickenInput({ row: 5, name: 'Cycle A', sex: 'Cock', code: '5', sireName: 'Cycle B' }),
        chickenInput({ row: 6, name: 'Cycle B', sex: 'Cock', code: '6', sireName: 'Cycle A' }),
      ],
      { existingFowls: [], today: '2026-12-29' },
    );
    expect(result.rows[1].issues.map((i) => i.code)).toContain('parent_sex_sire');
    expect(result.rows[2].issues.map((i) => i.code)).toContain('self_parent_sire');
    expect(result.rows[3].issues.map((i) => i.code)).toContain('parent_cycle');
    expect(result.rows[4].issues.map((i) => i.code)).toContain('parent_cycle');
  });

  it('rejects future birthdates and invalid dates', () => {
    const result = validateChickenImport(
      [
        chickenInput({ row: 2, name: 'Future Bird', birthdate: '2027-01-01' }),
        chickenInput({ row: 3, name: 'Bad Date', birthdate: 'not-a-date' }),
      ],
      { existingFowls: [], today: '2026-12-29' },
    );
    expect(result.rows[0].issues.map((i) => i.code)).toContain('future_birthdate');
    expect(result.rows[1].issues.map((i) => i.code)).toContain('invalid_birthdate');
  });
});

describe('match bulk import validation', () => {
  it('imports a valid Cock match and rejects a Hen match', () => {
    const result = validateMatchImport(
      [
        matchInput({ row: 2, chickenCode: '1' }),
        matchInput({ row: 3, chickenCode: 'A', opponent: 'Other Opponent' }),
      ],
      { existingFowls, existingMatches: [], today: '2026-12-29' },
    );
    expect(result.rows[0].issues).toEqual([]);
    expect(result.payloadRows).toHaveLength(1);
    expect(result.payloadRows[0]).toMatchObject({
      fowl_id: 10,
      date: '2025-02-01',
      outcome: 'Win',
      type: 'Main Event',
      event_type: 'Derby',
    });
    expect(result.rows[1].issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'hen_match', severity: 'error' })]),
    );
  });

  it('allows 1, 6, and Open values like the live database and current match form', () => {
    const result = validateMatchImport(
      [
        matchInput({ row: 2, cockCount: '1', chickenClass: 'Cock', opponent: 'One' }),
        matchInput({ row: 3, cockCount: '6', chickenClass: 'Stag', opponent: 'Six' }),
        matchInput({ row: 4, cockCount: '2', chickenClass: 'Open', opponent: 'Open' }),
      ],
      { existingFowls, existingMatches: [], today: '2026-12-29' },
    );
    expect(result.rows.every((row) => !row.issues.some((i) => i.severity === 'error'))).toBe(true);
    expect(result.payloadRows.map((row) => [row.cock_count, row.age_category])).toEqual([
      [1, 'Cock'],
      [6, 'Stag'],
      [2, 'Open'],
    ]);
  });

  it('shows duplicate matches as non-blocking warnings with toggleable rows', () => {
    const existingMatches = [matchFixture({})];
    const result = validateMatchImport(
      [
        matchInput({ row: 2, opponent: 'Opponent One' }),
        matchInput({ row: 3, opponent: 'Opponent One' }),
        matchInput({ row: 4, opponent: 'Fresh Opponent' }),
        matchInput({ row: 5, opponent: 'Fresh Opponent', chickenCode: '1' }),
      ],
      { existingFowls, existingMatches, today: '2026-12-29' },
    );
    // Row 2 matches existing; row 3 duplicates row 2; row 4 is new; row 5 duplicates row 4.
    expect(result.rows[0].issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'duplicate_match', severity: 'warning' }),
      ]),
    );
    expect(result.rows[0]).toMatchObject({ toggleable: true, includedDefault: false });
    expect(result.rows[1]).toMatchObject({ toggleable: true, includedDefault: false });
    expect(result.rows[2]).toMatchObject({ toggleable: false, includedDefault: true });
    expect(result.rows[3]).toMatchObject({ toggleable: true, includedDefault: false });
    expect(result.rows.some((row) => row.issues.some((i) => i.severity === 'error'))).toBe(false);
  });

  it('validates date, outcome, location setting, and chicken lookup errors', () => {
    const result = validateMatchImport(
      [
        matchInput({ row: 2, date: '2027-01-01' }),
        matchInput({ row: 3, outcome: 'No Contest' }),
        matchInput({ row: 4, chickenCode: '999' }),
        matchInput({ row: 5, location: '' }),
      ],
      {
        existingFowls,
        existingMatches: [],
        matchLocationRequired: true,
        today: '2026-12-29',
      },
    );
    expect(result.rows[0].issues.map((i) => i.code)).toContain('future_date');
    expect(result.rows[1].issues.map((i) => i.code)).toContain('invalid_outcome');
    expect(result.rows[2].issues.map((i) => i.code)).toContain('chicken_not_found');
    expect(result.rows[3].issues.map((i) => i.code)).toContain('missing_location');
  });

  it('builds a stable duplicate key', () => {
    expect(
      matchDuplicateKey({
        date: '2025-02-01',
        chickenName: ' Old Cock ',
        opponent: 'Opponent  One',
        eventType: 'derby',
        matchType: 'Main Event',
        outcome: 'WIN',
      }),
    ).toBe('2025-02-01|old cock|opponent one|derby|main event|win');
  });
});

describe('Excel date cells', () => {
  it('reads real Excel date-formatted numeric cells as YYYY-MM-DD', async () => {
    // Excel serial 45306 = 2024-01-15 (1900 date system).
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Date', 'Chicken Code', 'Opponent', 'Outcome'],
      [45306, '1', 'Opponent One', 'Win'],
    ]);
    sheet.A2.z = 'yyyy-mm-dd';
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Matches');
    const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const matrix = await parseXlsxMatrix(buffer);
    expect(matrix[1][0]).toBe('2024-01-15');
    const table = matrixToTable(matrix);
    const parsed = parseMatchImportTable(table);
    expect(parsed.inputs[0].date).toBe('2024-01-15');
    const result = validateMatchImport(parsed.inputs, {
      existingFowls,
      existingMatches: [],
      today: '2026-12-29',
    });
    expect(result.rows[0].issues).toEqual([]);
    expect(result.rows[0].display.date).toBe('2024-01-15');
  });

  it('reads Excel date cells in chicken birthdate and shows normalized date in preview', async () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Name', 'Sex', 'Breed', 'Birthdate'],
      ['Excel Bird', 'Cock', 'Hatch', 45306],
    ]);
    sheet.D2.z = 'mm-dd-yy';
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Chickens');
    const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const matrix = await parseXlsxMatrix(buffer);
    const parsed = parseChickenImportTable(matrixToTable(matrix));
    const result = validateChickenImport(parsed.inputs, {
      existingFowls: [],
      today: '2026-12-29',
    });
    expect(result.rows[0].issues).toEqual([]);
    expect(result.rows[0].display.birthdate).toBe('2024-01-15');
    expect(result.payloadRows[0].birthdate).toBe('2024-01-15');
  });
});
