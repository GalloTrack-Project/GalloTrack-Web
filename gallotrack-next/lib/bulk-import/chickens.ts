import type { FowlRecord } from '@/lib/types';
import {
  birdCodeKey,
  buildCodeSet,
  generateBirdCode,
  isValidBirdCode,
  normalizeBirdCode,
  resolveBirdCodes,
} from '@/lib/bird-code';
import {
  computeBloodlineComposition,
  getBloodlineStats,
} from '@/lib/bloodline-composition';
import { autoComputeGrowthStage, getAgeParts, isFemale, isFoundationStock, isMale } from '@/lib/helpers';
import { parentRoleLabel } from '@/lib/parent-role-labels';
import { isValidWingBand, normalizeWingBand, WING_BAND_ERROR } from '@/lib/wing-band';
import { isAfterToday, localTodayYmd, normalizeDateInput } from './dates';
import {
  cellAt,
  IMPORT_MAX_ROWS,
  resolveHeaderIndexes,
  type ImportTable,
} from './table';
import type {
  ChickenImportInput,
  ChickenValidationOptions,
  ImportValidationResult,
  PreviewColumn,
  ValidatedImportRow,
} from './types';

const CHICKEN_STATUSES = ['Active', 'Archived', 'Deceased', 'Sold', 'Quarantined'] as const;

export const CHICKEN_PREVIEW_COLUMNS: PreviewColumn[] = [
  { key: 'code', label: 'Chicken Code' },
  { key: 'name', label: 'Name' },
  { key: 'sex', label: 'Sex' },
  { key: 'breed', label: 'Breed' },
  { key: 'birthdate', label: 'Birthdate' },
  { key: 'sire', label: 'Cock (father)' },
  { key: 'dam', label: 'Hen (mother)' },
  { key: 'wingBand', label: 'Wing Band' },
  { key: 'status', label: 'Status' },
];

const CHICKEN_HEADER_ALIASES: Record<string, string[]> = {
  code: ['chicken_code', 'bird_code', 'code', 'identifier', 'tag', 'tag_number'],
  name: ['name', 'chicken_name', 'fowl_name', 'bird_name'],
  sex: ['sex', 'gender'],
  breed: ['breed', 'strain', 'breed_strain'],
  featherColor: ['feather_color', 'feather_colour', 'color', 'colour', 'plumage', 'feather'],
  colorCategory: ['color_category', 'colour_category', 'category'],
  growthStage: ['growth_stage', 'stage', 'class'],
  trait: ['trait', 'behavior_trait', 'behaviour_trait', 'behavior', 'behaviour', 'temperament'],
  eyeVariant: ['eye_variant', 'eye', 'eyes'],
  birthdate: ['birthdate', 'birth_date', 'date_of_birth', 'dob', 'hatch_date'],
  age: ['age', 'age_months'],
  weight: ['weight', 'weight_kg', 'wt'],
  height: ['height', 'height_cm'],
  legColor: ['leg_color', 'leg_colour', 'leg'],
  wingBand: ['wing_band', 'wingband', 'band', 'wing_band_id'],
  status: ['status', 'state'],
  sireName: ['cock_father', 'cock_father_name', 'cock', 'sire', 'sire_identifier', 'father'],
  damName: ['hen_mother', 'hen_mother_name', 'hen', 'dam', 'dam_identifier', 'mother'],
  bloodlinePct: ['bloodline_pct', 'bloodline_percent', 'bloodline'],
  notes: ['notes', 'note', 'remarks', 'comment'],
};

const REQUIRED_CHICKEN_HEADERS = ['name', 'sex', 'breed'] as const;

