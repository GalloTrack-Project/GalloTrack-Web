import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ChickenSilhouette from './ChickenSilhouette';

describe('ChickenSilhouette', () => {
  it('renders the decorative currentColor silhouette', () => {
    const { container } = render(<ChickenSilhouette className="text-brand-red h-28 w-28" />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).toHaveAttribute('fill', 'currentColor');
    expect(svg?.querySelector('path')).toHaveAttribute(
      'd',
      'M24 128C22 104 30 82 40 68C37 60 39 50 46 45C41 33 47 22 56 27C56 17 67 15 72 23C78 18 88 25 83 38C86 42 88 48 88 54L106 63L88 69C90 78 86 89 82 89C78 89 77 80 77 72C76 86 74 108 76 128ZM73 47.4a3.6 3.6 0 1 0 .01 0Z',
    );
  });
});
