import type { TranslationKey } from './i18n';

export type MilestoneCardEntry = {
  info: {
    next: { daysUntil: number; stage: string; date: Date | string } | null;
  };
};

export type MilestoneCardSelection<T extends MilestoneCardEntry> = {
  totalSoon: number;
  totalFuture: number;
  visibleSoon: T[];
  later: T[];
  visible: T[];
  next: T | null;
  hasFuture: boolean;
};

export function isMilestoneSoon(entry: MilestoneCardEntry): boolean {
  const next = entry.info.next;
  return Boolean(next && next.daysUntil >= 0 && next.daysUntil <= 30);
}

/**
 * Shared next-stage selection used by the Dashboard card and the Milestones
 * page. The first four rows are the nearest future stage changes; the 30-day
 * count only describes the subset that is genuinely within 30 days.
 */
export function selectUpcomingMilestoneCard<T extends MilestoneCardEntry>(
  entries: T[],
  limit = 4,
): MilestoneCardSelection<T> {
  const future = entries
    .filter(
      (entry): entry is T & { info: { next: NonNullable<T['info']['next']> } } =>
        entry.info.next !== null && entry.info.next.daysUntil >= 0,
    )
    .sort((a, b) => a.info.next.daysUntil - b.info.next.daysUntil);

  const soon = future.filter((entry) => isMilestoneSoon(entry));
  const later = future.filter((entry) => entry.info.next.daysUntil > 30);
  const visibleSoon = soon.slice(0, limit);
  const laterSlots = Math.max(0, limit - visibleSoon.length);

  return {
    totalSoon: soon.length,
    totalFuture: future.length,
    visibleSoon,
    later: later.slice(0, laterSlots),
    visible: [...visibleSoon, ...later.slice(0, laterSlots)],
    next: future[0] ?? null,
    hasFuture: future.length > 0,
  };
}

export function milestoneCardSubtitle<T extends MilestoneCardEntry>(
  selection: MilestoneCardSelection<T>,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): string {
  if (selection.totalSoon > 0) {
    return t('dashboard.inNext30Days', { count: selection.totalSoon });
  }
  const days = selection.next?.info.next?.daysUntil;
  if (days != null) {
    return days === 1
      ? t('heritage.nextStageChangeInDaysOne')
      : t('heritage.nextStageChangeInDays', { days });
  }
  return t('heritage.allChickensFullyMature');
}
