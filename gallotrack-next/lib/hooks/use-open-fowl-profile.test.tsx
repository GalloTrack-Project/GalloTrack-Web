import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useOpenFowlProfile } from './use-open-fowl-profile';
import type { FowlRecord } from '@/lib/types';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  setSelectedFowlForDetails: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace, back: vi.fn() }),
  usePathname: () => '/catalog',
}));

vi.mock('@/lib/contexts/ui-context', () => ({
  useUI: () => ({ setSelectedFowlForDetails: mocks.setSelectedFowlForDetails }),
}));

const fowl = { id: 42, name: 'Amber Lemon' } as FowlRecord;

function Harness() {
  const { openFowlProfile, closeFowlProfile } = useOpenFowlProfile();
  return (
    <div>
      <button type="button" onClick={(event) => openFowlProfile(fowl, event.currentTarget)}>
        Open
      </button>
      <button type="button" onClick={closeFowlProfile}>
        Close
      </button>
    </div>
  );
}

describe('useOpenFowlProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/catalog?status=active');
  });

  it('opens the shared modal with a profile query and restores the opener on close', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callback(0);
      return 0;
    });
    render(<Harness />);
    const open = screen.getByRole('button', { name: 'Open' });
    open.focus();
    fireEvent.click(open);

    expect(mocks.setSelectedFowlForDetails).toHaveBeenCalledWith(fowl);
    expect(mocks.push).toHaveBeenCalledWith('/catalog?status=active&profile=42', {
      scroll: false,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(mocks.setSelectedFowlForDetails).toHaveBeenLastCalledWith(null);
    expect(mocks.replace).toHaveBeenCalledWith('/catalog?status=active', { scroll: false });
    expect(open).toHaveFocus();
  });
});
