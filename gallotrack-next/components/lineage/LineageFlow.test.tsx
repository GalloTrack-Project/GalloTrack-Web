import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { FowlRecord, MatchRecord } from '@/lib/types';
import LineageFlow from './LineageFlow';
import type { LineageDirection } from '@/lib/lineage-graph';

const bird = (partial: Partial<FowlRecord> & { id: number; name: string }): FowlRecord =>
  ({
    breed: 'Kelso',
    gender: 'Rooster',
    sire: '',
    dam: '',
    bird_code: '',
    bloodline_pct: 100,
    status: 'Active',
    ...partial,
  }) as FowlRecord;

const family: FowlRecord[] = [
  bird({ id: 1, name: 'Sire 1', gender: 'Rooster', bird_code: '1' }),
  bird({ id: 2, name: 'Dam A', gender: 'Hen', bird_code: 'A' }),
  bird({ id: 3, name: 'Offspring 1A1', gender: 'Rooster', sire: 'Sire 1', dam: 'Dam A', bird_code: '1A1' }),
  bird({ id: 4, name: 'Offspring 1A2', gender: 'Hen', sire: 'Sire 1', dam: 'Dam A', bird_code: '1A2' }),
  bird({ id: 5, name: 'Offspring 1A3', gender: 'Hen', sire: 'Sire 1', dam: 'Dam A', bird_code: '1A3' }),
  bird({ id: 6, name: 'Dam C', gender: 'Hen', bird_code: 'C' }),
  bird({ id: 7, name: 'Grandchild', gender: 'Rooster', sire: 'Offspring 1A1', dam: 'Dam C', bird_code: '1A1C1' }),
];

const deepFamily: FowlRecord[] = [
  ...family,
  bird({ id: 8, name: 'Great Grandchild', gender: 'Rooster', sire: 'Grandchild', bird_code: '1A1C1D1' }),
];

const match = (id: number, fowlId: number, entryName: string, outcome: 'Win' | 'Loss'): MatchRecord => ({
  id,
  fowl_id: fowlId,
  date: '2026-10-01',
  entry_name: entryName,
  breed: 'Kelso',
  opponent: 'Opponent',
  location: 'Arena',
  type: 'Derby',
  outcome,
  status: 'Verified',
});

interface HarnessProps {
  fowls?: FowlRecord[];
  matchHistory?: MatchRecord[];
  initialRoot?: string;
  initialDirection?: LineageDirection;
  query?: string;
  onPick?: (fowl: FowlRecord) => void;
  onShowFights?: (fowl: FowlRecord) => void;
  onOpenAsSire?: (fowl: FowlRecord) => void;
  onOpenAsDam?: (fowl: FowlRecord) => void;
}

function Harness({
  fowls = family,
  matchHistory = [],
  initialRoot,
  initialDirection = 'down',
  query = '',
  onPick = vi.fn(),
  onShowFights = vi.fn(),
  onOpenAsSire,
  onOpenAsDam,
}: HarnessProps) {
  const [rootName, setRootName] = useState<string | null>(initialRoot ?? null);
  const [direction, setDirection] = useState<LineageDirection>(initialDirection);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  return (
    <LineageFlow
      fowls={fowls}
      codes={new Map()}
      matchHistory={matchHistory}
      query={query}
      rootName={rootName}
      onRootChange={setRootName}
      direction={direction}
      onDirectionChange={setDirection}
      collapsedNodes={collapsed}
      onToggleCollapsed={(id) =>
        setCollapsed((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        })
      }
      onExpandAll={() => setCollapsed(new Set())}
      onCollapseAll={() => setCollapsed(new Set(['1', '3']))}
      onPick={onPick}
      onShowFights={onShowFights}
      onOpenAsSire={onOpenAsSire}
      onOpenAsDam={onOpenAsDam}
    />
  );
}

const cardFor = (name: string): HTMLElement => {
  const card = screen
    .getAllByTestId('lineage-bird-card')
    .find((el) => el.textContent?.includes(name));
  if (!card) throw new Error(`No bird card for ${name}`);
  return card;
};

