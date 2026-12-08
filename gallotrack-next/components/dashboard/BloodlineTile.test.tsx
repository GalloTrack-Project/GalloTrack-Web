import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BloodlineTile } from './BloodlineTile';
import type { StrainSummary } from '@/lib/dashboard-bloodlines';

vi.mock('@/lib/chicken-photo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/chicken-photo')>();
  return {
    ...actual,
    resolveChickenPhotoUrl: vi.fn().mockResolvedValue(null),
  };
});

function summary(overrides: Partial<StrainSummary> = {}): StrainSummary {
  return {
    strain: 'Hatch',
    count: 7,
    males: 4,
    females: 3,
    representative: {
      id: 12,
      name: 'Hatch Rep',
      bird_code: '3D1',
      breed: 'Hatch',
      gender: 'Rooster',
      status: 'Active',
      sire: '',
      dam: '',
      image_url: 'https://example.test/hatch.jpg',
    } as never,
    hasPhoto: true,
    ...overrides,
  };
}

describe('BloodlineTile', () => {
  it('links to the representative profile and fills a 4/3 photo box', () => {
    const { container } = render(<BloodlineTile summary={summary()} code="3D1" />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/catalog?profile=12');
    expect(screen.getByText('Hatch')).toBeInTheDocument();
    expect(screen.getByText('7 chickens')).toBeInTheDocument();
    const img = container.querySelector('img');
    expect(img).toHaveClass('object-cover');
    const frame = img?.closest('span[style*="width: 100%"]');
    expect(frame).not.toBeNull();
  });

  it('shows a tinted strain block and silhouette when there is no photo', () => {
    const { container } = render(
      <BloodlineTile summary={summary({ hasPhoto: false, count: 1 })} />,
    );
    expect(screen.getByText('1 chicken')).toBeInTheDocument();
    expect(container.querySelector('svg')).not.toBeNull();
    const tinted = container.querySelector('span[style*="background-color"]');
    expect(tinted).not.toBeNull();
  });

  it('shows the Photo unavailable state when a stored photo cannot load', async () => {
    render(
      <BloodlineTile
        summary={summary({
          representative: {
            id: 12,
            name: 'Broken',
            breed: 'Hatch',
            gender: 'Rooster',
            status: 'Active',
            sire: '',
            dam: '',
            photo_path: 'farm/12.webp',
          } as never,
        })}
      />,
    );
    expect(await screen.findByText('Photo unavailable')).toBeInTheDocument();
  });
});