export function parseChickenImportTable(table: ImportTable): {
  inputs: ChickenImportInput[];
  fileIssues: string[];
} {
  const fileIssues = [...table.fileIssues];
  if (table.headers.length === 0) {
    return { inputs: [], fileIssues: [...new Set([...fileIssues, 'The file has no header row.'])] };
  }
  const { indexes, duplicateHeaders } = resolveHeaderIndexes(
    'chickens',
    table.headers,
    CHICKEN_HEADER_ALIASES,
  );
  const missing = REQUIRED_CHICKEN_HEADERS.filter((field) => indexes[field] === undefined);
  if (missing.length > 0) {
    const labels = missing.map((field) => {
      if (field === 'name') return 'Name';
      if (field === 'sex') return 'Sex';
      return 'Breed';
    });
    fileIssues.push(`Missing required column${labels.length === 1 ? '' : 's'}: ${labels.join(', ')}.`);
  }
  if (duplicateHeaders.length > 0) {
    fileIssues.push(`Duplicate column header${duplicateHeaders.length === 1 ? '' : 's'}: ${duplicateHeaders.join(', ')}.`);
  }
  if (table.rows.length > IMPORT_MAX_ROWS) {
    fileIssues.push(`The file has ${table.rows.length} rows; the limit is ${IMPORT_MAX_ROWS} rows per import.`);
  }

  const inputs: ChickenImportInput[] = [];
  for (const row of table.rows.slice(0, IMPORT_MAX_ROWS)) {
    const value = (field: string) => cellAt(row.cells, indexes, field);
    const input: ChickenImportInput = {
      row: row.row,
      code: value('code'),
      name: value('name'),
      sex: value('sex'),
      breed: value('breed'),
      featherColor: value('featherColor'),
      colorCategory: value('colorCategory'),
      growthStage: value('growthStage'),
      trait: value('trait'),
      eyeVariant: value('eyeVariant'),
      birthdate: value('birthdate'),
      age: value('age'),
      weight: value('weight'),
      height: value('height'),
      legColor: value('legColor'),
      wingBand: value('wingBand'),
      status: value('status'),
      sireName: value('sireName'),
      damName: value('damName'),
      bloodlinePct: value('bloodlinePct'),
      notes: value('notes'),
    };
    const hasAnyValue = Object.entries(input).some(([key, val]) => key !== 'row' && String(val).trim() !== '');
    if (hasAnyValue) inputs.push(input);
  }
  if (inputs.length === 0 && table.rows.length === 0) {
    fileIssues.push('The file has no data rows.');
  }
  return { inputs, fileIssues: [...new Set(fileIssues)] };
}

const cleanText = (value: string): string => String(value ?? '').trim();
const cleanKey = (value: string): string => cleanText(value).replace(/\s+/g, ' ').toLowerCase();

type ParentRef =
  | { kind: 'foundation'; name: string }
  | { kind: 'row'; row: number; name: string }
  | { kind: 'existing'; id: number; name: string; gender: string }
  | { kind: 'external'; name: string };

type WorkingChicken = {
  row: number;
  input: ChickenImportInput;
  issues: ValidatedImportRow['issues'];
  name: string;
  sexRaw: string;
  gender: '' | 'Rooster' | 'Hen';
  sexDisplay: '' | 'Cock' | 'Hen';
  breed: string;
  providedCode: string;
  code: string;
  codeValid: boolean;
  wingBand: string;
  status: string;
  birthdate: string;
  birthdateDisplay: string;
  age: string;
  growthStage: string;
  color: string;
  colorCategory: string;
  trait: string;
  eyeVariant: string;
  legColor: string;
  weight: string;
  height: string;
  notes: string;
  providedBloodlinePct: number | null;
  sireRef: ParentRef | null;
  damRef: ParentRef | null;
  sireText: string;
  damText: string;
  sirePct: number;
  damPct: number;
  payload?: Record<string, unknown>;
};

function addIssue(
  working: WorkingChicken,
  severity: 'error' | 'warning',
  code: string,
  message: string,
  field?: string,
): void {
  if (working.issues.some((issue) => issue.code === code && issue.message === message)) return;
  working.issues.push({ row: working.row, severity, code, message, field });
}

