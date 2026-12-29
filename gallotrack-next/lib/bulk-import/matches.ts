import type { FowlRecord, MatchRecord } from '@/lib/types';
import {
  birdCodeKey,
  isValidBirdCode,
  normalizeBirdCode,
  resolveBirdCodes,
} from '@/lib/bird-code';
import { isFemale, isMale, sexLabel } from '@/lib/helpers';
import { isAfterToday, localTodayYmd, normalizeDateInput } from './dates';
import {
  cellAt,
  IMPORT_MAX_ROWS,
  resolveHeaderIndexes,
  type ImportTable,
} from './table';
import type {
  ImportValidationResult,
  MatchImportInput,
  MatchValidationOptions,
  PreviewColumn,
  ValidatedImportRow,
} from './types';

export const MATCH_PREVIEW_COLUMNS: PreviewColumn[] = [
  { key: 'date', label: 'Date' },
  { key: 'chicken', label: 'Chicken' },
  { key: 'opponent', label: 'Opponent' },
  { key: 'event', label: 'Event' },
  { key: 'outcome', label: 'Outcome' },
  { key: 'condition', label: 'Condition' },
  { key: 'location', label: 'Location' },
];

const MATCH_HEADER_ALIASES: Record<string, string[]> = {
  date: ['date', 'match_date'],
  chickenCode: ['chicken_code', 'chicken_id', 'bird_code', 'code', 'our_chicken_code', 'fowl_code'],
  chickenName: ['chicken_name', 'our_chicken', 'entry_name', 'fowl_name', 'chicken'],
  opponent: ['opponent', 'opponent_entry', 'opponent_entry_identity', 'opponent_name', 'opponent_entry_name'],
  opponentBreed: ['opponent_breed', 'opponent_breed_rasa', 'opponent_breed_strain', 'opponent_strain'],
  opponentBloodline: ['opponent_bloodline', 'opponent_bloodline_pct'],
  opponentHatchDate: ['opponent_hatch_date', 'opponent_hatch', 'opponent_birthdate', 'opponent_dob'],
  eventType: ['event_type', 'event'],
  matchType: ['match_type', 'type', 'match_category'],
  location: ['location', 'arena', 'arena_location', 'arena_location_hub', 'venue'],
  outcome: ['outcome', 'fight_outcome', 'result'],
  postFightCondition: ['post_fight_condition', 'post_match_condition', 'condition'],
  cockCount: ['cock_count', 'number_of_cocks', 'cocks'],
  chickenClass: ['chicken_class', 'age_category', 'class'],
  side: ['side'],
  notes: ['notes', 'note', 'remarks'],
  derbyMatchNumber: ['derby_match_number', 'match_number', 'match_no'],
};

