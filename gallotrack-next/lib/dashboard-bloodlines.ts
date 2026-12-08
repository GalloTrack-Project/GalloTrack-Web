import type { FowlRecord } from './types';
import { isFemale, isMale } from './helpers';
import type { TranslationKey } from './i18n';

export interface StrainSummary {
  strain: string;
  count: number;
  males: number;
  females: number;
  representative: FowlRecord | null;
  hasPhoto: boolean;
}

export function fowlHasPhoto(fowl: FowlRecord): boolean {
  return Boolean(fowl.image_url || fowl.photo_path || fowl.photo_thumb_path);
}

/**
 * Stable strain summaries for the Dashboard tiles.
 *
 * Photo rule: within a strain, the first active chicken in ascending id order
 * that actually has a photo represents the strain. A photo-less chicken is
 * only used as the details link fallback.
 */
export function buildStrainSummaries(activeFowls: FowlRecord[], limit = 6): StrainSummary[] {
  const strainNames = new Set<string>();
  activeFowls.forEach((bird) => {
    (bird.breed || 'Unspecified')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean)
      .forEach((name) => strainNames.add(name));
  });

  const ordered = [...activeFowls].sort((a, b) => a.id - b.id);
  return [...strainNames]
    .map((strain) => {
      const members = activeFowls.filter((bird) =>
        (bird.breed || 'Unspecified')
          .split(',')
          .map((name) => name.trim().toLowerCase())
          .includes(strain.toLowerCase()),
      );
      const candidates = ordered.filter((bird) =>
        (bird.breed || 'Unspecified')
          .split(',')
          .map((name) => name.trim().toLowerCase())
          .includes(strain.toLowerCase()),
      );
      const representative = candidates.find(fowlHasPhoto) ?? candidates[0] ?? null;
      return {
        strain,
        count: members.length,
        males: members.filter((bird) => isMale(bird.gender)).length,
        females: members.filter((bird) => isFemale(bird.gender)).length,
        representative,
        hasPhoto: representative ? fowlHasPhoto(representative) : false,
      };
    })
    .sort((a, b) => b.count - a.count || a.strain.localeCompare(b.strain))
    .slice(0, limit);
}

export function strainChickenCountLabel(
  count: number,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): string {
  return count === 1
    ? t('heritage.strainChickenCountOne')
    : t('heritage.strainChickenCount', { count });
}
