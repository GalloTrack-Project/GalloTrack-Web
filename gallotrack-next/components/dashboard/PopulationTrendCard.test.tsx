import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PopulationTrendCard } from './PopulationTrendCard';
import type { ChartTokens } from '@/lib/chart-tokens';
import type { FowlRecord, MatchRecord } from '@/lib/types';

vi.mock('react-chartjs-2', () => ({
  Line: ({
    data,
  }: {
    data: {
      labels: string[];
      datasets: Array<{
        label: string;
        data: Array<number | null>;
        pointBackgroundColor?: string | string[];
      }>;
    };
  }) => (
    <div
      data-testid="population-trend-line"
      data-labels={data.labels.join('|')}
      data-datasets={String(data.datasets.length)}
      data-population={data.datasets[0]?.data.join(',')}
      data-winrate={data.datasets[1]?.data.join(',') ?? ''}
      data-point-bg={Array.isArray(data.datasets[1]?.pointBackgroundColor)
        ? data.datasets[1]?.pointBackgroundColor.join(',')
        : ''}
    />
  ),
}));

const chart: ChartTokens = {
  success: '#166534',
  warning: '#b45309',
  danger: '#7f1d1d',
  info: '#1d4ed8',
  foreground: '#2a1712',
  mutedForeground: '#6b4a3b',
  border: '#e5cdb8',
  card: '#fffdf8',
  series: ['#166534'],
};

const NOW = new Date('2026-12-08T12:00:00Z');

function fowl(partial: Partial<FowlRecord> & { id: number; name: string }): FowlRecord {
  return {
    breed: 'Hatch',
    gender: 'Rooster',
    status: 'Active',
    sire: '',
    dam: '',
    birthdate: '2025-01-01',
    ...partial,
  } as FowlRecord;
}

function match(partial: Partial<MatchRecord> & { id: number; fowl_id: number; date: string }): MatchRecord {
  return {
    entry_name: 'Bird',
    breed: 'Hatch',
    opponent: 'Opponent',
    location: 'Arena',
    type: 'Derby',
    outcome: 'Win',
    status: 'Verified',
    ...partial,
  } as MatchRecord;
}

function flock(): FowlRecord[] {
  return Array.from({ length: 15 }, (_, index) =>
    fowl({
      id: index + 1,
      name: `Bird ${index + 1}`,
      birthdate: `202${index % 5}-0${(index % 9) + 1}-15`,
    }),
  );
}

function renderCard(overrides: Partial<React.ComponentProps<typeof PopulationTrendCard>> = {}) {
  return render(
    <PopulationTrendCard
      activeCount={15}
      fowls={flock()}
      matchHistory={[]}
      chart={chart}
      now={NOW}
      onRetry={vi.fn()}
      {...overrides}
    />,
  );
}

