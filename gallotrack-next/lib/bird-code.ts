import type { FowlRecord } from './types';
import { parentRoleLabel } from './parent-role-labels';

/**
 * Standardized bird tagging / coding scheme (adviser convention).
 *
 *   Sires     -> 1, 2, 3 ...        (number)
 *   Dams      -> A, B, C ...        (letter, skipping single 'X')
 *   Offspring -> sire number + dam letter + sequence per pair,
 *                e.g. sire 1 x dam A -> 1A1, 1A2, 1A3
 *                (displayed with a subscript: 1A₁, 1A₂, 1A₃)
 *   Unknowns  -> 0 for unknown sire, X for unknown dam
 *                (e.g. 1X1, 0B1, 0X1)
 *
 * Codes are auto-generated but may be overridden manually by farm owner / admin.
 */

export const BIRD_CODE_MAX_LENGTH = 24;

export const BIRD_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9x.\-]*$/;

export const BIRD_CODE_HINT = 'Letters, numbers, x, - and . only. Example: 1, A, 1A1';

export const UNKNOWN_SIRE_CODE = '0';
export const UNKNOWN_DAM_CODE = 'X';

/** Offspring tag: base (sire number + dam letter) followed by the sibling index. */
const OFFSPRING_CODE_PATTERN = /^(\d+[A-Za-z]+)(\d+)$/;

const SUBSCRIPT_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'] as const;

export function fromSubscriptDigits(input: string): string {
  return String(input ?? '').replace(/[₀-₉]/g, (char) => {
    const idx = SUBSCRIPT_DIGITS.indexOf(char as (typeof SUBSCRIPT_DIGITS)[number]);
    return idx >= 0 ? String(idx) : char;
  });
}

export function toSubscriptDigits(digits: string): string {
  return digits.replace(/\d/g, (d) => SUBSCRIPT_DIGITS[Number(d)] ?? d);
}

export const isFemaleCode = (gender?: string | null): boolean => {
  const g = String(gender ?? '').trim().toLowerCase();
  return g === 'hen' || g === 'pullet' || g === 'female';
};

export const normalizeBirdCode = (value: unknown): string =>
  fromSubscriptDigits(String(value ?? ''))
    .replace(/\s+/g, '')
    .slice(0, BIRD_CODE_MAX_LENGTH);

export const isValidBirdCode = (value: unknown): boolean => {
  const raw = fromSubscriptDigits(String(value ?? '')).replace(/\s+/g, '');
  if (raw.length === 0 || raw.length > BIRD_CODE_MAX_LENGTH) return false;
  return BIRD_CODE_PATTERN.test(raw);
};

export function formatBirdCodeForDisplay(code?: string | null): string {
  const norm = normalizeBirdCode(code);
  if (!norm) return '';
  return norm;
}

export function isSireIdentifier(code: string): boolean {
  const norm = normalizeBirdCode(code);
  return /^[1-9]\d*$/.test(norm);
}

export function isDamIdentifier(code: string): boolean {
  const norm = normalizeBirdCode(code).toUpperCase();
  return /^[A-Z]+$/.test(norm) && norm !== UNKNOWN_DAM_CODE;
}

export function isOffspringIdentifier(code: string): boolean {
  const norm = normalizeBirdCode(code);
  return /^\d+[A-Za-z]+\d+$/.test(norm);
}

export function validateIdentifierFormat(
  code: string,
  role: 'sire' | 'dam' | 'offspring'
): { valid: boolean; error?: string } {
  const norm = normalizeBirdCode(code);
  if (!norm) return { valid: false, error: 'Identifier cannot be blank.' };

  if (role === 'sire') {
    if (!/^[1-9]\d*$/.test(norm)) {
      return {
        valid: false,
        error: `${parentRoleLabel('sire', { long: true })} identifier must be numbers only (e.g. 1, 2, 3).`,
      };
    }
  } else if (role === 'dam') {
    if (!/^[A-Za-z]+$/.test(norm)) {
      return {
        valid: false,
        error: `${parentRoleLabel('dam', { long: true })} identifier must be letters only (e.g. A, B, C, AA).`,
      };
    }
    if (norm.toUpperCase() === UNKNOWN_DAM_CODE) {
      return {
        valid: false,
        error: `The letter "X" is reserved for the unknown ${parentRoleLabel('dam')}.`,
      };
    }
  } else if (role === 'offspring') {
    if (!/^\d+[A-Za-z]+\d+$/.test(norm)) {
      return {
        valid: false,
        error: `Offspring identifier must be ${parentRoleLabel('sire')} number + ${parentRoleLabel('dam')} letter + sequence (e.g. 1A1, 2B1, 1X1, 0B1).`,
      };
    }
  }
  return { valid: true };
}

