import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Dashboard card sizing guards', () => {
  const root = process.cwd();
  const dashboard = readFileSync(join(root, 'components/DashboardPage.tsx'), 'utf8');
  const population = readFileSync(
    join(root, 'components/dashboard/PopulationTrendCard.tsx'),
    'utf8',
  );
  const bloodline = readFileSync(join(root, 'components/dashboard/BloodlineTile.tsx'), 'utf8');

  it('lets the three-card row size each card to its own content', () => {
    expect(dashboard).toContain('grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-12');
    expect(dashboard).toContain('lg:col-span-4');
    expect(dashboard).toContain('grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2');
    expect(dashboard).not.toContain('min-h-[18rem]');
    expect(dashboard).toContain('value={registryCounts.flockTotal}');
    expect(dashboard).toContain('value={matchHistory.length}');
    expect(dashboard).toContain('winRatePct');
  });

  it('removes the old coverage gate and keeps the population card compact', () => {
    expect(population).not.toContain('Data Coverage');
    expect(population).not.toContain('trendEmptyBasis');
    expect(population).not.toContain('POPULATION_TREND_MIN_MONTHS');
    expect(population).toContain('h-56');
    expect(population).toContain('max-w-2xl');
    expect(population).toContain('sm:h-64 md:h-72 lg:h-56');
    expect(population).toContain('population-trend-empty');
  });

  it('keeps the bloodline photo box full width at 4/3 with a silhouette fallback', () => {
    expect(bloodline).toContain('aspect-[4/3]');
    expect(bloodline).toContain('ChickenSilhouette');
  });

  it('sends the card and its tiles to bloodlines and strain-filtered inventory', () => {
    expect(dashboard).toContain('href="/bloodlines"');
    expect(dashboard).not.toContain('href="/lineage"');
    expect(bloodline).toContain("catalog?strain=${encodeURIComponent(summary.strain)}");
    expect(bloodline).not.toContain('catalog?profile=');
  });
});
