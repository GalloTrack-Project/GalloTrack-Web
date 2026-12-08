'use client';

import React from 'react';
import Link from 'next/link';
import ChickenPhoto from '@/components/ChickenPhoto';
import ChickenSilhouette from '@/components/ui/ChickenSilhouette';
import { strainColor } from '@/lib/theme/heritage';
import { strainChickenCountLabel, type StrainSummary } from '@/lib/dashboard-bloodlines';
import { useT } from '@/lib/i18n';

export function BloodlineTile({
  summary,
  code = '',
}: {
  summary: StrainSummary;
  code?: string;
}) {
  const t = useT();
  const color = strainColor(summary.strain);
  const representative = summary.representative;
  const href = `/catalog?strain=${encodeURIComponent(summary.strain)}`;
  const linkLabel =
    summary.count === 1
      ? t('bloodlines.viewChickensOne', { strain: summary.strain })
      : t('bloodlines.viewChickens', { count: summary.count, strain: summary.strain });

  return (
    <Link
      href={href}
      aria-label={linkLabel}
      className="border-border bg-muted/25 group block min-w-0 overflow-hidden rounded-xl border transition-colors hover:border-accent/40 focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:outline-none"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden">
        {summary.hasPhoto && representative ? (
          <ChickenPhoto
            name={representative.name}
            code={code}
            imageUrl={representative.image_url}
            photoPath={representative.photo_path}
            photoThumbPath={representative.photo_thumb_path}
            size={160}
            fill
            shape="square"
            interactive={false}
            showLightbox={false}
            className="h-full w-full rounded-none"
            imgClassName="object-cover"
            fallback={
              <span className="text-muted-foreground font-mono text-lg font-black">
                {summary.strain.slice(0, 2).toUpperCase()}
              </span>
            }
          />
        ) : (
          <span
            className="relative flex h-full w-full items-center justify-center"
            style={{ backgroundColor: `${color}22` }}
            aria-hidden="true"
          >
            <ChickenSilhouette size={104} className="opacity-30" style={{ color }} />
          </span>
        )}
      </div>
      <div className="min-w-0">
        <div className="h-1 w-full" style={{ backgroundColor: color }} />
        <div className="p-2.5">
          <p className="text-card-foreground text-sm font-black break-words">{summary.strain}</p>
          <p className="text-muted-foreground text-xs font-semibold break-words">
            {strainChickenCountLabel(summary.count, t)}
          </p>
        </div>
      </div>
    </Link>
  );
}

export default BloodlineTile;
