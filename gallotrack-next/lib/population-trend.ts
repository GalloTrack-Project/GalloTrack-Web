import type { FowlRecord, MatchRecord } from './types';
import { canFight, parseFowlDate } from './helpers';
import { computeWinRate } from './win-rate';
import { formatDate } from './i18n/formatters';
import type { AppLanguage } from './i18n/types';

export type PopulationBucket = 'monthly' | 'weekly';
export type PopulationWindow = 6 | 12 | 24 | 'all';
export type PopulationLabelMode = 'hatched' | 'onFarm';

export interface PopulationTrendPoint {
  key: string;
  label: string;
  start: Date;
  end: Date;
  /** Birds that hatched inside this bucket. */
  hatched: number;
  /** Birds present at the end of this bucket (running total or on-farm count). */
  population: number;
  matches: number;
  decided: number;
  wins: number;
  losses: number;
  winRate: number | null;
}

export interface PopulationTrendResult {
  points: PopulationTrendPoint[];
  bucket: PopulationBucket;
  defaultBucket: PopulationBucket;
  window: PopulationWindow;
  spanMonths: number;
  fallbackCount: number;
  hasEndDates: boolean;
  labelMode: PopulationLabelMode;
  canDraw: boolean;
  shortHistory: boolean;
  noDecidedFights: boolean;
  totalHatched: number;
  activeNow: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(value: Date): Date {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

function startOfMonth(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), 1);
}

function addMonths(value: Date, months: number): Date {
  return new Date(value.getFullYear(), value.getMonth() + months, 1);
}

function startOfWeek(value: Date): Date {
  const date = startOfDay(value);
  const day = date.getDay();
  const offset = day === 0 ? 6 : day - 1;
  date.setDate(date.getDate() - offset);
  return date;
}

function addDays(value: Date, days: number): Date {
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return date;
}

function monthDistance(from: Date, to: Date): number {
  return (to.getFullYear() * 12 + to.getMonth()) - (from.getFullYear() * 12 + from.getMonth());
}

function validDate(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return startOfDay(date);
}

function resolveStart(fowl: FowlRecord): { date: Date; source: 'birthdate' | 'created_at' } | null {
  const birth = parseFowlDate(fowl.birthdate);
  if (birth) return { date: startOfDay(birth), source: 'birthdate' };
  const created = validDate(fowl.created_at);
  if (created) return { date: created, source: 'created_at' };
  return null;
}

function resolveEnd(fowl: FowlRecord): Date | null {
  const candidates = [validDate(fowl.archive_date), validDate(fowl.death_date)].filter(
    (date): date is Date => date !== null,
  );
  if (candidates.length === 0) return null;
  return candidates.sort((a, b) => a.getTime() - b.getTime())[0];
}

