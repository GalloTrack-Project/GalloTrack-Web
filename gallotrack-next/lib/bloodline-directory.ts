import type { FowlRecord, MatchRecord } from './types';
import { canFight, isFemale, isMale } from './helpers';
import { classifyFlock } from './breeding-classification';
import { isKnownParent } from './family-tree';
import { buildChickenMatchStatsMap, computeWinRate } from './win-rate';
import { isActiveStatus, isArchivedStatus } from './registry-roles';
import { fowlMatchesStrain, strainsOf } from './dashboard-bloodlines';

export interface BloodlineDirectoryRow {
  strain: string;
  total: number;
  cocks: number;
  hens: number;
  /** Members registered from a real parent, i.e. home-bred rather than foundation. */
  offspring: number;
  purebred: number;
  crossbred: number;
  unverified: number;
  active: number;
  archived: number;
  wins: number;
  losses: number;
  draws: number;
  decided: number;
  winRate: number | null;
  hasMatches: boolean;
}

/**
 * One row per declared strain for the Bloodlines page.
 *
 * Presentation-only aggregation over existing fields: `breed` for strain
 * membership, `getBreedingClassification` for pure/crossed, `status` for
 * active/archived, and linked matches for the fight record (cocks only, draws
 * counted but never treated as wins). Nothing is stored or migrated.
 */
export function buildBloodlineDirectory(
  fowls: FowlRecord[],
  matchHistory: MatchRecord[] = [],
): BloodlineDirectoryRow[] {
  const strainNames: string[] = [];
  const seen = new Set<string>();
  fowls.forEach((fowl) => {
    strainsOf(fowl).forEach((strain) => {
      const key = strain.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      strainNames.push(strain);
    });
  });
  if (strainNames.length === 0) return [];

  const classifications = classifyFlock(fowls);
  const matchStats = buildChickenMatchStatsMap(matchHistory, fowls);

  return strainNames
    .map((strain) => {
      const members = fowls.filter((fowl) => fowlMatchesStrain(fowl, strain));

      let cocks = 0;
      let hens = 0;
      let offspring = 0;
      let purebred = 0;
      let crossbred = 0;
      let unverified = 0;
      let active = 0;
      let archived = 0;
      let wins = 0;
      let losses = 0;
      let draws = 0;

      members.forEach((fowl) => {
        if (isMale(fowl.gender)) cocks += 1;
        else if (isFemale(fowl.gender)) hens += 1;
        if (isKnownParent(fowl.sire) || isKnownParent(fowl.dam)) offspring += 1;

        const classification = classifications.get(String(fowl.id));
        if (classification?.type === 'Purebred') purebred += 1;
        else if (classification?.type === 'Crossbred') crossbred += 1;
        else unverified += 1;

        if (isActiveStatus(fowl)) active += 1;
        else if (isArchivedStatus(fowl)) archived += 1;

        if (!canFight(fowl)) return;
        const stats = matchStats.get(String(fowl.id));
        if (!stats) return;
        wins += stats.wins;
        losses += stats.losses;
        draws += stats.draws;
      });

      const decided = wins + losses;
      return {
        strain,
        total: members.length,
        cocks,
        hens,
        offspring,
        purebred,
        crossbred,
        unverified,
        active,
        archived,
        wins,
        losses,
        draws,
        decided,
        winRate: computeWinRate(wins, losses, draws).winRate,
        hasMatches: wins + losses + draws > 0,
      };
    })
    .sort((a, b) => b.total - a.total || a.strain.localeCompare(b.strain));
}