export function checkParentageMatch(
  code: string,
  sireCode?: string | null,
  damCode?: string | null
): { matches: boolean; warning?: string } {
  const norm = normalizeBirdCode(code);
  if (!isOffspringIdentifier(norm)) return { matches: true };
  const expectedSire = sireCode ? sirePart(normalizeBirdCode(sireCode)) : null;
  const expectedDam = damCode ? damPart(normalizeBirdCode(damCode)) : null;
  if (!expectedSire || !expectedDam) return { matches: true };
  const expectedPrefix = `${expectedSire}${expectedDam}`.toUpperCase();
  const m = OFFSPRING_CODE_PATTERN.exec(norm);
  if (!m) return { matches: true };
  const actualPrefix = m[1].toUpperCase();
  if (actualPrefix !== expectedPrefix) {
    return {
      matches: false,
      warning: `Identifier "${norm}" starts with "${m[1]}", but selected ${parentRoleLabel('sire', { long: true })} (${expectedSire}) and ${parentRoleLabel('dam', { long: true })} (${expectedDam}) suggest prefix "${expectedPrefix}".`,
    };
  }
  return { matches: true };
}

/** Case-insensitive comparison key. */
export const birdCodeKey = (value: unknown): string => normalizeBirdCode(value).toLowerCase();

/**
 * Natural-order comparison for identifiers: 1A2 sorts before 1A10, 2 before 10,
 * numeric segments compare numerically, letters compare case-insensitively,
 * and blanks always sort last. Used by every Sort control (Task B).
 */
export function compareBirdCodesNatural(a: unknown, b: unknown): number {
  const sa = normalizeBirdCode(a);
  const sb = normalizeBirdCode(b);
  if (sa === sb) return 0;
  if (!sa) return 1;
  if (!sb) return -1;
  const ta = sa.match(/\d+|\D+/g) || [];
  const tb = sb.match(/\d+|\D+/g) || [];
  const len = Math.min(ta.length, tb.length);
  for (let i = 0; i < len; i += 1) {
    const x = ta[i];
    const y = tb[i];
    const xNum = /^\d+$/.test(x);
    const yNum = /^\d+$/.test(y);
    if (xNum && yNum) {
      const nx = Number(x);
      const ny = Number(y);
      if (nx !== ny) return nx < ny ? -1 : 1;
      continue;
    }
    const lx = x.toLowerCase();
    const ly = y.toLowerCase();
    if (lx !== ly) return lx < ly ? -1 : 1;
  }
  return ta.length - tb.length;
}

export type CodeSet = Set<string>;

/** Build the set of codes already in use (case-insensitive keys). */
export function buildCodeSet(codes: Array<string | undefined | null>): CodeSet {
  const set: CodeSet = new Set();
  codes.forEach((c) => {
    const key = birdCodeKey(c);
    if (key) set.add(key);
  });
  return set;
}

