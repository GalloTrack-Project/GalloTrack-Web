'use client';

import React from 'react';
import { CircleHelp, Mars, Venus } from 'lucide-react';
import type { FowlRecord } from '@/lib/types';
import { canFight, sexLabel } from '@/lib/helpers';
import type { WinRateStats } from '@/lib/win-rate';
import ChickenPhoto from '@/components/ChickenPhoto';
import CrisscrossBadge from '@/components/CrisscrossBadge';
import type { CrisscrossClassification } from '@/lib/lineage';
import { useT } from '@/lib/i18n';
import { featherColorOf } from '@/lib/lineage-filters';
import LineageRecordPill from './LineageRecordPill';
import LineageStatusBadge from './LineageStatusBadge';

export const STATUS_DOT: Record<string, string> = {
  Active: 'bg-win',
  Archived: 'bg-low-sample',
  Deceased: 'bg-loss',
};

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function recordLabel(stats?: WinRateStats): string {
  if (!stats || stats.total === 0) return 'No fights';
  const draw = stats.draws > 0 ? `-${stats.draws}D` : '';
  const rate = stats.winRate === null ? '—' : `${stats.winRate}%`;
  return `${stats.wins}W-${stats.losses}L${draw} · ${rate}`;
}

export function sexTone(fowl: FowlRecord): string {
  const label = sexLabel(fowl);
  if (label === 'Hen') return 'text-hen';
  if (label === 'Cock') return 'text-cock';
  return 'text-muted-foreground';
}

export function sexGlyph(fowl: FowlRecord): string {
  return sexLabel(fowl) === 'Hen' ? 'F' : sexLabel(fowl) === 'Cock' ? 'M' : '';
}

