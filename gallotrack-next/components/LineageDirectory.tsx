'use client';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { FowlRecord, MatchRecord, PairingStats } from '@/lib/types';
import {
  Dna,
  Users,
  Trophy,
  CheckCircle,
  AlertTriangle,
  GitBranch,
  Network,
  Swords,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  ChevronRight,
} from 'lucide-react';
import { CockIcon, HenIcon } from '@/components/icons/FowlSexIcons';
import FamilyPhoto from '@/components/lineage/FamilyPhoto';
import PedigreeTree from '@/components/PedigreeTree';
import LineageFlow from '@/components/lineage/LineageFlow';
import LineageStatusBadge from '@/components/lineage/LineageStatusBadge';
import PageBanner from '@/components/layout/PageBanner';
import { useT } from '@/lib/i18n';
import { parentRoleLabel } from '@/lib/parent-role-labels';
import {
  DEFAULT_LINEAGE_TREE_FILTERS,
  type LineageGenerationFilter,
  type LineagePairFilter,
  type LineageSexFilter,
  type LineageTreeFilters,
} from '@/lib/lineage-filters';
import ParentOffspringTree, {
  type ParentTreePair,
} from '@/components/lineage/ParentOffspringTree';
import ParentCombobox from '@/components/lineage/ParentCombobox';
import {
  type ParentPickerEntry,
  type ParentPickerSort,
} from '@/lib/lineage-parent-picker';
import { buildBreedingPairs, nameKey, isKnownParent, normalizeParentName } from '@/lib/family-tree';
import { familyCounts } from '@/lib/family-stats';
import { sexLabel, isMale, isFemale, canFight, fightersOf, parentBreedOf } from '@/lib/helpers';
import {
  fowlMatchesQuery,
  parentRecordOf,
  classifyCrisscross,
  crisscrossAlternation,
  type CrisscrossClassification,
} from '@/lib/lineage';
import { classifyPairingRelatedness } from '@/lib/relatedness-classification';
import CrisscrossBadge from '@/components/CrisscrossBadge';
import type { LineageDirection } from '@/lib/lineage-graph';
import {
  resolveBirdCodes,
  formatBirdCodeForDisplay,
  UNKNOWN_SIRE_CODE,
  UNKNOWN_DAM_CODE,
  offspringBase,
  sirePart,
  damPart,
  isValidBirdCode,
  normalizeBirdCode,
  isOffspringIdentifier,
  compareBirdCodesNatural,
} from '@/lib/bird-code';
import { rankFowls, bestFowl, bestYearFor, type RankingMetric } from '@/lib/ranking';
import { RANKING_METRIC_LABELS } from '@/lib/settings';
import { useUserSettings } from '@/lib/hooks/use-user-settings';
import { useUI } from '@/lib/contexts/ui-context';
import { useDebounce } from '@/lib/use-debounce';
import WinRatePill from '@/components/match/WinRatePill';
import {
  combineWinRates,
  buildChickenMatchStatsMap,
  getChickenMatchStats,
  type WinRateStats,
} from '@/lib/win-rate';

export type PairSortOption = 'males-first' | 'code' | 'age' | 'wins' | 'winrate';

const isMaleChild = (c: FowlRecord) => isMale(c.gender);

const mostOffspringEntry = (entries: [string, FowlRecord[]][]) =>
  entries.reduce<[string, FowlRecord[]] | null>((best, entry) => {
    if (!best) return entry;
    if (entry[1].length !== best[1].length) {
      return entry[1].length > best[1].length ? entry : best;
    }
    return entry[0].localeCompare(best[0]) < 0 ? entry : best;
  }, null);

/**
 * Sex chip shared by every offspring view: Cock/Hen wording with the app's
 * existing male (sky) / female (pink) colors. Never says Sire or Dam.
 */
function SexBadge({ chicken }: { chicken: Pick<FowlRecord, 'gender'> }) {
  const label = sexLabel(chicken);
  const tone =
    label === 'Cock'
      ? 'text-cock '
      : label === 'Hen'
      ? 'text-hen '
      : 'text-muted-foreground';
  return (
    <span className={`inline-flex items-center gap-1 font-bold ${tone}`}>
      {label === 'Cock' ? 'M' : label === 'Hen' ? 'F' : ''} {label}
    </span>
  );
}

function parseAgeMonths(ageStr?: string | null): number {
  if (!ageStr) return 0;
  let total = 0;
  const yrMatch = ageStr.match(/(\d+)\s*(?:yrs?|years?)/i);
  if (yrMatch) total += parseInt(yrMatch[1], 10) * 12;
  const moMatch = ageStr.match(/(\d+)\s*(?:mos?|months?)/i);
  if (moMatch) total += parseInt(moMatch[1], 10);
  if (total === 0) {
    const rawNum = parseInt(ageStr, 10);
    if (!isNaN(rawNum)) total = rawNum;
  }
  return total;
}

function getInitials(name: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatCompactAge(ageStr?: string | null, birthdate?: string | null): string {
  if (birthdate) {
    const birth = new Date(birthdate);
    if (!isNaN(birth.getTime())) {
      const now = new Date();
      let years = now.getFullYear() - birth.getFullYear();
      let months = now.getMonth() - birth.getMonth();
      if (months < 0) {
        years--;
        months += 12;
      }
      if (years > 0 && months > 0) return `${years}y ${months}m`;
      if (years > 0) return `${years}y`;
      if (months > 0) return `${months}m`;
      const days = Math.floor((now.getTime() - birth.getTime()) / (1000 * 60 * 60 * 24));
      if (days > 0) return `${days}d`;
    }
  }
  const totalMonths = parseAgeMonths(ageStr);
  if (totalMonths > 0) {
    const yrs = Math.floor(totalMonths / 12);
    const mos = totalMonths % 12;
    if (yrs > 0 && mos > 0) return `${yrs}y ${mos}m`;
    if (yrs > 0) return `${yrs}y`;
    return `${mos}m`;
  }
  return ageStr ? ageStr.trim() : '—';
}

function formatAge(birthdate?: string | null, ageStr?: string | null): string {
  return formatCompactAge(ageStr, birthdate);
}

function compareBirthCodes(aCode: string, bCode: string): number {
  return compareBirdCodesNatural(aCode, bCode);
}

function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="bg-card p-10 text-center rounded-lg border border-border shadow-xs space-y-2">
      <div className="w-12 h-12 bg-muted text-muted-foreground rounded-full flex items-center justify-center mx-auto">
        <Dna className="w-6 h-6" />
      </div>
      <h3 className="text-sm font-extrabold text-card-foreground">{title}</h3>
      <p className="text-sm text-muted-foreground font-medium max-w-sm mx-auto">{hint}</p>
    </div>
  );
}

function SearchEmptyState({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <div className="bg-card p-12 text-center rounded-lg border border-border shadow-xs space-y-3.5 max-w-md mx-auto my-6 animate-fadeIn">
      <div className="w-14 h-14 bg-win-bg0/10 text-primary  rounded-2xl flex items-center justify-center text-2xl mx-auto border border-primary/20">
        <Search className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h3 className="text-base font-extrabold text-card-foreground">
          No results found for &ldquo;{query}&rdquo;
        </h3>
        <p className="text-xs sm:text-sm text-muted-foreground font-medium max-w-sm mx-auto">
          No chickens, families, or lineage groups match your search in this tab. Try searching by name, ID, or wing band.
        </p>
      </div>
      <button
        type="button"
        onClick={onClear}
        className="bg-primary text-primary-foreground hover:bg-accent focus-visible:ring-brand-orange mt-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold shadow-xs transition-all focus-visible:ring-2 focus-visible:outline-none"
      >
        Clear search
      </button>
    </div>
  );
}

interface LineageDirectoryProps {
  fowls: FowlRecord[];
  matchHistory: MatchRecord[];
  pairingAnalytics: { all: Map<string, PairingStats>; ranked: PairingStats[] };
  search?: string;
  setSearch?: (v: string) => void;
  debouncedSearch?: string;
  setSelectedFowlForDetails: (f: FowlRecord) => void;
}

type LineageTab = 'tree' | 'families' | 'sire' | 'dam' | 'pedigree';
const LINEAGE_TAB_IDS: readonly LineageTab[] = ['tree', 'families', 'sire', 'dam', 'pedigree'];
const DEFAULT_LINEAGE_TAB: LineageTab = 'tree';
const isLineageTab = (value: string | null): value is LineageTab =>
  value !== null && (LINEAGE_TAB_IDS as readonly string[]).includes(value);
type SortOption = 'most' | 'name' | 'newest';
type FamilySortOption = 'winrate' | 'offspring' | 'fights' | 'name';
type FamilyPairFilter = 'all' | 'crisscross' | 'outcross' | 'others';
type LineageView = 'tree' | 'table';
const LINEAGE_VIEWS: readonly LineageView[] = ['tree', 'table'];
const isLineageView = (value: string | null): value is LineageView =>
  value !== null && (LINEAGE_VIEWS as readonly string[]).includes(value);
const LINEAGE_GENERATIONS: readonly LineageGenerationFilter[] = ['all', '1', '2', '3'];
const isLineageGeneration = (value: string | null): value is LineageGenerationFilter =>
  value !== null && (LINEAGE_GENERATIONS as readonly string[]).includes(value);
const LINEAGE_SEXES: readonly LineageSexFilter[] = ['all', 'male', 'female'];
const isLineageSex = (value: string | null): value is LineageSexFilter =>
  value !== null && (LINEAGE_SEXES as readonly string[]).includes(value);
const LINEAGE_PAIRS: readonly LineagePairFilter[] = ['all', 'crisscross', 'outcross', 'others'];
const isLineagePair = (value: string | null): value is LineagePairFilter =>
  value !== null && (LINEAGE_PAIRS as readonly string[]).includes(value);

const FAMILY_PAIR_FILTER_LABELS: Record<FamilyPairFilter, string> = {
  all: 'All',
  crisscross: 'Crisscross',
  outcross: 'Outcross',
  others: 'Others',
};

interface FamilyCardProps {
  g: FowlRecord[];
  index: number;
  getChildMatchStats: (name: string) => WinRateStats;
  birdCodes: Map<string, string>;
  setSelectedFowlForDetails: (f: FowlRecord) => void;
  onShowFights: (f: FowlRecord) => void;
  fowls: FowlRecord[];
  crisscross: CrisscrossClassification;
}

type FamilyViewMode = 'full-family' | 'full-siblings';
type ParentViewMode = 'tree' | 'table';
const PARENT_VIEW_SESSION_KEY = 'gallotrack:lineage-parent-view';

/**
 * ONE place for the pair-list rule. Full Family shows every breeding pair with
 * at least one offspring; Full Siblings keeps only pairs with 2+ offspring.
 */
function familyMatchesMode(g: FowlRecord[], mode: FamilyViewMode): boolean {
  return mode === 'full-siblings' ? g.length >= 2 : g.length >= 1;
}

