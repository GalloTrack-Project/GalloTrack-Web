import { en } from './i18n/en';
import { tl } from './i18n/tl';
import { hil } from './i18n/hil';
import type { AppLanguage } from './i18n/types';

/**
 * Parent-role wording lives here so "Sire"/"Dam" never leak into the UI.
 * The database, API payloads and types keep using `sire`/`dam`; only the
 * labels shown to people are translated to Cock / Hen.
 */
export type ParentRole = 'sire' | 'dam';

const DICTIONARIES = { en, tl, hil } as const;

export interface ParentRoleLabelOptions {
  /** Long form adds the family role: "Cock (father)" / "Hen (mother)". */
  long?: boolean;
  locale?: AppLanguage;
}

export function parentRoleLabel(
  role: ParentRole,
  { long = false, locale = 'en' }: ParentRoleLabelOptions = {},
): string {
  const dictionary = DICTIONARIES[locale] ?? DICTIONARIES.en;
  if (role === 'sire') {
    return long ? dictionary.domain.parentRoleCockLong : dictionary.domain.parentRoleCock;
  }
  return long ? dictionary.domain.parentRoleHenLong : dictionary.domain.parentRoleHen;
}

/** "Cock × Hen" — compact pair label for hubs, chips and analytics. */
export function parentRolePairLabel(locale: AppLanguage = 'en'): string {
  return `${parentRoleLabel('sire', { locale })} × ${parentRoleLabel('dam', { locale })}`;
}

/** CSV/PDF column headers where the parent role must be explicit. */
export const PARENT_ROLE_CSV_HEADERS = [
  parentRoleLabel('sire', { long: true }),
  parentRoleLabel('dam', { long: true }),
] as const;

/** The one-line glossary intentionally mentions the old literature terms. */
export function parentRoleGlossary(locale: AppLanguage = 'en'): string {
  return (DICTIONARIES[locale] ?? DICTIONARIES.en).domain.parentRoleGlossary;
}

/**
 * Which role a human-readable parent-sex message is about. Used by forms to
 * focus the matching picker after a validation error.
 */
export function parentRoleFromMessage(message: string | null | undefined): ParentRole | null {
  if (!message) return null;
  const trimmed = message.trim();
  if (/^(Sire|Cock\b)/i.test(trimmed)) return 'sire';
  if (/^(Dam|Hen\b)/i.test(trimmed)) return 'dam';
  if (/\bSire\b/i.test(trimmed)) return 'sire';
  if (/\bDam\b/i.test(trimmed)) return 'dam';
  return null;
}

/**
 * Maps legacy English parent-sex messages coming from app/api routes or the
 * fowl_enforce_parent_sex database trigger to the current wording. The SQL is
 * intentionally untouched; this happens at the presentation boundary only.
 */
export function localizeParentRoleMessage(message: string): string {
  const cock = parentRoleLabel('sire', { long: true });
  const hen = parentRoleLabel('dam', { long: true });

  return message
    .replace(/\bSire must be male\b/g, `${cock} must be male`)
    .replace(/\bDam must be female\b/g, `${hen} must be female`)
    .replace(/\bSire and Dam purity\b/g, `${cock} and ${hen} purity`);
}
