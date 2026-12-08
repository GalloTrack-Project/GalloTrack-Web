import { describe, expect, it } from 'vitest';
import { buildBloodlineDirectory } from './bloodline-directory';
import { buildStrainSummaries } from './dashboard-bloodlines';
import type { FowlRecord, MatchRecord } from './types';

function fowl(partial: Partial<FowlRecord> & { id: number; name: string }): FowlRecord {
  return {
    breed: 'Lemon',
    gender: 'Rooster',
    status: 'Active',
    sire: '',
    dam: '',
    ...partial,
  } as FowlRecord;
}

function match(partial: Partial<MatchRecord> & { fowl_id: number }): MatchRecord {
  return {
    outcome: 'win',
    date: '2026-01-01',
    ...partial,
  } as MatchRecord;
}

describe('buildBloodlineDirectory', () => {
  const fowls = [
    fowl({ id: 1, name: 'Lemon Cock', breed: 'Lemon', image_url: 'https://example.test/1.jpg' }),
    fowl({ id: 2, name: 'Lemon Hen', breed: 'Lemon', gender: 'Hen' }),
    fowl({ id: 3, name: 'Lemon Archived', breed: 'Lemon', status: 'Archived' }),
    fowl({ id: 4, name: 'Sweater Cock', breed: 'Sweater' }),
    fowl({
      id: 5,
      name: 'Sweater Offspring',
      breed: 'Sweater',
      gender: 'Hen',
      sire: 'Sweater Cock',
      dam: '',
    }),
    fowl({ id: 6, name: 'Mixed Bird', breed: 'Lemon, Sweater' }),
  ];

  const matches = [
    match({ fowl_id: 1, outcome: 'win' }),
    match({ fowl_id: 1, outcome: 'loss', date: '2026-01-02' }),
    match({ fowl_id: 1, outcome: 'draw', date: '2026-01-03' }),
    match({ fowl_id: 2, outcome: 'win' }),
    match({ fowl_id: 6, outcome: 'win' }),
  ];

  it('aggregates totals, sex, status, offspring and fight record per strain', () => {
    const rows = buildBloodlineDirectory(fowls, matches);
    const lemon = rows.find((row) => row.strain === 'Lemon');
    const sweater = rows.find((row) => row.strain === 'Sweater');

    expect(lemon).toMatchObject({
      total: 4,
      cocks: 3,
      hens: 1,
      offspring: 0,
      active: 3,
      archived: 1,
      wins: 2,
      losses: 1,
      draws: 1,
      decided: 3,
      winRate: 67,
      hasMatches: true,
    });
    expect(sweater).toMatchObject({
      total: 3,
      cocks: 2,
      hens: 1,
      offspring: 1,
      active: 3,
      archived: 0,
      wins: 1,
      losses: 0,
      hasMatches: true,
      winRate: 100,
    });
  });

  it('counts a multi-strain bird in each strain and sorts by chickens then name', () => {
    const rows = buildBloodlineDirectory(fowls, matches);
    expect(rows.map((row) => row.strain)).toEqual(['Lemon', 'Sweater']);
    expect(rows.map((row) => row.total)).toEqual([4, 3]);
  });

  it('excludes hen and orphan matches from the strain fight record', () => {
    const rows = buildBloodlineDirectory(
      [fowl({ id: 1, name: 'Cock', breed: 'Hatch' }), fowl({ id: 2, name: 'Hen', gender: 'Hen', breed: 'Hatch' })],
      [
        match({ fowl_id: 1, outcome: 'win' }),
        match({ fowl_id: 2, outcome: 'win' }),
        { fowl_id: null, outcome: 'loss', date: '2026-01-01' } as MatchRecord,
      ],
    );
    expect(rows[0].wins).toBe(1);
    expect(rows[0].losses).toBe(0);
    expect(rows[0].decided).toBe(1);
  });

  it('matches the dashboard card active counts for the same flock', () => {
    const active = fowls.filter((bird) => bird.status === 'Active');
    const cardCounts = new Map(
      buildStrainSummaries(active).map((summary) => [summary.strain, summary.count]),
    );
    const rows = buildBloodlineDirectory(fowls, matches);
    rows.forEach((row) => {
      expect(row.active).toBe(cardCounts.get(row.strain));
    });
  });

  it('returns no rows when nothing declares a breed', () => {
    expect(buildBloodlineDirectory([], [])).toEqual([]);
  });
});