function mapExistingFowls(existingFowls: FowlRecord[]) {
  const byCode = new Map<string, FowlRecord>();
  const byName = new Map<string, FowlRecord[]>();
  const byBand = new Map<string, FowlRecord>();
  const resolvedCodes = resolveBirdCodes(existingFowls);

  for (const fowl of existingFowls) {
    const code = normalizeBirdCode(fowl.bird_code || fowl.chicken_code || '');
    if (code && isValidBirdCode(code)) byCode.set(birdCodeKey(code), fowl);
    const nameKey = cleanKey(fowl.name || '');
    if (nameKey) {
      const list = byName.get(nameKey) || [];
      list.push(fowl);
      byName.set(nameKey, list);
    }
    const band = cleanText(fowl.wing_band || '').toLowerCase();
    if (band) byBand.set(band, fowl);
  }
  return { byCode, byName, byBand, resolvedCodes };
}

function resolveParent(
  working: WorkingChicken,
  role: 'sire' | 'dam',
  rawValue: string,
  context: {
    fileByCode: Map<string, WorkingChicken[]>;
    fileByName: Map<string, WorkingChicken[]>;
    existingByCode: Map<string, FowlRecord>;
    existingByName: Map<string, FowlRecord[]>;
  },
): ParentRef {
  const label = parentRoleLabel(role, { long: true });
  const raw = cleanText(rawValue);
  if (!raw || isFoundationStock(raw)) {
    return { kind: 'foundation', name: 'Foundation Stock' };
  }

  const codeKey = birdCodeKey(raw);
  const nameLookupKey = cleanKey(raw);

  const fileCodeMatches = codeKey ? context.fileByCode.get(codeKey) || [] : [];
  const fileNameMatches = nameLookupKey ? context.fileByName.get(nameLookupKey) || [] : [];
  const fileMatches = fileCodeMatches.length > 0 ? fileCodeMatches : fileNameMatches;

  if (fileMatches.length > 1) {
    addIssue(
      working,
      'error',
      `ambiguous_parent_${role}`,
      `${label} "${raw}" matches multiple rows in this file (rows ${fileMatches
        .map((row) => row.row)
        .join(', ')}). Use a unique Chicken Code or Name.`,
    );
    return { kind: 'external', name: raw };
  }

  if (fileMatches.length === 1) {
    const parent = fileMatches[0];
    if (parent.row === working.row) {
      addIssue(
        working,
        'error',
        `self_parent_${role}`,
        `${label} cannot refer to the same row (row ${working.row}).`,
      );
      return { kind: 'external', name: raw };
    }
    const expected = role === 'sire' ? 'Cock' : 'Hen';
    const actual = parent.sexDisplay || parent.sexRaw || 'Unknown';
    if (parent.gender !== (role === 'sire' ? 'Rooster' : 'Hen')) {
      addIssue(
        working,
        'error',
        `parent_sex_${role}`,
        `${label} must be a ${expected}; "${parent.name || raw}" (row ${parent.row}) is recorded as ${actual}.`,
      );
    }
    return { kind: 'row', row: parent.row, name: parent.name || raw };
  }

  const existingByCode = codeKey ? context.existingByCode.get(codeKey) : undefined;
  if (existingByCode) {
    if (!hasExpectedSex(existingByCode.gender, role)) {
      addIssue(
        working,
        'error',
        `parent_sex_${role}`,
        `${label} must be a ${role === 'sire' ? 'Cock' : 'Hen'}; "${existingByCode.name}" is recorded as ${
          isFemale(existingByCode.gender) ? 'Hen' : isMale(existingByCode.gender) ? 'Cock' : existingByCode.gender || 'Unknown'
        }.`,
      );
    }
    return { kind: 'existing', id: existingByCode.id, name: existingByCode.name, gender: existingByCode.gender };
  }

  const existingByName = nameLookupKey ? context.existingByName.get(nameLookupKey) || [] : [];
  if (existingByName.length > 1) {
    addIssue(
      working,
      'error',
      `ambiguous_parent_${role}`,
      `${label} "${raw}" matches multiple chickens in your farm. Use the Chicken Code instead.`,
    );
    return { kind: 'external', name: raw };
  }
  if (existingByName.length === 1) {
    const parent = existingByName[0];
    if (!hasExpectedSex(parent.gender, role)) {
      addIssue(
        working,
        'error',
        `parent_sex_${role}`,
        `${label} must be a ${role === 'sire' ? 'Cock' : 'Hen'}; "${parent.name}" is recorded as ${
          isFemale(parent.gender) ? 'Hen' : 'Cock'
        }.`,
      );
    }
    return { kind: 'existing', id: parent.id, name: parent.name, gender: parent.gender };
  }

  addIssue(
    working,
    'warning',
    `external_parent_${role}`,
    `${label} "${raw}" was not found in this file or your farm; it will be saved as an external parent name.`,
  );
  return { kind: 'external', name: raw };
}

