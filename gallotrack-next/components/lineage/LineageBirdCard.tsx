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
  monochrome = false,
}: {
  fowl: Pick<FowlRecord, 'gender'>;
  className?: string;
  showWord?: boolean;
  /** Use near-black ink on saturated sticker fills. */
  monochrome?: boolean;
}) {
  const label = sexLabel(fowl);
  const Icon = label === 'Hen' ? Venus : label === 'Cock' ? Mars : CircleHelp;
  const tone = monochrome
    ? 'text-lineage-ink'
    : label === 'Hen'
      ? 'text-hen'
      : label === 'Cock'
        ? 'text-cock'
        : 'text-muted-foreground';
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 font-black ${tone} ${className}`}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {showWord && <span className="truncate">{label}</span>}
    </span>
  );
}

export type LineageStickerRole = 'cock' | 'hen' | 'offspring' | 'grand';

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
  /** Default keeps form/parent-picker cards flat; sticker is the tree canvas. */
  variant?: 'default' | 'sticker';
  stickerRole?: LineageStickerRole;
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
  stickerRole = 'offspring',
}: LineageBirdCardProps) {
  const t = useT();
  const sticker = variant === 'sticker';
  const fightsEnabled = canFight(fowl);
  const feather = featherColorOf(fowl);
  const wingBand = fightsEnabled ? (fowl.wing_band || '').trim() : '';

  return (
    <button
      type="button"
      data-testid={testId}
      data-node-id={dataNodeId}
      data-sticker={sticker ? 'true' : undefined}
      data-sticker-role={sticker ? stickerRole : undefined}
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
        sticker
          ? `lineage-sticker lineage-sticker-${stickerRole} group relative flex h-full w-full cursor-pointer flex-col overflow-hidden p-2.5 text-left focus-visible:ring-4 focus-visible:ring-lineage-ink focus-visible:ring-offset-4 focus-visible:ring-offset-lineage-paper focus-visible:outline-none ${
              isSelected
                ? 'ring-4 ring-lineage-ink ring-offset-4 ring-offset-lineage-paper'
                : isHighlighted
                  ? 'ring-4 ring-lineage-ink/45 ring-offset-2 ring-offset-lineage-paper'
                  : ''
            } ${isRoot ? 'lineage-sticker-root' : ''} ${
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
          size={56}
          shape="square"
          interactive={false}
          className={
            sticker
              ? `h-14 w-14 shrink-0 rounded-lg border-[3px] border-lineage-ink ring-2 ${
                  sexLabel(fowl) === 'Hen'
                    ? 'ring-hen'
                    : sexLabel(fowl) === 'Cock'
                      ? 'ring-cock'
                      : 'ring-lineage-ink/30'
                }`
              : 'border-border h-14 w-14 shrink-0 rounded-lg border'
          }
          fallback={
            <span
              className={`flex h-full w-full items-center justify-center text-[11px] font-black ${
                sticker
                  ? 'bg-white/40 text-lineage-ink'
                  : sexLabel(fowl) === 'Hen'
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
              className={`flex h-full w-full items-center justify-center p-0.5 text-center text-[7px] leading-tight font-bold break-words ${
                sticker ? 'text-lineage-ink/80' : 'text-muted-foreground'
              }`}
            >
              {t('registry.cardPhotoUnavailable')}
            </span>
          }
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-w-0 items-start gap-1">
            <p
              className={`line-clamp-2 min-w-0 flex-1 leading-tight font-black ${
                sticker ? 'text-lineage-ink text-[13px]' : 'text-card-foreground text-xs'
              }`}
              title={fowl.name}
            >
              {fowl.name}
            </p>
            {isRoot && (
              <span
                className={
                  sticker
                    ? 'bg-lineage-pink text-lineage-ink shrink-0 rounded-full border-2 border-lineage-ink px-1.5 py-0.5 text-xs font-black tracking-wider uppercase'
                    : 'bg-primary text-primary-foreground shrink-0 rounded px-1 py-0.5 text-xs font-black tracking-wider uppercase'
                }
              >
                {t('lineageDirectory.rootTag')}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1">
            <SexMark fowl={fowl} monochrome={sticker} className="text-[9px]" />
            {code && (
              <span
                className={
                  sticker
                    ? 'border-lineage-ink/40 bg-white/35 text-lineage-ink shrink-0 rounded border px-1 py-0.5 font-mono text-[9px] font-black uppercase'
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
                className="px-1"
              />
            )}
          </div>

          <p
            className={`mt-0.5 truncate text-[9px] font-semibold ${
              sticker ? 'text-lineage-ink/80' : 'text-muted-foreground'
            }`}
            title={feather}
          >
            {feather || '—'}
          </p>
          {wingBand && (
            <p
              className={`truncate text-[9px] font-semibold ${
                sticker ? 'text-lineage-ink/80' : 'text-muted-foreground'
              }`}
              title={wingBand}
            >
              {t('lineageDirectory.wingBand', { band: wingBand })}
            </p>
          )}
        </div>
      </div>

      <div className="mt-auto flex min-w-0 items-center justify-between gap-1 pt-1.5">
        <div className="flex min-w-0 items-center gap-1">
          <LineageStatusBadge
            fowl={fowl}
            compact
            className={
              sticker
                ? 'lineage-status-badge border-lineage-ink/30 bg-white/40 text-lineage-ink'
                : undefined
            }
          />
          <span
            className={`shrink-0 text-[9px] font-bold ${
              sticker ? 'text-lineage-ink/80' : 'text-muted-foreground'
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
              showSampleNote={!sticker}
              className={
                sticker
                  ? 'lineage-record-pill border-lineage-ink/30 bg-white/40 text-lineage-ink shrink-0'
                  : 'shrink-0'
              }
            />
          ) : (
            <span
              className={`shrink-0 text-[9px] font-bold ${
                sticker ? 'text-lineage-ink/80' : 'text-muted-foreground'
              }`}
            >
              {t('lineageDirectory.noFights')}
            </span>
          ))}
      </div>
    </button>
  );
}
