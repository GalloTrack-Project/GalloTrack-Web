import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import ChickenProfileRedirectPage from './page';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  params: { id: '42' } as Record<string, string>,
}));

vi.mock('next/navigation', () => ({
  useParams: () => mocks.params,
  useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: vi.fn() }),
}));

describe('legacy chicken profile route', () => {
  it('redirects to the matching inventory profile modal URL', async () => {
    mocks.replace.mockClear();
    mocks.params = { id: '42' };
    render(<ChickenProfileRedirectPage />);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/catalog?profile=42'));
    expect(mocks.replace).not.toHaveBeenCalledWith('/');
  });

  it('preserves an invalid id so the modal can show the invalid-link message', async () => {
    mocks.replace.mockClear();
    mocks.params = { id: 'not-a-number' };
    render(<ChickenProfileRedirectPage />);
    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledWith('/catalog?profile=not-a-number'),
    );
    expect(mocks.replace).not.toHaveBeenCalledWith('/');
  });
});