export function parseMatchImportTable(table: ImportTable): {
  inputs: MatchImportInput[];
  fileIssues: string[];
} {
  const fileIssues = [...table.fileIssues];
  if (table.headers.length === 0) {
    return { inputs: [], fileIssues: [...new Set([...fileIssues, 'The file has no header row.'])] };
  }
  const { indexes, duplicateHeaders } = resolveHeaderIndexes(
    'matches',
    table.headers,
    MATCH_HEADER_ALIASES,
  );
  const missing: string[] = [];
  if (indexes.date === undefined) missing.push('Date');
  if (indexes.opponent === undefined) missing.push('Opponent');
  if (indexes.outcome === undefined) missing.push('Outcome');
  if (indexes.chickenCode === undefined && indexes.chickenName === undefined) {
    missing.push('Chicken Code or Chicken Name');
  }
  if (missing.length > 0) {
    fileIssues.push(`Missing required column${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}.`);
  }
  if (duplicateHeaders.length > 0) {
    fileIssues.push(`Duplicate column header${duplicateHeaders.length === 1 ? '' : 's'}: ${duplicateHeaders.join(', ')}.`);
  }
  if (table.rows.length > IMPORT_MAX_ROWS) {
    fileIssues.push(`The file has ${table.rows.length} rows; the limit is ${IMPORT_MAX_ROWS} rows per import.`);
  }

  const inputs: MatchImportInput[] = [];
  for (const row of table.rows.slice(0, IMPORT_MAX_ROWS)) {
    const value = (field: string) => cellAt(row.cells, indexes, field);
    const input: MatchImportInput = {
      row: row.row,
      date: value('date'),
      chickenCode: value('chickenCode'),
      chickenName: value('chickenName'),
      opponent: value('opponent'),
      opponentBreed: value('opponentBreed'),
      opponentBloodline: value('opponentBloodline'),
      opponentHatchDate: value('opponentHatchDate'),
      eventType: value('eventType'),
      matchType: value('matchType'),
      location: value('location'),
      outcome: value('outcome'),
      postFightCondition: value('postFightCondition'),
      cockCount: value('cockCount'),
      chickenClass: value('chickenClass'),
      side: value('side'),
      notes: value('notes'),
      derbyMatchNumber: value('derbyMatchNumber'),
    };
    const hasAnyValue = Object.entries(input).some(
      ([key, val]) => key !== 'row' && String(val).trim() !== '',
    );
    if (hasAnyValue) inputs.push(input);
  }
  if (inputs.length === 0 && table.rows.length === 0) {
    fileIssues.push('The file has no data rows.');
  }
  return { inputs, fileIssues: [...new Set(fileIssues)] };
}

const cleanText = (value: string): string => String(value ?? '').trim();
const cleanKey = (value: string): string =>
  cleanText(value).replace(/\s+/g, ' ').toLowerCase();

export function matchDuplicateKey(input: {
  date: string;
  chickenName: string;
  opponent: string;
  eventType: string;
  matchType: string;
  outcome: string;
}): string | null {
  const date = input.date;
  const chicken = cleanKey(input.chickenName);
  const opponent = cleanKey(input.opponent);
  const eventType = cleanKey(input.eventType);
  const matchType = cleanKey(input.matchType);
  const outcome = cleanKey(input.outcome);
  if (!date || !chicken || !opponent || !outcome) return null;
  return [date, chicken, opponent, eventType, matchType, outcome].join('|');
}

type MatchWorking = {
  row: number;
  input: MatchImportInput;
  issues: ValidatedImportRow['issues'];
  date: string;
  dateDisplay: string;
  chicken: FowlRecord | null;
  chickenDisplay: string;
  chickenLookupKey: string;
  opponent: string;
  opponentBreed: string;
  opponentBloodline: string;
  opponentHatchDate: string;
  eventType: string;
  matchType: string;
  location: string;
  outcome: string;
  postFightCondition: string;
  cockCount: number;
  chickenClass: string;
  side: string;
  notes: string;
  derbyMatchNumber: number;
  duplicateOfRows: number[];
  duplicateExisting: boolean;
};

function addIssue(
  working: MatchWorking,
  severity: 'error' | 'warning',
  code: string,
  message: string,
  field?: string,
): void {
  if (working.issues.some((issue) => issue.code === code && issue.message === message)) return;
  working.issues.push({ row: working.row, severity, code, message, field });
}

