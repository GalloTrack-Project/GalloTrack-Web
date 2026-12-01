import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import FowlProfileUrlSync from './FowlProfileUrlSync';
import type { FowlRecord } from '@/lib/types';

const mocks = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
  fowls: [] as FowlRecord[],
  selectedFowlForDetails: null as FowlRecord | null,
  setSelectedFowlForDetails: vi.fn(),
  focusOpener: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.replace, push: vi.fn() }),
  usePathname: () => '/catalog',
  useSearchParams: () => new URLSearchParams(mocks.search),
}));

vi.mock('@/lib/contexts/auth-context', () => ({
  useAuthOptional: () => ({ authChecked: true }),
}));

vi.mock('@/lib/contexts/fowl-context', () => ({
  useFowl: () => ({ fowls: mocks.fowls, loading: false }),
}));

vi.mock('@/lib/contexts/ui-context', () => ({
  useUI: () => ({
    selectedFowlForDetails: mocks.selectedFowlForDetails,
    setSelectedFowlForDetails: mocks.setSelectedFowlForDetails,
  }),
}));

vi.mock('@/lib/hooks/use-open-fowl-profile', () => ({
  focusFowlProfileOpener: mocks.focusOpener,
}));

const amber = { id: 1, name: 'Amber Lemon' } as FowlRecord;

describe('FowlProfileUrlSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/catalog?status=active');
    mocks.search = '';
    mocks.fowls = [];
    mocks.selectedFowlForDetails = null;
  });

  it('opens the shared modal from ?profile=', async () => {
    mocks.search = '?profile=1';
    mocks.fowls = [amber];
    render(<FowlProfileUrlSync />);
    await waitFor(() => expect(mocks.setSelectedFowlForDetails).toHaveBeenCalledWith(amber));
  });

  it('closes when the profile query is removed', async () => {
    mocks.search = '?profile=1';
    mocks.fowls = [amber];
    mocks.selectedFowlForDetails = amber;
    const { rerender } = render(<FowlProfileUrlSync />);
    await waitFor(() => expect(mocks.setSelectedFowlForDetails).not.toHaveBeenCalled());

    mocks.search = '';
    rerender(<FowlProfileUrlSync />);
    await waitFor(() => expect(mocks.setSelectedFowlForDetails).toHaveBeenCalledWith(null));
    expect(mocks.focusOpener).toHaveBeenCalled();
  });

  it('shows an invalid-link message and never redirects to the landing page', async () => {
    mocks.search = '?profile=not-an-id';
    window.history.replaceState({}, '', '/catalog?status=active&profile=not-an-id');
    render(<FowlProfileUrlSync />);

    expect(
      await screen.findByText('This profile link is invalid. Showing the list instead.'),
    ).toBeInTheDocument();
    expect(mocks.replace).toHaveBeenCalledWith('/catalog?status=active', { scroll: false });
    expect(mocks.replace).not.toHaveBeenCalledWith('/', expect.anything());
  });

  it('treats an empty profile id as invalid', async () => {
    mocks.search = '?profile=';
    window.history.replaceState({}, '', '/catalog?status=active&profile=');
    render(<FowlProfileUrlSync />);

    expect(
      await screen.findByText('This profile link is invalid. Showing the list instead.'),
    ).toBeInTheDocument();
    expect(mocks.replace).toHaveBeenCalledWith('/catalog?status=active', { scroll: false });
  });

  it('shows the no-access message for an unavailable chicken', async () => {
    mocks.search = '?profile=99';
    mocks.fowls = [amber];
    window.history.replaceState({}, '', '/catalog?status=active&profile=99');
    render(<FowlProfileUrlSync />);

    expect(await screen.findByText('You do not have access to this chicken.')).toBeInTheDocument();
    expect(mocks.setSelectedFowlForDetails).toHaveBeenCalledWith(null);
    expect(mocks.replace).not.toHaveBeenCalledWith('/', expect.anything());
  });
});
