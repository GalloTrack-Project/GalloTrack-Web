'use client';

import React from 'react';
import Link from 'next/link';
import { Line } from 'react-chartjs-2';
import { RefreshCw, TrendingUp } from 'lucide-react';
import type { ChartTokens } from '@/lib/chart-tokens';
import { withAlpha } from '@/lib/chart-tokens';
import { useT } from '@/lib/i18n';
import type { FowlRecord, MatchRecord } from '@/lib/types';
import {
  buildPopulationTrend,
  type PopulationBucket,
  type PopulationWindow,
} from '@/lib/population-trend';
import { cn } from '@/components/ui/utils';

const WINDOWS: PopulationWindow[] = [6, 12, 24, 'all'];

type PopulationSeries = 'new' | 'total';

export type PopulationTrendCardProps = {
  activeCount: number;
  fowls: FowlRecord[];
  matchHistory: MatchRecord[];
  chart: ChartTokens;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  now?: Date;
};

function windowLabel(key: PopulationWindow, t: ReturnType<typeof useT>): string {
  if (key === 'all') return t('heritage.windowAll');
  if (key === 6) return t('heritage.window6Months');
  if (key === 24) return t('heritage.window24Months');
  return t('heritage.window12Months');
}

export function PopulationTrendCard({
  activeCount,
  fowls,
  matchHistory,
  chart,
  loading = false,
  error = null,
  onRetry,
  now,
}: PopulationTrendCardProps) {
  const t = useT();
  const [windowMonths, setWindowMonths] = React.useState<PopulationWindow>(12);
  const [bucketOverride, setBucketOverride] = React.useState<PopulationBucket | null>(null);
  const [series, setSeries] = React.useState<PopulationSeries>('new');

  const trend = React.useMemo(
    () =>
      buildPopulationTrend({
        fowls,
        matches: matchHistory,
        activeNow: activeCount,
        now,
        bucket: bucketOverride ?? undefined,
        window: windowMonths,
        language: t.language,
      }),
    [fowls, matchHistory, activeCount, now, bucketOverride, windowMonths, t.language],
  );

  const tableId = `${React.useId()}-population-data`;
  const seriesLabel =
    series === 'new'
      ? trend.bucket === 'monthly'
        ? t('heritage.chickensHatchedPerMonth')
        : t('heritage.chickensHatchedPerWeek')
      : trend.labelMode === 'onFarm'
        ? t('heritage.chickensOnFarm')
        : t('heritage.chickensHatchedCumulative');
  const seriesValues = trend.points.map((point) =>
    series === 'new' ? point.hatched : point.population,
  );
  const noHatchesInWindow =
    series === 'new' && trend.points.every((point) => point.hatched === 0);
  const basisLabel =
    trend.fallbackCount > 0
      ? t('heritage.basedOnHatchDateFallback', { count: trend.fallbackCount })
      : t('heritage.basedOnHatchDate');
  const showWinRate = !trend.noDecidedFights;

  const pointBackground = trend.points.map((point) =>
    point.winRate === null || point.decided < 5 ? 'transparent' : chart.warning,
  );
  const pointBorder = trend.points.map((point) =>
    point.winRate === null ? 'transparent' : chart.warning,
  );
  const pointRadius = trend.points.map((point) => (point.winRate === null ? 0 : 4));

  return (
    <section
      data-testid="population-trend-card"
      className="border-border bg-card flex min-w-0 flex-col rounded-2xl border p-4 shadow-sm sm:p-5 lg:col-span-4"
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="bg-accent-soft text-accent flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-card-foreground text-sm font-black break-words">
              {t('heritage.populationPerformance')}
            </h3>
            <p className="text-muted-foreground mt-0.5 text-xs font-semibold break-words">
              {basisLabel}
            </p>
          </div>
        </div>
        <span
          data-testid="population-active-now"
          className="border-border bg-muted/40 text-muted-foreground shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-black tabular-nums"
        >
          {t('heritage.activeNow', { count: activeCount })}
        </span>
      </div>

      {loading ? (
        <div
          data-testid="population-trend-loading"
          role="status"
          aria-live="polite"
          className="mt-4 min-h-[14rem] animate-pulse motion-reduce:animate-none"
        >
          <span className="sr-only">{t('heritage.populationLoading')}</span>
          <div className="bg-muted h-3 w-28 rounded-full" />
          <div className="bg-muted mt-5 h-48 rounded-xl" />
        </div>
      ) : error ? (
        <div
          data-testid="population-trend-error"
          role="alert"
          className="mt-4 flex min-h-[14rem] flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-center text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <p className="text-sm font-black break-words">{t('heritage.populationError')}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="border-border bg-card text-foreground hover:bg-muted inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-xs font-black"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t('common.retry')}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="mt-3 flex min-w-0 flex-wrap items-end justify-between gap-2">
            <p className="text-card-foreground min-w-0 text-sm font-black break-words">
              {seriesLabel}
            </p>
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label={t('heritage.seriesSelectorLabel')}
            >
              {(['new', 'total'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setSeries(value)}
                  aria-pressed={series === value}
                  className={cn(
                    'min-h-11 rounded-md border px-2.5 text-xs font-black transition-colors',
                    series === value
                      ? 'border-primary bg-accent-soft text-primary'
                      : 'border-border bg-card text-muted-foreground hover:bg-muted',
                  )}
                >
                  {value === 'new' ? t('heritage.seriesNew') : t('heritage.seriesTotal')}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t('heritage.bucketSelectorLabel')}>
            {(['monthly', 'weekly'] as const).map((bucket) => (
              <button
                key={bucket}
                type="button"
                onClick={() => setBucketOverride(bucket)}
                aria-pressed={trend.bucket === bucket}
                className={cn(
                  'min-h-11 rounded-md border px-2.5 text-xs font-black transition-colors',
                  trend.bucket === bucket
                    ? 'border-primary bg-accent-soft text-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted',
                )}
              >
                {bucket === 'monthly' ? t('heritage.monthly') : t('heritage.weekly')}
              </button>
            ))}
          </div>

          <div
            className="mt-2 flex flex-wrap gap-1.5"
            role="group"
            aria-label={t('heritage.rangeSelectorLabel')}
          >
            {WINDOWS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setWindowMonths(value)}
                aria-pressed={windowMonths === value}
                className={cn(
                  'min-h-11 rounded-md border px-2.5 text-xs font-black tabular-nums transition-colors',
                  windowMonths === value
                    ? 'border-primary bg-accent-soft text-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted',
                )}
              >
                {windowLabel(value, t)}
              </button>
            ))}
          </div>

          {!trend.canDraw ? (
            <div
              data-testid="population-trend-empty"
              className="border-border bg-muted/25 mt-3 rounded-xl border p-4 text-center"
            >
              <TrendingUp className="text-muted-foreground mx-auto mb-1.5 h-5 w-5" aria-hidden="true" />
              <p className="text-card-foreground text-xs font-black break-words">
                {t('heritage.trendEmptyMessage')}
              </p>
              <Link
                href="/profiling?tab=cocks"
                className="text-accent mt-2 inline-flex min-h-11 items-center text-xs font-black underline underline-offset-2"
              >
                {t('heritage.trendEmptyLink')}
              </Link>
            </div>
          ) : (
            <div
              data-testid="population-trend-chart"
              className="mx-auto mt-3 w-full min-w-0 max-w-2xl"
            >
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: chart.success }} />
                  {seriesLabel}
                </span>
                {showWinRate && (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: chart.warning }} />
                    {t('heritage.winRateTrend')}
                  </span>
                )}
                {trend.shortHistory && (
                  <span data-testid="population-short-history">
                    {t('heritage.shortHistory', { count: trend.points.length })}
                  </span>
                )}
                {!showWinRate && (
                  <span data-testid="population-no-decided-fights">
                    {t('heritage.noDecidedFightsYet')}
                  </span>
                )}
              </div>

              <div
                className="h-56 min-w-0 sm:h-64 md:h-72 lg:h-56"
                role="img"
                aria-label={`${t('heritage.populationPerformance')}. ${basisLabel}`}
                aria-describedby={tableId}
              >
                <Line
                  data={{
                    labels: trend.points.map((point) => point.label),
                    datasets: [
                      {
                        label: seriesLabel,
                        data: seriesValues,
                        borderColor: chart.success,
                        backgroundColor: withAlpha(chart.success, 0.16),
                        fill: true,
                        borderWidth: 2.5,
                        pointRadius: 3,
                        pointHoverRadius: 5,
                        tension: 0.35,
                      },
                      ...(showWinRate
                        ? [
                            {
                              label: t('heritage.winRateTrend'),
                              data: trend.points.map((point) => point.winRate),
                              borderColor: chart.warning,
                              backgroundColor: withAlpha(chart.warning, 0.06),
                              fill: false,
                              borderWidth: 2,
                              borderDash: [5, 4],
                              pointRadius,
                              pointHoverRadius: 5,
                              pointBackgroundColor: pointBackground,
                              pointBorderColor: pointBorder,
                              pointBorderWidth: 2,
                              spanGaps: false,
                              tension: 0.35,
                              yAxisID: 'y1',
                            },
                          ]
                        : []),
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                      legend: { display: false },
                      tooltip: {
                        backgroundColor: chart.card,
                        titleColor: chart.foreground,
                        bodyColor: chart.foreground,
                        borderColor: chart.border,
                        borderWidth: 1,
                        callbacks: {
                          label: (context) => {
                            const point = trend.points[context.dataIndex];
                            if (!point) return '';
                            if (context.datasetIndex === 0) {
                              return `${seriesLabel}: ${seriesValues[context.dataIndex] ?? 0}`;
                            }
                            return point.winRate === null
                              ? `${t('heritage.winRateTrend')}: ${t('heritage.noDecidedFightsYet')}`
                              : `${t('heritage.winRateTrend')}: ${point.winRate}%`;
                          },
                          afterBody: (items) => {
                            const point = trend.points[items[0]?.dataIndex ?? -1];
                            if (!point) return [];
                            return [
                              point.decided === 1
                                ? t('heritage.decidedFightsOne')
                                : t('heritage.decidedFights', { count: point.decided }),
                            ];
                          },
                        },
                      },
                    },
                    scales: {
                      x: {
                        grid: { display: false },
                        ticks: {
                          color: chart.mutedForeground,
                          font: { size: 9, weight: 'bold' },
                          maxRotation: 0,
                          autoSkip: true,
                        },
                        title: {
                          display: true,
                          text:
                            trend.bucket === 'monthly'
                              ? t('heritage.chartAxisMonth')
                              : t('heritage.chartAxisWeek'),
                          color: chart.mutedForeground,
                          font: { size: 9, weight: 'bold' },
                        },
                      },
                      y: {
                        beginAtZero: true,
                        grid: { color: withAlpha(chart.mutedForeground, 0.2) },
                        ticks: {
                          color: chart.mutedForeground,
                          font: { size: 9, weight: 'bold' },
                          precision: 0,
                        },
                        title: {
                          display: true,
                          text: t('heritage.chartAxisChickens'),
                          color: chart.mutedForeground,
                          font: { size: 9, weight: 'bold' },
                        },
                      },
                      ...(showWinRate
                        ? {
                            y1: {
                              beginAtZero: true,
                              max: 100,
                              position: 'right' as const,
                              grid: { drawOnChartArea: false },
                              ticks: {
                                color: chart.warning,
                                callback: (value: string | number) => `${value}%`,
                                font: { size: 9, weight: 'bold' },
                              },
                              title: {
                                display: true,
                                text: t('heritage.chartAxisWinRate'),
                                color: chart.mutedForeground,
                                font: { size: 9, weight: 'bold' },
                              },
                            },
                          }
                        : {}),
                    },
                  }}
                />
              </div>

              <ul className="sr-only" aria-label={t('heritage.populationPerformance')}>
                {trend.points.map((point, index) => (
                  <li key={point.key}>
                    <button
                      type="button"
                      aria-label={`${point.label}: ${seriesLabel} ${seriesValues[index]}; ${
                        point.winRate === null
                          ? t('heritage.noDecidedFightsYet')
                          : `${point.winRate}%`
                      }; ${
                        point.decided === 1
                          ? t('heritage.decidedFightsOne')
                          : t('heritage.decidedFights', { count: point.decided })
                      }`}
                    >
                      {point.label}
                    </button>
                  </li>
                ))}
              </ul>

              <p className="text-muted-foreground mt-2 text-[11px] font-semibold break-words">
                {series === 'new'
                  ? t('heritage.populationChartBasisNew')
                  : trend.labelMode === 'onFarm'
                    ? t('heritage.populationChartBasisFarm')
                    : t('heritage.populationChartBasisHatch')}
              </p>
              {noHatchesInWindow && (
                <p
                  data-testid="population-no-hatches"
                  className="text-muted-foreground mt-1 text-[11px] font-semibold break-words"
                >
                  {t('heritage.noHatchesInWindow')}
                </p>
              )}

              <table id={tableId} className="sr-only">
                <caption>{t('heritage.populationPerformance')}</caption>
                <thead>
                  <tr>
                    <th scope="col">
                      {trend.bucket === 'monthly'
                        ? t('heritage.chartAxisMonth')
                        : t('heritage.chartAxisWeek')}
                    </th>
                    <th scope="col">{seriesLabel}</th>
                    <th scope="col">{t('heritage.winRateTrend')}</th>
                    <th scope="col">{t('heritage.decidedFightsLabel')}</th>
                  </tr>
                </thead>
                <tbody>
                  {trend.points.map((point, index) => (
                    <tr key={point.key}>
                      <th scope="row">{point.label}</th>
                      <td>{seriesValues[index]}</td>
                      <td>{point.winRate === null ? '—' : `${point.winRate}%`}</td>
                      <td>{point.decided}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