describe('PopulationTrendCard', () => {
  it('draws per-month new hatches by default and the running total on demand', () => {
    renderCard();

    expect(screen.getByTestId('population-active-now')).toHaveTextContent('Active now: 15');
    expect(screen.getAllByText('Chickens hatched per month').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'New hatches' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Based on hatch date')).toBeInTheDocument();
    const line = screen.getByTestId('population-trend-line');
    expect(line.getAttribute('data-labels')?.split('|')).toHaveLength(12);
    expect(line.getAttribute('data-datasets')).toBe('1');
    expect(screen.getByTestId('population-no-hatches')).toHaveTextContent(
      'No new hatches in this window.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Running total' }));
    expect(screen.getAllByText('Chickens hatched (cumulative)').length).toBeGreaterThan(0);
    expect(screen.getByTestId('population-trend-line').getAttribute('data-population')?.split(',').at(-1)).toBe('15');
  });

  it('counts how many chickens hatched in each week', () => {
    const fowls = [
      fowl({ id: 1, name: 'Week one A', birthdate: '2026-11-03' }),
      fowl({ id: 2, name: 'Week one B', birthdate: '2026-11-04' }),
      fowl({ id: 3, name: 'Week three', birthdate: '2026-11-24' }),
    ];
    renderCard({ fowls, activeCount: 3 });
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));

    const values =
      screen
        .getByTestId('population-trend-line')
        .getAttribute('data-population')
        ?.split(',')
        .map(Number) ?? [];
    expect(values.reduce((sum, value) => sum + value, 0)).toBe(3);
    expect(values.filter((value) => value === 2)).toHaveLength(1);
    expect(values.filter((value) => value === 1)).toHaveLength(1);
    expect(screen.queryByTestId('population-no-hatches')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Running total' }));
    expect(
      screen.getByTestId('population-trend-line').getAttribute('data-population')?.split(',').at(-1),
    ).toBe('3');
  });

  it('switches the population label only when recorded end dates exist', () => {
    renderCard({
      fowls: [
        fowl({ id: 1, name: 'Hatched', birthdate: '2025-01-01' }),
        fowl({ id: 2, name: 'Gone', birthdate: '2025-01-01', death_date: '2026-06-01' }),
      ],
      activeCount: 1,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Running total' }));
    expect(screen.getAllByText('Chickens on the farm').length).toBeGreaterThan(0);
    expect(screen.getByText('Based on hatch date')).toBeInTheDocument();
    expect(screen.getByTestId('population-trend-line').getAttribute('data-population')?.split(',').at(-1)).toBe('1');
  });

  it('reports fallback to created date without changing the basis', () => {
    renderCard({
      fowls: [
        fowl({ id: 1, name: 'Birth', birthdate: '2025-01-01' }),
        fowl({ id: 2, name: 'Created', birthdate: '', created_at: '2026-10-01T10:00:00Z' }),
      ],
      activeCount: 2,
    });

    expect(screen.getByText(/1 use created date/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Running total' }));
    expect(screen.getByTestId('population-trend-line').getAttribute('data-population')?.split(',').at(-1)).toBe('2');
  });

  it('draws two points and shows the short-history note', () => {
    renderCard({
      fowls: [
        fowl({
          id: 1,
          name: 'Recent',
          birthdate: '',
          created_at: new Date(NOW.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString(),
        }),
      ],
      activeCount: 1,
    });
    fireEvent.click(screen.getByRole('button', { name: 'All time' }));

    expect(screen.getByTestId('population-short-history')).toHaveTextContent('Short history: 2 points');
    expect(screen.getByTestId('population-trend-line').getAttribute('data-labels')?.split('|')).toHaveLength(2);
  });

  it('shows the helpful empty state when fewer than two points can be drawn', () => {
    renderCard({
      fowls: [fowl({ id: 1, name: 'Today', birthdate: '', created_at: NOW.toISOString() })],
      activeCount: 1,
    });
    fireEvent.click(screen.getByRole('button', { name: 'All time' }));

    expect(screen.getByTestId('population-trend-empty')).toHaveTextContent(
      'Add birth dates to your chickens to see how the flock grows.',
    );
    expect(screen.getByRole('link', { name: 'Open Chicken Registry' })).toHaveAttribute(
      'href',
      '/profiling?tab=cocks',
    );
    expect(screen.queryByTestId('population-trend-line')).not.toBeInTheDocument();
  });

  it('switches the bucket and window controls', () => {
    renderCard();
    const line = screen.getByTestId('population-trend-line');
    expect(line.getAttribute('data-labels')?.split('|')).toHaveLength(12);

    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    expect(screen.getByRole('button', { name: 'Weekly' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('population-trend-line').getAttribute('data-labels')?.split('|').length).toBeGreaterThan(12);

    fireEvent.click(screen.getByRole('button', { name: '6 months' }));
    expect(screen.getByTestId('population-trend-line').getAttribute('data-labels')?.split('|')).toHaveLength(26);

    fireEvent.click(screen.getByRole('button', { name: 'All time' }));
    expect(screen.getByTestId('population-trend-line').getAttribute('data-labels')?.split('|').length).toBeGreaterThan(26);
  }, 15000);

  it('uses cocks only, excludes draws, leaves gaps and hollows small buckets', () => {
    const fowls = [
      fowl({ id: 1, name: 'Cock One' }),
      fowl({ id: 2, name: 'Cock Two' }),
      fowl({ id: 3, name: 'Hen One', gender: 'Hen' }),
    ];
    const matches = [
      ...Array.from({ length: 5 }, (_, index) =>
        match({ id: index + 1, fowl_id: 1, date: '2026-11-10', outcome: index === 4 ? 'Loss' : 'Win' }),
      ),
      match({ id: 20, fowl_id: 2, date: '2026-10-10', outcome: 'Win' }),
      match({ id: 21, fowl_id: 2, date: '2026-10-11', outcome: 'Loss' }),
      match({ id: 22, fowl_id: 1, date: '2026-09-10', outcome: 'Draw' }),
      match({ id: 23, fowl_id: 3, date: '2026-08-10', outcome: 'Win' }),
    ];
    renderCard({ fowls, matchHistory: matches, activeCount: 3 });

    const line = screen.getByTestId('population-trend-line');
    const winRate = line.getAttribute('data-winrate')?.split(',') ?? [];
    expect(winRate.at(-2)).toBe('80');
    expect(winRate.at(-3)).toBe('50');
    expect(winRate.at(-4)).toBe('');
    expect(line.getAttribute('data-point-bg')?.split(',').at(-2)).toBe('#b45309');
    expect(line.getAttribute('data-point-bg')?.split(',').at(-3)).toBe('transparent');
  });

  it('hides the win-rate line when there are no decided fights', () => {
    renderCard({
      fowls: [fowl({ id: 1, name: 'Cock' }), fowl({ id: 2, name: 'Hen', gender: 'Hen' })],
      matchHistory: [
        match({ id: 1, fowl_id: 1, date: '2026-11-10', outcome: 'Draw' }),
        match({ id: 2, fowl_id: 2, date: '2026-11-10', outcome: 'Win' }),
      ],
      activeCount: 2,
    });

    expect(screen.getByTestId('population-trend-line')).toHaveAttribute('data-datasets', '1');
    expect(screen.getByText('No decided fights yet')).toBeInTheDocument();
  });

  it('shows a loading skeleton', () => {
    renderCard({ loading: true });

    expect(screen.getByTestId('population-trend-loading')).toHaveAttribute('role', 'status');
    expect(screen.getByText('Loading population trend...')).toBeInTheDocument();
  });

  it('shows the error state with a working Retry action', () => {
    const onRetry = vi.fn();
    renderCard({ error: 'network unavailable', onRetry });

    expect(screen.getByTestId('population-trend-error')).toHaveAttribute('role', 'alert');
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