function hasExpectedSex(gender: string | null | undefined, role: 'sire' | 'dam'): boolean {
  return role === 'sire' ? isMale(gender ?? undefined) : isFemale(gender ?? undefined);
}

function parentRefRow(ref: ParentRef | null): number | null {
  return ref?.kind === 'row' ? ref.row : null;
}

export function validateChickenImport(
  inputs: ChickenImportInput[],
  options: ChickenValidationOptions,
): ImportValidationResult {
  const today = options.today ?? localTodayYmd();
  const existing = mapExistingFowls(options.existingFowls);
  const overLimit = inputs.length > IMPORT_MAX_ROWS;
  const workingRows: WorkingChicken[] = [];
  const byRowNumber = new Map<number, WorkingChicken>();

  for (const input of inputs.slice(0, IMPORT_MAX_ROWS)) {
    const working: WorkingChicken = {
      row: input.row,
      input,
      issues: [],
      name: cleanText(input.name),
      sexRaw: cleanText(input.sex),
      gender: '',
      sexDisplay: '',
      breed: cleanText(input.breed),
      providedCode: '',
      code: '',
      codeValid: false,
      wingBand: '',
      status: 'Active',
      birthdate: '',
      birthdateDisplay: cleanText(input.birthdate),
      age: cleanText(input.age),
      growthStage: cleanText(input.growthStage),
      color: cleanText(input.featherColor),
      colorCategory: cleanText(input.colorCategory),
      trait: cleanText(input.trait),
      eyeVariant: cleanText(input.eyeVariant) || 'Standard Eye',
      legColor: cleanText(input.legColor),
      weight: cleanText(input.weight),
      height: cleanText(input.height),
      notes: cleanText(input.notes),
      providedBloodlinePct: null,
      sireRef: null,
      damRef: null,
      sireText: 'Foundation Stock',
      damText: 'Foundation Stock',
      sirePct: 100,
      damPct: 100,
    };

    const rawCode = cleanText(input.code);
    if (rawCode) {
      const normalizedCode = normalizeBirdCode(rawCode);
      if (!isValidBirdCode(normalizedCode)) {
        addIssue(
          working,
          'error',
          'invalid_code',
          `Chicken code "${rawCode}" is invalid. Use letters, numbers, x, - or . only (max 24 characters).`,
          'code',
        );
      } else {
        working.providedCode = normalizedCode;
        working.code = normalizedCode;
        working.codeValid = true;
      }
    }

    if (!working.name) {
      addIssue(working, 'error', 'missing_name', 'Name is required.', 'name');
    } else if (working.name.length > 100) {
      addIssue(working, 'error', 'name_too_long', 'Name must be 100 characters or less.', 'name');
    }

    const sexLower = working.sexRaw.toLowerCase();
    if (!sexLower) {
      addIssue(working, 'error', 'missing_sex', 'Sex is required (Cock, Hen, or Rooster).', 'sex');
    } else if (sexLower === 'cock' || sexLower === 'rooster') {
      working.gender = 'Rooster';
      working.sexDisplay = 'Cock';
    } else if (sexLower === 'hen') {
      working.gender = 'Hen';
      working.sexDisplay = 'Hen';
    } else {
      addIssue(
        working,
        'error',
        'invalid_sex',
        `Sex must be Cock, Hen, or Rooster (got "${working.sexRaw}").`,
        'sex',
      );
    }

    if (!working.breed) {
      addIssue(working, 'error', 'missing_breed', 'Breed is required.', 'breed');
    } else if (working.breed.length > 100) {
      addIssue(working, 'error', 'breed_too_long', 'Breed must be 100 characters or less.', 'breed');
    }

    const rawBand = cleanText(input.wingBand);
    if (rawBand && !isValidWingBand(rawBand)) {
      addIssue(working, 'error', 'invalid_wing_band', WING_BAND_ERROR, 'wingBand');
    } else {
      working.wingBand = normalizeWingBand(rawBand);
    }

    const rawDate = cleanText(input.birthdate);
    if (rawDate) {
      const parsedDate = normalizeDateInput(rawDate);
      if (!parsedDate.ok) {
        addIssue(working, 'error', 'invalid_birthdate', parsedDate.error, 'birthdate');
      } else if (!parsedDate.empty) {
        if (isAfterToday(parsedDate.value, today)) {
          addIssue(working, 'error', 'future_birthdate', 'Birthdate cannot be in the future.', 'birthdate');
        }
        working.birthdate = parsedDate.value;
        working.birthdateDisplay = parsedDate.value;
      }
    }

    const rawStatus = cleanText(input.status) || 'Active';
    const matchedStatus = CHICKEN_STATUSES.find(
      (status) => status.toLowerCase() === rawStatus.toLowerCase(),
    );
    if (!matchedStatus) {
      addIssue(
        working,
        'error',
        'invalid_status',
        `Status must be one of: ${CHICKEN_STATUSES.join(', ')} (got "${rawStatus}").`,
        'status',
      );
      working.status = rawStatus;
    } else {
      working.status = matchedStatus;
    }

    if (working.birthdate) {
      const ageParts = getAgeParts(working.birthdate);
      if (!working.age && ageParts) working.age = `${ageParts.totalMonths} Months`;
      if (!working.growthStage) {
        working.growthStage =
          autoComputeGrowthStage(ageParts?.totalMonths ?? null, working.gender || 'Rooster') ||
          (working.gender === 'Hen' ? 'Hen' : 'Cock');
      }
    } else if (!working.growthStage) {
      working.growthStage = working.gender === 'Hen' ? 'Hen' : 'Cock';
    }
    if (!working.age) working.age = 'N/A';
    if (!working.legColor) working.legColor = 'N/A';
    if (!working.colorCategory) working.colorCategory = 'Red';

    const rawBloodline = cleanText(input.bloodlinePct);
    if (rawBloodline) {
      const parsed = Number(rawBloodline.replace(/%/g, ''));
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        addIssue(
          working,
          'error',
          'invalid_bloodline_pct',
          'Bloodline % must be a number between 0 and 100.',
          'bloodlinePct',
        );
      } else {
        working.providedBloodlinePct = parsed;
      }
    }

    workingRows.push(working);
    byRowNumber.set(working.row, working);
  }

  // Duplicate IDs, names, and wing bands inside the file and against the farm.
  const codeGroups = new Map<string, WorkingChicken[]>();
  const nameGroups = new Map<string, WorkingChicken[]>();
  const bandGroups = new Map<string, WorkingChicken[]>();
  for (const working of workingRows) {
    if (working.providedCode) {
      const key = birdCodeKey(working.providedCode);
      const group = codeGroups.get(key) || [];
      group.push(working);
      codeGroups.set(key, group);
    }
    if (working.name) {
      const key = cleanKey(working.name);
      const group = nameGroups.get(key) || [];
      group.push(working);
      nameGroups.set(key, group);
    }
    if (working.wingBand) {
      const key = working.wingBand.toLowerCase();
      const group = bandGroups.get(key) || [];
      group.push(working);
      bandGroups.set(key, group);
    }
  }

  for (const [key, group] of codeGroups) {
    if (group.length > 1) {
      const rows = group.map((item) => item.row).join(', ');
      for (const working of group) {
        addIssue(
          working,
          'error',
          'duplicate_code_in_file',
          `Duplicate chicken code "${working.providedCode}" in the file (rows ${rows}).`,
          'code',
        );
      }
    }
    const existingMatch = existing.byCode.get(key);
    if (existingMatch) {
      for (const working of group) {
        addIssue(
          working,
          'error',
          'duplicate_code_existing',
          `Chicken code "${working.providedCode}" already exists in your farm (existing chicken "${existingMatch.name}").`,
          'code',
        );
      }
    }
  }

  for (const [, group] of nameGroups) {
    if (group.length > 1) {
      const rows = group.map((item) => item.row).join(', ');
      for (const working of group) {
        addIssue(
          working,
          'error',
          'duplicate_name_in_file',
          `Duplicate chicken name "${working.name}" in the file (rows ${rows}).`,
          'name',
        );
      }
    }
    const existingMatches = existing.byName.get(cleanKey(group[0].name)) || [];
    if (existingMatches.length > 0) {
      for (const working of group) {
        addIssue(
          working,
          'error',
          'duplicate_name_existing',
          `Chicken name "${working.name}" already exists in your farm (existing chicken "${existingMatches[0].name}").`,
          'name',
        );
      }
    }
  }

  for (const [key, group] of bandGroups) {
    if (group.length > 1) {
      const rows = group.map((item) => item.row).join(', ');
      for (const working of group) {
        addIssue(
          working,
          'error',
          'duplicate_wing_band_in_file',
          `Duplicate wing band "${working.wingBand}" in the file (rows ${rows}).`,
          'wingBand',
        );
      }
    }
    const existingMatch = existing.byBand.get(key);
    if (existingMatch) {
      for (const working of group) {
        addIssue(
          working,
          'error',
          'duplicate_wing_band_existing',
          `Wing band "${working.wingBand}" is already used by "${existingMatch.name}" in your farm.`,
          'wingBand',
        );
      }
    }
  }

  // Parent resolution maps.
  const fileByCode = new Map<string, WorkingChicken[]>();
  const fileByName = new Map<string, WorkingChicken[]>();
  for (const working of workingRows) {
    if (working.providedCode) {
      const key = birdCodeKey(working.providedCode);
      const list = fileByCode.get(key) || [];
      list.push(working);
      fileByCode.set(key, list);
    }
    if (working.name) {
      const key = cleanKey(working.name);
      const list = fileByName.get(key) || [];
      list.push(working);
      fileByName.set(key, list);
    }
  }

  for (const working of workingRows) {
    working.sireRef = resolveParent(working, 'sire', working.input.sireName, {
      fileByCode,
      fileByName,
      existingByCode: existing.byCode,
      existingByName: existing.byName,
    });
    working.damRef = resolveParent(working, 'dam', working.input.damName, {
      fileByCode,
      fileByName,
      existingByCode: existing.byCode,
      existingByName: existing.byName,
    });
    working.sireText = working.sireRef.name || 'Foundation Stock';
    working.damText = working.damRef.name || 'Foundation Stock';
    working.sirePct = isFoundationStock(working.sireText) ? 100 : 50;
    working.damPct = isFoundationStock(working.damText) ? 100 : 50;
  }

  // Cycle detection over same-file parent references.
  const state = new Map<number, 0 | 1 | 2>();
  const stack: WorkingChicken[] = [];
  const cyclicRows = new Set<number>();
  const visit = (working: WorkingChicken) => {
    const current = state.get(working.row) ?? 0;
    if (current === 2) return;
    if (current === 1) return;
    state.set(working.row, 1);
    stack.push(working);
    for (const ref of [working.sireRef, working.damRef]) {
      if (!ref || ref.kind !== 'row') continue;
      const parent = byRowNumber.get(ref.row);
      if (!parent) continue;
      const parentState = state.get(parent.row) ?? 0;
      if (parentState === 1) {
        const start = stack.findIndex((item) => item.row === parent.row);
        const cycle = stack.slice(start >= 0 ? start : 0).map((item) => item.row);
        const cycleText = cycle.join(', ');
        for (const rowNumber of cycle) cyclicRows.add(rowNumber);
        for (const rowNumber of cycle) {
          const node = byRowNumber.get(rowNumber);
          if (node) {
            addIssue(
              node,
              'error',
              'parent_cycle',
              `Circular parent reference detected involving rows ${cycleText}.`,
              'parent',
            );
          }
        }
      } else {
        visit(parent);
      }
    }
    stack.pop();
    state.set(working.row, 2);
  };
  for (const working of workingRows) {
    if ((state.get(working.row) ?? 0) === 0) visit(working);
  }

  // Topological order: parents before offspring.
  const incoming = new Map<number, Set<number>>();
  const children = new Map<number, number[]>();
  for (const working of workingRows) {
    const parents = new Set<number>();
    for (const ref of [working.sireRef, working.damRef]) {
      if (ref?.kind === 'row') {
        parents.add(ref.row);
        const list = children.get(ref.row) || [];
        list.push(working.row);
        children.set(ref.row, list);
      }
    }
    incoming.set(working.row, parents);
  }
  const orderRows: WorkingChicken[] = [];
  const queue = workingRows.filter((working) => (incoming.get(working.row)?.size ?? 0) === 0);
  queue.sort((a, b) => a.row - b.row);
  const visited = new Set<number>();
  while (queue.length > 0) {
    const next = queue.shift()!;
    if (visited.has(next.row)) continue;
    visited.add(next.row);
    orderRows.push(next);
    const kids = children.get(next.row) || [];
    kids.sort((a, b) => a - b);
    for (const childRow of kids) {
      const child = byRowNumber.get(childRow);
      if (!child) continue;
      const remaining = incoming.get(childRow);
      remaining?.delete(next.row);
      if ((remaining?.size ?? 0) === 0 && !visited.has(child.row)) {
        queue.push(child);
        queue.sort((a, b) => a.row - b.row);
      }
    }
  }
  for (const working of workingRows) {
    if (!visited.has(working.row)) orderRows.push(working);
  }

  // Generate missing chicken codes after parent codes are known.
  const takenCodes = buildCodeSet([
    ...Array.from(existing.resolvedCodes.values()),
    ...options.existingFowls.flatMap((fowl) => [fowl.bird_code, fowl.chicken_code]),
    ...workingRows.map((working) => working.providedCode),
  ]);
  const codeForParent = (ref: ParentRef | null): string => {
    if (!ref) return '';
    if (ref.kind === 'foundation') return '';
    if (ref.kind === 'row') {
      const parent = byRowNumber.get(ref.row);
      return parent?.code || parent?.providedCode || parent?.name || ref.name;
    }
    if (ref.kind === 'existing') {
      const fowl = options.existingFowls.find((item) => item.id === ref.id);
      if (!fowl) return ref.name;
      return (
        existing.resolvedCodes.get(String(fowl.id)) ||
        normalizeBirdCode(fowl.bird_code || fowl.chicken_code || '') ||
        fowl.name
      );
    }
    return ref.name;
  };

  for (const working of orderRows) {
    if (!working.providedCode) {
      const sireCode = codeForParent(working.sireRef);
      const damCode = codeForParent(working.damRef);
      const isOffspring =
        (working.sireRef?.kind !== 'foundation' && Boolean(sireCode)) ||
        (working.damRef?.kind !== 'foundation' && Boolean(damCode));
      const generated = generateBirdCode({
        gender: working.gender || 'Rooster',
        sireCode: sireCode || null,
        damCode: damCode || null,
        isOffspring,
        taken: takenCodes,
      });
      working.code = generated;
      takenCodes.add(birdCodeKey(generated));
    } else {
      working.code = working.providedCode;
    }
  }

  // Bloodline composition and payloads in parent-first order.
  const virtualFowls: FowlRecord[] = [...options.existingFowls];
  const payloadRows: Record<string, unknown>[] = [];

  for (const working of orderRows) {
    const existingSireId = working.sireRef?.kind === 'existing' ? working.sireRef.id : null;
    const existingDamId = working.damRef?.kind === 'existing' ? working.damRef.id : null;
    const sireRow = parentRefRow(working.sireRef);
    const damRow = parentRefRow(working.damRef);
    const virtualSireId =
      existingSireId ?? (sireRow != null ? -sireRow : null);
    const virtualDamId =
      existingDamId ?? (damRow != null ? -damRow : null);

    const virtualFowl: FowlRecord = {
      id: -working.row,
      user_id: 'import',
      name: working.name,
      breed: working.breed,
      gender: working.gender || 'Rooster',
      color: working.color,
      feather_color: working.color,
      color_category: working.colorCategory,
      growth_stage: working.growthStage,
      behavior_trait: working.trait,
      trait: working.trait,
      eye_variant: working.eyeVariant,
      birthdate: working.birthdate,
      age: working.age,
      weight: working.weight,
      height: working.height,
      leg_color: working.legColor,
      sire: working.sireText,
      dam: working.damText,
      sire_id: virtualSireId,
      dam_id: virtualDamId,
      sire_pct: working.sirePct,
      dam_pct: working.damPct,
      bloodline_pct: 0,
      bird_code: working.code || null,
      wing_band: working.wingBand || null,
      status: working.status,
      notes: working.notes || null,
    };
    const composition = computeBloodlineComposition(virtualFowl, virtualFowls);
    const stats = getBloodlineStats(composition);
    const bloodlinePct = stats?.specificPct ?? working.providedBloodlinePct ?? 100;
    virtualFowl.bloodline_composition = composition;
    virtualFowl.bloodline_pct = bloodlinePct;
    virtualFowls.push(virtualFowl);

    working.payload = {
      row: working.row,
      name: working.name,
      breed: working.breed,
      gender: working.gender || 'Rooster',
      color: working.color,
      color_category: working.colorCategory,
      growth_stage: working.growthStage,
      behavior_trait: working.trait,
      eye_variant: working.eyeVariant,
      birthdate: working.birthdate || null,
      age: working.age,
      weight: working.weight,
      height: working.height,
      leg_color: working.legColor,
      sire: working.sireText,
      dam: working.damText,
      sire_row: sireRow,
      dam_row: damRow,
      sire_existing_id: existingSireId,
      dam_existing_id: existingDamId,
      sire_pct: working.sirePct,
      dam_pct: working.damPct,
      bloodline_pct: bloodlinePct,
      bloodline_composition: composition,
      bird_code: working.code || null,
      wing_band: working.wingBand || null,
      status: working.status,
      notes: working.notes || null,
    };
    payloadRows.push(working.payload);
  }

  if (overLimit) {
    for (const working of workingRows) {
      addIssue(
        working,
        'error',
        'too_many_rows',
        `The file exceeds the ${IMPORT_MAX_ROWS}-row import limit.`,
      );
    }
  }

  const rows: ValidatedImportRow[] = workingRows.map((working) => {
    const hasError = working.issues.some((issue) => issue.severity === 'error');
    return {
      row: working.row,
      issues: working.issues,
      display: {
        code: working.code || working.input.code || '',
        name: working.name,
        sex: working.sexDisplay || working.sexRaw,
        breed: working.breed,
        birthdate: working.birthdateDisplay,
        sire: working.sireText === 'Foundation Stock' ? '' : working.sireText,
        dam: working.damText === 'Foundation Stock' ? '' : working.damText,
        wingBand: working.wingBand,
        status: working.status,
      },
      includedDefault: !hasError,
      toggleable: false,
    };
  });

  return {
    kind: 'chickens',
    columns: CHICKEN_PREVIEW_COLUMNS,
    rows,
    payloadRows,
  };
}
