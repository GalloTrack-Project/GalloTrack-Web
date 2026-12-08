'use client';

import React from 'react';
import Link from 'next/link';
import { CalendarClock } from 'lucide-react';
import ChickenPhoto from '@/components/ChickenPhoto';
import { formatDate, useT } from '@/lib/i18n';
import { nextMilestoneLabel } from '@/lib/notifications/format';
import type { MilestoneCardEntry, MilestoneCardSelection } from '@/lib/milestone-card';
import type { FowlRecord } from '@/lib/types';

export type FowlMilestoneEntry = MilestoneCardEntry & { fowl: FowlRecord };

function initials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function UpcomingMilestonesCard({
  selection,
  missingBirthdates,
  birdCodes,
}: {
  selection: MilestoneCardSelection<FowlMilestoneEntry>;
  missingBirthdates: number;
  birdCodes: Map<string, string>;
}) {
  const t = useT();

  const renderRow = ({ fowl: bird, info }: FowlMilestoneEntry, later: boolean) => {
    const code = birdCodes.get(String(bird.id)) || bird.bird_code || bird.chicken_code || '';
    const next = info.next;
    if (!next) return null;
    return (
      <div
        key={bird.id}
        className="border-border bg-muted/35 flex min-w-0 items-center gap-3 rounded-xl border p-2.5"
      >
        <ChickenPhoto
          name={bird.name}
          code={code}
          imageUrl={bird.image_url}
          photoPath={bird.photo_path}
          photoThumbPath={bird.photo_thumb_path}
          size={40}
          shape="square"
          interactive={false}
          showLightbox={false}
          fallback={
            <span className="text-muted-foreground font-mono text-xs font-black">
              {initials(bird.name)}
            </span>
          }
        />
        <div className="min-w-0 flex-1">
          <p className="text-card-foreground text-sm font-black break-words">
            {bird.name}
            {code && <span className="text-muted-foreground ml-1 font-mono text-xs">{code}</span>}
          </p>
          <p className="text-muted-foreground text-xs font-semibold break-words">
            {nextMilestoneLabel(next, t, 'becomes')}
          </p>
        </div>
        <span
          className={
            later
              ? 'border-border bg-muted text-muted-foreground shrink-0 rounded-full border px-2 py-1 text-xs font-black'
              : 'border-accent/20 bg-accent-soft text-accent shrink-0 rounded-full border px-2 py-1 text-xs font-black'
          }
        >
          {formatDate(next.date, t.language, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}
        </span>
      </div>
    );
  };

  return (
    <div className="mt-3 space-y-2">
      {selection.visible.length === 0 ? (
        <div
          data-testid="dashboard-milestones-empty"
          className="border-border bg-muted/25 flex items-start gap-2.5 rounded-xl border p-3"
        >
          <CalendarClock
            className="text-muted-foreground mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-card-foreground text-xs font-black break-words">
              {missingBirthdates > 0
                ? t('heritage.addBirthDatesToSeeMilestones')
                : t('heritage.allChickensFullyMature')}
            </p>
            {missingBirthdates > 0 && (
              <Link
                href="/profiling?tab=form"
                className="text-accent mt-1 inline-flex min-h-11 items-center text-xs font-black underline underline-offset-2"
              >
                {t('heritage.addBirthDatesLink')}
              </Link>
            )}
          </div>
        </div>
      ) : (
        <>
          {selection.visibleSoon.length > 0 && (
            <p className="text-muted-foreground text-[10px] font-black tracking-widest uppercase">
              {t('heritage.next30Days')}
            </p>
          )}
          {selection.visibleSoon.map((entry) => renderRow(entry, false))}
          {selection.later.length > 0 && (
            <p className="text-muted-foreground pt-1 text-[10px] font-black tracking-widest uppercase">
              {t('heritage.comingUpLater')}
            </p>
          )}
          {selection.later.map((entry) => renderRow(entry, true))}
        </>
      )}
    </div>
  );
}

export default UpcomingMilestonesCard;
