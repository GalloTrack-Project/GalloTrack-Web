import { describe, expect, it } from 'vitest';
import { buildStrainSummaries, strainChickenCountLabel } from './dashboard-bloodlines';
import { translate } from './i18n';
import type { FowlRecord } from './types';

function fowl(partial: Partial<FowlRecord> & { id: number; name: string }): FowlRecord {
  return {
    breed: 'Hatch',
    gender: 'Rooster',
    status: 'Active',
    sire: '',
    dam: '',
    ...partial,
  } as FowlRecord;
}

describe('dashboard bloodline tiles', () => {
  it('uses the first active chicken with a photo in ascending id order', () => {
    const fowls = [
      fowl({ id: 9, name: 'No photo', breed: 'Hatch' }),
      fowl({ id: 3, name: 'Photo three', breed: 'Hatch', image_url: 'https://example.test/3.jpg' }),
      fowl({ id: 1, name: 'Photo one', breed: 'Hatch', photo_path: 'farm/1.webp' }),
      fowl({ id: 2, name: 'Photo two', breed: 'Hatch', photo_thumb_path: 'farm/2.webp' }),
    ];
    const [summary] = buildStrainSummaries(fowls);
    expect(summary.strain).toBe('Hatch');
    expect(summary.count).toBe(4);
    expect(summary.representative?.id).toBe(1);
    expect(summary.hasPhoto).toBe(true);
  });

  it('falls back to the first active chicken when the strain has no photo', () => {
    const fowls = [
      fowl({ id: 8, name: 'Second', breed: 'Kelso' }),
      fowl({ id: 4, name: 'First', breed: 'Kelso' }),
    ];
    const [summary] = buildStrainSummaries(fowls);
    expect(summary.representative?.id).toBe(4);
    expect(summary.hasPhoto).toBe(false);
  });

  it('counts multi-strain birds in each strain and sorts by count then name', () => {
    const fowls = [
      fowl({ id: 1, name: 'A', breed: 'Hatch, Kelso' }),
      fowl({ id: 2, name: 'B', breed: 'Hatch' }),
      fowl({ id: 3, name: 'C', breed: 'Kelso' }),
      fowl({ id: 4, name: 'D', breed: 'Lemon' }),
      fowl({ id: 5, name: 'E', breed: 'Lemon' }),
    ];
    const summaries = buildStrainSummaries(fowls);
    expect(summaries.map((summary) => summary.strain)).toEqual(['Hatch', 'Kelso', 'Lemon']);
    expect(summaries.map((summary) => summary.count)).toEqual([2, 2, 2]);
  });

  it('uses proper singular and plural labels in en, tl and hil', () => {
    expect(strainChickenCountLabel(1, (key, params) => translate(key, 'en', params))).toBe(
      '1 chicken',
    );
    expect(strainChickenCountLabel(7, (key, params) => translate(key, 'en', params))).toBe(
      '7 chickens',
    );
    expect(strainChickenCountLabel(1, (key, params) => translate(key, 'tl', params))).toBe(
      '1 manok',
    );
    expect(strainChickenCountLabel(7, (key, params) => translate(key, 'tl', params))).toBe(
      '7 manok',
    );
    expect(strainChickenCountLabel(1, (key, params) => translate(key, 'hil', params))).toBe(
      '1 ka manok',
    );
    expect(strainChickenCountLabel(7, (key, params) => translate(key, 'hil', params))).toBe(
      '7 ka manok',
    );
  });
});
