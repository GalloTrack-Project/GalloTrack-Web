import { describe, expect, it } from 'vitest';
import {
  PARENT_ROLE_CSV_HEADERS,
  localizeParentRoleMessage,
  parentRoleFromMessage,
  parentRoleGlossary,
  parentRoleLabel,
  parentRolePairLabel,
} from './parent-role-labels';

describe('parent role labels', () => {
  it('returns compact and long Cock/Hen labels in every locale', () => {
    for (const locale of ['en', 'tl', 'hil'] as const) {
      expect(parentRoleLabel('sire', { locale })).toBe('Cock');
      expect(parentRoleLabel('dam', { locale })).toBe('Hen');
      expect(parentRoleLabel('sire', { locale, long: true })).toBe('Cock (father)');
      expect(parentRoleLabel('dam', { locale, long: true })).toBe('Hen (mother)');
    }
  });

  it('builds the compact pair label and CSV headers', () => {
    expect(parentRolePairLabel()).toBe('Cock × Hen');
    expect(PARENT_ROLE_CSV_HEADERS).toEqual(['Cock (father)', 'Hen (mother)']);
  });

  it('maps the database trigger and API wording without touching stored values', () => {
    expect(
      localizeParentRoleMessage('Sire must be male (cock). "Henny" is recorded as Hen (gender "Hen").'),
    ).toBe('Cock (father) must be male (cock). "Henny" is recorded as Hen (gender "Hen").');
    expect(
      localizeParentRoleMessage('Dam must be female (hen). "Cocky" is recorded as Cock (gender "Rooster").'),
    ).toBe('Hen (mother) must be female (hen). "Cocky" is recorded as Cock (gender "Rooster").');
    expect(localizeParentRoleMessage('Sire and Dam purity must total 100% (got 75%).')).toBe(
      'Cock (father) and Hen (mother) purity must total 100% (got 75%).',
    );
  });

  it('detects the role being validated from the message prefix', () => {
    expect(parentRoleFromMessage('Cock (father) must be male (cock). "X" is recorded as Hen.')).toBe('sire');
    expect(parentRoleFromMessage('Hen (mother) must be female (hen). "X" is recorded as Cock.')).toBe('dam');
    expect(parentRoleFromMessage('Random error')).toBeNull();
  });

  it('keeps exactly one glossary line that maps the literature terms', () => {
    expect(parentRoleGlossary()).toBe('Cock = the father (sire). Hen = the mother (dam).');
  });
});