function formatBucketLabel(start: Date, bucket: PopulationBucket, language: AppLanguage): string {
  return formatDate(
    start,
    language,
    bucket === 'monthly'
      ? { month: 'short', year: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' },
  );
}

function buildBuckets({
  bucket,
  window,
  now,
  earliest,
}: {
  bucket: PopulationBucket;
  window: PopulationWindow;
  now: Date;
  earliest: Date;
}): Array<{ start: Date; end: Date }> {
  if (bucket === 'monthly') {
    const end = addMonths(startOfMonth(now), 1);
    const requestedStart =
      window === 'all' ? startOfMonth(earliest) : addMonths(end, -window);
    const start =
      requestedStart < startOfMonth(earliest) ? startOfMonth(earliest) : requestedStart;
    const count = Math.max(1, monthDistance(start, end));
    return Array.from({ length: count }, (_, index) => {
      const bucketStart = addMonths(start, index);
      return { start: bucketStart, end: addMonths(bucketStart, 1) };
    });
  }

  const end = addDays(startOfWeek(now), 7);
  const requestedStart =
    window === 'all'
      ? startOfWeek(earliest)
      : addDays(end, -7 * Math.max(2, Math.round((window * 52) / 12)));
  const start =
    requestedStart < startOfWeek(earliest) ? startOfWeek(earliest) : requestedStart;
  const count = Math.max(1, Math.round((end.getTime() - start.getTime()) / (7 * DAY_MS)));
  return Array.from({ length: count }, (_, index) => {
    const bucketStart = addDays(start, index * 7);
    return { start: bucketStart, end: addDays(bucketStart, 7) };
  });
}

/**
 * Population trend derivation. Presentation only: no stored value is changed.
 * Population uses the hatch date, then created_at as a fallback. End dates are
 * used only when the record actually carries archive_date or death_date.
 */
export function buildPopulationTrend({
  fowls,
  matches,
  activeNow,
  now = new Date(),
  bucket,
  window = 12,
  language = 'en',
}: {
  fowls: FowlRecord[];
  matches: MatchRecord[];
  activeNow: number;
  now?: Date;
  bucket?: PopulationBucket;
  window?: PopulationWindow;
  language?: AppLanguage;
}): PopulationTrendResult {
  const startDates = fowls
    .map((fowl) => ({ fowl, start: resolveStart(fowl), end: resolveEnd(fowl) }))
    .filter((entry): entry is { fowl: FowlRecord; start: { date: Date; source: 'birthdate' | 'created_at' }; end: Date | null } => Boolean(entry.start));

  const earliest = startDates.reduce(
    (min, entry) => (entry.start.date < min ? entry.start.date : min),
    startDates[0]?.start.date ?? startOfDay(now),
  );
  const spanMonths = Math.max(
    1,
    monthDistance(startOfMonth(earliest), startOfMonth(startOfDay(now))) + 1,
  );
  const defaultBucket: PopulationBucket = spanMonths >= 6 ? 'monthly' : 'weekly';
  const selectedBucket = bucket ?? defaultBucket;
  const buckets = buildBuckets({ bucket: selectedBucket, window, now, earliest });

  const byId = new Map(fowls.map((fowl) => [fowl.id, fowl]));
  const points = buckets.map(({ start, end }) => {
    const hatched = startDates.filter(
      (entry) => entry.start.date >= start && entry.start.date < end,
    ).length;
    const population = startDates.filter((entry) => {
      if (entry.start.date >= end) return false;
      if (entry.end && entry.end < end) return false;
      return true;
    }).length;

    let wins = 0;
    let losses = 0;
    let decided = 0;
    let bucketMatches = 0;
    for (const match of matches) {
      const matchDate = validDate(match.date);
      if (!matchDate || matchDate < start || matchDate >= end) continue;
      if (match.fowl_id == null) continue;
      const fowl = byId.get(Number(match.fowl_id));
      if (!fowl || !canFight(fowl)) continue;
      bucketMatches += 1;
      const outcome = (match.outcome || '').trim().toLowerCase();
      if (outcome === 'win') {
        wins += 1;
        decided += 1;
      } else if (outcome === 'loss') {
        losses += 1;
        decided += 1;
      }
    }
    const stats = computeWinRate(wins, losses);
    return {
      key: start.toISOString().slice(0, 10),
      label: formatBucketLabel(start, selectedBucket, language),
      start,
      end,
      hatched,
      population,
      matches: bucketMatches,
      decided,
      wins,
      losses,
      winRate: stats.winRate,
    };
  });

  const fallbackCount = startDates.filter((entry) => entry.start.source === 'created_at').length;
  const hasEndDates = startDates.some((entry) => entry.end !== null);
  const noDecidedFights = points.every((point) => point.decided === 0);

  return {
    points,
    bucket: selectedBucket,
    defaultBucket,
    window,
    spanMonths,
    fallbackCount,
    hasEndDates,
    labelMode: hasEndDates ? 'onFarm' : 'hatched',
    canDraw: points.length >= 2 && startDates.length > 0,
    shortHistory: points.length >= 2 && points.length <= 3,
    noDecidedFights,
    totalHatched: startDates.length,
    activeNow,
  };
}
