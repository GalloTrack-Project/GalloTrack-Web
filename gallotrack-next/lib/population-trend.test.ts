import { describe, expect, it } from 'vitest';
import { buildPopulationTrend } from './population-trend';
import type { FowlRecord, MatchRecord } from './types';

const NOW = new Date('2026-12-08T12:00:00');
const DAY = 24 * 60 * 60 * 1000;

function fowl(partial: Partial<FowlRecord> & { id: number; name: string }): FowlRecord {
  return {
    breed: 'Hatch',
    gender: 'Rooster',
    status: 'Active',
    sire: '',
    dam: '',
    birthdate: '2026-01-01',
    ...partial,
  } as FowlRecord;
}

function match(partial: Partial<MatchRecord> & { id: number; fowl_id: number; date: string }): MatchRecord {
  return {
    entry_name: 'Bird',
    breed: 'Hatch',
    opponent: 'Opponent',
    location: 'Arena',
    type: 'Derby',
    outcome: 'Win',
    status: 'Verified',
    ...partial,
  } as MatchRecord;
}

function flockOverYears(): FowlRecord[] {
  return Array.from({ length: 15 }, (_, index) =>
    fowl({
      id: index + 1,
      name: `Bird ${index + 1}`,
      birthdate: `20${String(18 + Math.floor(index / 3)).padStart(2, '0')}-0${(index % 9) + 1}-15`,
    }),
  );
}

