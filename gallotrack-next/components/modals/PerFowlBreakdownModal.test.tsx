import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import PerFowlBreakdownModal from './PerFowlBreakdownModal';
import type { FowlRecord, MatchRecord } from '@/lib/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/dashboard',
  useSearchParams: () => new URLSearchParams(),
}));

// Mock UI context
const mockSetFightHistoryFowl = vi.fn();
const mockSetSelectedFowlForDetails = vi.fn();

vi.mock('@/lib/contexts/ui-context', () => ({
  useUI: () => ({
    setFightHistoryFowl: mockSetFightHistoryFowl,
    setSelectedFowlForDetails: mockSetSelectedFowlForDetails,
  }),
}));

const mockFowls: FowlRecord[] = [
  {
    id: 1,
    name: 'Sweater Red Storm',
    gender: 'Rooster',
    breed: 'Sweater',
    registry_role: 'Breeding Male',
    status: 'Active',
    chicken_code: '1A1',
  } as FowlRecord,
  {
    id: 2,
    name: 'Iron Lemon',
    gender: 'Rooster',
    breed: 'Lemon',
    registry_role: 'Breeding Male',
    status: 'Active',
    chicken_code: '2B1',
  } as FowlRecord,
  {
    id: 3,
    name: 'Hatch Crown',
    gender: 'Rooster',
    breed: 'Hatch',
    registry_role: 'Non-Breeding',
    status: 'Active',
    chicken_code: '3C1',
  } as FowlRecord,
  {
    id: 4,
    name: 'Hatch Mountain',
    gender: 'Rooster',
    breed: 'Hatch',
    registry_role: 'Non-Breeding',
    status: 'Active',
    chicken_code: '3C2',
  } as FowlRecord,
  {
    id: 5,
    name: 'Hatch Silver',
    gender: 'Rooster',
    breed: 'Hatch',
    registry_role: 'Non-Breeding',
    status: 'Active',
    chicken_code: '3C3',
  } as FowlRecord,
  {
    id: 6,
    name: 'Untested Hen',
    gender: 'Hen',
    breed: 'Kelso',
    registry_role: 'Breeding Female',
    status: 'Active',
    chicken_code: '4D1',
  } as FowlRecord,
];

const mockMatches: MatchRecord[] = [
  {
    id: 101,
    fowl_id: 1,
    entry_name: 'Sweater Red Storm',
    outcome: 'Win',
    date: '2026-05-01',
    status: 'Completed',
  } as MatchRecord,
  {
    id: 102,
    fowl_id: 2,
    entry_name: 'Iron Lemon',
    outcome: 'Win',
    date: '2026-05-02',
    status: 'Completed',
  } as MatchRecord,
  {
    id: 103,
    fowl_id: 3,
    entry_name: 'Hatch Crown',
    outcome: 'Win',
    date: '2026-05-03',
    status: 'Completed',
  } as MatchRecord,
  {
    id: 104,
    fowl_id: 4,
    entry_name: 'Hatch Mountain',
    outcome: 'Win',
    date: '2026-05-04',
    status: 'Completed',
  } as MatchRecord,
  {
    id: 105,
    fowl_id: 5,
    entry_name: 'Hatch Silver',
    outcome: 'Loss',
    date: '2026-05-05',
    status: 'Completed',
  } as MatchRecord,
];

