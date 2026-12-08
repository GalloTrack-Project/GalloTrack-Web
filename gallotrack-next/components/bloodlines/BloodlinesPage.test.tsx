import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BloodlinesPage } from './BloodlinesPage';
import type { FowlRecord, MatchRecord } from '@/lib/types';

const state = vi.hoisted(() => ({
  fowls: [] as FowlRecord[],
  matchHistory: [] as MatchRecord[],
  loading: false,
  loadError: null as string | null,
  fetchDatabaseResources: vi.fn(),
}));

vi.mock('@/lib/contexts/fowl-context', () => ({
  useFowl: () => state,
}));

function fowl(partial: Partial<FowlRecord> & { id: number; name: string }): FowlRecord {
  return {
    breed: 'Lemon',
    gender: 'Rooster',
    status: 'Active',
    sire: '',
    dam: '',
    ...partial,
  } as FowlRecord;
}

describe('BloodlinesPage', () => {
  beforeEach(() => {
    state.fowls = [
      fowl({ id: 1, name: 'Lemon Cock', breed: 'Lemon' }),
      fowl({ id: 2, name: 'Lemon Hen', breed: 'Lemon', gender: 'Hen' }),
      fowl({ id: 3, name: 'Lemon Archive', breed: 'Lemon', status: 'Archived' }),
      fowl({ id: 4, name: 'Hatch Cock', breed: 'Hatch' }),
    ];
    state.matchHistory = [];
    state.loading = false;
    state.loadError = null;
    state.fetchDatabaseResources.mockReset();
  });

  it('renders the shared header, breadcrumb and one card per strain', () => {
    render(<BloodlinesPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Bloodlines' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('heading', { level: 3, name: 'Lemon' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Hatch' })).toBeInTheDocument();

    const lemonLink = screen.getByRole('link', { name: 'View 3 Lemon chickens' });
    expect(lemonLink).toHaveAttribute('href', '/catalog?strain=Lemon');
    expect(screen.getByRole('link', { name: 'View 1 Hatch chicken' })).toHaveAttribute(
      'href',
      '/catalog?strain=Hatch',
    );
  });

  it('shows the strain totals that the dashboard card uses for active birds', () => {
    render(<BloodlinesPage />);
    const lemon = screen.getByRole('heading', { level: 3, name: 'Lemon' }).closest('article');
    expect(lemon).not.toBeNull();
    const scope = lemon as HTMLElement;
    expect(scope.textContent).toContain('3 chickens');
    expect(scope.textContent).toContain('Active');
    expect(scope.textContent).toContain('Archived');
    expect(scope.textContent).toContain('No matches yet');
  });

  it('shows the empty state with a register link', () => {
    state.fowls = [];
    render(<BloodlinesPage />);
    expect(screen.getByRole('heading', { level: 2, name: 'No bloodlines yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Register chicken' })).toHaveAttribute(
      'href',
      '/profiling?tab=form',
    );
  });

  it('shows the loading state', () => {
    state.loading = true;
    render(<BloodlinesPage />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading bloodlines...');
  });

  it('shows the error state and retries loading', () => {
    state.loadError = 'database offline';
    render(<BloodlinesPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Bloodlines could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(state.fetchDatabaseResources).toHaveBeenCalled();
  });
});