describe('buildPopulationTrend', () => {
  it('builds a multi-point monthly series for 15 chickens with birth dates over years', () => {
    const result = buildPopulationTrend({
      fowls: flockOverYears(),
      matches: [],
      activeNow: 15,
      now: NOW,
      window: 12,
    });

    expect(result.bucket).toBe('monthly');
    expect(result.points).toHaveLength(12);
    expect(result.points.at(-1)?.population).toBe(15);
    expect(result.points[0].population).toBeGreaterThan(0);
    expect(result.canDraw).toBe(true);
    expect(result.fallbackCount).toBe(0);
    expect(result.labelMode).toBe('hatched');
    expect(result.shortHistory).toBe(false);
  });

  it('counts new hatches per bucket separately from the running total', () => {
    const fowls = [
      fowl({ id: 1, name: 'Early Oct', birthdate: '2026-10-05' }),
      fowl({ id: 2, name: 'Late Oct', birthdate: '2026-10-20' }),
      fowl({ id: 3, name: 'Early Nov', birthdate: '2026-11-02' }),
    ];
    const result = buildPopulationTrend({
      fowls,
      matches: [],
      activeNow: 3,
      now: NOW,
      window: 6,
      bucket: 'monthly',
    });

    const oct = result.points.find((point) => point.label === 'Oct 2026');
    const nov = result.points.find((point) => point.label === 'Nov 2026');
    expect(oct?.hatched).toBe(2);
    expect(nov?.hatched).toBe(1);
    expect(nov?.population).toBe(3);
    expect(result.points.reduce((sum, point) => sum + point.hatched, 0)).toBe(3);
  });

  it('switches the label to chickens on the farm only when end dates exist', () => {
    const fowls = [
      fowl({ id: 1, name: 'Hatched', birthdate: '2025-01-01' }),
      fowl({ id: 2, name: 'Sold', birthdate: '2025-01-01', archive_date: '2026-06-01' }),
    ];
    const result = buildPopulationTrend({
      fowls,
      matches: [],
      activeNow: 1,
      now: NOW,
      window: 12,
    });

    expect(result.hasEndDates).toBe(true);
    expect(result.labelMode).toBe('onFarm');
    expect(result.points.at(-1)?.population).toBe(1);
  });

  it('falls back to created_at only for chickens without a valid birth date', () => {
    const fowls = [
      fowl({ id: 1, name: 'Birth date', birthdate: '2025-01-01' }),
      fowl({ id: 2, name: 'Fallback', birthdate: '', created_at: '2026-10-01T10:00:00Z' }),
      fowl({ id: 3, name: 'No date', birthdate: '', created_at: '' }),
    ];
    const result = buildPopulationTrend({
      fowls,
      matches: [],
      activeNow: 2,
      now: NOW,
      window: 12,
    });

    expect(result.fallbackCount).toBe(1);
    expect(result.totalHatched).toBe(2);
    expect(result.points.at(-1)?.population).toBe(2);
  });

  it('draws from two points and flags short history', () => {
    const fowls = [
      fowl({ id: 1, name: 'Older', birthdate: '', created_at: new Date(NOW.getTime() - 8 * DAY).toISOString() }),
    ];
    const result = buildPopulationTrend({
      fowls,
      matches: [],
      activeNow: 1,
      now: NOW,
      window: 'all',
    });

    expect(result.bucket).toBe('weekly');
    expect(result.points).toHaveLength(2);
    expect(result.canDraw).toBe(true);
    expect(result.shortHistory).toBe(true);
  });

  it('returns fewer than two points when all starts are in the current week', () => {
    const fowls = [
      fowl({ id: 1, name: 'Today', birthdate: '', created_at: NOW.toISOString() }),
    ];
    const result = buildPopulationTrend({
      fowls,
      matches: [],
      activeNow: 1,
      now: NOW,
      window: 'all',
    });

    expect(result.points).toHaveLength(1);
    expect(result.canDraw).toBe(false);
  });

  it('uses cocks only, excludes draws, leaves gaps, and marks small buckets', () => {
    const fowls = [
      fowl({ id: 1, name: 'Cock One', gender: 'Rooster' }),
      fowl({ id: 2, name: 'Cock Two', gender: 'Rooster' }),
      fowl({ id: 3, name: 'Hen One', gender: 'Hen' }),
    ];
    const matches = [
      ...Array.from({ length: 5 }, (_, index) =>
        match({ id: index + 1, fowl_id: 1, date: '2026-11-10', outcome: index === 4 ? 'Loss' : 'Win' }),
      ),
      match({ id: 20, fowl_id: 2, date: '2026-10-10', outcome: 'Win' }),
      match({ id: 21, fowl_id: 2, date: '2026-10-11', outcome: 'Loss' }),
      match({ id: 22, fowl_id: 1, date: '2026-09-10', outcome: 'Draw' }),
      match({ id: 23, fowl_id: 3, date: '2026-08-10', outcome: 'Win' }),
      match({ id: 24, fowl_id: 999, date: '2026-07-10', outcome: 'Win' }),
    ];
    const result = buildPopulationTrend({
      fowls,
      matches,
      activeNow: 3,
      now: NOW,
      window: 6,
      bucket: 'monthly',
    });

    const byLabel = Object.fromEntries(result.points.map((point) => [point.label, point]));
    const nov = byLabel['Nov 2026'];
    const oct = byLabel['Oct 2026'];
    const sep = byLabel['Sep 2026'];
    expect(nov.decided).toBe(5);
    expect(nov.winRate).toBe(80);
    expect(oct.decided).toBe(2);
    expect(oct.winRate).toBe(50);
    expect(sep.decided).toBe(0);
    expect(sep.winRate).toBeNull();
    expect(result.noDecidedFights).toBe(false);
  });

  it('reports no decided fights when the buckets only contain draws or non-cock rows', () => {
    const result = buildPopulationTrend({
      fowls: [fowl({ id: 1, name: 'Cock' }), fowl({ id: 2, name: 'Hen', gender: 'Hen' })],
      matches: [
        match({ id: 1, fowl_id: 1, date: '2026-11-10', outcome: 'Draw' }),
        match({ id: 2, fowl_id: 2, date: '2026-11-10', outcome: 'Win' }),
      ],
      activeNow: 2,
      now: NOW,
      window: 6,
      bucket: 'monthly',
    });

    expect(result.noDecidedFights).toBe(true);
  });
});