describe('PerFowlBreakdownModal', () => {
  it('renders modal titled "Win rate by chicken" with 5 fought chickens and excludes chickens with no matches', () => {
    render(
      <PerFowlBreakdownModal
        show={true}
        onClose={vi.fn()}
        fowls={mockFowls}
        matchHistory={mockMatches}
      />,
    );

    expect(screen.getByText('Win rate by chicken')).toBeInTheDocument();

    // Untested Hen has no matches, so should NOT appear in table
    expect(screen.queryByText('Untested Hen')).not.toBeInTheDocument();

    // The 5 chickens with matches should be visible
    expect(screen.getAllByText('Sweater Red Storm').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Iron Lemon').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Hatch Crown').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Hatch Mountain').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Hatch Silver').length).toBeGreaterThanOrEqual(1);
  });

  it('renders pinned total row reconciling with dashboard overall numbers: 5 chickens, 5 matches, 4W-1L, 80%', () => {
    render(
      <PerFowlBreakdownModal
        show={true}
        onClose={vi.fn()}
        fowls={mockFowls}
        matchHistory={mockMatches}
      />,
    );

    const totalRow = screen.getByTestId('breakdown-total-row');
    expect(totalRow).toBeInTheDocument();
    expect(within(totalRow).getByText(/5 chickens/i)).toBeInTheDocument();
    expect(within(totalRow).getAllByText(/4W-1L/i).length).toBeGreaterThanOrEqual(1);
    expect(within(totalRow).getAllByText(/80%/i).length).toBeGreaterThanOrEqual(1);
  });

  it('shows a cock whose match links by fowl_id even when entry_name is stale', () => {
    const renamed: FowlRecord = {
      id: 42,
      name: 'Renamed Cock',
      gender: 'Rooster',
      breed: 'Hatch',
      registry_role: 'Breeding Male',
      status: 'Active',
    } as FowlRecord;
    const matches = [
      { id: 900, fowl_id: 42, entry_name: 'Old Name', outcome: 'Win', date: '2026-05-01' },
      { id: 901, fowl_id: 42, entry_name: 'Old Name', outcome: 'Loss', date: '2026-05-02' },
    ] as MatchRecord[];

    render(
      <PerFowlBreakdownModal
        show={true}
        onClose={vi.fn()}
        fowls={[renamed]}
        matchHistory={matches}
      />,
    );

    expect(screen.getAllByText('Renamed Cock').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('breakdown-overall-total')).toHaveTextContent('1W-1L');
    expect(screen.getByTestId('breakdown-overall-total')).toHaveTextContent('50%');
  });

  it('keeps the overall all-time total unchanged when a date range is applied', () => {
    render(
      <PerFowlBreakdownModal
        show={true}
        onClose={vi.fn()}
        fowls={mockFowls}
        matchHistory={mockMatches}
        initialDatePreset="today"
      />,
    );

    const overall = screen.getByTestId('breakdown-overall-total');
    expect(overall).toHaveTextContent('4W-1L');
    expect(overall).toHaveTextContent('80%');
  });

  it('filters by chicken role (Breeding Male vs Non-Breeding)', () => {
    render(
      <PerFowlBreakdownModal
        show={true}
        onClose={vi.fn()}
        fowls={mockFowls}
        matchHistory={mockMatches}
      />,
    );

    const breedingMaleFilter = screen.getByRole('button', { name: /Breeding Male/i });
    fireEvent.click(breedingMaleFilter);

    // The stored filter value stays 'Non-Breeding' but the chip reads the label
    expect(screen.getByRole('button', { name: 'Offspring' })).toBeInTheDocument();

    // Breeding males are Sweater Red Storm and Iron Lemon
    expect(screen.getAllByText('Sweater Red Storm').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Iron Lemon').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Hatch Crown')).not.toBeInTheDocument();
    expect(screen.queryByText('Hatch Mountain')).not.toBeInTheDocument();
    expect(screen.queryByText('Hatch Silver')).not.toBeInTheDocument();

    // Total row updates to reflect filtered subtotal (2 chickens, 2 matches, 2W-0L, 100%)
    const totalRow = screen.getByTestId('breakdown-total-row');
    expect(within(totalRow).getByText(/2 chickens/i)).toBeInTheDocument();
    expect(within(totalRow).getAllByText(/2W-0L/i).length).toBeGreaterThanOrEqual(1);
    expect(within(totalRow).getAllByText(/100%/i).length).toBeGreaterThanOrEqual(1);
  });

  it('refreshes nowMs on reopen so "today" preset reflects the new date after clock advances past midnight', () => {
    vi.useFakeTimers();
    try {
      // Day 1: 2026-06-01
      vi.setSystemTime(new Date('2026-06-01T14:00:00Z'));

      const testMatches: MatchRecord[] = [
        {
          id: 201,
          fowl_id: 1,
          entry_name: 'Sweater Red Storm',
          outcome: 'Win',
          date: '2026-06-01',
          status: 'Completed',
        } as MatchRecord,
        {
          id: 202,
          fowl_id: 2,
          entry_name: 'Iron Lemon',
          outcome: 'Win',
          date: '2026-06-02',
          status: 'Completed',
        } as MatchRecord,
      ];

      // 1. Open modal on Day 1 with "today" preset
      const { rerender } = render(
        <PerFowlBreakdownModal
          show={true}
          onClose={vi.fn()}
          fowls={mockFowls}
          matchHistory={testMatches}
          initialDatePreset="today"
        />,
      );

      // On Day 1, only Sweater Red Storm's match matches today (2026-06-01)
      expect(screen.getAllByText('Sweater Red Storm').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('Iron Lemon')).not.toBeInTheDocument();

      // 2. Close the modal
      rerender(
        <PerFowlBreakdownModal
          show={false}
          onClose={vi.fn()}
          fowls={mockFowls}
          matchHistory={testMatches}
          initialDatePreset="today"
        />,
      );
      expect(screen.queryByText('Win rate by chicken')).not.toBeInTheDocument();

      // 3. Advance the clock past midnight to Day 2: 2026-06-02
      vi.setSystemTime(new Date('2026-06-02T10:00:00Z'));

      // 4. Reopen modal with "today" preset
      rerender(
        <PerFowlBreakdownModal
          show={true}
          onClose={vi.fn()}
          fowls={mockFowls}
          matchHistory={testMatches}
          initialDatePreset="today"
        />,
      );

      // On Day 2, nowMs refreshed on reopen, so today is now 2026-06-02
      // Iron Lemon's match matches, and Sweater Red Storm's does not
      expect(screen.getAllByText('Iron Lemon').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('Sweater Red Storm')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
