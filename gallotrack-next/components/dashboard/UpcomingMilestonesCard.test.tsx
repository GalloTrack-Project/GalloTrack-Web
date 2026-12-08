import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { UpcomingMilestonesCard } from './UpcomingMilestonesCard';
import { selectUpcomingMilestoneCard } from '@/lib/milestone-card';
import type { FowlRecord } from '@/lib/types';

function entry(daysUntil: number | null, id: number, name: string) {
  return {
    fowl: {
      id,
      name,
      bird_code: String(id),
      gender: 'Rooster',
      breed: 'Hatch',
      status: 'Active',
      sire: '',
      dam: '',
      birthdate: '2025-01-01',
    } as FowlRecord,
    info: {
      next:
        daysUntil === null
          ? null
          : { daysUntil, stage: 'Stag', date: new Date('2027-02-09T00:00:00Z') },
    },
  };
}

describe('UpcomingMilestonesCard', () => {
  it('lists later stage changes with day counts when nothing is in 30 days', () => {
    const selection = selectUpcomingMilestoneCard([
      entry(64, 1, 'Bolt Sweater'),
      entry(94, 2, 'Misty Roundhead'),
    ]);
    render(
      <UpcomingMilestonesCard
        selection={selection}
        missingBirthdates={0}
        birdCodes={new Map()}
      />,
    );

    expect(screen.getByText('Coming up later')).toBeInTheDocument();
    expect(screen.queryByText('Next 30 days')).not.toBeInTheDocument();
    expect(screen.getByText(/Becomes Stag in 64 days/)).toBeInTheDocument();
    expect(screen.getAllByText(/Feb 9, 2027/).length).toBeGreaterThanOrEqual(1);
  });

  it('splits the 30-day section and later fill when fewer than four are soon', () => {
    const selection = selectUpcomingMilestoneCard([
      entry(7, 1, 'Soon One'),
      entry(14, 2, 'Soon Two'),
      entry(64, 3, 'Later One'),
      entry(94, 4, 'Later Two'),
    ]);
    render(
      <UpcomingMilestonesCard
        selection={selection}
        missingBirthdates={0}
        birdCodes={new Map([['3', '3D1']])}
      />,
    );

    expect(screen.getByText('Next 30 days')).toBeInTheDocument();
    expect(screen.getByText('Coming up later')).toBeInTheDocument();
    expect(screen.getByText('Soon One')).toBeInTheDocument();
    expect(screen.getByText('Later One')).toBeInTheDocument();
    expect(screen.getByText('3D1')).toBeInTheDocument();
  });

  it('shows the compact fully-mature empty state', () => {
    const selection = selectUpcomingMilestoneCard([entry(null, 1, 'Mature')]);
    render(
      <UpcomingMilestonesCard
        selection={selection}
        missingBirthdates={0}
        birdCodes={new Map()}
      />,
    );

    expect(screen.getByTestId('dashboard-milestones-empty')).toHaveTextContent(
      'All chickens are fully mature',
    );
    expect(screen.queryByText('Coming up later')).not.toBeInTheDocument();
  });

  it('asks for birth dates when no future milestone can be computed', () => {
    const selection = selectUpcomingMilestoneCard([entry(null, 1, 'No date')]);
    render(
      <UpcomingMilestonesCard
        selection={selection}
        missingBirthdates={2}
        birdCodes={new Map()}
      />,
    );

    expect(screen.getByTestId('dashboard-milestones-empty')).toHaveTextContent(
      'Add birth dates to see milestones',
    );
    expect(screen.getByRole('link', { name: 'Add birth dates' })).toHaveAttribute(
      'href',
      '/profiling?tab=form',
    );
  });
});