describe('LineageFlow pedigree canvas', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders a layered pedigree with generation labels, bird cards and a pair hub', () => {
    render(<Harness />);

    expect(screen.getByRole('region', { name: 'Pedigree canvas' })).toBeInTheDocument();
    expect(screen.getByText('Generation 1 - Parents')).toBeInTheDocument();
    expect(screen.getByText('Generation 2')).toBeInTheDocument();
    expect(screen.getByText('Generation 3')).toBeInTheDocument();

    expect(cardFor('Sire 1')).toHaveTextContent('Cock');
    expect(cardFor('Dam A')).toHaveTextContent('Hen');
    expect(cardFor('Offspring 1A1')).toBeInTheDocument();
    expect(cardFor('Grandchild')).toBeInTheDocument();

    expect(
      screen.getByRole('button', {
        name: 'Breeding pair Sire 1 × Dam A, 3 offspring',
      })
    ).toBeInTheDocument();
  });

  it('renders the pedigree cards with role accents and readable type', () => {
    render(<Harness />);

    const sire = cardFor('Sire 1');
    expect(sire).toHaveAttribute('data-tree-card', 'true');
    expect(sire).toHaveAttribute('data-tree-role', 'cock');
    expect(sire.className).toContain('lineage-tree-card-cock');
    expect(within(sire).getByText('Sire 1').className).toContain('text-base');

    expect(cardFor('Dam A')).toHaveAttribute('data-tree-role', 'hen');
    expect(cardFor('Offspring 1A1')).toHaveAttribute('data-tree-role', 'offspring');
    expect(cardFor('Grandchild')).toHaveAttribute('data-tree-role', 'grand');
  });

  it('shows every founder and their pair hubs in All founders mode', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'All founders' }));

    expect(screen.getByText('Generation 1 - Founders')).toBeInTheDocument();
    expect(cardFor('Sire 1')).toBeInTheDocument();
    expect(cardFor('Dam A')).toBeInTheDocument();
    expect(cardFor('Dam C')).toBeInTheDocument();
    expect(cardFor('Grandchild')).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Breeding pair Sire 1 × Dam A, 3 offspring',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Breeding pair Offspring 1A1 × Dam C, 1 offspring',
      })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Focus bird' }));
    expect(screen.getByText('Generation 1 - Parents')).toBeInTheDocument();
  });

  it('shows bird details, parents, offspring and record actions', () => {
    const onPick = vi.fn();
    const onShowFights = vi.fn();
    render(<Harness onPick={onPick} onShowFights={onShowFights} matchHistory={[match(1, 3, 'Offspring 1A1', 'Win')]} />);

    fireEvent.click(cardFor('Offspring 1A1'));
    const details = screen.getByTestId('lineage-details');
    expect(within(details).getByText('Offspring 1A1')).toBeInTheDocument();
    expect(within(details).getByText('Cock (father)')).toBeInTheDocument();
    expect(within(details).getByText('Hen (mother)')).toBeInTheDocument();
    expect(within(details).getByTitle('Grandchild')).toBeInTheDocument();
    expect(within(details).getByText(/1W-0L/)).toBeInTheDocument();

    fireEvent.click(within(details).getByRole('button', { name: /View profile/i }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'Offspring 1A1' }));

    fireEvent.click(within(details).getByRole('button', { name: /Fight history/i }));
    expect(onShowFights).toHaveBeenCalledWith(expect.objectContaining({ name: 'Offspring 1A1' }));
  });

  it('collapses and expands a branch without duplicating nodes', () => {
    render(<Harness />);

    expect(cardFor('Grandchild')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse branch of Sire 1' }));

    expect(screen.queryAllByTestId('lineage-bird-card').some((el) => el.textContent?.includes('Grandchild'))).toBe(false);
    const expand = screen.getByRole('button', { name: /Expand branch of Sire 1/ });
    expect(expand).toBeInTheDocument();

    fireEvent.click(expand);
    expect(cardFor('Grandchild')).toBeInTheDocument();
    expect(screen.getAllByTestId('lineage-bird-card')).toHaveLength(new Set(family.map((f) => f.id)).size);
  });

  it('limits the canvas to three generations and removes the depth selector', () => {
    render(<Harness fowls={deepFamily} />);

    expect(screen.queryByLabelText('Generation depth')).not.toBeInTheDocument();
    expect(screen.queryByText('Generations')).not.toBeInTheDocument();

    expect(cardFor('Sire 1')).toBeInTheDocument();
    expect(cardFor('Offspring 1A1')).toBeInTheDocument();
    expect(cardFor('Grandchild')).toBeInTheDocument();
    expect(
      screen.queryAllByTestId('lineage-bird-card').some((el) => el.textContent?.includes('Great Grandchild'))
    ).toBe(false);

    // No depth-cut "+N" controls; collapsed branches still show their +N.
    expect(screen.queryByRole('button', { name: /Show .* more relatives/i })).not.toBeInTheDocument();
  });

  it('keeps the +N badge for a collapsed branch inside the three generations', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'Collapse branch of Sire 1' }));
    const expand = screen.getByRole('button', { name: /Expand branch of Sire 1/ });
    expect(expand).toHaveTextContent(/\+\d+/);
  });

  it('walks ancestors above the selected bird', () => {
    render(<Harness initialRoot="Grandchild" />);

    fireEvent.click(screen.getByRole('button', { name: 'Ancestors' }));

    expect(cardFor('Grandchild')).toBeInTheDocument();
    expect(cardFor('Offspring 1A1')).toBeInTheDocument();
    expect(cardFor('Dam C')).toBeInTheDocument();
    expect(cardFor('Sire 1')).toBeInTheDocument();
    expect(screen.getByText('Generation 3')).toBeInTheDocument();
  });

  it('finds a bird and re-roots the canvas, with a no-match state', () => {
    render(<Harness />);

    const finder = screen.getByLabelText('Search by name, ID or wing band');
    fireEvent.change(finder, { target: { value: 'Grandchild' } });
    fireEvent.keyDown(finder, { key: 'Enter' });

    const rootCard = cardFor('Grandchild');
    expect(rootCard).toHaveTextContent('Root');
    expect(screen.getByTestId('lineage-details')).toHaveTextContent('Grandchild');

    fireEvent.change(finder, { target: { value: 'zzz' } });
    expect(screen.getByText('No chickens match.')).toBeInTheDocument();
  });

  it('re-roots from search and still shows only three generations from the new root', () => {
    render(<Harness fowls={deepFamily} />);

    const finder = screen.getByLabelText('Search by name, ID or wing band');
    fireEvent.change(finder, { target: { value: 'Offspring 1A1' } });
    fireEvent.keyDown(finder, { key: 'Enter' });

    expect(cardFor('Offspring 1A1')).toHaveTextContent('Root');
    expect(cardFor('Grandchild')).toBeInTheDocument();
    expect(cardFor('Great Grandchild')).toBeInTheDocument();
  });

  it('matches wing bands for cocks only', () => {
    const banded = family.map((fowl) =>
      fowl.name === 'Sire 1'
        ? { ...fowl, wing_band: 'WB-COCK' }
        : fowl.name === 'Dam A'
          ? { ...fowl, wing_band: 'WB-HEN' }
          : fowl,
    );
    render(<Harness fowls={banded} />);
    expect(cardFor('Sire 1')).toHaveTextContent(/WB-COCK/);
    expect(cardFor('Dam A')).not.toHaveTextContent(/WB-HEN/);
    const finder = screen.getByLabelText('Search by name, ID or wing band');

    fireEvent.change(finder, { target: { value: 'WB-HEN' } });
    expect(screen.getByText('No chickens match.')).toBeInTheDocument();

    fireEvent.change(finder, { target: { value: 'WB-COCK' } });
    const listbox = screen.getByRole('listbox', { name: 'Search by name, ID or wing band' });
    expect(within(listbox).getByRole('option', { name: /Sire 1/i })).toBeInTheDocument();
  });

  it('surfaces global search matches and can focus the first one', () => {
    render(<Harness query="Grandchild" />);

    expect(screen.getByText(/1 match for/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Focus first/i }));
    expect(screen.getByTestId('lineage-details')).toHaveTextContent('Grandchild');
  });

  it('shows pair details with Sire and Dam role boxes and every offspring', () => {
    render(<Harness />);

    expect(screen.getAllByTestId('lineage-pair-hub')[0]).toHaveTextContent('3');
    expect(screen.getAllByTestId('lineage-pair-hub')[0]).toHaveAttribute(
      'aria-label',
      'Breeding pair Sire 1 × Dam A, 3 offspring'
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Breeding pair Sire 1 × Dam A, 3 offspring' })
    );
    const details = screen.getByTestId('lineage-details');
    expect(within(details).getAllByText('Cock').length).toBeGreaterThanOrEqual(1);
    expect(within(details).getAllByText('Hen').length).toBeGreaterThanOrEqual(1);
    expect(within(details).getAllByText('Offspring 1A1').length).toBeGreaterThanOrEqual(1);
    expect(within(details).getByText('Offspring 1A2')).toBeInTheDocument();
    expect(within(details).getByText('Offspring 1A3')).toBeInTheDocument();
  });

  it('removes pan, zoom, fit, and reset controls', () => {
    render(<Harness />);

    expect(screen.queryByLabelText('Zoom in')).toBeNull();
    expect(screen.queryByLabelText('Zoom out')).toBeNull();
    expect(screen.queryByLabelText('Fit to view')).toBeNull();
    expect(screen.queryByLabelText('Reset view')).toBeNull();
    expect(screen.queryByText('100%')).toBeNull();
    expect(screen.queryByText(/Drag to pan/i)).toBeNull();
    expect(screen.queryByText(/Scroll to zoom/i)).toBeNull();

    const canvas = screen.getByRole('region', { name: 'Pedigree canvas' });
    expect(canvas).not.toHaveAttribute('tabindex');
    expect(canvas.className).not.toMatch(/cursor-grab/);
  });

  it('auto-fits to the container width and re-fits on resize', async () => {
    render(<Harness />);
    const region = screen.getByRole('region', { name: 'Pedigree canvas' });

    Object.defineProperty(region, 'clientWidth', {
      configurable: true,
      value: 900,
    });
    fireEvent(window, new Event('resize'));

    await waitFor(() => {
      const canvas = screen.getByTestId('lineage-canvas');
      const scale = Number(canvas.getAttribute('data-scale'));
      const width = Number(canvas.getAttribute('data-layout-width'));
      expect(scale).toBeLessThanOrEqual(1);
      expect(scale).toBeGreaterThanOrEqual(0.7);
      expect(width * scale).toBeLessThanOrEqual(901);
    });

    Object.defineProperty(region, 'clientWidth', {
      configurable: true,
      value: 500,
    });
    fireEvent(window, new Event('resize'));

    await waitFor(() => {
      const canvas = screen.getByTestId('lineage-canvas');
      const scale = Number(canvas.getAttribute('data-scale'));
      const width = Number(canvas.getAttribute('data-layout-width'));
      expect(scale).toBeGreaterThanOrEqual(0.7);
      expect(width * scale).toBeLessThanOrEqual(501);
    });
  });

  it('toggles the expanded canvas', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'Expand canvas' }));
    expect(
      screen.getByRole('button', { name: 'Exit expanded canvas' })
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(
      screen.getByRole('button', { name: 'Expand canvas' })
    ).toBeInTheDocument();
  });

  it('tags crisscross offspring in the bird card, details panel and keeps hen records hidden', () => {
    const crisscrossFamily: FowlRecord[] = [
      bird({ id: 1, name: 'Lemon Sire', gender: 'Rooster', breed: 'Lemon' }),
      bird({ id: 2, name: 'Hatch Dam', gender: 'Hen', breed: 'Hatch' }),
      bird({
        id: 3,
        name: 'Cross Dam',
        gender: 'Hen',
        breed: 'Lemon × Hatch',
        sire: 'Lemon Sire',
        dam: 'Hatch Dam',
      }),
      bird({ id: 4, name: 'Hatch Sire', gender: 'Rooster', breed: 'Hatch' }),
      bird({
        id: 5,
        name: 'Cross Offspring',
        gender: 'Rooster',
        sire: 'Hatch Sire',
        dam: 'Cross Dam',
      }),
      bird({
        id: 6,
        name: 'Cross Hen',
        gender: 'Hen',
        sire: 'Hatch Sire',
        dam: 'Cross Dam',
      }),
    ];

    render(<Harness fowls={crisscrossFamily} initialRoot="Hatch Sire" />);

    const hub = screen.getByRole('button', {
      name: /Breeding pair Hatch Sire .* Cross Dam/,
    });
    expect(screen.getAllByTestId('crisscross-badge').length).toBeGreaterThanOrEqual(2);

    const offspringCard = cardFor('Cross Offspring');
    const offspringTag = within(offspringCard).getByTestId('crisscross-badge');
    expect(offspringTag).toHaveAttribute('title', expect.stringContaining('Hatch Sire'));
    expect(offspringTag).toHaveAttribute('title', expect.stringContaining('Cross Dam'));

    fireEvent.click(offspringCard);
    const offspringDetails = screen.getByTestId('lineage-details');
    expect(within(offspringDetails).getByTestId('crisscross-badge')).toHaveAttribute(
      'title',
      expect.stringContaining('Hatch Sire')
    );
    // The offspring is a cock, so its record/action remain; hens are covered below.
    expect(within(offspringDetails).getByText('Record')).toBeInTheDocument();
    expect(within(offspringDetails).getByRole('button', { name: /Fight history/i })).toBeInTheDocument();

    const henCard = cardFor('Cross Hen');
    expect(within(henCard).getByTestId('crisscross-badge')).toBeInTheDocument();
    fireEvent.click(henCard);
    const henDetails = screen.getByTestId('lineage-details');
    expect(within(henDetails).getByTestId('crisscross-badge')).toBeInTheDocument();
    expect(within(henDetails).queryByText('Record')).not.toBeInTheDocument();
    expect(within(henDetails).queryByRole('button', { name: /Fight history/i })).not.toBeInTheDocument();

    fireEvent.click(hub);
    const details = screen.getByTestId('lineage-details');
    expect(within(details).getByTestId('crisscross-badge')).toBeInTheDocument();
    expect(within(details).getByText(/Her father was Lemon/i)).toBeInTheDocument();
  });

  it('never fabricates a parent that is not registered', () => {
    const fowls: FowlRecord[] = [
      bird({ id: 10, name: 'External Sire' }),
      bird({ id: 11, name: 'Registered Dam', gender: 'Hen' }),
      bird({ id: 12, name: 'Single Parent Child', sire: 'Not In Registry', dam: 'Registered Dam' }),
    ];
    render(<Harness fowls={fowls} initialRoot="Registered Dam" />);

    expect(cardFor('Registered Dam')).toBeInTheDocument();
    expect(cardFor('Single Parent Child')).toBeInTheDocument();
    expect(screen.queryAllByTestId('lineage-bird-card').some((el) => el.textContent?.includes('Not In Registry'))).toBe(false);
    expect(screen.queryByTestId('lineage-pair-hub')).not.toBeInTheDocument();

    fireEvent.click(cardFor('Single Parent Child'));
    const details = screen.getByTestId('lineage-details');
    expect(within(details).getByText(/Not In Registry \(not registered\)/i)).toBeInTheDocument();
    expect(within(details).getByText('Registered Dam')).toBeInTheDocument();
  });

  it('highlights one sex without hiding the relationship context', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'Hens' }));
    expect(cardFor('Dam A').className).not.toMatch(/opacity-40/);
    expect(cardFor('Sire 1').className).toMatch(/opacity-40/);

    fireEvent.click(screen.getByRole('button', { name: 'Cocks' }));
    expect(cardFor('Sire 1').className).not.toMatch(/opacity-40/);
    expect(cardFor('Dam A').className).toMatch(/opacity-40/);

    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(cardFor('Sire 1').className).not.toMatch(/opacity-40/);
    expect(cardFor('Dam A').className).not.toMatch(/opacity-40/);
  });

  it('hides hen fight records and actions while cocks keep "No fights" and Fights', () => {
    const matches = [match(10, 4, 'Offspring 1A2', 'Win')];
    render(<Harness matchHistory={matches} />);

    const henCard = cardFor('Offspring 1A2');
    expect(henCard.textContent).not.toMatch(/No fights|\dW-\dL/);

    fireEvent.click(henCard);
    const henDetails = screen.getByTestId('lineage-details');
    expect(within(henDetails).queryByText('Record')).not.toBeInTheDocument();
    expect(
      within(henDetails).queryByRole('button', { name: /Fight history/i })
    ).not.toBeInTheDocument();

    // A cock with zero fights keeps both the record and the action.
    fireEvent.click(cardFor('Offspring 1A1'));
    const cockDetails = screen.getByTestId('lineage-details');
    expect(within(cockDetails).getByText('Record')).toBeInTheDocument();
    expect(within(cockDetails).getByText('No fights')).toBeInTheDocument();
    expect(
      within(cockDetails).getByRole('button', { name: /Fight history/i })
    ).toBeInTheDocument();

    // Pair panel: hen row has no record, and her win never enters the pair total.
    fireEvent.click(
      screen.getByRole('button', { name: 'Breeding pair Sire 1 × Dam A, 3 offspring' })
    );
    const pairDetails = screen.getByTestId('lineage-details');
    const henRow = within(pairDetails).getByRole('button', { name: /Offspring 1A2/ });
    expect(henRow.textContent).not.toMatch(/No fights|\dW-\dL/);
    const cockRow = within(pairDetails).getByRole('button', { name: /Offspring 1A1/ });
    expect(cockRow).toHaveTextContent('No fights');
    expect(pairDetails).toHaveTextContent('0 of 1 cocks fought');
  });

  it('offers parent-role navigation only when the bird is a parent', () => {
    const onOpenAsSire = vi.fn();
    render(<Harness onOpenAsSire={onOpenAsSire} />);

    fireEvent.click(cardFor('Offspring 1A1'));
    const details = screen.getByTestId('lineage-details');
    fireEvent.click(within(details).getByRole('button', { name: 'Cock tree' }));
    expect(onOpenAsSire).toHaveBeenCalledWith(expect.objectContaining({ name: 'Offspring 1A1' }));

    expect(within(details).queryByRole('button', { name: 'Hen tree' })).not.toBeInTheDocument();
  });
});
