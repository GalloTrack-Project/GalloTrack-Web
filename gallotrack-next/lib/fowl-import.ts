import type { FowlRecord } from '@/lib/types';
import {
  birdCodeKey,
  buildCodeSet,
  generateBirdCode,
  isValidBirdCode,
  normalizeBirdCode,
} from '@/lib/bird-code';
import { autoComputeGrowthStage, getAgeParts } from '@/lib/helpers';
import { parseCsv } from '@/lib/sample-farm-validator';

export type ExistingFowlForImport = Pick<
  FowlRecord,
  'name' | 'bird_code' | 'chicken_code' | 'wing_band'
>;

export interface FowlImportRow {
  row: number;
  name: string;
  gender: string;
  breed: string;
  code: string;
  featherColor: string;
  colorCategory: string;
  growthStage: string;
  trait: string;
  eyeVariant: string;
  birthdate: string;
  age: string;
  weight: string;
  height: string;
  legColor: string;
  wingBand: string;
  status: string;
  sire: string;
  dam: string;
  bloodlinePct: number;
  notes: string;
}

export interface FowlImportIssue {
  row: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface FowlImportPreview {
  totalRows: number;
  rows: FowlImportRow[];
  issues: FowlImportIssue[];
  duplicateCount: number;
}

export const FOWL_IMPORT_TEMPLATE_CSV = [
  'Name,Sex,Breed,Code,Feather Color,Color Category,Growth Stage,Trait,Eye Variant,Birthdate,Age,Weight,Height,Leg Color,Wing Band,Status,Cock (father),Hen (mother),Bloodline %,Notes',
  'Thunder Hatch,Rooster,Hatch,1,Brown Red,Red,Cock,Calm,Standard Eye,2024-01-15,12 Months,2.4,48,Yellow,SF-001,Active,,,100,Example row - delete before importing',
].join('\n');

const normalizeHeader = (value: string): string =>
  value
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const HEADER_ALIASES: Record<keyof Omit<FowlImportRow, 'row' | 'bloodlinePct' | 'sire' | 'dam' | 'age' | 'growthStage' | 'status'>, string[]> = {
  name: ['name', 'chicken_name', 'fowl_name', 'bird_name'],
  gender: ['gender', 'sex', 'type'],
  breed: ['breed', 'strain', 'breed_strain'],
  code: ['bird_code', 'chicken_code', 'code', 'identifier', 'tag', 'tag_number'],
  featherColor: ['feather_color', 'color', 'plumage', 'feather'],
  colorCategory: ['color_category', 'category'],
  trait: ['trait', 'behavior_trait', 'behavior', 'temperament'],
  eyeVariant: ['eye_variant', 'eye', 'eyes'],
  birthdate: ['birthdate', 'birth_date', 'date_of_birth', 'dob'],
  weight: ['weight', 'weight_kg', 'wt'],
  height: ['height', 'height_cm'],
  legColor: ['leg_color', 'leg'],
  wingBand: ['wing_band', 'wingband', 'band'],
  notes: ['notes', 'note', 'remarks', 'comment'],
};

const EXTRA_ALIASES = {
  age: ['age', 'age_months'],
  growthStage: ['growth_stage', 'stage'],
  status: ['status', 'state'],
  sire: ['sire', 'sire_identifier', 'cock', 'father', 'cock_father'],
  dam: ['dam', 'dam_identifier', 'hen', 'mother', 'hen_mother'],
  bloodlinePct: ['bloodline_pct', 'bloodline_percent', 'bloodline'],
};

const STATUSES = ['Active', 'Archived', 'Deceased', 'Sold', 'Quarantined'];

const normalizeName = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

function normalizeSex(raw: string): string {
  const value = raw.trim().toLowerCase();
  if (['rooster', 'cock', 'male', 'sire', 'stag', 'bull stag'].includes(value)) return 'Rooster';
  if (['hen', 'female', 'dam', 'pullet'].includes(value)) return 'Hen';
  return raw.trim();
}

function normalizeStatus(raw: string): { status: string; warning?: string } {
  const value = raw.trim();
  if (!value) return { status: 'Active' };
  const match = STATUSES.find((status) => status.toLowerCase() === value.toLowerCase());
  if (match) return { status: match };
  return { status: 'Active', warning: `Unknown status "${value}", imported as Active.` };
}

function normalizeCode(raw: string): string {
  return normalizeBirdCode(raw);
}

function valueFor(
  row: Record<string, string>,
  aliases: string[],
): string {
  for (const alias of aliases) {
    const value = row[normalizeHeader(alias)];
    if (value !== undefined && value.trim() !== '') return value.trim();
  }
  return '';
}

/**
 * Parse a CSV export into chicken insert rows. This intentionally imports the
 * bird records only: Cock/Hen text is preserved, but no parent IDs are linked.
 */
export function parseFowlImportCsv(
  text: string,
  existingFowls: ExistingFowlForImport[] = [],
): FowlImportPreview {
  const parsed = parseCsv(text);
  const issues: FowlImportIssue[] = [];
  const rows: FowlImportRow[] = [];
  let duplicateCount = 0;

  if (parsed.length === 0) {
    return {
      totalRows: 0,
      rows: [],
      issues: [{ row: 0, severity: 'error', message: 'The CSV file is empty or has no header row.' }],
      duplicateCount: 0,
    };
  }

  const takenCodes = buildCodeSet(
    existingFowls.flatMap((fowl) => [fowl.bird_code, fowl.chicken_code]),
  );
  const existingNames = new Set(
    existingFowls.map((fowl) => normalizeName(fowl.name)).filter(Boolean),
  );
  const existingBands = new Set(
    existingFowls
      .map((fowl) => (fowl.wing_band || '').trim().toLowerCase())
      .filter(Boolean),
  );
  const seenNames = new Set<string>();
  const seenBands = new Set<string>();

  parsed.forEach((raw, index) => {
    const rowNumber = index + 2;
    const normalized: Record<string, string> = {};
    Object.entries(raw).forEach(([key, value]) => {
      normalized[normalizeHeader(key)] = String(value ?? '').trim();
    });

    const name = valueFor(normalized, HEADER_ALIASES.name);
    const rawSex = valueFor(normalized, HEADER_ALIASES.gender);
    const breed = valueFor(normalized, HEADER_ALIASES.breed);
    const gender = normalizeSex(rawSex);

    if (!name) {
      issues.push({ row: rowNumber, severity: 'error', message: 'Name is required.' });
      return;
    }
    if (!gender || !['Rooster', 'Hen'].includes(gender)) {
      issues.push({
        row: rowNumber,
        severity: 'error',
        message: `Sex must be Rooster/Cock or Hen (received "${rawSex || 'blank'}").`,
      });
      return;
    }
    if (!breed) {
      issues.push({ row: rowNumber, severity: 'error', message: 'Breed is required.' });
      return;
    }

    const nameKey = normalizeName(name);
    if (existingNames.has(nameKey) || seenNames.has(nameKey)) {
      duplicateCount++;
      issues.push({
        row: rowNumber,
        severity: 'warning',
        message: `Skipped duplicate name "${name}".`,
      });
      return;
    }

    const rawCode = valueFor(normalized, HEADER_ALIASES.code);
    let code = normalizeCode(rawCode);
    if (code && !isValidBirdCode(code)) {
      issues.push({
        row: rowNumber,
        severity: 'error',
        message: `Bird code "${rawCode}" is invalid. Use letters, numbers, x, - or . only.`,
      });
      return;
    }
    if (code && takenCodes.has(birdCodeKey(code))) {
      duplicateCount++;
      issues.push({
        row: rowNumber,
        severity: 'warning',
        message: `Skipped duplicate bird code "${code}".`,
      });
      return;
    }
    if (!code) {
      code = generateBirdCode({ gender, taken: takenCodes });
    }

    const wingBand = valueFor(normalized, HEADER_ALIASES.wingBand);
    const bandKey = wingBand.toLowerCase();
    if (bandKey && (existingBands.has(bandKey) || seenBands.has(bandKey))) {
      duplicateCount++;
      issues.push({
        row: rowNumber,
        severity: 'warning',
        message: `Skipped duplicate wing band "${wingBand}".`,
      });
      return;
    }
    takenCodes.add(birdCodeKey(code));

    const birthdate = valueFor(normalized, HEADER_ALIASES.birthdate);
    const ageParts = birthdate ? getAgeParts(birthdate) : null;
    const rawAge = valueFor(normalized, EXTRA_ALIASES.age);
    const age =
      rawAge || (ageParts ? `${ageParts.totalMonths} Months` : 'N/A');
    const rawGrowth = valueFor(normalized, EXTRA_ALIASES.growthStage);
    const growthStage =
      rawGrowth ||
      autoComputeGrowthStage(ageParts?.totalMonths ?? null, gender) ||
      (gender === 'Hen' ? 'Hen' : 'Cock');

    const rawStatus = valueFor(normalized, EXTRA_ALIASES.status);
    const statusResult = normalizeStatus(rawStatus);
    if (statusResult.warning) {
      issues.push({ row: rowNumber, severity: 'warning', message: statusResult.warning });
    }

    const bloodlineRaw = valueFor(normalized, EXTRA_ALIASES.bloodlinePct);
    const parsedBloodline = Number.parseFloat(bloodlineRaw);
    const bloodlinePct = Number.isFinite(parsedBloodline)
      ? Math.min(100, Math.max(0, parsedBloodline))
      : 100;

    const featherColor = valueFor(normalized, HEADER_ALIASES.featherColor);
    const colorCategory = valueFor(normalized, HEADER_ALIASES.colorCategory) || 'Red';

    rows.push({
      row: rowNumber,
      name,
      gender,
      breed,
      code,
      featherColor,
      colorCategory,
      growthStage,
      trait: valueFor(normalized, HEADER_ALIASES.trait),
      eyeVariant: valueFor(normalized, HEADER_ALIASES.eyeVariant) || 'Standard Eye',
      birthdate,
      age,
      weight: valueFor(normalized, HEADER_ALIASES.weight),
      height: valueFor(normalized, HEADER_ALIASES.height),
      legColor: valueFor(normalized, HEADER_ALIASES.legColor) || 'N/A',
      wingBand,
      status: statusResult.status,
      sire: valueFor(normalized, EXTRA_ALIASES.sire),
      dam: valueFor(normalized, EXTRA_ALIASES.dam),
      bloodlinePct,
      notes: valueFor(normalized, HEADER_ALIASES.notes),
    });
    seenNames.add(nameKey);
    if (bandKey) seenBands.add(bandKey);
  });

  return { totalRows: parsed.length, rows, issues, duplicateCount };
}

export function toFowlInsertPayload(
  row: FowlImportRow,
  userId: string,
): Record<string, unknown> {
  const sire = row.sire || 'Foundation Stock';
  const dam = row.dam || 'Foundation Stock';
  const sireIsFoundation = sire.toLowerCase() === 'foundation stock';
  const damIsFoundation = dam.toLowerCase() === 'foundation stock';

  return {
    user_id: userId,
    name: row.name,
    breed: row.breed,
    gender: row.gender,
    color: row.featherColor,
    feather_color: row.featherColor,
    color_category: row.colorCategory,
    growth_stage: row.growthStage,
    behavior_trait: row.trait,
    trait: row.trait,
    eye_variant: row.eyeVariant,
    birthdate: row.birthdate || null,
    age: row.age,
    weight: row.weight,
    height: row.height,
    leg_color: row.legColor,
    sire,
    dam,
    sire_pct: sireIsFoundation ? 100 : 50,
    dam_pct: damIsFoundation ? 100 : 50,
    bloodline_pct: row.bloodlinePct,
    bird_code: row.code,
    wing_band: row.wingBand || null,
    status: row.status,
    notes: row.notes || null,
    image_url: '',
  };
}