export function validateMatchImport(
  inputs: MatchImportInput[],
  options: MatchValidationOptions,
): ImportValidationResult {
  const today = options.today ?? localTodayYmd();
  const existingFowls = options.existingFowls;
  const resolvedCodes = resolveBirdCodes(existingFowls);
  const byCode = new Map<string, FowlRecord>();
  const byName = new Map<string, FowlRecord[]>();

  for (const fowl of existingFowls) {
    const storedCode = normalizeBirdCode(fowl.bird_code || fowl.chicken_code || '');
    const code = isValidBirdCode(storedCode) ? storedCode : resolvedCodes.get(String(fowl.id)) || '';
    if (code) byCode.set(birdCodeKey(code), fowl);
    const nameKey = cleanKey(fowl.name || '');
    if (nameKey) {
      const list = byName.get(nameKey) || [];
      list.push(fowl);
      byName.set(nameKey, list);
    }
  }

  const existingDuplicateKeys = new Map<string, MatchRecord[]>();
  for (const match of options.existingMatches) {
    const normalizedDate = normalizeDateInput(match.date || '');
    const key = matchDuplicateKey({
      date: normalizedDate.ok ? normalizedDate.value : cleanText(match.date || ''),
      chickenName: match.entry_name || '',
      opponent: match.opponent || '',
      eventType: match.event_type || '',
      matchType: match.type || '',
      outcome: match.outcome || '',
    });
    if (!key) continue;
    const list = existingDuplicateKeys.get(key) || [];
    list.push(match);
    existingDuplicateKeys.set(key, list);
  }

  const workingRows: MatchWorking[] = [];
  const overLimit = inputs.length > IMPORT_MAX_ROWS;

  for (const input of inputs.slice(0, IMPORT_MAX_ROWS)) {
    const working: MatchWorking = {
      row: input.row,
      input,
      issues: [],
      date: '',
      dateDisplay: cleanText(input.date),
      chicken: null,
      chickenDisplay: '',
      chickenLookupKey: '',
      opponent: '',
      opponentBreed: cleanText(input.opponentBreed),
      opponentBloodline: cleanText(input.opponentBloodline),
      opponentHatchDate: '',
      eventType: 'Derby',
      matchType: 'Main Event',
      location: '',
      outcome: '',
      postFightCondition: 'Fit / Recovered',
      cockCount: 2,
      chickenClass: 'Cock',
      side: cleanText(input.side),
      notes: cleanText(input.notes),
      derbyMatchNumber: 1,
      duplicateOfRows: [],
      duplicateExisting: false,
    };

    const rawDate = cleanText(input.date);
    if (!rawDate) {
      addIssue(working, 'error', 'missing_date', 'Match date is required.', 'date');
    } else {
      const parsedDate = normalizeDateInput(rawDate);
      if (!parsedDate.ok) {
        addIssue(working, 'error', 'invalid_date', parsedDate.error, 'date');
      } else if (!parsedDate.empty) {
        if (isAfterToday(parsedDate.value, today)) {
          addIssue(working, 'error', 'future_date', 'Match date cannot be in the future.', 'date');
        }
        working.date = parsedDate.value;
        working.dateDisplay = parsedDate.value;
      }
    }

    const rawCode = cleanText(input.chickenCode);
    const rawChickenName = cleanText(input.chickenName);
    if (!rawCode && !rawChickenName) {
      addIssue(
        working,
        'error',
        'missing_chicken',
        'Chicken Code or Chicken Name is required.',
        'chicken',
      );
    } else if (rawCode) {
      const fowl = byCode.get(birdCodeKey(rawCode));
      if (!fowl) {
        addIssue(
          working,
          'error',
          'chicken_not_found',
          `Chicken code "${rawCode}" was not found in your farm. Import your chickens first or check the code.`,
          'chickenCode',
        );
        working.chickenDisplay = rawChickenName || rawCode;
      } else {
        working.chicken = fowl;
        working.chickenDisplay = `[${resolvedCodes.get(String(fowl.id)) || rawCode}] ${fowl.name}`;
        working.chickenLookupKey = cleanKey(fowl.name);
      }
    } else {
      const matches = byName.get(cleanKey(rawChickenName)) || [];
      if (matches.length === 0) {
        addIssue(
          working,
          'error',
          'chicken_not_found',
          `Chicken "${rawChickenName}" was not found in your farm. Import your chickens first or check the name.`,
          'chickenName',
        );
        working.chickenDisplay = rawChickenName;
      } else if (matches.length > 1) {
        addIssue(
          working,
          'error',
          'chicken_ambiguous',
          `Chicken name "${rawChickenName}" matches multiple chickens in your farm. Use Chicken Code instead.`,
          'chickenName',
        );
        working.chickenDisplay = rawChickenName;
      } else {
        const fowl = matches[0];
        working.chicken = fowl;
        working.chickenDisplay = `[${resolvedCodes.get(String(fowl.id)) || ''}] ${fowl.name}`.trim();
        working.chickenLookupKey = cleanKey(fowl.name);
      }
    }

    if (working.chicken) {
      if (!isMale(working.chicken.gender)) {
        const label = isFemale(working.chicken.gender) ? 'Hen' : sexLabel(working.chicken.gender);
        addIssue(
          working,
          'error',
          'hen_match',
          isFemale(working.chicken.gender)
            ? `Match records cannot reference a Hen; only Cock chickens can be matched ("${working.chicken.name}" is recorded as Hen).`
            : `Match records can only reference Cock chickens; "${working.chicken.name}" is recorded as ${label}.`,
          'chickenCode',
        );
      }
    }

    working.opponent = cleanText(input.opponent);
    if (!working.opponent) {
      addIssue(working, 'error', 'missing_opponent', 'Opponent is required.', 'opponent');
    }

    const rawOpponentHatch = cleanText(input.opponentHatchDate);
    if (rawOpponentHatch) {
      const parsedHatch = normalizeDateInput(rawOpponentHatch);
      if (!parsedHatch.ok) {
        addIssue(working, 'error', 'invalid_opponent_hatch', parsedHatch.error, 'opponentHatchDate');
      } else if (!parsedHatch.empty) {
        working.opponentHatchDate = parsedHatch.value;
      }
    }

    const eventType = cleanText(input.eventType) || 'Derby';
    if (eventType.length > 50) {
      addIssue(working, 'error', 'event_type_too_long', 'Event Type must be 50 characters or less.', 'eventType');
    } else {
      working.eventType = eventType;
    }

    const matchType = cleanText(input.matchType) || 'Main Event';
    if (matchType.length > 100) {
      addIssue(working, 'error', 'match_type_too_long', 'Match Type must be 100 characters or less.', 'matchType');
    } else {
      working.matchType = matchType;
    }

    working.location = cleanText(input.location);
    if (options.matchLocationRequired && !working.location) {
      addIssue(
        working,
        'error',
        'missing_location',
        'Arena location is required by your farm settings.',
        'location',
      );
    }

    const rawOutcome = cleanText(input.outcome);
    if (!rawOutcome) {
      addIssue(working, 'error', 'missing_outcome', 'Outcome is required (Win, Loss, or Draw).', 'outcome');
    } else {
      const outcomeLower = rawOutcome.toLowerCase();
      const canonical =
        outcomeLower === 'win' ? 'Win' : outcomeLower === 'loss' ? 'Loss' : outcomeLower === 'draw' ? 'Draw' : '';
      if (!canonical) {
        addIssue(
          working,
          'error',
          'invalid_outcome',
          `Outcome must be Win, Loss, or Draw (got "${rawOutcome}").`,
          'outcome',
        );
      } else {
        working.outcome = canonical;
      }
    }

    const condition = cleanText(input.postFightCondition) || 'Fit / Recovered';
    if (condition.length > 100) {
      addIssue(
        working,
        'error',
        'condition_too_long',
        'Post-Fight Condition must be 100 characters or less.',
        'postFightCondition',
      );
    } else {
      working.postFightCondition = condition;
    }

    const rawCockCount = cleanText(input.cockCount);
    if (!rawCockCount) {
      working.cockCount = 2;
    } else if (!/^\d+$/.test(rawCockCount)) {
      addIssue(
        working,
        'error',
        'invalid_cock_count',
        'Number of cocks must be a whole number between 1 and 99.',
        'cockCount',
      );
    } else {
      const count = Number(rawCockCount);
      if (count < 1 || count > 99) {
        addIssue(
          working,
          'error',
          'invalid_cock_count',
          'Number of cocks must be between 1 and 99.',
          'cockCount',
        );
      } else {
        working.cockCount = count;
      }
    }

    const rawClass = cleanText(input.chickenClass) || 'Cock';
    const classLower = rawClass.toLowerCase();
    const canonicalClass =
      classLower === 'cock' ? 'Cock' : classLower === 'stag' ? 'Stag' : classLower === 'open' ? 'Open' : '';
    if (!canonicalClass) {
      addIssue(
        working,
        'error',
        'invalid_chicken_class',
        `Chicken Class must be Cock, Stag, or Open (got "${rawClass}").`,
        'chickenClass',
      );
    } else {
      working.chickenClass = canonicalClass;
    }

    const rawDerbyNumber = cleanText(input.derbyMatchNumber);
    if (!rawDerbyNumber) {
      working.derbyMatchNumber = 1;
    } else if (!/^\d+$/.test(rawDerbyNumber)) {
      addIssue(
        working,
        'error',
        'invalid_derby_number',
        'Derby Match Number must be a whole number between 1 and 99.',
        'derbyMatchNumber',
      );
    } else {
      const number = Number(rawDerbyNumber);
      if (number < 1 || number > 99) {
        addIssue(
          working,
          'error',
          'invalid_derby_number',
          'Derby Match Number must be between 1 and 99.',
          'derbyMatchNumber',
        );
      } else {
        working.derbyMatchNumber = number;
      }
    }

    if (working.notes.length > 300) {
      addIssue(working, 'error', 'notes_too_long', 'Notes must be 300 characters or fewer.', 'notes');
    }

    workingRows.push(working);
  }

  // Duplicate matches are warnings (user can include or skip each row).
  const seenInFile = new Map<string, number[]>();
  for (const working of workingRows) {
    const key = matchDuplicateKey({
      date: working.date,
      chickenName: working.chicken?.name || working.chickenLookupKey,
      opponent: working.opponent,
      eventType: working.eventType,
      matchType: working.matchType,
      outcome: working.outcome,
    });
    if (!key) continue;
    const earlierRows = seenInFile.get(key) || [];
    if (earlierRows.length > 0) {
      working.duplicateOfRows = [...earlierRows];
    }
    if (existingDuplicateKeys.has(key)) {
      working.duplicateExisting = true;
    }
    const nextRows = [...earlierRows, working.row];
    seenInFile.set(key, nextRows);

    const messages: string[] = [];
    if (working.duplicateOfRows.length > 0) {
      messages.push(`Duplicate of row ${working.duplicateOfRows.join(', ')} in this file.`);
    }
    if (working.duplicateExisting) {
      messages.push(
        'Similar match already exists in your farm (same date, chicken, opponent, event, match type, and outcome).',
      );
    }
    if (messages.length > 0) {
      addIssue(
        working,
        'warning',
        'duplicate_match',
        `${messages.join(' ')} Choose whether to include or skip this row.`,
      );
    }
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
    const hasDuplicateWarning = working.issues.some((issue) => issue.code === 'duplicate_match');
    return {
      row: working.row,
      issues: working.issues,
      display: {
        date: working.dateDisplay,
        chicken: working.chickenDisplay,
        opponent: working.opponent,
        event: working.eventType,
        outcome: working.outcome || cleanText(working.input.outcome),
        condition: working.postFightCondition,
        location: working.location,
      },
      includedDefault: !hasError && !hasDuplicateWarning,
      toggleable: !hasError && hasDuplicateWarning,
    };
  });

  const payloadRows: Record<string, unknown>[] = [];
  for (const working of workingRows) {
    if (!working.chicken) continue;
    if (working.issues.some((issue) => issue.severity === 'error')) continue;
    payloadRows.push({
      row: working.row,
      fowl_id: working.chicken.id,
      date: working.date,
      opponent: working.opponent,
      opponent_breed: working.opponentBreed,
      opponent_bloodline: working.opponentBloodline || null,
      opponent_birthdate: working.opponentHatchDate || null,
      location: working.location,
      type: working.matchType,
      derby_match_number: working.derbyMatchNumber,
      outcome: working.outcome,
      post_fight_condition: working.postFightCondition,
      side: working.side || null,
      notes: working.notes || null,
      cock_count: working.cockCount,
      age_category: working.chickenClass,
      event_type: working.eventType,
    });
  }

  return {
    kind: 'matches',
    columns: MATCH_PREVIEW_COLUMNS,
    rows,
    payloadRows,
  };
}