export function SexMark({
  fowl,
  className = '',
  showWord = true,
}: {
  fowl: Pick<FowlRecord, 'gender'>;
  className?: string;
  showWord?: boolean;
}) {
  const label = sexLabel(fowl);
  const Icon = label === 'Hen' ? Venus : label === 'Cock' ? Mars : CircleHelp;
  const tone =
    label === 'Hen' ? 'text-hen' : label === 'Cock' ? 'text-cock' : 'text-muted-foreground';
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 font-black ${tone} ${className}`}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {showWord && <span className="truncate">{label}</span>}
    </span>
  );
}

export type LineageTreeRole = 'cock' | 'hen' | 'offspring' | 'grand';

export interface LineageBirdCardProps {
  fowl: FowlRecord;
  code: string;
  stats: WinRateStats;
  offspringCount: number;
  isRoot?: boolean;
  isSelected?: boolean;
  isHighlighted?: boolean;
  isDimmed?: boolean;
  crisscross?: { classification: CrisscrossClassification; pairName: string | null } | null;
  label: string;
  title?: string;
  onClick: () => void;
  onDoubleClick?: () => void;
  dataNodeId?: string;
  testId?: string;
  className?: string;
  /** Default keeps form/parent-picker cards flat; tree is the pedigree canvas. */
  variant?: 'default' | 'tree';
  treeRole?: LineageTreeRole;
}

export default function LineageBirdCard({
  fowl,
  code,
  stats,
  offspringCount,
  isRoot = false,
  isSelected = false,
  isHighlighted = false,
  isDimmed = false,
  crisscross = null,
  label,
  title,
  onClick,
  onDoubleClick,
  dataNodeId,
  testId = 'lineage-bird-card',
  className = '',
  variant = 'default',
  treeRole = 'offspring',
}: LineageBirdCardProps) {
  const t = useT();
  const treeCard = variant === 'tree';
  const fightsEnabled = canFight(fowl);
  const feather = featherColorOf(fowl);
  const wingBand = fightsEnabled ? (fowl.wing_band || '').trim() : '';

  return (
    <button
      type="button"
      data-testid={testId}
      data-node-id={dataNodeId}
      data-tree-card={treeCard ? 'true' : undefined}
      data-tree-role={treeCard ? treeRole : undefined}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      aria-label={label}
      aria-pressed={isSelected}
      title={
        title ??
        `${fowl.name} · ${code || t('lineageDirectory.noCode')} · ${sexLabel(fowl)} · ${
          offspringCount > 0
            ? `${offspringCount} ${t('lineageDirectory.offspringLabel').toLowerCase()}`
            : t('lineageDirectory.noRegisteredOffspring')
        }`
      }
      className={
        treeCard
          ? `lineage-tree-card lineage-tree-card-${treeRole} bg-card text-card-foreground group relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-xl border border-border p-2 text-left shadow-xs transition-[border-color,box-shadow,opacity] focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none ${
              isSelected
                ? 'border-brand-orange ring-2 ring-brand-orange/45'
                : isHighlighted
                  ? 'border-brand-orange/70 ring-2 ring-brand-orange/25'
                  : 'hover:border-brand-orange/60'
            } ${isRoot ? 'bg-[color-mix(in_srgb,var(--accent-soft)_35%,var(--card))] border-primary/30' : ''} ${
              isDimmed ? 'opacity-40 saturate-50' : ''
            } ${className}`
          : `bg-card group relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-xl border p-2.5 text-left shadow-xs transition-[border-color,box-shadow,opacity] focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none ${
              isSelected
                ? 'border-brand-orange ring-2 ring-brand-orange/45'
                : isHighlighted
                  ? 'border-brand-orange/70 ring-2 ring-brand-orange/25'
                  : 'border-border hover:border-brand-orange/60'
            } ${isRoot ? 'bg-accent-soft/35 border-primary/30' : ''} ${
              isDimmed ? 'opacity-40 saturate-50' : ''
            } ${className}`
      }
    >
      <div className="flex min-w-0 items-start gap-2">
        <ChickenPhoto
          name={fowl.name}
          code={code}
          imageUrl={fowl.image_url}
          photoPath={fowl.photo_path}
          photoThumbPath={fowl.photo_thumb_path}
          size={treeCard ? 48 : 56}
          shape="square"
          interactive={false}
          className={
            treeCard
              ? 'border-border h-12 w-12 shrink-0 rounded-md border'
              : 'border-border h-14 w-14 shrink-0 rounded-lg border'
          }
          fallback={
            <span
              className={`flex h-full w-full items-center justify-center font-black ${
                treeCard ? 'text-sm' : 'text-[11px]'
              } ${
                sexLabel(fowl) === 'Hen'
                  ? 'bg-hen-bg text-hen'
                  : 'bg-cock-bg text-cock'
              }`}
              aria-hidden="true"
            >
              {initials(fowl.name)}
            </span>
          }
          unavailableFallback={
            <span
              className={`flex h-full w-full items-center justify-center p-0.5 text-center leading-tight break-words ${
                treeCard
                  ? 'text-muted-foreground text-xs font-medium'
                  : 'text-muted-foreground text-[7px] font-bold'
              }`}
            >
              {t('registry.cardPhotoUnavailable')}
            </span>
          }
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-w-0 items-start gap-1">
            <p
              className={`line-clamp-2 min-w-0 flex-1 leading-tight ${
                treeCard
                  ? 'text-card-foreground text-base font-bold'
                  : 'text-card-foreground text-xs font-black'
              }`}
              title={fowl.name}
            >
              {fowl.name}
            </p>
            {isRoot && (
              <span className="bg-primary text-primary-foreground shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold tracking-wide uppercase">
                {t('lineageDirectory.rootTag')}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1">
            <SexMark fowl={fowl} className={treeCard ? 'lineage-sex-mark text-sm' : 'text-[9px]'} />
            {code && (
              <span
                className={
                  treeCard
                    ? 'border-border bg-muted text-foreground shrink-0 rounded border px-1.5 py-0.5 font-mono text-sm font-semibold uppercase'
                    : 'border-border bg-muted text-foreground shrink-0 rounded border px-1 py-0.5 font-mono text-[9px] font-black uppercase'
                }
              >
                {code}
              </span>
            )}
            {crisscross?.classification.isCrisscross && (
              <CrisscrossBadge
                classification={crisscross.classification}
                pairName={crisscross.pairName}
                compact
                iconOnly={treeCard}
                className={treeCard ? 'px-1.5' : 'px-1'}
              />
            )}
          </div>

          <p
            className={`mt-0.5 truncate font-semibold ${
              treeCard ? 'text-muted-foreground text-sm font-medium' : 'text-muted-foreground text-[9px]'
            }`}
            title={feather}
          >
            {feather || '—'}
          </p>
          {wingBand && (
            <p
              className={`truncate font-semibold ${
                treeCard
                  ? 'text-muted-foreground text-sm font-medium'
                  : 'text-muted-foreground text-[9px]'
              }`}
              title={wingBand}
            >
              {t('lineageDirectory.wingBand', { band: wingBand })}
            </p>
          )}
        </div>
      </div>

      <div
        className={`mt-auto flex min-w-0 items-center justify-between gap-1 ${
          treeCard ? 'flex-wrap gap-y-1 pt-1' : 'pt-1.5'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1">
          <LineageStatusBadge
            fowl={fowl}
            compact
            className={treeCard ? 'lineage-status-badge' : undefined}
          />
          <span
            className={`shrink-0 font-semibold ${
              treeCard ? 'text-muted-foreground text-sm' : 'text-muted-foreground text-[9px]'
            }`}
          >
            {offspringCount} {t('lineageDirectory.offspringLabel').toLowerCase()}
          </span>
        </div>
        {fightsEnabled &&
          (stats.total > 0 ? (
            <LineageRecordPill
              stats={stats}
              compact
              showSampleNote={!treeCard}
              className={treeCard ? 'lineage-record-pill shrink-0' : 'shrink-0'}
            />
          ) : (
            <span
              className={`ml-auto shrink-0 font-semibold ${
                treeCard ? 'text-muted-foreground text-sm' : 'text-muted-foreground text-[9px]'
              }`}
            >
              {t('lineageDirectory.noFights')}
            </span>
          ))}
      </div>
    </button>
  );
}