function FamilyCard({
  g,
  index,
  getChildMatchStats,
  birdCodes,
  setSelectedFowlForDetails,
  onShowFights,
  fowls,
  crisscross,
}: FamilyCardProps) {
  const sire = (g[0].sire || '').trim();
  const dam = (g[0].dam || '').trim();
  const sireRecord = parentRecordOf(g[0], 'sire', fowls);
  const damRecord = parentRecordOf(g[0], 'dam', fowls);
  const sireBreed = parentBreedOf(sire, fowls);
  const damBreed = parentBreedOf(dam, fowls);

  const codeOf = (child: FowlRecord) =>
    child.bird_code ||
    child.chicken_code ||
    child.birth_code ||
    birdCodes.get(String(child.id)) ||
    '';

  const codeSort = (a: FowlRecord, b: FowlRecord) => {
    const codeA = codeOf(a);
    const codeB = codeOf(b);
    if (codeA && codeB) {
      const byCode = compareBirdCodesNatural(codeA, codeB);
      if (byCode !== 0) return byCode;
    }
    if (codeA && !codeB) return -1;
    if (!codeA && codeB) return 1;
    return a.name.localeCompare(b.name);
  };

  const cocks = useMemo(
    () =>
      fightersOf(g)
        .slice()
        .sort((a, b) => {
          const statsA = getChildMatchStats(a.name);
          const statsB = getChildMatchStats(b.name);
          const decidedA = statsA.decided > 0;
          const decidedB = statsB.decided > 0;
          if (decidedA !== decidedB) return decidedA ? -1 : 1;
          if (decidedA && decidedB) {
            const rateDiff = (statsB.winRate ?? -1) - (statsA.winRate ?? -1);
            if (rateDiff !== 0) return rateDiff;
          }
          return codeSort(a, b);
        }),
    [g, getChildMatchStats, birdCodes]
  );

  const hens = useMemo(
    () => g.filter((child) => !canFight(child)).slice().sort(codeSort),
    [g, birdCodes]
  );

  const familyTotal = combineWinRates(cocks.map((c) => getChildMatchStats(c.name)));
  const foughtCount = familyTotal.foughtCount;
  const totalRecord = `${familyTotal.wins}W-${familyTotal.losses}L${
    familyTotal.draws > 0 ? `-${familyTotal.draws}D` : ''
  }`;
  const totalRate =
    cocks.length === 0
      ? '\u2014'
      : familyTotal.winRate !== null
        ? `${familyTotal.winRate}%`
        : '\u2014%';

  const sampleBadge = (stats: WinRateStats) =>
    stats.isLowSample ? (
      <span className="inline-flex shrink-0 items-center rounded border border-low-sample/40 bg-low-sample-bg px-1.5 py-0.5 text-[9px] font-black tracking-wider text-low-sample uppercase   ">
        {stats.decided === 1 ? '1 MATCH' : 'LOW SAMPLE'}
      </span>
    ) : null;

  return (
    <article className="family-card-container bg-card border-border w-full max-w-full min-w-0 rounded-xl border shadow-sm">
      <div className="flex flex-col gap-2 border-b border-border/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-card-foreground text-sm font-black">Family {index + 1}</h4>
          <span className="rounded-full border border-primary/30 bg-win-bg px-2 py-0.5 text-[10px] font-black tracking-wider text-primary uppercase   ">
            Full Siblings
          </span>
          <CrisscrossBadge classification={crisscross} compact />
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-[11px]">
          <span className="family-parent-chip border-border bg-muted/40 inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border px-2.5 py-1">
            <span className="family-parent-chip-avatar inline-flex shrink-0">
              {sireRecord ? (
                <FamilyPhoto
                  fowl={sireRecord}
                  size={28}
                  onViewProfile={() => setSelectedFowlForDetails(sireRecord)}
                />
              ) : (
                <span
                  className="border-border bg-muted/70 text-muted-foreground flex h-7 w-7 items-center justify-center rounded-full border font-mono text-[9px] font-black"
                  title={sire || '?'}
                >
                  {getInitials(sire)}
                </span>
              )}
            </span>
            <span className="text-muted-foreground text-[9px] font-black tracking-widest uppercase">
              Cock
            </span>
            <span className="text-card-foreground min-w-0 break-words font-bold [overflow-wrap:anywhere]">{sire || '?'}</span>
            {sireBreed && (
              <span className="text-muted-foreground min-w-0 text-[10px] font-semibold break-words">{sireBreed}</span>
            )}
          </span>
          <span className="family-parent-chip border-border bg-muted/40 inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border px-2.5 py-1">
            <span className="family-parent-chip-avatar inline-flex shrink-0">
              {damRecord ? (
                <FamilyPhoto
                  fowl={damRecord}
                  size={28}
                  onViewProfile={() => setSelectedFowlForDetails(damRecord)}
                />
              ) : (
                <span
                  className="border-border bg-muted/70 text-muted-foreground flex h-7 w-7 items-center justify-center rounded-full border font-mono text-[9px] font-black"
                  title={dam || '?'}
                >
                  {getInitials(dam)}
                </span>
              )}
            </span>
            <span className="text-muted-foreground text-[9px] font-black tracking-widest uppercase">
              Hen
            </span>
            <span className="text-card-foreground min-w-0 break-words font-bold [overflow-wrap:anywhere]">{dam || '?'}</span>
            {damBreed && (
              <span className="text-muted-foreground min-w-0 text-[10px] font-semibold break-words">{damBreed}</span>
            )}
          </span>
        </div>
      </div>

      <div className="w-full min-w-0 max-w-full overflow-x-auto overscroll-x-contain">
        <table className="w-full min-w-[34rem] table-fixed sm:min-w-0 border-collapse text-left text-xs">
          <thead>
            <tr className="text-muted-foreground border-b border-border/60 text-[9px] font-black tracking-wider uppercase">
              <th className="w-12 px-0.5 py-2 md:w-32 md:px-3">
                <span className="sr-only md:not-sr-only">ID</span>
              </th>
              <th className="px-3 py-2">Name</th>
              <th className="w-12 px-1 py-2 text-right md:w-16">Record</th>
              <th className="w-12 px-1 py-2 text-right md:w-16">Win rate</th>
              <th className="hidden w-28 px-3 py-2 md:table-cell">Sample</th>
              <th className="w-12 px-1 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {cocks.map((cock) => {
              const stats = getChildMatchStats(cock.name);
              const code = formatBirdCodeForDisplay(codeOf(cock));
              const decided = stats.decided > 0;
              const rate = stats.winRate;
              const rateTone =
                rate === null
                  ? 'text-muted-foreground'
                  : rate >= 50
                    ? 'text-primary '
                    : 'text-loss ';
              const tint = decided
                ? rate !== null && rate >= 50
                  ? 'bg-win-bg/70 '
                  : 'bg-loss-bg/70 '
                : '';
              const record =
                stats.total === 0
                  ? '\u2014'
                  : `${stats.wins}W-${stats.losses}L${
                      stats.draws > 0 ? `-${stats.draws}D` : ''
                    }`;
              const rateLabelI = stats.total === 0 ? '\u2014' : rate !== null ? `${rate}%` : '\u2014%';

              return (
                <tr
                  key={cock.id}
                  onClick={() => setSelectedFowlForDetails(cock)}
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedFowlForDetails(cock);
                    }
                  }}
                  className={`group cursor-pointer border-b border-border/50 transition-colors last:border-b-0 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange/50 ${tint}`}
                >
                  <td className="text-muted-foreground px-0.5 py-2 font-mono font-bold md:px-3">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <FamilyPhoto
                        fowl={cock}
                        size={44}
                        shape="square"
                        onViewProfile={() => setSelectedFowlForDetails(cock)}
                      />
                      <span className="border-border bg-muted/70 text-foreground hidden rounded border px-1.5 py-0.5 text-[10px] font-black md:inline-flex">
                        {code || '?'}
                      </span>
                    </div>
                  </td>
                  <td className="min-w-0 px-3 py-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="border-border bg-muted/70 text-muted-foreground rounded border px-1 py-0.5 font-mono text-[9px] font-black md:hidden">
                        {code || '?'}
                      </span>
                      <span className="family-cock-name text-card-foreground min-w-0 font-bold break-words whitespace-normal [overflow-wrap:anywhere]">{cock.name}
                      </span>
                      {stats.total === 0 && (
                        <span className="text-muted-foreground text-[10px] font-semibold break-words">
                          No fights
                        </span>
                      )}
                    </div>
                    <div className="mt-1 md:hidden">{sampleBadge(stats)}</div>
                  </td>
                  <td className="text-card-foreground px-1 py-2 text-right font-mono font-black break-words whitespace-normal">
                    {record}
                  </td>
                  <td className={`px-1 py-2 text-right font-black break-words whitespace-normal ${rateTone}`}>
                    {rateLabelI}
                  </td>
                  <td className="hidden px-3 py-2 md:table-cell">{sampleBadge(stats)}</td>
                  <td className="px-1 py-2 text-right" onClick={(event) => event.stopPropagation()}>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onShowFights(cock);
                      }}
                      aria-label={`View all fights for ${cock.name}`}
                      title="View all fights"
                      className="border-border text-muted-foreground hover:border-brand-orange/60 hover:text-primary inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded border transition-colors focus-visible:ring-2 focus-visible:ring-brand-orange/50 focus-visible:outline-none md:h-8 md:w-8 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
                    >
                      <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-border/70 bg-muted/20">
              <td colSpan={6} className="px-3 py-2.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-[9px] font-black tracking-widest text-muted-foreground uppercase">
                      Total {'\u00b7'} Cocks only
                    </span>
                    <span className="text-muted-foreground text-[11px] font-semibold">
                      {cocks.length === 0
                        ? 'No cocks yet'
                        : `${foughtCount} of ${cocks.length} cocks fought`}
                    </span>
                  </div>
                  {cocks.length > 0 && (
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-card-foreground min-w-0 text-xs font-black break-words">
                        {totalRecord}
                      </span>
                      <span
                        className={`min-w-0 text-sm font-black break-words ${
                          familyTotal.winRate === null
                            ? 'text-muted-foreground'
                            : familyTotal.winRate >= 50
                              ? 'text-primary '
                              : 'text-loss '
                        }`}
                      >
                        {totalRate}
                      </span>
                      {sampleBadge(familyTotal)}
                    </div>
                  )}
                </div>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {hens.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-border/60 px-4 py-3">
          <span className="text-muted-foreground text-[9px] font-black tracking-widest uppercase">
            Hens {'\u00b7'} No matches
          </span>
          <div className="flex flex-wrap gap-1.5">
            {hens.map((hen) => (
              <span
                key={hen.id}
                className="border-border bg-muted/40 text-muted-foreground inline-flex min-w-0 max-w-full flex-wrap items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-semibold"
              >
                <FamilyPhoto
                  fowl={hen}
                  size={32}
                  onViewProfile={() => setSelectedFowlForDetails(hen)}
                />
                <span className="font-mono text-[9px] font-black text-foreground/80">
                  {formatBirdCodeForDisplay(codeOf(hen)) || '?'}
                </span>
                <span className="family-hen-name text-foreground/80 min-w-0 break-words [overflow-wrap:anywhere]">{hen.name}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

export default function LineageDirectory({
  fowls,
  matchHistory,
  pairingAnalytics,
  search: propSearch,
  setSearch: propSetSearch,
  debouncedSearch: propDebouncedSearch,
  setSelectedFowlForDetails,
}: LineageDirectoryProps) {
  const [internalSearch, setInternalSearch] = useState('');
  const search = propSearch !== undefined ? propSearch : internalSearch;
  const setSearch = propSetSearch !== undefined ? propSetSearch : setInternalSearch;
  const internalDebouncedSearch = useDebounce(search || '', 250);
  const debouncedSearch = (propDebouncedSearch !== undefined ? propDebouncedSearch : internalDebouncedSearch) || '';

  const t = useT();
  const [activeTab, setActiveTab] = useState<LineageTab>(DEFAULT_LINEAGE_TAB);
  const [sortBy, setSortBy] = useState<SortOption>('most');
  const [lineageView, setLineageView] = useState<LineageView>('tree');
  const [lineageFilters, setLineageFilters] = useState<LineageTreeFilters>(
    DEFAULT_LINEAGE_TREE_FILTERS,
  );

  const router = useRouter();
  const ui = useUI();
  const settings = useUserSettings();
  const openFights = (f: FowlRecord) => ui.setFightHistoryFowl(f);

  const [treeSexFilter, setTreeSexFilter] = useState<'all' | 'males' | 'females'>('all');
  const [expandedPairs, setExpandedPairs] = useState<Map<string, boolean>>(new Map());
  const [parentViewMode, setParentViewMode] = useState<ParentViewMode>('tree');
  const [parentPickerSort, setParentPickerSort] = useState<ParentPickerSort>('most');

  const [treeRootName, setTreeRootName] = useState<string | null>(null);
  const [treeDirection, setTreeDirection] = useState<LineageDirection>('down');
  const [collapsedFlowNodes, setCollapsedFlowNodes] = useState<Set<string>>(new Set());
  const [pairSortBy, setPairSortBy] = useState<PairSortOption>('males-first');
  const [activeMenuChildId, setActiveMenuChildId] = useState<number | null>(null);

  // Full Siblings & Families tab: family-level sort and collapsed-by-default cards.
  const [familySortBy, setFamilySortBy] = useState<FamilySortOption>('winrate');
  const [familyPairFilter, setFamilyPairFilter] = useState<FamilyPairFilter>('all');
  const [familyViewMode, setFamilyViewMode] = useState<FamilyViewMode>('full-family');

  // Master-Detail selection state
  const [selectedSireName, setSelectedSireName] = useState<string | null>(null);
  const [selectedDamName, setSelectedDamName] = useState<string | null>(null);
  const [selectedPedigreeId, setSelectedPedigreeId] = useState<number | null>(null);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(PARENT_VIEW_SESSION_KEY);
      if (stored === 'tree' || stored === 'table') setParentViewMode(stored);
    } catch {
      /* session storage may be unavailable */
    }
  }, []);

  const changeParentView = (mode: ParentViewMode) => {
    setParentViewMode(mode);
    try {
      sessionStorage.setItem(PARENT_VIEW_SESSION_KEY, mode);
    } catch {
      /* session storage may be unavailable */
    }
  };

  const writeUrlState = (
    updates: Record<string, string | null>,
    mode: 'push' | 'replace' = 'push',
  ) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    Object.entries(updates).forEach(([key, value]) => {
      if (value === null || value === '') url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    });
    const next = `${url.pathname}${url.search}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next === current) return;
    window.history[mode === 'push' ? 'pushState' : 'replaceState']({}, '', next);
  };

  const changeTab = (tab: LineageTab) => {
    setActiveTab(tab);
    if (tab === 'tree') {
      setSearch('');
      setIsSearchDropdownOpen(false);
    }
    writeUrlState({
      tab,
      sire: null,
      dam: null,
      chicken: null,
      child: null,
    });
  };

  const changeLineageView = (view: LineageView) => {
    setLineageView(view);
    writeUrlState({ view });
  };

  const changeLineageFilters = (next: LineageTreeFilters) => {
    setLineageFilters(next);
    setFamilyPairFilter(next.pair);
    writeUrlState({
      gen: next.generation === 'all' ? null : next.generation,
      color: next.feather === 'all' ? null : next.feather,
      pair: next.pair === 'all' ? null : next.pair,
      sex: next.sex === 'all' ? null : next.sex,
    });
  };

  // Highlighted chicken ID (for smooth scroll & flash)
  const [highlightedFowlId, setHighlightedFowlId] = useState<number | null>(null);

  // Global search dropdown state
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);

  useEffect(() => {
    if (activeMenuChildId === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveMenuChildId(null);
    };
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && !target.closest(`[data-actions-menu="${activeMenuChildId}"]`)) {
        setActiveMenuChildId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleClickOutside);
    };
  }, [activeMenuChildId]);

  const handleAddMatch = (child: FowlRecord) => {
    setActiveMenuChildId(null);
    router.push(`/match-logs/new?fowlId=${child.id}&returnTo=/lineage`);
  };

  const birdCodes = useMemo(() => resolveBirdCodes(fowls), [fowls]);
  const breedingPairs = useMemo(() => buildBreedingPairs(fowls), [fowls]);

  const togglePair = (key: string, currentOpen: boolean) => {
    setExpandedPairs((prev) => {
      const next = new Map(prev);
      next.set(key, !currentOpen);
      return next;
    });
  };

  const getParentCode = (parentName: string, role: 'sire' | 'dam', sampleChild?: FowlRecord): string => {
    const norm = (parentName || '').trim().toLowerCase();
    if (!isKnownParent(norm)) {
      return role === 'sire' ? UNKNOWN_SIRE_CODE : UNKNOWN_DAM_CODE;
    }
    const fowl = fowls.find((f) => (f.name || '').trim().toLowerCase() === norm);
    if (fowl) {
      const raw = fowl.chicken_code || fowl.bird_code || birdCodes.get(String(fowl.id));
      if (raw) return formatBirdCodeForDisplay(raw);
    }
    if (sampleChild) {
      const childCode = sampleChild.chicken_code || sampleChild.bird_code || birdCodes.get(String(sampleChild.id));
      if (childCode) {
        return role === 'sire' ? sirePart(childCode) : damPart(childCode);
      }
    }
    return '';
  };

  const getPairCode = (sireCode: string, damCode: string, sampleChild?: FowlRecord): string => {
    if (sampleChild) {
      const raw = sampleChild.chicken_code || sampleChild.bird_code || birdCodes.get(String(sampleChild.id));
      if (raw) {
        const match = raw.match(/^(\d+[A-Za-z]+)/);
        if (match) return match[1];
      }
    }
    const base = offspringBase(sireCode, damCode);
    if (base) return base;
    return `${sireCode || UNKNOWN_SIRE_CODE}${damCode || UNKNOWN_DAM_CODE}`;
  };

  const linked = useMemo(() => {
    return fowls.filter((f) => isKnownParent(f.sire) && isKnownParent(f.dam));
  }, [fowls]);

  /** Bird ids that are a resolved parent — used by the shared "Collapse all" action. */
  const lineageParentIds = useMemo(() => {
    const ids = new Set<string>();
    fowls.forEach((child) => {
      const sire = parentRecordOf(child, 'sire', fowls);
      const dam = parentRecordOf(child, 'dam', fowls);
      if (sire) ids.add(String(sire.id));
      if (dam) ids.add(String(dam.id));
    });
    return ids;
  }, [fowls]);

  const matchStatsLookup = useMemo(() => buildChickenMatchStatsMap(matchHistory, fowls), [matchHistory, fowls]);

  const getChildMatchStats = (fowl: FowlRecord | string) => {
    return getChickenMatchStats(matchStatsLookup, fowl);
  };

  const cachedStats = (fowl: FowlRecord | string) => {
    return getChildMatchStats(fowl);
  };

  const groupStats = (children: FowlRecord[]) => {
    return combineWinRates(fightersOf(children).map((c) => getChildMatchStats(c)));
  };

  const rankingStatsOf = (fowl: FowlRecord | string) => {
    const s = cachedStats(fowl);
    return { ...s, winRate: s.winRate ?? 0 };
  };
  const rankOffspring = (children: FowlRecord[]) =>
    rankFowls(children, rankingStatsOf, settings.ranking_metric, settings.ranking_min_matches);
  const bestOf = (children: FowlRecord[]) =>
    bestFowl(children, rankingStatsOf, settings.ranking_metric, settings.ranking_min_matches);
  const metricLabel = RANKING_METRIC_LABELS[settings.ranking_metric] || settings.ranking_metric;
  const bestTitleFor = (f: FowlRecord | null) =>
    f ? `Best by ${metricLabel}${bestYearFor(f.name, matchHistory) ? ` · best year ${bestYearFor(f.name, matchHistory)}` : ''}` : undefined;

  // Sires grouping
  const sireMap = useMemo(() => {
    const map = new Map<string, FowlRecord[]>();
    fowls.forEach((f) => {
      const sire = (f.sire || '').trim();
      if (!isKnownParent(sire)) return;
      // A sire must be a cock (male); legacy rows with a female/unknown parent
      // are excluded from the Sire Offspring Tree rather than displayed as sires.
      if (!canFight(parentRecordOf(f, 'sire', fowls))) return;
      const arr = map.get(sire) || [];
      arr.push(f);
      map.set(sire, arr);
    });
    return map;
  }, [fowls]);

  const sireEntries = useMemo(() => {
    return Array.from(sireMap.entries()).filter(([, c]) => c.length >= 1);
  }, [sireMap]);

  // Dams grouping
  const damMap = useMemo(() => {
    const map = new Map<string, FowlRecord[]>();
    fowls.forEach((f) => {
      const dam = (f.dam || '').trim();
      if (!isKnownParent(dam)) return;
      // A dam must be a hen (female); exclude mismatched legacy parents.
      const damParent = parentRecordOf(f, 'dam', fowls);
      if (!damParent || !isFemale(damParent.gender)) return;
      const arr = map.get(dam) || [];
      arr.push(f);
      map.set(dam, arr);
    });
    return map;
  }, [fowls]);

  const damEntries = useMemo(() => {
    return Array.from(damMap.entries()).filter(([, c]) => c.length >= 1);
  }, [damMap]);

  // URL sync & popstate listener for ?sire=... and ?dam=...
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      setActiveTab(isLineageTab(tabParam) ? tabParam : DEFAULT_LINEAGE_TAB);

      const viewParam = params.get('view');
      setLineageView(isLineageView(viewParam) ? viewParam : 'tree');

      const pairParam = params.get('pair');
      const nextPair: LineagePairFilter = isLineagePair(pairParam) ? pairParam : 'all';
      setFamilyPairFilter(nextPair);
      if (nextPair !== 'all' && !tabParam) setActiveTab('families');

      const sexParam = params.get('sex');
      const genParam = params.get('gen');
      setLineageFilters({
        sex: isLineageSex(sexParam) ? sexParam : 'all',
        generation: isLineageGeneration(genParam) ? genParam : 'all',
        feather: params.get('color') || 'all',
        pair: nextPair,
      });
      const sireParam = params.get('sire');
      if (sireParam && sireEntries.length > 0) {
        const norm = sireParam.trim().toLowerCase();
        const found = sireEntries.find(([name, kids]) => {
          if (name.toLowerCase() === norm) return true;
          const code = getParentCode(name, 'sire', kids[0]);
          return code.toLowerCase() === norm;
        });
        if (found) {
          setSelectedSireName(found[0]);
          setActiveTab('sire');
        }
      }
      const damParam = params.get('dam');
      if (damParam && damEntries.length > 0) {
        const norm = damParam.trim().toLowerCase();
        const found = damEntries.find(([name, kids]) => {
          if (name.toLowerCase() === norm) return true;
          const code = getParentCode(name, 'dam', kids[0]);
          return code.toLowerCase() === norm;
        });
        if (found) {
          setSelectedDamName(found[0]);
          setActiveTab('dam');
        }
      }
      const childParam = params.get('child');
      if (childParam) {
        const cid = parseInt(childParam, 10);
        if (!isNaN(cid)) {
          setHighlightedFowlId(cid);
          setTimeout(() => {
            const el = document.getElementById(`fowl-row-${cid}`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 400);
          setTimeout(() => setHighlightedFowlId(null), 3000);
        }
      }
      const chickenParam = params.get('chicken');
      if (chickenParam) {
        const norm = chickenParam.trim().toLowerCase();
        const match = fowls.find((f) => {
          const code = f.bird_code || f.chicken_code || birdCodes.get(String(f.id));
          if (code && code.toLowerCase() === norm) return true;
          if (f.bird_code && f.bird_code.toLowerCase() === norm) return true;
          if (f.chicken_code && f.chicken_code.toLowerCase() === norm) return true;
          if (f.birth_code && f.birth_code.toLowerCase() === norm) return true;
          if (f.wing_band && f.wing_band.toLowerCase() === norm) return true;
          if (String(f.id) === norm) return true;
          return false;
        });
        if (match) {
          setSelectedPedigreeId(match.id);
          if (!tabParam) {
            setActiveTab('pedigree');
          }
        }
      }
    };

    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, [sireEntries, damEntries, fowls, birdCodes]);

  // Default selection for sire: session memory first, then the sire with most offspring.
  useEffect(() => {
    if (sireEntries.length > 0) {
      if (!selectedSireName || !sireEntries.some(([name]) => name === selectedSireName)) {
        const saved =
          typeof window !== 'undefined' ? sessionStorage.getItem('gt_last_selected_sire') : null;
        const found = saved && sireEntries.find(([name]) => name === saved);
        const fallback = mostOffspringEntry(sireEntries);
        setSelectedSireName(found ? found[0] : fallback ? fallback[0] : null);
      }
    }
  }, [sireEntries, selectedSireName]);

  // Default selection for dam: URL wins, then session memory, then most offspring.
  useEffect(() => {
    if (damEntries.length > 0) {
      if (!selectedDamName || !damEntries.some(([name]) => name === selectedDamName)) {
        const urlParam =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('dam')?.trim().toLowerCase()
            : null;
        const fromUrl = urlParam
          ? damEntries.find(([name, kids]) => {
              return (
                name.toLowerCase() === urlParam ||
                getParentCode(name, 'dam', kids[0]).toLowerCase() === urlParam
              );
            })
          : undefined;
        if (fromUrl) {
          setSelectedDamName(fromUrl[0]);
          return;
        }
        const saved =
          typeof window !== 'undefined' ? sessionStorage.getItem('gt_last_selected_dam') : null;
        const found = saved && damEntries.find(([name]) => name === saved);
        const fallback = mostOffspringEntry(damEntries);
        setSelectedDamName(found ? found[0] : fallback ? fallback[0] : null);
      }
    }
  }, [damEntries, selectedDamName]);

  const handleFamilyPairFilterChange = (value: FamilyPairFilter) => {
    setFamilyPairFilter(value);
    setLineageFilters((current) => ({ ...current, pair: value }));
    writeUrlState({ pair: value === 'all' ? null : value });
  };

  const handleSelectParent = (name: string, kind: 'sire' | 'dam', code: string) => {
    if (kind === 'sire') {
      setSelectedSireName(name);
    } else {
      setSelectedDamName(name);
    }
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem(`gt_last_selected_${kind}`, name);
        const url = new URL(window.location.href);
        url.searchParams.set('tab', kind);
        url.searchParams.set(kind, code || name);
        window.history.pushState({}, '', url.toString());
      } catch (err) {
        // ignore
      }
    }
  };

  /** Jump from the pedigree canvas into the existing parent-role tabs. */
  const openParentOffspringTree = (fowl: FowlRecord, kind: 'sire' | 'dam') => {
    const sampleChild = fowls.find(
      (child) => parentRecordOf(child, kind, fowls)?.id === fowl.id
    );
    handleSelectParent(fowl.name, kind, getParentCode(fowl.name, kind, sampleChild));
    setActiveTab(kind);
  };

  const openAncestorsTab = (fowl: FowlRecord) => {
    setSelectedPedigreeId(fowl.id);
    changeTab('pedigree');
  };

  const handleSelectSearchedChicken = (child: FowlRecord) => {
    setSearch('');
    setIsSearchDropdownOpen(false);
    const hasSire = Boolean(child.sire && isKnownParent(child.sire));
    const hasDam = Boolean(child.dam && isKnownParent(child.dam));

    if (hasSire) {
      changeTab('sire');
      setSelectedSireName(child.sire);
        const mate = isKnownParent(child.dam) ? normalizeParentName(child.dam) : 'Unknown Hen';
      setExpandedPairs((prev) => new Map(prev).set(`sire|||${child.sire}|||${mate}`, true));
    } else if (hasDam) {
      changeTab('dam');
      setSelectedDamName(child.dam);
        const mate = isKnownParent(child.sire) ? normalizeParentName(child.sire) : 'Unknown Cock';
      setExpandedPairs((prev) => new Map(prev).set(`dam|||${child.dam}|||${mate}`, true));
    }

    setHighlightedFowlId(child.id);
    setTimeout(() => {
      const el = document.getElementById(`fowl-row-${child.id}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 350);
    setTimeout(() => setHighlightedFowlId(null), 3000);
  };

  // Full-sibling families grouping (>= 2 siblings)
  const familyMap = useMemo(() => {
    const map = new Map<string, FowlRecord[]>();
    linked.forEach((f) => {
      const key = `${nameKey(f.sire)}|||${nameKey(f.dam)}`;
      const arr = map.get(key) || [];
      arr.push(f);
      map.set(key, arr);
    });
    return map;
  }, [linked]);

  const allFamilies = useMemo(() => Array.from(familyMap.values()), [familyMap]);
  const fullFamilies = useMemo(
    () => allFamilies.filter((g) => familyMatchesMode(g, familyViewMode)),
    [allFamilies, familyViewMode]
  );

  const familyClassifications = useMemo(() => {
    const map = new Map<
      string,
      {
        crisscross: CrisscrossClassification;
        relatedness: ReturnType<typeof classifyPairingRelatedness>;
      }
    >();
    fullFamilies.forEach((g) => {
      const key = `${nameKey(g[0].sire)}|||${nameKey(g[0].dam)}`;
      const sire = parentRecordOf(g[0], 'sire', fowls);
      const dam = parentRecordOf(g[0], 'dam', fowls);
      map.set(key, {
        crisscross: classifyCrisscross(sire, dam, fowls),
        relatedness: classifyPairingRelatedness(sire, dam, fowls),
      });
    });
    return map;
  }, [fullFamilies, fowls]);

  // Search query
  const q = debouncedSearch.trim().toLowerCase();

  // Family-level totals, keyed like the tree pairs (sire|||dam).
  const familyStatsLookup = useMemo(() => {
    const map = new Map<string, WinRateStats & { foughtCount: number }>();
    const statsOf = (fowl: FowlRecord | string) =>
      getChickenMatchStats(matchStatsLookup, fowl);
    fullFamilies.forEach((g) => {
      const key = `${nameKey(g[0].sire)}|||${nameKey(g[0].dam)}`;
      // Only fighting birds (males) count toward the family record.
      map.set(key, combineWinRates(fightersOf(g).map((c) => statsOf(c))));
    });
    return map;
  }, [fullFamilies, matchStatsLookup]);

  const familyTypeSummary = useMemo(() => {
    const buckets: Record<'crisscross' | 'outcross' | 'others', FowlRecord[][]> = {
      crisscross: [],
      outcross: [],
      others: [],
    };

    fullFamilies.forEach((g) => {
      const key = `${nameKey(g[0].sire)}|||${nameKey(g[0].dam)}`;
      const info = familyClassifications.get(key);
      const type = info?.crisscross.isCrisscross
        ? 'crisscross'
        : info?.relatedness.type === 'outcross'
        ? 'outcross'
        : 'others';
      buckets[type].push(g);
    });

    const summarize = (families: FowlRecord[][]) => {
      const cocks = families.flatMap((g) => fightersOf(g));
      const stats = combineWinRates(
        cocks.map(
          (c) =>
            getChickenMatchStats(matchStatsLookup, c)
        )
      );
      return {
        pairs: families.length,
        cocks: cocks.length,
        fought: stats.foughtCount,
        stats,
      };
    };

    return {
      crisscross: summarize(buckets.crisscross),
      outcross: summarize(buckets.outcross),
      others: summarize(buckets.others),
    };
  }, [fullFamilies, familyClassifications, matchStatsLookup]);

  // Filtered & sorted collections
  const filteredFullFamilies = useMemo(() => {
    const keyOf = (g: FowlRecord[]) => `${nameKey(g[0].sire)}|||${nameKey(g[0].dam)}`;
    let list = fullFamilies;

    if (q) {
      list = list.filter((g) => {
        const sire = (g[0].sire || '').toLowerCase();
        const dam = (g[0].dam || '').toLowerCase();
        if (sire.includes(q) || dam.includes(q)) return true;
        return g.some((f) => {
          const code = f.bird_code || birdCodes.get(String(f.id)) || '';
          return (
            f.name.toLowerCase().includes(q) ||
            code.toLowerCase().includes(q) ||
            (f.wing_band && f.wing_band.toLowerCase().includes(q))
          );
        });
      });
    }

    if (familyPairFilter !== 'all') {
      list = list.filter((g) => {
        const info = familyClassifications.get(keyOf(g));
        if (!info) return familyPairFilter === 'others';
        if (familyPairFilter === 'crisscross') return info.crisscross.isCrisscross;
        if (familyPairFilter === 'outcross') {
          return !info.crisscross.isCrisscross && info.relatedness.type === 'outcross';
        }
        return !info.crisscross.isCrisscross && info.relatedness.type !== 'outcross';
      });
    }

    const labelOf = (g: FowlRecord[]) =>
      `${(g[0].sire || '').trim()} × ${(g[0].dam || '').trim()}`;
    const statsOf = (g: FowlRecord[]) => familyStatsLookup.get(keyOf(g));

    return [...list].sort((a, b) => {
      if (familySortBy === 'name') {
        return labelOf(a).localeCompare(labelOf(b));
      }
      if (familySortBy === 'offspring') {
        return b.length - a.length || labelOf(a).localeCompare(labelOf(b));
      }
      if (familySortBy === 'fights') {
        const fightsA = statsOf(a)?.total ?? 0;
        const fightsB = statsOf(b)?.total ?? 0;
        return fightsB - fightsA || labelOf(a).localeCompare(labelOf(b));
      }
      // Win rate: families without a decided fight always sort last.
      const sa = statsOf(a);
      const sb = statsOf(b);
      const rateA = sa && sa.decided > 0 ? sa.winRate ?? -1 : null;
      const rateB = sb && sb.decided > 0 ? sb.winRate ?? -1 : null;
      if (rateA === null && rateB !== null) return 1;
      if (rateB === null && rateA !== null) return -1;
      if (rateA !== null && rateB !== null && rateB !== rateA) return rateB - rateA;
      const decidedDiff = (sb?.decided ?? 0) - (sa?.decided ?? 0);
      if (decidedDiff !== 0) return decidedDiff;
      const winsDiff = (sb?.wins ?? 0) - (sa?.wins ?? 0);
      if (winsDiff !== 0) return winsDiff;
      return labelOf(a).localeCompare(labelOf(b));
    });
  }, [
    fullFamilies,
    q,
    familySortBy,
    familyPairFilter,
    familyClassifications,
    birdCodes,
    familyStatsLookup,
  ]);

  const filteredSireEntries = useMemo(() => {
    let list = sireEntries;
    if (q) {
      list = list.filter(([sire, children]) => {
        if (sire.toLowerCase().includes(q)) return true;
        return children.some((c) => {
          const code = c.bird_code || birdCodes.get(String(c.id)) || '';
          return (
            c.name.toLowerCase().includes(q) ||
            code.toLowerCase().includes(q) ||
            (c.wing_band && c.wing_band.toLowerCase().includes(q))
          );
        });
      });
    }
    if (sortBy === 'name') {
      return [...list].sort((a, b) => a[0].localeCompare(b[0]));
    }
    if (sortBy === 'newest') {
      return [...list].sort((a, b) => {
        const maxA = Math.max(...a[1].map((m) => m.id));
        const maxB = Math.max(...b[1].map((m) => m.id));
        return maxB - maxA;
      });
    }
    return [...list].sort((a, b) => b[1].length - a[1].length);
  }, [sireEntries, q, sortBy, birdCodes]);

  const filteredDamEntries = useMemo(() => {
    let list = damEntries;
    if (q) {
      list = list.filter(([dam, children]) => {
        if (dam.toLowerCase().includes(q)) return true;
        return children.some((c) => {
          const code = c.bird_code || birdCodes.get(String(c.id)) || '';
          return (
            c.name.toLowerCase().includes(q) ||
            code.toLowerCase().includes(q) ||
            (c.wing_band && c.wing_band.toLowerCase().includes(q))
          );
        });
      });
    }
    if (sortBy === 'name') {
      return [...list].sort((a, b) => a[0].localeCompare(b[0]));
    }
    if (sortBy === 'newest') {
      return [...list].sort((a, b) => {
        const maxA = Math.max(...a[1].map((m) => m.id));
        const maxB = Math.max(...b[1].map((m) => m.id));
        return maxB - maxA;
      });
    }
    return [...list].sort((a, b) => b[1].length - a[1].length);
  }, [damEntries, q, sortBy, birdCodes]);

  const visibleSireEntries = filteredSireEntries;
  const visibleDamEntries = filteredDamEntries;

  const filteredBreedingPairs = useMemo(() => {
    let list = breedingPairs;
    if (q) {
      list = list.filter((pair) => {
        if (pair.sire.toLowerCase().includes(q) || pair.dam.toLowerCase().includes(q)) return true;
        return pair.members.some((m) => {
          const code = m.bird_code || birdCodes.get(String(m.id)) || '';
          return (
            m.name.toLowerCase().includes(q) ||
            code.toLowerCase().includes(q) ||
            (m.wing_band && m.wing_band.toLowerCase().includes(q))
          );
        });
      });
    }
    if (sortBy === 'name') {
      return [...list].sort((a, b) => `${a.sire} ${a.dam}`.localeCompare(`${b.sire} ${b.dam}`));
    }
    if (sortBy === 'newest') {
      return [...list].sort((a, b) => {
        const maxA = Math.max(...a.members.map((m) => m.id));
        const maxB = Math.max(...b.members.map((m) => m.id));
        return maxB - maxA;
      });
    }
    return [...list].sort((a, b) => b.members.length - a.members.length);
  }, [breedingPairs, q, sortBy, birdCodes]);

  const filteredPedigreeFowls = useMemo(() => {
    if (!q) return fowls;
    return fowls.filter((f) => fowlMatchesQuery(f, q, birdCodes.get(String(f.id))));
  }, [fowls, q, birdCodes]);

  const matchingChickens = useMemo(() => {
    const qStr = search.trim().toLowerCase();
    if (!qStr) return [];
    return fowls
      .filter((f) => {
        const code = f.bird_code || birdCodes.get(String(f.id)) || '';
        return (
          f.name.toLowerCase().includes(qStr) ||
          code.toLowerCase().includes(qStr) ||
          (f.wing_band && f.wing_band.toLowerCase().includes(qStr)) ||
          (f.breed && f.breed.toLowerCase().includes(qStr)) ||
          String(f.id) === qStr
        );
      })
      .slice(0, 8);
  }, [fowls, search, birdCodes]);

  // Tab tools handlers
  const handleExpandAll = () => {
    if (activeTab === 'sire') {
      const activeSire =
        filteredSireEntries.find(([name]) => name === selectedSireName) ?? filteredSireEntries[0];
      if (activeSire) {
        const [sire, children] = activeSire;
        setExpandedPairs((prev) => {
          const next = new Map(prev);
          children.forEach((c) => {
            const mate = isKnownParent(c.dam) ? normalizeParentName(c.dam) : 'Unknown Hen';
            next.set(`sire|||${sire}|||${mate}`, true);
          });
          return next;
        });
      }
    } else if (activeTab === 'dam') {
      const activeDam =
        filteredDamEntries.find(([name]) => name === selectedDamName) ?? filteredDamEntries[0];
      if (activeDam) {
        const [dam, children] = activeDam;
        setExpandedPairs((prev) => {
          const next = new Map(prev);
          children.forEach((c) => {
            const mate = isKnownParent(c.sire) ? normalizeParentName(c.sire) : 'Unknown Cock';
            next.set(`dam|||${dam}|||${mate}`, true);
          });
          return next;
        });
      }
    } else if (activeTab === 'tree') {
      setCollapsedFlowNodes(new Set());
    }
  };

  const handleCollapseAll = () => {
    if (activeTab === 'sire') {
      const activeSire =
        filteredSireEntries.find(([name]) => name === selectedSireName) ?? filteredSireEntries[0];
      if (activeSire) {
        const [sire, children] = activeSire;
        setExpandedPairs((prev) => {
          const next = new Map(prev);
          children.forEach((c) => {
            const mate = isKnownParent(c.dam) ? normalizeParentName(c.dam) : 'Unknown Hen';
            next.set(`sire|||${sire}|||${mate}`, false);
          });
          return next;
        });
      }
    } else if (activeTab === 'dam') {
      const activeDam =
        filteredDamEntries.find(([name]) => name === selectedDamName) ?? filteredDamEntries[0];
      if (activeDam) {
        const [dam, children] = activeDam;
        setExpandedPairs((prev) => {
          const next = new Map(prev);
          children.forEach((c) => {
            const mate = isKnownParent(c.sire) ? normalizeParentName(c.sire) : 'Unknown Cock';
            next.set(`dam|||${dam}|||${mate}`, false);
          });
          return next;
        });
      }
    } else if (activeTab === 'tree') {
      setCollapsedFlowNodes(new Set(lineageParentIds));
    }
  };

  // Keyboard navigation for accessible tabs
  const tabIds = LINEAGE_TAB_IDS;
  const tabButtonRefs = useRef<Map<LineageTab, HTMLButtonElement>>(new Map());

  useEffect(() => {
    const el = tabButtonRefs.current.get(activeTab);
    if (!el) return;
    const reduceMotion =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false);
    try {
      el.scrollIntoView?.({
        inline: 'nearest',
        block: 'nearest',
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    } catch {
      /* jsdom and some embedded browsers do not implement scrolling. */
    }
  }, [activeTab]);

  const handleTabKeyDown = (e: React.KeyboardEvent, index: number) => {
    let nextIndex = index;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % tabIds.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + tabIds.length) % tabIds.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabIds.length - 1;
    else return;

    e.preventDefault();
    const nextTab = tabIds[nextIndex];
    changeTab(nextTab);
    tabButtonRefs.current.get(nextTab)?.focus();
  };

  const tabs: { id: LineageTab; label: string; icon: React.ReactNode; count: number }[] = [
    { id: 'tree', label: 'Family Tree', icon: <Network className="w-4 h-4" />, count: breedingPairs.length },
    { id: 'families', label: 'Full Siblings & Families', icon: <Users className="w-4 h-4" />, count: fullFamilies.length },
    { id: 'sire', label: 'Cock Offspring Tree', icon: <CockIcon className="w-4 h-4" />, count: sireEntries.length },
    { id: 'dam', label: 'Hen Offspring Tree', icon: <HenIcon className="w-4 h-4" />, count: damEntries.length },
    { id: 'pedigree', label: 'Pedigree / Ancestors', icon: <GitBranch className="w-4 h-4" />, count: fowls.length },
  ];

  const sortPairChildren = (list: FowlRecord[], sortByMode: PairSortOption) => {
    return [...list].sort((a, b) => {
      if (sortByMode === 'age') {
        const ageA = parseAgeMonths(a.age);
        const ageB = parseAgeMonths(b.age);
        if (ageB !== ageA) return ageB - ageA;
        return a.name.localeCompare(b.name);
      }
      if (sortByMode === 'wins') {
        const sa = cachedStats(a);
        const sb = cachedStats(b);
        if (sb.wins !== sa.wins) return sb.wins - sa.wins;
        const ageA = parseAgeMonths(a.age);
        const ageB = parseAgeMonths(b.age);
        if (ageB !== ageA) return ageB - ageA;
        return a.name.localeCompare(b.name);
      }
      if (sortByMode === 'winrate') {
        const sa = cachedStats(a);
        const sb = cachedStats(b);
        const foughtA = sa.decided > 0;
        const foughtB = sb.decided > 0;
        if (foughtA !== foughtB) return foughtA ? -1 : 1;
        if (foughtA && foughtB) {
          const rateA = sa.winRate ?? 0;
          const rateB = sb.winRate ?? 0;
          if (rateB !== rateA) return rateB - rateA;
          if (sb.decided !== sa.decided) return sb.decided - sa.decided;
          if (sb.wins !== sa.wins) return sb.wins - sa.wins;
        }
        const codeA = a.birth_code || a.chicken_code || a.bird_code || birdCodes.get(String(a.id)) || '';
        const codeB = b.birth_code || b.chicken_code || b.bird_code || birdCodes.get(String(b.id)) || '';
        if (codeA && codeB) {
          const cmp = compareBirdCodesNatural(codeA, codeB);
          if (cmp !== 0) return cmp;
        } else if (codeA) {
          return -1;
        } else if (codeB) {
          return 1;
        }
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || a.id - b.id;
      }
      if (sortByMode === 'males-first') {
        const maleA = isMaleChild(a);
        const maleB = isMaleChild(b);
        if (maleA !== maleB) {
          return maleA ? -1 : 1;
        }
        // Within each sex: chickens that have fought come first, then chickens without fights in birth-code order
        const sa = cachedStats(a);
        const sb = cachedStats(b);
        const foughtA = sa.decided > 0;
        const foughtB = sb.decided > 0;
        if (foughtA !== foughtB) return foughtA ? -1 : 1;
        if (foughtA && foughtB) {
          const rateA = sa.winRate ?? 0;
          const rateB = sb.winRate ?? 0;
          if (rateB !== rateA) return rateB - rateA;
          if (sb.decided !== sa.decided) return sb.decided - sa.decided;
        }
        const codeA = a.birth_code || a.chicken_code || a.bird_code || birdCodes.get(String(a.id)) || '';
        const codeB = b.birth_code || b.chicken_code || b.bird_code || birdCodes.get(String(b.id)) || '';
        if (codeA && codeB) {
          const cmp = compareBirdCodesNatural(codeA, codeB);
          if (cmp !== 0) return cmp;
        } else if (codeA) {
          return -1;
        } else if (codeB) {
          return 1;
        }
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || a.id - b.id;
      }
      // 'code': birth code (1A1, 1A2, 1A3...) ascending regardless of sex
      const codeA = a.birth_code || a.chicken_code || a.bird_code || birdCodes.get(String(a.id)) || '';
      const codeB = b.birth_code || b.chicken_code || b.bird_code || birdCodes.get(String(b.id)) || '';
      if (codeA && codeB) {
        const cmp = compareBirdCodesNatural(codeA, codeB);
        if (cmp !== 0) return cmp;
      } else if (codeA) {
        return -1;
      } else if (codeB) {
        return 1;
      }
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || a.id - b.id;
    });
  };

  const renderParentTree = (
    entries: [string, FowlRecord[]][],
    kind: 'sire' | 'dam',
  ) => {
    const otherRole = kind === 'sire' ? 'dam' : 'sire';
    const otherLabel = kind === 'sire' ? 'hen' : 'cock';

    const selectedName = kind === 'sire' ? selectedSireName : selectedDamName;

    // The tab already supplies the globally searched/sorted list; the strip
    // filter is applied at the top level so the summary and strip agree.
    const allEntries = kind === 'sire' ? sireEntries : damEntries;
    const visibleEntries = entries;

    // Keep the selected parent in the detail card even when it is filtered out.
    const activeEntry =
      allEntries.find(([name]) => name === selectedName) ||
      visibleEntries[0] ||
      allEntries[0];

    const activeParentName = activeEntry ? activeEntry[0] : null;
    const activeChildren = activeEntry ? activeEntry[1] : [];
    const activeParentCode = activeParentName
      ? getParentCode(activeParentName, kind, activeChildren[0])
      : '';
    const activeParentFowl = activeParentName
      ? fowls.find((f) => f.name.toLowerCase() === activeParentName.toLowerCase())
      : null;
    const activeParentStats = groupStats(activeChildren);
    const activeMales = activeChildren.filter(isMaleChild).length;
    const activeFemales = activeChildren.length - activeMales;
    const toPickerEntry = ([name, kids]: [string, FowlRecord[]]): ParentPickerEntry => {
      const wingBand =
        fowls.find((fowl) => fowl.name.trim().toLowerCase() === name.trim().toLowerCase())
          ?.wing_band || '';
      return {
        name,
        children: kids,
        code: getParentCode(name, kind, kids[0]),
        stats: groupStats(kids),
        wingBand,
      };
    };
    const pickerEntries = visibleEntries.map(toPickerEntry);
    const selectedPickerEntry = activeEntry ? toPickerEntry(activeEntry) : null;

    // Build pair groups for active parent
    const pairMap = new Map<string, FowlRecord[]>();
    activeChildren.forEach((child) => {
      const rawMate = otherRole === 'dam' ? child.dam : child.sire;
      const isKnown = isKnownParent(rawMate);
      const key = isKnown
        ? normalizeParentName(rawMate)
        : otherRole === 'dam'
        ? 'Unknown Hen'
        : 'Unknown Cock';
      const arr = pairMap.get(key) || [];
      arr.push(child);
      pairMap.set(key, arr);
    });

    const pairGroups = Array.from(pairMap.entries()).map(([otherName, pairChildren]) => {
      const isUnknownOther = otherName === 'Unknown Hen' || otherName === 'Unknown Cock';
      const otherCode = isUnknownOther
        ? otherRole === 'dam'
          ? UNKNOWN_DAM_CODE
          : UNKNOWN_SIRE_CODE
        : getParentCode(otherName, otherRole, pairChildren[0]);

      const sireCode = kind === 'sire' ? activeParentCode : otherCode;
      const damCode = kind === 'dam' ? activeParentCode : otherCode;
      const pairCode = getPairCode(sireCode, damCode, pairChildren[0]);

      const pairKey = `${kind}|||${activeParentName}|||${otherName}`;
      const maleCount = pairChildren.filter(isMaleChild).length;
      const femaleCount = pairChildren.length - maleCount;
      const archivedCount = pairChildren.filter((c) => c.status === 'Archived').length;
      const deceasedCount = pairChildren.filter((c) => c.status === 'Deceased').length;
      const pairStats = groupStats(pairChildren);
      const sireRecord =
        kind === 'sire'
          ? activeParentFowl
          : parentRecordOf(pairChildren[0], 'sire', fowls);
      const damRecord =
        kind === 'dam'
          ? activeParentFowl
          : parentRecordOf(pairChildren[0], 'dam', fowls);
      const crisscross = classifyCrisscross(sireRecord, damRecord, fowls);

      return {
        key: pairKey,
        otherName,
        otherCode,
        isUnknownOther,
        pairCode,
        offspring: pairChildren,
        maleCount,
        femaleCount,
        archivedCount,
        deceasedCount,
        stats: pairStats,
        crisscross,
      };
    });

    pairGroups.sort((a, b) => {
      if (a.isUnknownOther !== b.isUnknownOther) {
        return a.isUnknownOther ? 1 : -1;
      }
      if (b.offspring.length !== a.offspring.length) {
        return b.offspring.length - a.offspring.length;
      }
      if (b.stats.wins !== a.stats.wins) {
        return b.stats.wins - a.stats.wins;
      }
      return a.otherName.localeCompare(b.otherName);
    });

    const hasMoreThan12 = activeChildren.length > 12;
    const allPairsExpanded = pairGroups.every((pg) => expandedPairs.get(pg.key) ?? true);

    const toggleAllPairs = () => {
      setExpandedPairs((prev) => {
        const next = new Map(prev);
        const targetState = !allPairsExpanded;
        pairGroups.forEach((pg) => next.set(pg.key, targetState));
        return next;
      });
    };

    const treePairs: ParentTreePair[] = pairGroups.map((pg, pairIndex) => {
      const isPairExplicit = expandedPairs.has(pg.key);
      const isPairOpen = isPairExplicit
        ? Boolean(expandedPairs.get(pg.key))
        : hasMoreThan12
          ? pairIndex < 2
          : true;
      const pairVisibleOffspring =
        treeSexFilter === 'males'
          ? pg.offspring.filter(isMaleChild)
          : treeSexFilter === 'females'
            ? pg.offspring.filter((child) => !isMaleChild(child))
            : pg.offspring;

      return {
        key: pg.key,
        otherName: pg.otherName,
        otherCode: pg.otherCode,
        isUnknownOther: pg.isUnknownOther,
        pairCode: pg.pairCode,
        offspring: sortPairChildren(pairVisibleOffspring, pairSortBy),
        totalOffspring: pg.offspring.length,
        maleCount: pg.maleCount,
        femaleCount: pg.femaleCount,
        stats: pg.stats,
        crisscross: pg.crisscross,
        isOpen: isPairOpen,
      };
    });

    const renderRightPane = () => {
      if (!activeEntry) {
        return (
          <div className="flex-1 bg-card rounded-lg border border-border p-12 text-center text-muted-foreground">
            No {parentRoleLabel(kind, { long: true })} selected
          </div>
        );
      }

      return (
        <main
          role="region"
          aria-label={`${activeParentName} details`}
          className="min-w-0 space-y-4"
        >
          <h2 className="sr-only">{activeParentName}</h2>
          <div className="bg-card border-border space-y-2 rounded-lg border p-2.5 shadow-xs sm:p-3">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
              <ParentCombobox
                kind={kind}
                entries={pickerEntries}
                selected={selectedPickerEntry}
                sort={parentPickerSort}
                onSortChange={setParentPickerSort}
                onSelect={(name) => {
                  const entry = allEntries.find(([entryName]) => entryName === name);
                  if (entry) handleSelectParent(name, kind, getParentCode(name, kind, entry[1][0]));
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label={`${parentRoleLabel(kind, { long: true })} offspring view`}
                  className="border-border bg-muted/40 flex items-center gap-0.5 rounded-lg border p-0.5"
                >
                  {(['tree', 'table'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={parentViewMode === mode}
                      onClick={() => changeParentView(mode)}
                      className={`min-h-11 cursor-pointer rounded-md px-3 text-xs font-black capitalize transition-colors focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:outline-none sm:min-h-8 sm:px-2.5 ${
                        parentViewMode === mode
                          ? 'bg-card text-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                {parentViewMode === 'tree' && pairGroups.length > 1 && (
                  <button
                    type="button"
                    onClick={toggleAllPairs}
                    className="text-muted-foreground hover:text-foreground min-h-11 cursor-pointer rounded-md border border-transparent px-3 text-xs font-bold transition-colors hover:border-primary/30 hover:bg-win-bg focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:outline-none  sm:min-h-8"
                  >
                    {allPairsExpanded ? 'Collapse all' : 'Expand all'}
                  </button>
                )}
                {activeParentFowl && (
                  <button
                    type="button"
                    onClick={() => setSelectedFowlForDetails(activeParentFowl)}
                    className="bg-muted hover:bg-muted/80 text-foreground border-border min-h-11 cursor-pointer rounded-md border px-3 text-xs font-bold transition-colors sm:min-h-8"
                  >
                    View profile
                  </button>
                )}
              </div>
            </div>

            <div className="border-border/60 flex flex-col gap-2 border-t pt-2 xl:flex-row xl:items-center xl:justify-between">
              <p data-testid="parent-summary" className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold">
                <span>
                  <strong className="text-foreground">{activeChildren.length}</strong> offspring
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeMales}M {activeFemales}F
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {pairGroups.length} {otherLabel}s
                  {pairGroups.length !== 1 ? 's' : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeParentStats.total} {activeParentStats.total === 1 ? 'fight' : 'fights'}
                </span>
              </p>

              {parentViewMode === 'tree' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label={`Filter ${otherLabel} offspring by sex`}
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {(
                      [
                        ['all', `All (${activeChildren.length})`],
                        ['males', `Cocks (${activeMales})`],
                        ['females', `Hens (${activeFemales})`],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={treeSexFilter === value}
                        onClick={() => setTreeSexFilter(value)}
                        className={`min-h-11 cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:outline-none sm:min-h-8 ${
                          treeSexFilter === value
                            ? value === 'males'
                              ? 'bg-cock text-cock-bg shadow-2xs'
                              : value === 'females'
                                ? 'bg-hen text-hen-bg shadow-2xs'
                                : 'bg-primary text-primary-foreground shadow-2xs'
                            : 'bg-muted text-muted-foreground hover:bg-muted/80'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="text-muted-foreground flex items-center gap-1.5 text-xs font-bold">
                    Sort
                    <select
                      aria-label="Sort pair offspring"
                      value={pairSortBy}
                      onChange={(event) =>
                        setPairSortBy(event.target.value as PairSortOption)
                      }
                      className="border-border bg-card text-foreground focus:border-primary min-h-11 cursor-pointer rounded border px-2 text-xs font-bold focus:outline-none sm:min-h-8"
                    >
                      <option value="males-first">Cocks first, then code</option>
                      <option value="winrate">Win rate</option>
                      <option value="code">Code only</option>
                      <option value="age">Age</option>
                      <option value="wins">Wins</option>
                    </select>
                  </label>
                </div>
              )}
            </div>
          </div>

          {parentViewMode === 'tree' ? (
            <ParentOffspringTree
              kind={kind}
              rootName={activeParentName ?? ''}
              rootCode={activeParentCode}
              rootFowl={activeParentFowl ?? null}
              pairs={treePairs}
              codes={birdCodes}
              fowls={fowls}
              matchHistory={matchHistory}
              sexFilter={treeSexFilter}
              onTogglePair={(key) => {
                const pair = treePairs.find((candidate) => candidate.key === key);
                togglePair(key, pair?.isOpen ?? true);
              }}
              onPick={setSelectedFowlForDetails}
            />
          ) : (
          <div className="space-y-3.5">
            {pairGroups.map((pg, pairIndex) => {
              const isPairExplicit = expandedPairs.has(pg.key);
              const isPairOpen = isPairExplicit
                ? Boolean(expandedPairs.get(pg.key))
                : hasMoreThan12
                ? pairIndex < 2
                : true;

              // Filter offspring inside pair
              const pairVisibleOffspring =
                treeSexFilter === 'males'
                  ? pg.offspring.filter(isMaleChild)
                  : treeSexFilter === 'females'
                  ? pg.offspring.filter((ch) => !isMaleChild(ch))
                  : pg.offspring;

              const rankedPairOffspring = sortPairChildren(pairVisibleOffspring, pairSortBy);

              const sireDisplayName = kind === 'sire' ? activeParentName : pg.otherName;
              const sireDisplayCode = kind === 'sire' ? activeParentCode : pg.otherCode;
              const damDisplayName = kind === 'dam' ? activeParentName : pg.otherName;
              const damDisplayCode = kind === 'dam' ? activeParentCode : pg.otherCode;

              return (
                <div
                  key={pg.key}
                  className="bg-card rounded-lg border border-border shadow-xs overflow-hidden"
                >
                  {/* Pair header */}
                  <button
                    type="button"
                    onClick={() => togglePair(pg.key, isPairOpen)}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left bg-muted/50 hover:bg-muted/80 backdrop-blur-xs border-b border-border transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="text-xs font-black text-card-foreground truncate">
                        {sireDisplayName}{sireDisplayCode ? ` (${sireDisplayCode})` : ''}
                      </span>
                      <span className="text-sm font-black text-muted-foreground select-none">×</span>
                      <span className="text-xs font-black text-card-foreground truncate">
                        {damDisplayName}{damDisplayCode ? ` (${damDisplayCode})` : ''}
                      </span>
                      <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-card text-foreground border border-border shrink-0">
                        {pg.pairCode}
                      </span>
                      <CrisscrossBadge classification={pg.crisscross} compact />
                      <span className="text-muted-foreground/60 select-none">·</span>
                      <span className="text-xs text-muted-foreground font-semibold shrink-0">
                        {pg.offspring.length} offspring
                      </span>
                      <span className="text-muted-foreground/60 select-none">·</span>
                      <span className="text-xs text-muted-foreground font-semibold shrink-0">
                        {pg.maleCount}M {pg.femaleCount}F
                      </span>
                      {pg.archivedCount > 0 && (
                        <>
                          <span className="text-muted-foreground/60 select-none">·</span>
                          <span className="text-xs font-bold text-low-sample  shrink-0">
                            {pg.archivedCount} archived
                          </span>
                        </>
                      )}
                      {pg.deceasedCount > 0 && (
                        <>
                          <span className="text-muted-foreground/60 select-none">·</span>
                          <span className="text-xs font-bold text-loss  shrink-0">
                            {pg.deceasedCount} deceased
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <WinRatePill stats={pg.stats} />
                      {isPairOpen ? (
                        <ChevronUp className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                  </button>

                  {/* Pair Offspring Content */}
                  {isPairOpen && (
                    <div className="p-3 sm:p-4 space-y-3">
                      {/* Filter Chips & Sort Controls */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setTreeSexFilter('all')}
                            className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                              treeSexFilter === 'all'
                                ? 'bg-primary text-primary-foreground shadow-2xs'
                                : 'bg-muted text-muted-foreground hover:bg-muted/80'
                            }`}
                          >
                            All ({pg.offspring.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setTreeSexFilter('males')}
                            className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                              treeSexFilter === 'males'
                                ? 'bg-cock text-cock-bg shadow-2xs'
                                : 'bg-muted text-muted-foreground hover:bg-muted/80'
                            }`}
                          >
                            M Cocks ({pg.maleCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => setTreeSexFilter('females')}
                            className={`px-2.5 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                              treeSexFilter === 'females'
                                ? 'bg-hen text-hen-bg shadow-2xs'
                                : 'bg-muted text-muted-foreground hover:bg-muted/80'
                            }`}
                          >
                            F Hens ({pg.femaleCount})
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-muted-foreground font-semibold">Sort:</span>
                          <select
                            value={pairSortBy}
                            onChange={(e) => setPairSortBy(e.target.value as PairSortOption)}
                            aria-label="Sort pair offspring"
                            className="text-xs bg-muted border border-input-border rounded px-2 py-1 font-bold text-foreground cursor-pointer focus:ring-1 focus:ring-primary"
                          >
                            <option value="males-first">Cocks first, then code</option>
                            <option value="winrate">Win rate</option>
                            <option value="code">Code only</option>
                            <option value="age">Age</option>
                            <option value="wins">Wins</option>
                          </select>
                        </div>
                      </div>

                      {/* Desktop Table Layout (>= md) */}
                      <div className="hidden md:block">
                        <table className="w-full text-left text-xs border-collapse table-fixed">
                          <thead>
                            <tr className="border-b border-border/60 text-muted-foreground font-bold">
                              <th className="py-2 px-2.5 w-[8%]">Code</th>
                              <th className="py-2 px-2.5 w-[22%]">Chicken</th>
                              <th className="py-2 px-2.5 w-[8%]">Sex</th>
                              <th className="py-2 px-2.5 w-[8%]">Age</th>
                              <th className="py-2 px-2.5 w-[10%]">Status</th>
                              <th className="py-2 px-2.5 w-[36%]">Record</th>
                              <th className="py-2 px-2.5 text-right w-[8%]">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/40">
                            {(() => {
                              const renderRow = (child: FowlRecord) => {
                                const stats = cachedStats(child);
                                const code =
                                  child.birth_code ||
                                  child.chicken_code ||
                                  child.bird_code ||
                                  birdCodes.get(String(child.id));
                                const isDimmed =
                                  child.status === 'Archived' || child.status === 'Deceased';
                                const sireBreed = (
                                  parentBreedOf(sireDisplayName, fowls) || ''
                                )
                                  .trim()
                                  .toLowerCase();
                                const childBreed = (child.breed || '').trim();
                                const isDifferentBreed = Boolean(
                                  childBreed &&
                                    (!sireBreed || childBreed.toLowerCase() !== sireBreed)
                                );
                                const isHighlighted = child.id === highlightedFowlId;

                                return (
                                  <tr
                                    id={`fowl-row-${child.id}`}
                                    key={child.id}
                                    className={`hover:bg-muted/40 transition-all ${
                                      isDimmed ? 'opacity-65' : ''
                                    } ${
                                      isHighlighted
                                        ? 'ring-2 ring-brand-orange bg-win-bg0/15 animate-pulse'
                                        : ''
                                    }`}
                                  >
                                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                                      <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-muted text-foreground border border-border font-bold uppercase">
                                        [{code ? formatBirdCodeForDisplay(code) : '—'}]
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-2.5">
                                      <div className="flex items-center gap-2">
                                        {child.image_url ? (
                                          <img
                                            src={child.image_url}
                                            alt={child.name}
                                            className="w-8 h-8 rounded-full object-cover shrink-0 border border-border"
                                          />
                                        ) : (
                                          <div className="w-8 h-8 rounded-full bg-muted border border-border flex items-center justify-center text-xs font-black text-muted-foreground shrink-0 select-none">
                                            {getInitials(child.name)}
                                          </div>
                                        )}
                                        <div className="min-w-0">
                                          <button
                                            type="button"
                                            onClick={() => setSelectedFowlForDetails(child)}
                                            className="font-bold text-card-foreground hover:text-primary  transition-colors truncate block text-left cursor-pointer"
                                          >
                                            {child.name}
                                          </button>
                                          {isDifferentBreed && (
                                            <span className="text-xs text-muted-foreground block truncate">
                                              {child.breed}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                                      <SexBadge chicken={child} />
                                    </td>
                                    <td className="py-2.5 px-2.5 whitespace-nowrap text-muted-foreground font-semibold">
                                      {formatAge(child.birthdate, child.age)}
                                    </td>
                                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                                      <LineageStatusBadge fowl={child} />
                                    </td>
                                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                                      <div className="flex items-center gap-2">
                                        {canFight(child) ? (
                                          <>
                                            <WinRatePill
                                              wins={stats.wins}
                                              losses={stats.losses}
                                              draws={stats.draws}
                                              stats={stats}
                                            />
                                            <button
                                              type="button"
                                              onClick={() => openFights(child)}
                                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-bold text-muted-foreground hover:text-primary  hover:bg-muted px-2 py-1 rounded transition-colors cursor-pointer"
                                              title={`View ${child.name} fight history`}
                                            >
                                              <Swords className="w-3.5 h-3.5" />
                                              <span>Fights</span>
                                            </button>
                                          </>
                                        ) : (
                                          <span className="text-muted-foreground font-semibold">—</span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                                      <div
                                        className="relative inline-block text-left"
                                        data-actions-menu={child.id}
                                      >
                                        <button
                                          type="button"
                                          aria-label={`Actions for ${child.name}`}
                                          onClick={() =>
                                            setActiveMenuChildId((prev) =>
                                              prev === child.id ? null : child.id
                                            )
                                          }
                                          className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                          title="Actions"
                                        >
                                          ⋯
                                        </button>
                                        {activeMenuChildId === child.id && (
                                          <div className="absolute right-0 mt-1 w-36 bg-card border border-border rounded-md shadow-lg z-20 py-1 text-xs">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setActiveMenuChildId(null);
                                                setSelectedFowlForDetails(child);
                                              }}
                                              className="w-full text-left px-3 py-1.5 hover:bg-muted transition-colors cursor-pointer font-semibold"
                                            >
                                              View details
                                            </button>
                                            {canFight(child) && (
                                              <button
                                                type="button"
                                                onClick={() => handleAddMatch(child)}
                                                className="w-full text-left px-3 py-1.5 hover:bg-muted transition-colors cursor-pointer font-semibold"
                                              >
                                                Record fight
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setActiveMenuChildId(null);
                                                ui.setEditingFowl(child);
                                              }}
                                              className="w-full text-left px-3 py-1.5 hover:bg-muted transition-colors cursor-pointer font-semibold"
                                            >
                                              Edit chicken
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              };

                              if (pairSortBy === 'males-first') {
                                const males = rankedPairOffspring.filter(isMaleChild);
                                const females = rankedPairOffspring.filter((ch) => !isMaleChild(ch));
                                return (
                                  <>
                                    {males.length > 0 && (
                                      <tr className="bg-cock-bg/40 border-y border-cock/20">
                                        <td
                                          colSpan={7}
                                          className="py-1 px-2.5 text-xs font-bold text-cock  tracking-wide"
                                        >
                                          M Cocks ({males.length})
                                        </td>
                                      </tr>
                                    )}
                                    {males.map(renderRow)}
                                    {females.length > 0 && (
                                      <tr className="bg-hen-bg/40 border-y border-hen/20">
                                        <td
                                          colSpan={7}
                                          className="py-1 px-2.5 text-xs font-bold text-hen  tracking-wide"
                                        >
                                          F Hens ({females.length})
                                        </td>
                                      </tr>
                                    )}
                                    {females.map(renderRow)}
                                  </>
                                );
                              }

                              return rankedPairOffspring.map(renderRow);
                            })()}
                          </tbody>
                          <tfoot>
                            <tr
                              title="Total wins ÷ total decided matches. Draws excluded."
                              className="bg-muted/40 font-bold border-t-2 border-border text-xs"
                            >
                              <td colSpan={5} className="py-2.5 px-2.5 text-card-foreground">
                                Pair total · {fightersOf(pg.offspring).filter((ch) => cachedStats(ch).total > 0).length} of {fightersOf(pg.offspring).length} males have fought
                                {pg.stats.decided > 0 ? ` · ${pg.stats.wins}W-${pg.stats.losses}L · ${pg.stats.winRate}%` : ''}
                              </td>
                              <td colSpan={2} className="py-2.5 px-2.5 text-right whitespace-nowrap">
                                <WinRatePill stats={pg.stats} />
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>

                      {/* Mobile Compact 2-Line Cards (< md) */}
                      <div className="md:hidden space-y-2">
                        {(() => {
                          const renderCard = (child: FowlRecord) => {
                            const stats = cachedStats(child);
                            const code =
                              child.birth_code ||
                              child.chicken_code ||
                              child.bird_code ||
                              birdCodes.get(String(child.id));
                            const isDimmed =
                              child.status === 'Archived' || child.status === 'Deceased';
                            const sireBreed = (
                              parentBreedOf(sireDisplayName, fowls) || ''
                            )
                              .trim()
                              .toLowerCase();
                            const childBreed = (child.breed || '').trim();
                            const isDifferentBreed = Boolean(
                              childBreed &&
                                (!sireBreed || childBreed.toLowerCase() !== sireBreed)
                            );
                            const isHighlighted = child.id === highlightedFowlId;

                            return (
                              <div
                                id={`fowl-row-${child.id}`}
                                key={child.id}
                                className={`bg-card rounded-md border border-border p-2.5 space-y-2 ${
                                  isDimmed ? 'opacity-65' : ''
                                } ${
                                  isHighlighted
                                    ? 'ring-2 ring-brand-orange bg-win-bg0/15 animate-pulse'
                                    : ''
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {child.image_url ? (
                                      <img
                                        src={child.image_url}
                                        alt={child.name}
                                        className="w-7 h-7 rounded-full object-cover shrink-0 border border-border"
                                      />
                                    ) : (
                                      <div className="w-7 h-7 rounded-full bg-muted border border-border flex items-center justify-center text-xs font-black text-muted-foreground shrink-0 select-none">
                                        {getInitials(child.name)}
                                      </div>
                                    )}
                                    <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-muted text-foreground border border-border font-bold uppercase shrink-0">
                                      [{code ? formatBirdCodeForDisplay(code) : '—'}]
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedFowlForDetails(child)}
                                      className="text-xs font-black text-card-foreground hover:text-primary  truncate text-left cursor-pointer"
                                    >
                                      {child.name}
                                    </button>
                                  </div>

                                  <div
                                    className="relative shrink-0"
                                    data-actions-menu={child.id}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveMenuChildId((prev) =>
                                          prev === child.id ? null : child.id
                                        )
                                      }
                                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                      title="Actions"
                                    >
                                      ⋯
                                    </button>
                                    {activeMenuChildId === child.id && (
                                      <div className="absolute right-0 mt-1 w-36 bg-card border border-border rounded-md shadow-lg z-20 py-1 text-xs">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveMenuChildId(null);
                                            setSelectedFowlForDetails(child);
                                          }}
                                          className="w-full text-left px-3 py-1.5 hover:bg-muted transition-colors cursor-pointer font-semibold"
                                        >
                                          View details
                                        </button>
                                        {canFight(child) && (
                                          <button
                                            type="button"
                                            onClick={() => handleAddMatch(child)}
                                            className="w-full text-left px-3 py-1.5 hover:bg-muted transition-colors cursor-pointer font-semibold"
                                          >
                                            Record fight
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveMenuChildId(null);
                                            ui.setEditingFowl(child);
                                          }}
                                          className="w-full text-left px-3 py-1.5 hover:bg-muted transition-colors cursor-pointer font-semibold"
                                        >
                                          Edit chicken
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold pt-1 border-t border-border/40 gap-2 flex-wrap">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <SexBadge chicken={child} />
                                    <span>{formatAge(child.birthdate, child.age)}</span>
                                    {isDifferentBreed && <span>· {child.breed}</span>}
                                    {canFight(child) ? (
                                      <>
                                        <WinRatePill stats={stats} />
                                        <button
                                          type="button"
                                          onClick={() => openFights(child)}
                                          className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-primary  hover:bg-muted px-1.5 py-0.5 rounded transition-colors cursor-pointer"
                                          title={`View ${child.name} fight history`}
                                        >
                                          <Swords className="w-3 h-3" />
                                          <span>Fights</span>
                                        </button>
                                      </>
                                    ) : (
                                      <span className="font-bold">—</span>
                                    )}
                                  </div>
                                  <LineageStatusBadge fowl={child} />
                                </div>
                              </div>
                            );
                          };

                          return (
                            <>
                              {(() => {
                                if (pairSortBy === 'males-first') {
                                  const males = rankedPairOffspring.filter(isMaleChild);
                                  const females = rankedPairOffspring.filter((ch) => !isMaleChild(ch));
                                  return (
                                    <>
                                      {males.length > 0 && (
                                        <div className="px-2 py-1 bg-cock-bg/40 border-l-2 border-cock text-xs font-bold text-cock ">
                                          M Cocks ({males.length})
                                        </div>
                                      )}
                                      {males.map(renderCard)}
                                      {females.length > 0 && (
                                        <div className="px-2 py-1 bg-hen-bg/40 border-l-2 border-hen text-xs font-bold text-hen  mt-2">
                                          F Hens ({females.length})
                                        </div>
                                      )}
                                      {females.map(renderCard)}
                                    </>
                                  );
                                }
                                return rankedPairOffspring.map(renderCard);
                              })()}

                              {/* Mobile Pair Total Footer */}
                              <div
                                title="Total wins ÷ total decided matches. Draws excluded."
                                className="p-2.5 bg-muted/40 rounded-md border border-border flex items-center justify-between text-xs font-semibold gap-2"
                              >
                                <span className="text-card-foreground">
                                  Pair total · {fightersOf(pg.offspring).filter((ch) => cachedStats(ch).total > 0).length} of {fightersOf(pg.offspring).length} males have fought
                                  {pg.stats.decided > 0 ? ` · ${pg.stats.wins}W-${pg.stats.losses}L · ${pg.stats.winRate}%` : ''}
                                </span>
                                <WinRatePill stats={pg.stats} />
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Overall Parent Total Card at bottom of all pairs */}
            <div
              title="Total wins ÷ total decided matches. Draws excluded."
              className="p-3 bg-muted/50 rounded-lg border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-bold"
            >
              <span className="text-card-foreground">
                {parentRoleLabel(kind)} overall total · {fightersOf(activeChildren).filter((ch) => cachedStats(ch).total > 0).length} of {fightersOf(activeChildren).length} males have fought
                {activeParentStats.decided > 0 ? ` · ${activeParentStats.wins}W-${activeParentStats.losses}L · ${activeParentStats.winRate}%` : ''}
              </span>
              <WinRatePill stats={activeParentStats} />
            </div>
          </div>
          )}
        </main>
      );
    };

    return (
      <div className="min-w-0">
        {renderRightPane()}
      </div>
    );
  };

  // Render context bar summary text
  const renderSummaryText = () => {
    switch (activeTab) {
      case 'tree': {
        const pairTotal = breedingPairs.length;
        const pairFiltered = filteredBreedingPairs.length;
        const totalOff = breedingPairs.reduce((s, p) => s + p.members.length, 0);
        const filteredOff = filteredBreedingPairs.reduce((s, p) => s + p.members.length, 0);
        const totalTracked = fowls.length;

        return (
          <>
            <span>
              <strong className="font-extrabold text-foreground">{q ? `${pairFiltered} of ${pairTotal}` : pairTotal}</strong>{' '}
              {pairTotal === 1 ? 'breeding pair' : 'breeding pairs'}
            </span>
            <span className="opacity-40 select-none">·</span>
            <span>
              <strong className="font-extrabold text-foreground">{q ? `${filteredOff} of ${totalOff}` : totalOff}</strong> offspring
            </span>
            <span className="opacity-40 select-none">·</span>
            <span>
              <strong className="font-extrabold text-foreground">{totalTracked}</strong>{' '}
              {totalTracked === 1 ? 'chicken tracked' : 'chickens tracked'}
            </span>
          </>
        );
      }
      case 'families': {
        const famTotal = fullFamilies.length;
        const famFiltered = filteredFullFamilies.length;
        const visibleFamilies = q ? filteredFullFamilies : fullFamilies;
        const visibleCocks = visibleFamilies.flatMap((g) => fightersOf(g));
        const combined = combineWinRates(
          visibleCocks.map((cock) => getChildMatchStats(cock.name)),
        );
        const fought = combined.foughtCount;

        return (
          <>
            <span>
              <strong className="font-extrabold text-foreground">
                {fought} of {visibleCocks.length}
              </strong>{' '}
              cocks fought
            </span>
            <span className="opacity-40 select-none">·</span>
            <span>
              <strong className="font-extrabold text-foreground">
                {combined.wins}W-{combined.losses}L
                {combined.draws > 0 ? `-${combined.draws}D` : ''}
              </strong>
            </span>
            <span className="opacity-40 select-none">·</span>
            <span className="inline-flex items-center gap-1">
              <strong className="font-extrabold text-foreground">
                {combined.winRate !== null ? `${combined.winRate}%` : '—%'}
              </strong>
              {combined.isLowSample && (
                <span className="rounded bg-black/5 px-1 py-0.5 text-[10px] font-bold tracking-wider uppercase dark:bg-white/10">
                  {combined.decided === 1 ? '1 match' : 'low sample'}
                </span>
              )}
            </span>
            {q && (
              <>
                <span className="opacity-40 select-none">·</span>
                <span>
                  {famFiltered} of {famTotal} families
                </span>
              </>
            )}
          </>
        );
      }
      case 'sire': {
        const sireTotal = sireEntries.length;
        const sireFiltered = visibleSireEntries.length;
        const totalOff = sireEntries.reduce((s, [, c]) => s + c.length, 0);
        const filteredOff = visibleSireEntries.reduce((s, [, c]) => s + c.length, 0);
        const isFiltered = Boolean(q);

        return (
          <>
            <span>
              <strong className="font-extrabold text-foreground">{isFiltered ? `${sireFiltered} of ${sireTotal}` : sireTotal}</strong>{' '}
              {sireTotal === 1 ? 'cock' : 'cocks'}
            </span>
            <span className="opacity-40 select-none">·</span>
            <span>
              <strong className="font-extrabold text-foreground">{isFiltered ? `${filteredOff} of ${totalOff}` : totalOff}</strong> offspring sired
            </span>
          </>
        );
      }
      case 'dam': {
        const damTotal = damEntries.length;
        const damFiltered = visibleDamEntries.length;
        const totalOff = damEntries.reduce((s, [, c]) => s + c.length, 0);
        const filteredOff = visibleDamEntries.reduce((s, [, c]) => s + c.length, 0);
        const isFiltered = Boolean(q);

        return (
          <>
            <span>
              <strong className="font-extrabold text-foreground">{isFiltered ? `${damFiltered} of ${damTotal}` : damTotal}</strong>{' '}
              {damTotal === 1 ? 'hen' : 'hens'}
            </span>
            <span className="opacity-40 select-none">·</span>
            <span>
              <strong className="font-extrabold text-foreground">{isFiltered ? `${filteredOff} of ${totalOff}` : totalOff}</strong> offspring produced
            </span>
          </>
        );
      }
      case 'pedigree': {
        const totalTracked = fowls.length;
        const filteredTracked = filteredPedigreeFowls.length;

        return (
          <span>
            <strong className="font-extrabold text-foreground">{q ? `${filteredTracked} of ${totalTracked}` : totalTracked}</strong>{' '}
            {totalTracked === 1 ? 'chicken tracked' : 'chickens tracked'}
          </span>
        );
      }
    }
  };

  return (
    <div className="animate-fadeIn min-w-0 space-y-4 pb-[calc(65px+env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6">
      <PageBanner
        icon={Network}
        title={t('lineageDirectory.title')}
        subtitle={t('lineageDirectory.subtitle')}
        imageSrc="/images/hero-farm.jpg"
      />

      {/* TOP CONTAINER: Scrolls naturally with the page on every viewport so it never covers content */}
      <div data-testid="lineage-top-container" className="static min-w-0 space-y-2">
        {activeTab !== 'tree' && (
          <div className="flex justify-end px-1">
            <div className="relative w-full sm:w-80">
              <span
                aria-hidden="true"
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
              >
                <Search className="h-3.5 w-3.5" />
              </span>
              <input
                type="search"
                aria-label="Search family, Cock (father), Hen (mother) or chicken name"
                placeholder="Search name, ID, or wing band…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setIsSearchDropdownOpen(e.target.value.trim().length > 0);
                }}
                onFocus={() => {
                  if (search.trim().length > 0) setIsSearchDropdownOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setSearch('');
                    setIsSearchDropdownOpen(false);
                  }
                }}
                className="border-input-border bg-card text-card-foreground placeholder:text-muted-foreground focus-visible:ring-brand-orange h-11 w-full rounded-lg border py-2 pr-8 pl-9 text-xs font-semibold transition-all focus-visible:ring-2 focus-visible:outline-none sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
              />
              {search.length > 0 && (
                <button
                  type="button"
                  aria-label="Clear search input"
                  onClick={() => {
                    setSearch('');
                    setIsSearchDropdownOpen(false);
                  }}
                  className="text-muted-foreground hover:text-foreground focus-visible:ring-brand-orange absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded after:absolute after:-inset-2.5 after:content-[''] focus-visible:ring-2 focus-visible:outline-none"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {isSearchDropdownOpen && matchingChickens.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Matching chickens"
                  className="bg-card border-border absolute top-full right-0 left-0 z-50 mt-1.5 max-h-80 divide-y divide-border/50 overflow-y-auto rounded-lg border shadow-xl"
                >
                  <div className="bg-muted/50 text-muted-foreground px-3 py-1.5 text-xs font-bold tracking-wider uppercase">
                    Matching Chickens ({matchingChickens.length})
                  </div>
                  {matchingChickens.map((mc) => {
                    const code = mc.bird_code || birdCodes.get(String(mc.id)) || '';
                    const hasParent = Boolean(
                      (mc.sire && isKnownParent(mc.sire)) || (mc.dam && isKnownParent(mc.dam))
                    );
                    return (
                      <button
                        key={mc.id}
                        type="button"
                        onClick={() => handleSelectSearchedChicken(mc)}
                        className="hover:bg-accent-soft focus-visible:ring-brand-orange flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {mc.image_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={mc.image_url}
                              alt=""
                              className="border-border h-7 w-7 shrink-0 rounded-full border object-cover"
                            />
                          ) : (
                            <div className="bg-accent-soft text-primary flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold">
                              {getInitials(mc.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {code && (
                                <span className="bg-muted text-foreground rounded px-1.5 py-0.5 font-mono text-xs font-bold">
                                  [{formatBirdCodeForDisplay(code)}]
                                </span>
                              )}
                              <span className="text-foreground truncate text-xs font-bold">
                                {mc.name}
                              </span>
                              <SexBadge chicken={mc} />
                            </div>
                            <div className="text-muted-foreground truncate text-xs">
                              {mc.sire ? `Cock: ${mc.sire}` : ''}{' '}
                              {mc.dam ? ` · Hen: ${mc.dam}` : ''}
                            </div>
                          </div>
                        </div>
                        {hasParent ? (
                          <span className="text-primary flex shrink-0 items-center gap-1 text-xs font-bold">
                            View family <ChevronRight className="h-3 w-3" />
                          </span>
                        ) : (
                          <span className="text-muted-foreground shrink-0 text-xs">No parents</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* B. Pill tabs: internal horizontal scroll on narrow screens. */}
        <div className="relative min-w-0">
          <div
            aria-hidden="true"
            className="from-background pointer-events-none absolute inset-y-0 left-0 z-10 w-5 bg-gradient-to-r to-transparent"
          />
          <div className="overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div
              role="tablist"
              aria-label="Family Lineage Directory Tabs"
              className="flex min-w-max items-center gap-2 px-1"
            >
              {tabs.map((tab, idx) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      if (el) tabButtonRefs.current.set(tab.id, el);
                      else tabButtonRefs.current.delete(tab.id);
                    }}
                    type="button"
                    role="tab"
                    id={`lineage-tab-${tab.id}`}
                    aria-selected={isSelected}
                    aria-controls={`lineage-tabpanel-${tab.id}`}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => changeTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`group flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold transition-colors select-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:outline-none sm:text-sm ${
                      isSelected
                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                        : 'border-border bg-card text-muted-foreground hover:border-brand-orange/50 hover:text-foreground'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="shrink-0">{tab.icon}</span>
                      <span className="whitespace-nowrap">{tab.label}</span>
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                        isSelected
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="from-background pointer-events-none absolute inset-y-0 right-0 z-10 w-5 bg-gradient-to-l to-transparent"
          />
        </div>

        {/* C. Context bar for non-tree tabs only; the Family Tree owns its toolbar. */}
        {activeTab !== 'tree' && (
        <div
          data-testid="lineage-context-bar"
          className="bg-muted/40 border-border/70 static flex min-h-[38px] flex-col justify-between gap-2 rounded-lg border px-3 py-2 text-xs sm:flex-row sm:items-center sm:px-4"
        >
          {/* Left: Tab-specific summary text */}
          <div className="text-muted-foreground flex flex-wrap items-center gap-2 font-medium">
            {activeTab === 'families' && (
              <div
                role="group"
                aria-label="Family view"
                className="border-border bg-card flex items-center gap-0.5 rounded-lg border p-0.5"
              >
                {(
                  [
                    ['full-family', 'Full Family'],
                    ['full-siblings', 'Full Siblings'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={familyViewMode === value}
                    onClick={() => setFamilyViewMode(value)}
                    className={`focus-visible:ring-brand-orange h-9 min-h-11 cursor-pointer rounded-md px-3 text-xs font-black transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                      familyViewMode === value
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5">{renderSummaryText()}</div>
          </div>

          {/* Right: Tab tools */}
          {activeTab !== 'pedigree' && activeTab !== 'sire' && activeTab !== 'dam' && (
            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
              <div className="flex items-center gap-1.5">
                <label htmlFor="lineage-sort" className="text-xs font-bold text-muted-foreground whitespace-nowrap">
                  Sort:
                </label>
                <select
                  id="lineage-sort"
                  aria-label="Sort options"
                  value={activeTab === 'families' ? familySortBy : sortBy}
                  onChange={(e) => {
                    if (activeTab === 'families') {
                      setFamilySortBy(e.target.value as FamilySortOption);
                    } else {
                      setSortBy(e.target.value as SortOption);
                    }
                  }}
                  className="h-7 px-2 text-xs font-bold rounded border border-border bg-card text-foreground cursor-pointer focus:border-primary focus:outline-none transition-colors"
                >
                  {activeTab === 'families' ? (
                    <>
                      <option value="winrate">Win rate</option>
                      <option value="offspring">Most offspring</option>
                      <option value="fights">Most fights</option>
                      <option value="name">Name (A–Z)</option>
                    </>
                  ) : (
                    <>
                      <option value="most">Most offspring</option>
                      <option value="name">Name (A–Z)</option>
                      <option value="newest">Newest</option>
                    </>
                  )}
                </select>
              </div>

              {activeTab === 'families' && (
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="lineage-pair-filter"
                    className="text-muted-foreground text-xs font-bold whitespace-nowrap"
                  >
                    Pair type:
                  </label>
                  <select
                    id="lineage-pair-filter"
                    aria-label="Pair type filter"
                    value={familyPairFilter}
                    onChange={(e) =>
                      handleFamilyPairFilterChange(e.target.value as FamilyPairFilter)
                    }
                    className="border-border bg-card text-foreground focus:border-primary h-7 cursor-pointer rounded border px-2 text-xs font-bold transition-colors focus:outline-none"
                  >
                    {(['all', 'crisscross', 'outcross', 'others'] as const).map(
                      (value) => (
                        <option key={value} value={value}>
                          {FAMILY_PAIR_FILTER_LABELS[value]}
                        </option>
                      )
                    )}
                  </select>
                </div>
              )}

              {activeTab !== 'families' && (
              <div className="flex items-center gap-1 sm:pl-2 sm:border-l sm:border-border/80">
                <button
                  type="button"
                  onClick={handleExpandAll}
                  className="h-7 px-2 text-xs font-bold rounded border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer whitespace-nowrap"
                  title="Expand all groups"
                >
                  Expand all
                </button>
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="h-7 px-2 text-xs font-bold rounded border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer whitespace-nowrap"
                  title="Collapse all groups"
                >
                  Collapse all
                </button>
              </div>
              )}
            </div>
          )}
        </div>
        )}
      </div>

      {/* D. Main Content Area */}
      <div
        role="tabpanel"
        id={`lineage-tabpanel-${activeTab}`}
        aria-labelledby={`lineage-tab-${activeTab}`}
        className="space-y-4 pt-1"
      >
        {/* TAB 1: Family Tree */}
        {activeTab === 'tree' && (
          <section className="space-y-4">
            <LineageFlow
              fowls={fowls}
              codes={birdCodes}
              matchHistory={matchHistory}
              sortBy={sortBy}
              onSortChange={setSortBy}
              view={lineageView}
              onViewChange={changeLineageView}
              filters={lineageFilters}
              onFiltersChange={changeLineageFilters}
              rootName={treeRootName}
              onRootChange={setTreeRootName}
              direction={treeDirection}
              onDirectionChange={setTreeDirection}
              collapsedNodes={collapsedFlowNodes}
              onToggleCollapsed={(id) =>
                setCollapsedFlowNodes((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              onExpandAll={() => setCollapsedFlowNodes(new Set())}
              onCollapseAll={() => setCollapsedFlowNodes(new Set(lineageParentIds))}
              onPick={setSelectedFowlForDetails}
              onShowFights={openFights}
              onOpenAsSire={(fowl) => openParentOffspringTree(fowl, 'sire')}
              onOpenAsDam={(fowl) => openParentOffspringTree(fowl, 'dam')}
              onViewAncestors={openAncestorsTab}
            />
          </section>
        )}

        {/* TAB 2: Full Siblings & Families */}
        {activeTab === 'families' && (
          <section className="space-y-4">
            {fullFamilies.length > 0 && (
              <div className="space-y-2" data-testid="family-type-summary">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {(['crisscross', 'outcross', 'others'] as const).map((type) => {
                    const item = familyTypeSummary[type];
                    const rate = item.stats.winRate;
                    return (
                      <div
                        key={type}
                        className="bg-card border-border rounded-lg border p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground text-[10px] font-black tracking-widest uppercase">
                            {FAMILY_PAIR_FILTER_LABELS[type]}
                          </span>
                          <span className="text-muted-foreground text-xs font-bold">
                            {item.pairs} {item.pairs === 1 ? 'pair' : 'pairs'}
                          </span>
                        </div>
                        <div className="mt-1 flex items-baseline gap-2">
                          <span className="text-card-foreground text-2xl font-black tabular-nums">
                            {rate === null ? '—%' : `${rate}%`}
                          </span>
                          {item.stats.isLowSample && (
                            <span className="text-muted-foreground rounded bg-black/5 px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase dark:bg-white/10">
                              {item.stats.sampleNote}
                            </span>
                          )}
                        </div>
                        <p className="text-muted-foreground text-xs font-semibold">
                          {item.fought} of {item.cocks} cocks fought ·{' '}
                          {`${item.stats.wins}W-${item.stats.losses}L`}
                        </p>
                      </div>
                    );
                  })}
                </div>
                <p className="text-muted-foreground text-[10px] font-semibold">
                  Small samples are not conclusive. Win rate excludes draws and counts cocks
                  only.
                </p>
              </div>
            )}

            {linked.length === 0 ? (
              <EmptyState
                title="No Lineage Data Yet"
                hint="Encode chickens with Cock (father) and Hen (mother) to start grouping families automatically."
              />
            ) : filteredFullFamilies.length === 0 && q ? (
              <SearchEmptyState query={search} onClear={() => setSearch('')} />
            ) : filteredFullFamilies.length === 0 && familyPairFilter !== 'all' ? (
              <EmptyState
                title={`No ${FAMILY_PAIR_FILTER_LABELS[familyPairFilter]} pairs found`}
                hint="Switch the Pair type filter to see other families."
              />
            ) : filteredFullFamilies.length === 0 ? (
              <EmptyState
                title="No Full-Sibling Families Found"
                hint="Chickens need at least one sibling with the same Cock (father) and Hen (mother) to form a family."
              />
            ) : (
              <div className="grid min-w-0 max-w-full grid-cols-1 items-stretch gap-5 md:grid-cols-2">
                {filteredFullFamilies.map((g, i) => {
                  const familyKey = `${nameKey(g[0].sire)}|||${nameKey(g[0].dam)}`;
                  const familyInfo = familyClassifications.get(familyKey);
                  const sireRecord = parentRecordOf(g[0], 'sire', fowls);
                  const damRecord = parentRecordOf(g[0], 'dam', fowls);
                  const crisscross =
                    familyInfo?.crisscross ??
                    classifyCrisscross(sireRecord, damRecord, fowls);
                  return (
                    <FamilyCard
                      key={familyKey}
                      g={g}
                      index={i}
                      getChildMatchStats={getChildMatchStats}
                      birdCodes={birdCodes}
                      setSelectedFowlForDetails={setSelectedFowlForDetails}
                      onShowFights={openFights}
                      fowls={fowls}
                      crisscross={crisscross}
                    />
                  );
                })}
              </div>
            )}

            {/* Optional pairing recommendation card at bottom of families */}
            {(() => {
              const rankedPairings = pairingAnalytics.ranked;
              if (rankedPairings.length === 0) return null;
              const best = rankedPairings[0];
              const worst = rankedPairings[rankedPairings.length - 1];
              const eliteCount = rankedPairings.filter((p) => p.decided >= 3 && p.winRate >= 70).length;
              const weakCount = rankedPairings.filter((p) => p.decided >= 3 && p.winRate < 50).length;
              return (
                <div className="mt-6 bg-gradient-to-r from-accent-soft to-background   border border-primary/20  rounded-lg p-5 sm:p-6 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 bg-primary text-primary-foreground rounded-md flex items-center justify-center">
                      <Trophy className="w-4 h-4" />
                    </span>
                    <div>
                      <h2 className="text-sm font-black text-card-foreground">Breeding Recommendation</h2>
                      <p className="text-xs text-muted-foreground font-semibold">Based on sibling and pairing performance data</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-card/80 border border-primary/20  rounded-lg p-3">
                      <p className="text-xs font-black text-success  uppercase tracking-widest">
                        <Trophy className="w-3 h-3 inline" /> Best Cross
                      </p>
                      <p className="text-sm font-black text-card-foreground mt-1">
                        {best.sire} × {best.dam}
                      </p>
                      <p className="text-xs font-bold text-primary ">
                        {best.winRate}% win rate · {best.wins}W-{best.losses}L
                      </p>
                    </div>
                    {eliteCount > 0 && (
                      <div className="bg-card/80 border border-primary/20  rounded-lg p-3">
                        <p className="text-xs font-black text-success  uppercase tracking-widest">
                          <CheckCircle className="w-3 h-3 inline" /> Elite Crosses
                        </p>
                        <p className="text-2xl font-black text-primary  mt-1">{eliteCount}</p>
                        <p className="text-xs font-bold text-muted-foreground">crosses with 70%+ win rate</p>
                      </div>
                    )}
                    {weakCount > 0 && (
                      <div className="bg-card/80 border border-loss/20  rounded-lg p-3">
                        <p className="text-xs font-black text-danger  uppercase tracking-widest">
                          <AlertTriangle className="w-3 h-3 inline" /> Avoid
                        </p>
                        <p className="text-sm font-black text-card-foreground mt-1">
                          {worst.sire} × {worst.dam}
                        </p>
                        <p className="text-xs font-bold text-danger ">
                          {worst.winRate}% win rate · Consider different pairing
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </section>
        )}

        {/* TAB 3: Sire Offspring Tree */}
        {activeTab === 'sire' && (
          <section className="space-y-4">
            {sireEntries.length === 0 ? (
              <EmptyState
                title="No offspring recorded for this Cock (father) yet"
                hint="Register a chicken with this Cock (father) selected to add the first offspring branch."
              />
            ) : filteredSireEntries.length === 0 && q ? (
              <SearchEmptyState query={search} onClear={() => setSearch('')} />
            ) : (
              renderParentTree(visibleSireEntries, 'sire')
            )}
          </section>
        )}

        {/* TAB 4: Dam Offspring Tree */}
        {activeTab === 'dam' && (
          <section className="space-y-4">
            {damEntries.length === 0 ? (
              <EmptyState
                title="No offspring recorded for this Hen (mother) yet"
                hint="Register a chicken with this Hen (mother) selected to add the first offspring branch."
              />
            ) : filteredDamEntries.length === 0 && q ? (
              <SearchEmptyState query={search} onClear={() => setSearch('')} />
            ) : (
              renderParentTree(visibleDamEntries, 'dam')
            )}
          </section>
        )}

        {/* TAB 5: Pedigree / Ancestors */}
        {activeTab === 'pedigree' && (
          <section className="space-y-4">
            {filteredPedigreeFowls.length === 0 && q ? (
              <SearchEmptyState query={search} onClear={() => setSearch('')} />
            ) : (
              <PedigreeTree
                fowls={filteredPedigreeFowls}
                codes={birdCodes}
                selectedId={selectedPedigreeId}
                onSelect={(f) => setSelectedPedigreeId(f.id)}
                onViewProfile={setSelectedFowlForDetails}
                canRegisterAncestor={true}
              />
            )}
          </section>
        )}
      </div>

    </div>
  );
}