/** 1 -> A, 2 -> B, ... 26 -> Z, 27 -> AA (spreadsheet style). */
export function numberToLetter(n: number): string {
  let value = Math.max(1, Math.floor(Number(n) || 1));
  let out = '';
  while (value > 0) {
    value -= 1;
    out = String.fromCharCode(65 + (value % 26)) + out;
    value = Math.floor(value / 26);
  }
  return out;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Sire half of an offspring tag: his number ("1A" -> "1", "12" -> "12", "0" -> "0"). */
export function sirePart(code: string): string {
  if (!code || code === '0') return UNKNOWN_SIRE_CODE;
  const digits = /^(\d+)/.exec(code);
  if (digits) return digits[1];
  return code;
}

/** Dam half of an offspring tag: her number as a letter ("1B" -> "A", "A" -> "A", "X" -> "X"). */
export function damPart(code: string): string {
  if (!code || code.toUpperCase() === 'X') return UNKNOWN_DAM_CODE;
  const digits = /^(\d+)/.exec(code);
  if (digits) return numberToLetter(Number(digits[1]));
  const letters = /^([A-Za-z]+)/.exec(code);
  if (letters) return letters[1].toUpperCase();
  return code;
}

/** Offspring base tag (sire number + dam letter), or null when unusable. */
export function offspringBase(sireCode?: string | null, damCode?: string | null): string {
  const sire = sireCode ? sirePart(normalizeBirdCode(sireCode)) : UNKNOWN_SIRE_CODE;
  const dam = damCode ? damPart(normalizeBirdCode(damCode)) : UNKNOWN_DAM_CODE;
  return `${sire}${dam}`;
}

/** Next sibling index for a base tag: 1A1, 1A2, 1A3 ... */
export function nextSiblingIndex(base: string, taken: CodeSet): number {
  const pattern = new RegExp(`^${escapeRegExp(base.toLowerCase())}(\\d+)$`);
  let max = 0;
  taken.forEach((key) => {
    const m = pattern.exec(key);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > max) max = n;
    }
  });
  return max + 1;
}

/**
 * Foundation (no parents) tag: sires count 1, 2, 3 ... and dams letter A, B, C ...
 * Single letter 'X' is skipped for dams so it is exclusively reserved for Unknown Dam.
 */
export function nextFoundationCode(gender: string | null | undefined, taken: CodeSet): string {
  if (isFemaleCode(gender)) {
    for (let n = 1; n < 100000; n += 1) {
      const letter = numberToLetter(n).toUpperCase();
      if (letter === UNKNOWN_DAM_CODE) continue; // skip single 'X'
      const lower = letter.toLowerCase();
      if (!taken.has(lower) && !taken.has(`${n}b`)) return letter;
    }
    return 'A';
  }
  for (let n = 1; n < 100000; n += 1) {
    const code = String(n);
    if (!taken.has(code) && !taken.has(`${n}a`)) return code;
  }
  return '1';
}

/**
 * Generate a bird code.
 * Returns a code that is guaranteed not to collide with `taken`.
 */
export function generateBirdCode(params: {
  gender?: string | null;
  sireCode?: string | null;
  damCode?: string | null;
  isOffspring?: boolean;
  taken: CodeSet;
}): string {
  const { gender, sireCode, damCode, isOffspring, taken } = params;
  const sire = normalizeBirdCode(sireCode);
  const dam = normalizeBirdCode(damCode);

  const hasSire = !!sire && sire.toLowerCase() !== 'foundation stock';
  const hasDam = !!dam && dam.toLowerCase() !== 'foundation stock';

  if (isOffspring || hasSire || hasDam) {
    const base = offspringBase(hasSire ? sire : null, hasDam ? dam : null);
    if (base && isValidBirdCode(`${base}1`)) {
      return `${base}${nextSiblingIndex(base, taken)}`;
    }
  }

  return nextFoundationCode(gender, taken);
}

/** Depth used to make sure parents receive codes before their offspring. */
function ancestryDepth(f: FowlRecord, byName: Map<string, FowlRecord>, chain: Set<string>): number {
  const key = (f.name || '').trim().toLowerCase();
  if (!key || chain.has(key)) return 0;
  const sireName = (f.sire || '').trim().toLowerCase();
  const damName = (f.dam || '').trim().toLowerCase();
  const sire = sireName && sireName !== 'foundation stock' ? byName.get(sireName) : undefined;
  const dam = damName && damName !== 'foundation stock' ? byName.get(damName) : undefined;
  if (!sire && !dam) return 0;
  chain.add(key);
  const depth =
    Math.max(sire ? ancestryDepth(sire, byName, chain) : 0, dam ? ancestryDepth(dam, byName, chain) : 0) + 1;
  chain.delete(key);
  return depth;
}

/**
 * Resolve a display code for every fowl in the registry.
 * Stored codes always win; birds without one get a deterministic auto code.
 */
