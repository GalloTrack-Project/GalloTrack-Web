import { describe, expect, it } from 'vitest';
import { milestoneCardSubtitle, isMilestoneSoon, selectUpcomingMilestoneCard } from './milestone-card';
import { translate } from './i18n';

function entry(daysUntil: number | null, id: number) {
  return {
    id,
    info: {
      next:
        daysUntil === null
          ? null
          : { daysUntil, stage: 'Stag', date: '2026-12-31' },
    },
  };
}

describe('selectUpcomingMilestoneCard', () => {
  it('counts the next 30 days and lists the nearest four future changes', () => {
    const entries = [
      entry(3, 1),
      entry(7, 2),
      entry(30, 3),
      entry(31, 4),
      entry(150, 5),
      entry(null, 6),
    ];
    const result = selectUpcomingMilestoneCard(entries);
    expect(result.totalSoon).toBe(3);
    expect(result.visible.map((item) => item.id)).toEqual([1, 2, 3, 4]);
    expect(result.visibleSoon.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(result.later.map((item) => item.id)).toEqual([4]);
    expect(result.next?.id).toBe(1);
  });

  it('fills the card with later changes when nothing is within 30 days', () => {
    const entries = [entry(64, 1), entry(94, 2), entry(125, 3), entry(200, 4), entry(300, 5)];
    const result = selectUpcomingMilestoneCard(entries);
    expect(result.totalSoon).toBe(0);
    expect(result.visibleSoon).toEqual([]);
    expect(result.visible.map((item) => item.id)).toEqual([1, 2, 3, 4]);
    expect(result.next?.id).toBe(1);
  });

  it('caps the visible rows at four and keeps the 30-day count accurate', () => {
    const entries = Array.from({ length: 7 }, (_, index) => entry(index + 1, index + 1));
    const result = selectUpcomingMilestoneCard(entries);
    expect(result.totalSoon).toBe(7);
    expect(result.visible).toHaveLength(4);
    expect(result.later).toEqual([]);
  });

  it('reports no future milestone when every chicken is mature or has no birth date', () => {
    const result = selectUpcomingMilestoneCard([entry(null, 1), entry(null, 2)]);
    expect(result.totalSoon).toBe(0);
    expect(result.totalFuture).toBe(0);
    expect(result.visible).toEqual([]);
    expect(result.hasFuture).toBe(false);
    expect(result.next).toBeNull();
  });

  it('matches the subtitle to the visible list', () => {
    const t = (key: Parameters<typeof translate>[0], params?: Record<string, string | number>) =>
      translate(key, 'en', params);
    expect(isMilestoneSoon(entry(0, 0))).toBe(true);
    expect(isMilestoneSoon(entry(30, 0))).toBe(true);
    expect(isMilestoneSoon(entry(31, 0))).toBe(false);
    expect(isMilestoneSoon(entry(-1, 0))).toBe(false);
    expect(isMilestoneSoon(entry(null, 0))).toBe(false);

    const soon = selectUpcomingMilestoneCard([entry(7, 1), entry(14, 2)]);
    expect(milestoneCardSubtitle(soon, t)).toBe('2 in the next 30 days');

    const later = selectUpcomingMilestoneCard([entry(64, 1), entry(94, 2)]);
    expect(milestoneCardSubtitle(later, t)).toBe('Next stage change in 64 days');

    expect(milestoneCardSubtitle(selectUpcomingMilestoneCard([entry(null, 1)]), t)).toBe(
      'All chickens are fully mature',
    );
  });
});
