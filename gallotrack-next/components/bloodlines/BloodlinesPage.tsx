'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Dna, RotateCcw } from 'lucide-react';
import PageBanner from '@/components/layout/PageBanner';
import { Breadcrumbs, Skeleton } from '@/components/ui';
import { useFowl } from '@/lib/contexts/fowl-context';
import { useT } from '@/lib/i18n';
import { strainChickenCountLabel } from '@/lib/dashboard-bloodlines';
import {
  buildBloodlineDirectory,
  type BloodlineDirectoryRow,
} from '@/lib/bloodline-directory';
import { strainColor } from '@/lib/theme/heritage';

type Translator = ReturnType<typeof useT>;

function winRecordLabel(row: BloodlineDirectoryRow, t: Translator): string {
  if (!row.hasMatches) return t('bloodlines.noMatches');
  const record =
    row.draws > 0
      ? t('bloodlines.winLossDraw', {
          wins: row.wins,
          losses: row.losses,
          draws: row.draws,
        })
      : t('bloodlines.winLoss', { wins: row.wins, losses: row.losses });
  return row.winRate === null
    ? record
    : `${record} · ${t('bloodlines.winRateLabel', { rate: row.winRate })}`;
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="border-border bg-muted/25 min-w-0 rounded-lg border px-2.5 py-2">
      <dt className="text-muted-foreground text-[10px] font-black tracking-wide uppercase break-words">
        {label}
      </dt>
      <dd className="text-card-foreground mt-0.5 text-sm font-black break-words">{value}</dd>
    </div>
  );
}

function StrainCard({ row }: { row: BloodlineDirectoryRow }) {
  const t = useT();
  const href = `/catalog?strain=${encodeURIComponent(row.strain)}`;
  const linkLabel =
    row.total === 1
      ? t('bloodlines.viewChickensOne', { strain: row.strain })
      : t('bloodlines.viewChickens', { count: row.total, strain: row.strain });

  return (
    <article className="border-border bg-card flex min-w-0 flex-col rounded-2xl border p-4 shadow-sm">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-card-foreground text-base font-black break-words">{row.strain}</h3>
          <p className="text-muted-foreground mt-0.5 text-xs font-semibold break-words">
            {strainChickenCountLabel(row.total, t)}
          </p>
        </div>
        <span
          aria-hidden="true"
          className="mt-1 h-1.5 w-12 shrink-0 rounded-full"
          style={{ backgroundColor: strainColor(row.strain) }}
        />
      </div>

      <dl className="mt-3 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
        <Stat label={t('bloodlines.cocks')} value={row.cocks} />
        <Stat label={t('bloodlines.hens')} value={row.hens} />
        <Stat label={t('bloodlines.offspring')} value={row.offspring} />
        <Stat label={t('bloodlines.purebred')} value={row.purebred} />
        <Stat label={t('bloodlines.crossbred')} value={row.crossbred} />
        <Stat label={t('bloodlines.active')} value={row.active} />
        <Stat label={t('bloodlines.archived')} value={row.archived} />
        <Stat label={t('bloodlines.unverified')} value={row.unverified} />
        <Stat label={t('bloodlines.winRecord')} value={winRecordLabel(row, t)} />
      </dl>

      <Link
        href={href}
        aria-label={linkLabel}
        className="text-accent focus-visible:ring-brand-orange mt-3 inline-flex min-h-11 items-center gap-1.5 self-start text-xs font-black uppercase hover:underline focus-visible:ring-2 focus-visible:outline-none"
      >
        {t('bloodlines.viewInventory')}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </article>
  );
}

export function BloodlinesPage() {
  const t = useT();
  const { fowls, matchHistory, loading, loadError, fetchDatabaseResources } = useFowl();
  const rows = React.useMemo(
    () => buildBloodlineDirectory(fowls, matchHistory),
    [fowls, matchHistory],
  );

  return (
    <div className="animate-fadeIn min-w-0 space-y-4 pb-[calc(65px+env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6">
      <Breadcrumbs
        className="px-1 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center"
        items={[
          { label: t('bloodlines.dashboard'), href: '/dashboard' },
          { label: t('bloodlines.title') },
        ]}
      />

      <PageBanner
        icon={Dna}
        title={t('bloodlines.title')}
        subtitle={t('bloodlines.subtitle')}
        imageSrc="/images/hero-farm.jpg"
      />

      {loading ? (
        <section aria-busy="true" className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
          <p role="status" className="sr-only">
            {t('bloodlines.loading')}
          </p>
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="border-border bg-card rounded-2xl border p-4 shadow-sm">
              <Skeleton className="h-5 w-32 rounded-full" />
              <Skeleton className="mt-2 h-4 w-20 rounded-full" />
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Array.from({ length: 6 }).map((__, statIndex) => (
                  <Skeleton key={statIndex} className="h-12 rounded-lg" />
                ))}
              </div>
            </div>
          ))}
        </section>
      ) : loadError ? (
        <div
          role="alert"
          className="border-border bg-card flex min-w-0 flex-col items-start gap-3 rounded-2xl border p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-card-foreground text-sm font-bold break-words">
            {t('bloodlines.loadError')}
          </p>
          <button
            type="button"
            onClick={() => void fetchDatabaseResources()}
            className="border-border bg-card text-foreground hover:bg-muted focus-visible:ring-focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-xs font-black focus-visible:ring-2 focus-visible:outline-none"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t('common.retry')}
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="border-border bg-card mx-auto max-w-xl rounded-2xl border p-6 text-center shadow-sm">
          <Dna className="text-muted-foreground mx-auto h-6 w-6" aria-hidden="true" />
          <h2 className="text-card-foreground mt-3 text-base font-black break-words">
            {t('bloodlines.noBloodlines')}
          </h2>
          <p className="text-muted-foreground mx-auto mt-1 max-w-md text-sm font-semibold break-words">
            {t('bloodlines.noBloodlinesBody')}
          </p>
          <Link
            href="/profiling?tab=form"
            className="bg-brand text-brand-foreground hover:bg-brand-strong focus-visible:ring-focus-ring mt-4 inline-flex min-h-11 items-center rounded-full px-4 text-xs font-black focus-visible:ring-2 focus-visible:outline-none"
          >
            {t('bloodlines.registerChicken')}
          </Link>
        </div>
      ) : (
        <section aria-labelledby="bloodlines-list-title" className="min-w-0 space-y-3">
          <h2
            id="bloodlines-list-title"
            className="text-muted-foreground px-1 text-[11px] font-black tracking-widest uppercase"
          >
            {t('bloodlines.listTitle')}
          </h2>
          <ul className="grid min-w-0 grid-cols-1 items-start gap-3 xl:grid-cols-2">
            {rows.map((row) => (
              <li key={row.strain} className="min-w-0">
                <StrainCard row={row} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default BloodlinesPage;