export function resolveBirdCodes(fowls: FowlRecord[]): Map<string, string> {
  const out = new Map<string, string>();
  const byName = new Map<string, FowlRecord>();
  fowls.forEach((f) => {
    const key = (f.name || '').trim().toLowerCase();
    if (key && !byName.has(key)) byName.set(key, f);
  });

  const taken: CodeSet = new Set();
  const pending: FowlRecord[] = [];

  fowls.forEach((f) => {
    const raw = f.chicken_code || f.bird_code;
    if (isValidBirdCode(raw)) {
      const code = normalizeBirdCode(raw);
      const key = code.toLowerCase();
      if (taken.has(key)) {
        pending.push(f);
      } else {
        taken.add(key);
        out.set(String(f.id), code);
      }
    } else {
      pending.push(f);
    }
  });

  pending
    .slice()
    .sort((a, b) => {
      const da = ancestryDepth(a, byName, new Set());
      const db = ancestryDepth(b, byName, new Set());
      if (da !== db) return da - db;
      return (a.created_at || '').localeCompare(b.created_at || '') || a.id - b.id;
    })
    .forEach((f) => {
      const sName = (f.sire || '').trim().toLowerCase();
      const dName = (f.dam || '').trim().toLowerCase();
      const sire = sName && sName !== 'foundation stock' ? byName.get(sName) : null;
      const dam = dName && dName !== 'foundation stock' ? byName.get(dName) : null;
      const hasSire = !!sire || (!!sName && sName !== 'foundation stock');
      const hasDam = !!dam || (!!dName && dName !== 'foundation stock');

      const code = generateBirdCode({
        gender: f.gender,
        sireCode: sire ? out.get(String(sire.id)) || sire.bird_code : hasSire ? sName : null,
        damCode: dam ? out.get(String(dam.id)) || dam.bird_code : hasDam ? dName : null,
        isOffspring: hasSire || hasDam,
        taken,
      });
      taken.add(code.toLowerCase());
      out.set(String(f.id), code);
    });

  return out;
}

/** Code for one fowl (stored first, auto-derived second). */
export function birdCodeOf(fowl: FowlRecord | null | undefined, fowls: FowlRecord[]): string {
  if (!fowl) return '';
  const raw = fowl.chicken_code || fowl.bird_code;
  if (isValidBirdCode(raw)) return normalizeBirdCode(raw);
  return resolveBirdCodes(fowls).get(String(fowl.id)) || '';
}

/** Code for a fowl that does not exist in the registry yet (encode form). */
export function previewBirdCode(params: {
  gender?: string | null;
  sireName?: string | null;
  damName?: string | null;
  isOffspring?: boolean;
  fowls: FowlRecord[];
  taken?: CodeSet;
}): string {
  const { gender, sireName, damName, isOffspring, fowls } = params;
  const byName = new Map<string, FowlRecord>();
  fowls.forEach((f) => {
    const key = (f.name || '').trim().toLowerCase();
    if (key && !byName.has(key)) byName.set(key, f);
  });
  const codes = resolveBirdCodes(fowls);
  const taken = params.taken || buildCodeSet(Array.from(codes.values()));
  const sName = (sireName || '').trim().toLowerCase();
  const dName = (damName || '').trim().toLowerCase();
  const sire = sName && sName !== 'foundation stock' ? byName.get(sName) : null;
  const dam = dName && dName !== 'foundation stock' ? byName.get(dName) : null;
  const hasSire = !!sire || (!!sName && sName !== 'foundation stock');
  const hasDam = !!dam || (!!dName && dName !== 'foundation stock');

  const roleIsOffspring = isOffspring ?? (hasSire || hasDam);
  if (roleIsOffspring) {
    if (!hasSire || !hasDam) {
      return '';
    }
  }

  return generateBirdCode({
    gender,
    sireCode: sire ? codes.get(String(sire.id)) || sire.bird_code : hasSire ? sName : null,
    damCode: dam ? codes.get(String(dam.id)) || dam.bird_code : hasDam ? dName : null,
    isOffspring: roleIsOffspring,
    taken,
  });
}

