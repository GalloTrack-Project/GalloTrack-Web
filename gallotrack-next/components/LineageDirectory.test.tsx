import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/lineage',
  useSearchParams: () => new URLSearchParams(),
}));

import type { FowlRecord, MatchRecord, PairingStats } from '@/lib/types';
import LineageDirectory from './LineageDirectory';
import { UIProvider, useUI } from '@/lib/contexts/ui-context';

const bird = (partial: Partial<FowlRecord> & { id: number; name: string }): FowlRecord =>
  ({
    breed: 'Kelso',
    gender: 'Rooster',
    sire: '',
    dam: '',
    bird_code: '',
    wing_band: '',
    bloodline_pct: 100,
    status: 'Active',
    ...partial,
  }) as FowlRecord;

// Test family:
// - Sire 1 + Dam A -> Offspring 1A1, Offspring 1A2, Offspring 1A3 (3 offspring -> 1 full-sibling family with >=2 children)
// - Offspring 1A1 + Dam C -> Grandchild (1 offspring)
// Total chickens: 7
// Breeding pairs: 2 (Sire 1 x Dam A, Offspring 1A1 x Dam C)
// Full sibling families (>= 2 offspring): 1 (Sire 1 x Dam A, with 3 offspring)
// Sires: 2 (Sire 1 with 3 offspring, Offspring 1A1 with 1 offspring -> total 4 sired)
// Dams: 2 (Dam A with 3 offspring, Dam C with 1 offspring -> total 4 produced)
const family: FowlRecord[] = [
  bird({ id: 1, name: 'Sire 1', gender: 'Rooster', bird_code: '1' }),
  bird({ id: 2, name: 'Dam A', gender: 'Hen', bird_code: 'A' }),
  bird({ id: 3, name: 'Offspring 1A1', gender: 'Rooster', sire: 'Sire 1', dam: 'Dam A', bird_code: '1A1', wing_band: 'WB-01' }),
  bird({ id: 4, name: 'Offspring 1A2', gender: 'Hen', sire: 'Sire 1', dam: 'Dam A', bird_code: '1A2', wing_band: 'WB-02' }),
  bird({ id: 5, name: 'Offspring 1A3', gender: 'Hen', sire: 'Sire 1', dam: 'Dam A', bird_code: '1A3', wing_band: 'WB-03' }),
  bird({ id: 6, name: 'Dam C', gender: 'Hen', bird_code: 'C' }),
  bird({ id: 7, name: 'Grandchild', gender: 'Rooster', sire: 'Offspring 1A1', dam: 'Dam C', bird_code: '1A1C1', wing_band: 'WB-04' }),
];

/** Builds `count` hens (Dam A, Dam B, ...) each with exactly one offspring. */
function makeDamFamily(count: number): FowlRecord[] {
  const fowls: FowlRecord[] = [];
  for (let i = 0; i < count; i += 1) {
    const letter = String.fromCharCode(65 + (i % 26));
    const suffix = i >= 26 ? String(Math.floor(i / 26)) : '';
    const label = `${letter}${suffix}`;
    fowls.push(
      bird({ id: 1000 + i, name: `Dam ${label}`, gender: 'Hen', bird_code: label })
    );
    fowls.push(
      bird({
        id: 2000 + i,
        name: `Child ${label}`,
        gender: i % 2 === 0 ? 'Rooster' : 'Hen',
        sire: 'Sire X',
        dam: `Dam ${label}`,
        bird_code: `${i + 1}A1`,
      })
    );
  }
  return fowls;
}

const matchRecord = (
  id: number,
  fowlId: number,
  entryName: string,
  outcome: 'Win' | 'Loss' | 'Draw' = 'Win'
): MatchRecord => ({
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


function FightProbe() {
  const ui = useUI();
  return <div data-testid="fight-probe">{ui.fightHistoryFowl?.name ?? 'none'}</div>;
}

function renderDirectory(
  onPick: (f: FowlRecord) => void = vi.fn(),
  overrides = {},
  parentView: 'tree' | 'table' | null = 'table',
) {
  if (parentView) {
    sessionStorage.setItem('gallotrack:lineage-parent-view', parentView);
  }
  return render(
    <UIProvider theme="light" setTheme={() => {}}>
      <LineageDirectory
        fowls={family}
        matchHistory={[]}
        pairingAnalytics={{ all: new Map<string, PairingStats>(), ranked: [] }}
        setSelectedFowlForDetails={onPick}
        {...overrides}
      />
      <FightProbe />
    </UIProvider>
  );
}

function familiesTab() {
  return screen.getByRole('tab', { name: /Full Siblings & Families/i });
}

function renderFamiliesDirectory(
  onPick: (f: FowlRecord) => void = vi.fn(),
  overrides = {},
) {
  const result = renderDirectory(onPick, overrides);
  fireEvent.click(familiesTab());
  return result;
}

describe('LineageDirectory redesigned top section', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.body.style.overflow = '';
    window.history.replaceState({}, '', '/lineage');
  });

  it('does NOT render the six large stat cards', () => {
    renderDirectory();
    // The previous 6 stat card labels should not exist in the document
    expect(screen.queryByText(/Offspring \(Registered Children\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sire Offspring Groups/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Dam Offspring Groups/i)).not.toBeInTheDocument();
  });

  it('renders the shared page banner with the page h1', () => {
    renderDirectory();
    expect(
      screen.getByRole('heading', { level: 1, name: /Family Lineage Directory/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByText(/Explore the families, offspring and ancestors of your chickens/i),
    ).toBeInTheDocument();
  });

  it('shows one tree search on Family Tree and the page search on other tabs', () => {
    renderDirectory();
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    expect(
      screen.getByLabelText(/Search by name, ID or wing band/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Search family, Cock \(father\), Hen \(mother\) or chicken name/i),
    ).not.toBeInTheDocument();

    fireEvent.click(familiesTab());
    expect(
      screen.getByLabelText(/Search family, Cock \(father\), Hen \(mother\) or chicken name/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Search by name, ID or wing band/i),
    ).not.toBeInTheDocument();
  });

  it('renders pill tabs with accurate count badges and tablist semantics', () => {
    renderDirectory();
    const tablist = screen.getByRole('tablist', { name: /Family Lineage Directory Tabs/i });
    expect(tablist).toBeInTheDocument();

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(5);

    // Verify tabs and their count badges
    const familyTreeTab = screen.getByRole('tab', { name: /Family Tree\s*2/i });
    const fullFamiliesTab = screen.getByRole('tab', { name: /Full Siblings & Families\s*2/i });
    const sireTab = screen.getByRole('tab', { name: /Cock Offspring Tree\s*2/i });
    const damTab = screen.getByRole('tab', { name: /Hen Offspring Tree\s*2/i });
    const pedigreeTab = screen.getByRole('tab', { name: /Pedigree \/ Ancestors\s*7/i });

    expect(familyTreeTab).toBeInTheDocument();
    expect(fullFamiliesTab).toBeInTheDocument();
    expect(sireTab).toBeInTheDocument();
    expect(damTab).toBeInTheDocument();
    expect(pedigreeTab).toBeInTheDocument();
  });


  it('uses cock and hen icons for the sire and dam tabs and selected parents', () => {
    renderDirectory();

    const sireTab = screen.getByRole('tab', { name: /Cock Offspring Tree/i });
    const damTab = screen.getByRole('tab', { name: /Hen Offspring Tree/i });
    const sireIcon = sireTab.querySelector('svg[data-fowl-sex="cock"]');
    const damIcon = damTab.querySelector('svg[data-fowl-sex="hen"]');

    expect(sireIcon).not.toBeNull();
    expect(damIcon).not.toBeNull();
    expect(sireIcon).toHaveAttribute('stroke', 'currentColor');
    expect(damIcon).toHaveAttribute('stroke', 'currentColor');

    fireEvent.click(sireTab);
    const sirePicker = screen.getByRole('combobox', { name: /Select Cock/i });
    expect(sirePicker.parentElement?.querySelector('svg[data-fowl-sex="cock"]')).not.toBeNull();

    fireEvent.click(damTab);
    const damPicker = screen.getByRole('combobox', { name: /Select Hen/i });
    expect(damPicker.parentElement?.querySelector('svg[data-fowl-sex="hen"]')).not.toBeNull();
  });

  it('keeps tabs in an internally scrolling strip without a two-column grid', () => {
    renderDirectory();
    const tablist = screen.getByRole('tablist', { name: /Family Lineage Directory Tabs/i });
    expect(tablist).toHaveClass('flex', 'min-w-max');
    expect(tablist).not.toHaveClass('grid', 'grid-cols-2');

    const strip = tablist.parentElement;
    expect(strip).toHaveClass('overflow-x-auto');
    const pedigreeTab = screen.getByRole('tab', { name: /Pedigree \/ Ancestors/i });
    expect(pedigreeTab).toHaveClass('rounded-full');
  });

  it('keeps the tree toolbar and top container non-sticky', () => {
    renderDirectory();
    expect(screen.queryByTestId('lineage-context-bar')).not.toBeInTheDocument();

    const topContainer = screen.getByTestId('lineage-top-container');
    expect(topContainer).toHaveClass('static');
    const topContainerClasses = topContainer.className.split(/\s+/);
    expect(topContainerClasses.includes('sticky')).toBe(false);
    expect(topContainerClasses.includes('md:sticky')).toBe(false);

    fireEvent.click(familiesTab());
    const contextBar = screen.getByTestId('lineage-context-bar');
    expect(contextBar).toHaveClass('static');
    expect(contextBar.className.split(/\s+/)).not.toContain('sticky');
  });

  it('defaults to Family Tree with its toolbar, then shows the family summary', () => {
    renderDirectory();
    expect(screen.getByRole('tab', { name: /Family Tree/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByLabelText('Sort')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand all' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Collapse all' })).toBeInTheDocument();
    expect(screen.queryByTestId('lineage-context-bar')).not.toBeInTheDocument();

    fireEvent.click(familiesTab());
    expect(window.location.search).toContain('tab=families');
    const contextBar = screen.getByTestId('lineage-context-bar');
    expect(contextBar).toHaveTextContent(/0 of 2 cocks fought/i);
    expect(contextBar).toHaveTextContent(/0W-0L/);
    expect(contextBar).toHaveTextContent(/\u2014%/);
  });

  it('opens a valid ?tab= deep link on the requested tab', () => {
    window.history.replaceState({}, '', '/lineage?tab=families');
    renderDirectory();

    expect(familiesTab()).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Family Tree/i })).toHaveAttribute(
      'aria-selected',
      'false',
    );
  });

  it('falls back to Family Tree for an invalid ?tab= value', () => {
    window.history.replaceState({}, '', '/lineage?tab=not-a-real-tab');
    renderDirectory();

    expect(screen.getByRole('tab', { name: /Family Tree/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(familiesTab()).toHaveAttribute('aria-selected', 'false');
  });

  it('returns to Family Tree on a fresh mount after another tab was selected', () => {
    const first = renderDirectory();
    fireEvent.click(familiesTab());
    expect(familiesTab()).toHaveAttribute('aria-selected', 'true');

    first.unmount();
    window.history.replaceState({}, '', '/lineage');
    renderDirectory();

    expect(screen.getByRole('tab', { name: /Family Tree/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('excludes hens from the family fighting total', () => {
    const familyWithFights: FowlRecord[] = [
      bird({ id: 1, name: 'Sire X', gender: 'Rooster', bird_code: '9' }),
      bird({ id: 2, name: 'Dam Z', gender: 'Hen', bird_code: 'Z' }),
      bird({ id: 3, name: 'Male Fighter', gender: 'Rooster', sire: 'Sire X', dam: 'Dam Z', bird_code: '9Z1' }),
      bird({ id: 4, name: 'Hen With Record', gender: 'Hen', sire: 'Sire X', dam: 'Dam Z', bird_code: '9Z2' }),
    ];
    const match = (id: number, fowlId: number, entryName: string): MatchRecord => ({
      id,
      fowl_id: fowlId,
      date: '2026-10-01',
      entry_name: entryName,
      breed: 'Kelso',
      opponent: 'Opponent',
      location: 'Arena',
      type: 'Derby',
      outcome: 'Win',
      status: 'Verified',
    });

    renderFamiliesDirectory(vi.fn(), {
      fowls: familyWithFights,
      matchHistory: [match(1, 3, 'Male Fighter'), match(2, 4, 'Hen With Record')],
    });

    const card = screen.getByRole('article');
    expect(card).toHaveTextContent(/1 of 1 cocks fought/);
    expect(card).toHaveTextContent(/1W-0L/);
    expect(card).not.toHaveTextContent(/2 of 2 cocks fought/);
  });

  it('applies the hen/fight rule across the canvas, Full Siblings, Sire and Dam tabs', () => {
    const fowls: FowlRecord[] = [
      bird({ id: 1, name: 'Sire X', gender: 'Rooster', bird_code: '9' }),
      bird({ id: 2, name: 'Dam Z', gender: 'Hen', bird_code: 'Z' }),
      bird({ id: 3, name: 'Male Zero', gender: 'Rooster', sire: 'Sire X', dam: 'Dam Z', bird_code: '9Z1' }),
      bird({ id: 4, name: 'Male Fighter', gender: 'Rooster', sire: 'Sire X', dam: 'Dam Z', bird_code: '9Z2' }),
      bird({ id: 5, name: 'Hen With Record', gender: 'Hen', sire: 'Sire X', dam: 'Dam Z', bird_code: '9Z3' }),
    ];
    const matches: MatchRecord[] = [
      matchRecord(1, 4, 'Male Fighter', 'Win'),
      matchRecord(2, 5, 'Hen With Record', 'Win'),
    ];

    renderDirectory(vi.fn(), { fowls, matchHistory: matches });

    // 1. Family Tree canvas
    fireEvent.click(screen.getByRole('tab', { name: /Family Tree/i }));
    const henCard = screen
      .getAllByTestId('lineage-bird-card')
      .find((el) => el.textContent?.includes('Hen With Record'))!;
    expect(henCard.textContent).not.toMatch(/No fights|\dW-\dL/);
    fireEvent.click(henCard);
    const flowDetails = screen.getByTestId('lineage-details');
    expect(within(flowDetails).queryByText('Record')).not.toBeInTheDocument();
    expect(
      within(flowDetails).queryByRole('button', { name: /Fight history/i })
    ).not.toBeInTheDocument();

    // 2. Full Siblings
    fireEvent.click(screen.getByRole('tab', { name: /Full Siblings/i }));
    const familyCard = screen.getByRole('article');
    const familyTable = within(familyCard).getByRole('table');
    expect(within(familyTable).getByText('Male Fighter')).toBeInTheDocument();
    expect(within(familyTable).queryByText('Hen With Record')).not.toBeInTheDocument();
    expect(within(familyCard).getByText(/Hens \u00b7 No matches/i)).toBeInTheDocument();
    const henChip = within(familyCard).getByText('Hen With Record').closest('span')?.parentElement as HTMLElement;
    expect(henChip).not.toHaveTextContent(/No fights|\d+W-\d+L|%/);
    expect(
      within(familyCard).queryByRole('button', { name: /View all fights for Hen With Record/i })
    ).not.toBeInTheDocument();
    const zeroCockRow = within(familyTable).getByText('Male Zero').closest('tr') as HTMLElement;
    expect(zeroCockRow).toHaveTextContent('No fights');
    expect(
      within(zeroCockRow).getByRole('button', { name: 'View all fights for Male Zero' })
    ).toBeInTheDocument();

    // 3. Cock Offspring Tree (desktop table + mobile card + totals)
    fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));
    const sireRegion = screen.getByRole('region', { name: /Sire X details/i });
    const sireTable = within(sireRegion).getByRole('table');
    const sireHenRow = within(sireTable).getByText('Hen With Record').closest('tr')!;
    expect(sireHenRow).toHaveTextContent('—');
    expect(sireHenRow.textContent).not.toMatch(/No fights|\dW-\dL/);
    expect(within(sireHenRow).queryByRole('button', { name: 'Fights' })).not.toBeInTheDocument();
    const sireZeroRow = within(sireTable).getByText('Male Zero').closest('tr')!;
    expect(sireZeroRow).toHaveTextContent('No fights');
    expect(within(sireZeroRow).getByRole('button', { name: 'Fights' })).toBeInTheDocument();
    expect(screen.queryAllByTitle('View Hen With Record fight history')).toHaveLength(0);
    expect(screen.getAllByTitle('View Male Zero fight history')).toHaveLength(2);

    const sireHenMobile = document.getElementById('fowl-row-5')!;
    expect(sireHenMobile).toHaveTextContent('—');
    expect(sireHenMobile.textContent).not.toMatch(/No fights|\dW-\dL/);
    const sireZeroMobile = document.getElementById('fowl-row-3')!;
    expect(sireZeroMobile).toHaveTextContent('No fights');

    const sireSummary = within(sireRegion).getByTestId('parent-summary');
    expect(sireSummary).toHaveTextContent(/3 offspring/);
    expect(sireSummary).toHaveTextContent(/2M 1F/);
    expect(sireSummary).not.toHaveTextContent(/males have fought/);
    expect(
      within(sireRegion).getByText(/Cock overall total · 1 of 2 males have fought/)
    ).toBeInTheDocument();
    expect(
      within(sireRegion).getAllByText(/Pair total · 1 of 2 males have fought/).length
    ).toBeGreaterThanOrEqual(1);
    expect(within(sireRegion).queryByText(/2W-0L/)).not.toBeInTheDocument();

    // 4. Hen Offspring Tree (desktop table + selector family total)
    fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
    const damRegion = screen.getByRole('region', { name: /Dam Z details/i });
    const damTable = within(damRegion).getByRole('table');
    const damHenRow = within(damTable).getByText('Hen With Record').closest('tr')!;
    expect(damHenRow).toHaveTextContent('—');
    expect(within(damHenRow).queryByRole('button', { name: 'Fights' })).not.toBeInTheDocument();
    const damZeroRow = within(damTable).getByText('Male Zero').closest('tr')!;
    expect(damZeroRow).toHaveTextContent('No fights');
    expect(within(damZeroRow).getByRole('button', { name: 'Fights' })).toBeInTheDocument();
    expect(
      within(damRegion).getAllByText(/1 of 2 males have fought/).length
    ).toBeGreaterThanOrEqual(1);

    fireEvent.click(within(damRegion).getByRole('combobox', { name: /Select Hen/i }));
    const damOption = screen.getByRole('option', { name: /Dam Z/i });
    expect(damOption).toHaveTextContent(/1W-0L/);
    expect(damOption).not.toHaveTextContent(/2W/);
  });

  it('renders every cock in the table and every hen in the hens section', () => {
    const manyOffspring: FowlRecord[] = [
      bird({ id: 1, name: 'Sire X', gender: 'Rooster', bird_code: '9' }),
      bird({ id: 2, name: 'Dam Z', gender: 'Hen', bird_code: 'Z' }),
      ...Array.from({ length: 5 }, (_, i) =>
        bird({
          id: 10 + i,
          name: `Male ${i + 1}`,
          gender: 'Rooster',
          sire: 'Sire X',
          dam: 'Dam Z',
          bird_code: `9Z${i + 1}`,
        })
      ),
      ...Array.from({ length: 2 }, (_, i) =>
        bird({
          id: 20 + i,
          name: `Female ${i + 1}`,
          gender: 'Hen',
          sire: 'Sire X',
          dam: 'Dam Z',
          bird_code: `9Z${i + 6}`,
        })
      ),
    ];

    renderFamiliesDirectory(vi.fn(), { fowls: manyOffspring });

    const table = screen.getByRole('table');
    for (let i = 1; i <= 5; i += 1) {
      expect(within(table).getByText(`Male ${i}`)).toBeInTheDocument();
    }
    for (let i = 1; i <= 2; i += 1) {
      expect(within(table).queryByText(`Female ${i}`)).not.toBeInTheDocument();
      expect(screen.getByText(`Female ${i}`)).toBeInTheDocument();
    }
  });

  it('never labels offspring sex as Sire or Dam in the cock and hen offspring tables', () => {
    renderDirectory();

    fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));
    const sireTable = within(screen.getByRole('region', { name: /Sire 1 details/i })).getByRole(
      'table'
    );
    expect(within(sireTable).getAllByText(/Cock/).length).toBeGreaterThan(0);
    expect(within(sireTable).getAllByText(/Hen/).length).toBeGreaterThan(0);
    expect(within(sireTable).queryByText(/\bSire\b/)).not.toBeInTheDocument();
    expect(within(sireTable).queryByText(/\bDam\b/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
    const damTable = within(screen.getByRole('region', { name: /Dam A details/i })).getByRole(
      'table'
    );
    expect(within(damTable).getAllByText(/Cock/).length).toBeGreaterThan(0);
    expect(within(damTable).getAllByText(/Hen/).length).toBeGreaterThan(0);
    expect(within(damTable).queryByText(/\bSire\b/)).not.toBeInTheDocument();
    expect(within(damTable).queryByText(/\bDam\b/)).not.toBeInTheDocument();
  });

  it('keeps Sire and Dam as parent roles while pedigree cards show Cock/Hen', () => {
    renderDirectory();
    fireEvent.click(screen.getByRole('tab', { name: /Family Tree/i }));

    // Bird cards label sex as Cock/Hen and never as Sire/Dam.
    const cards = screen.getAllByTestId('lineage-bird-card');
    expect(cards.length).toBeGreaterThan(0);
    cards.forEach((card) => {
      expect(card.textContent).not.toMatch(/\bSire\b|\bDam\b/);
      expect(card.textContent).toMatch(/Cock|Hen/);
    });

    // Pair details still render the parent role boxes.
    fireEvent.click(screen.getAllByTestId('lineage-pair-hub')[0]);
    const details = screen.getByTestId('lineage-details');
    expect(within(details).getAllByText('Cock').length).toBeGreaterThanOrEqual(1);
    expect(within(details).getAllByText('Hen').length).toBeGreaterThanOrEqual(1);
  });

  describe('Full Siblings & Families tab (family-level comparison)', () => {
    const fowls: FowlRecord[] = [
      bird({ id: 1, name: 'Sire X', gender: 'Rooster', bird_code: '9' }),
      bird({ id: 2, name: 'Dam Z', gender: 'Hen', bird_code: 'Z' }),
      bird({ id: 3, name: 'Male A', gender: 'Rooster', sire: 'Sire X', dam: 'Dam Z', bird_code: '9Z1' }),
      bird({ id: 4, name: 'Male B', gender: 'Rooster', sire: 'Sire X', dam: 'Dam Z', bird_code: '9Z2' }),
      bird({ id: 5, name: 'Male C', gender: 'Rooster', sire: 'Sire X', dam: 'Dam Z', bird_code: '9Z3' }),
      bird({ id: 6, name: 'Female A', gender: 'Hen', sire: 'Sire X', dam: 'Dam Z', bird_code: '9Z4' }),
    ];
    const records: MatchRecord[] = [
      matchRecord(1, 3, 'Male A', 'Win'),
      matchRecord(2, 3, 'Male A', 'Win'),
      matchRecord(3, 4, 'Male B', 'Loss'),
      matchRecord(4, 4, 'Male B', 'Loss'),
    ];

    const card = () => screen.getByRole('article');
    const rowFor = (name: string) => within(card()).getByText(name).closest('tr') as HTMLElement;

    it('renders a table with cocks only and a separate hens section', () => {
      renderFamiliesDirectory(vi.fn(), { fowls, matchHistory: records });

      const table = within(card()).getByRole('table');
      for (const header of ['ID', 'Name', 'Record', 'Win rate', 'Sample']) {
        expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument();
      }
      expect(within(table).getByText('Male A')).toBeInTheDocument();
      expect(within(table).getByText('Male B')).toBeInTheDocument();
      expect(within(table).getByText('Male C')).toBeInTheDocument();
      expect(within(table).queryByText('Female A')).not.toBeInTheDocument();

      expect(within(table).getByText('2W-0L')).toBeInTheDocument();
      expect(within(table).getByText('100%')).toBeInTheDocument();
      expect(within(table).getByText('0W-2L')).toBeInTheDocument();
      expect(within(table).getByText('0%')).toBeInTheDocument();
      expect(rowFor('Male C')).toHaveTextContent('No fights');
      expect(rowFor('Male C')).toHaveTextContent('\u2014');

      expect(screen.getByText(/Hens \u00b7 No matches/i)).toBeInTheDocument();
      const henChip = screen.getByText('Female A').closest('span')?.parentElement as HTMLElement;
      expect(henChip).toHaveTextContent('9Z4');
      expect(henChip).not.toHaveTextContent(/No fights|\d+W-\d+L|%/);

      const fightButtons = screen.getAllByRole('button', { name: /View all fights for/i });
      expect(fightButtons).toHaveLength(3);
      expect(screen.queryByRole('button', { name: /View all fights for Female A/i })).not.toBeInTheDocument();
    });

    it('tints decided rows and leaves no-decision rows untinted', () => {
      renderFamiliesDirectory(vi.fn(), { fowls, matchHistory: records });

      expect(rowFor('Male A').className).toContain('bg-win-bg/70');
      expect(rowFor('Male B').className).toContain('bg-loss-bg/70');
      expect(rowFor('Male C').className).not.toMatch(/bg-emerald-50\/70|bg-rose-50\/70/);
    });

    it('renders 50%, draws-only and no-fight values correctly', () => {
      const mixed: FowlRecord[] = [
        bird({ id: 10, name: 'Sire M', gender: 'Rooster', bird_code: 'M' }),
        bird({ id: 11, name: 'Dam M', gender: 'Hen', bird_code: 'DM' }),
        bird({ id: 12, name: 'Half Cock', gender: 'Rooster', sire: 'Sire M', dam: 'Dam M', bird_code: 'M1' }),
        bird({ id: 13, name: 'Draw Cock', gender: 'Rooster', sire: 'Sire M', dam: 'Dam M', bird_code: 'M2' }),
        bird({ id: 14, name: 'Zero Cock', gender: 'Rooster', sire: 'Sire M', dam: 'Dam M', bird_code: 'M3' }),
      ];
      const mixedRecords: MatchRecord[] = [
        matchRecord(1, 12, 'Half Cock', 'Win'),
        matchRecord(2, 12, 'Half Cock', 'Loss'),
        matchRecord(3, 13, 'Draw Cock', 'Draw'),
      ];
      renderFamiliesDirectory(vi.fn(), { fowls: mixed, matchHistory: mixedRecords });

      expect(within(rowFor('Half Cock')).getByText('1W-1L')).toBeInTheDocument();
      expect(within(rowFor('Half Cock')).getByText('50%')).toBeInTheDocument();
      expect(rowFor('Half Cock').className).toContain('bg-win-bg/70');

      expect(within(rowFor('Draw Cock')).getByText('0W-0L-1D')).toBeInTheDocument();
      expect(within(rowFor('Draw Cock')).getByText('\u2014%')).toBeInTheDocument();
      expect(rowFor('Draw Cock').className).not.toMatch(/bg-emerald-50\/70|bg-rose-50\/70/);

      expect(within(rowFor('Zero Cock')).getByText('No fights')).toBeInTheDocument();
      expect(rowFor('Zero Cock')).toHaveTextContent('\u2014');
    });

    it('computes the total from cocks only and ignores hen matches', () => {
      renderFamiliesDirectory(vi.fn(), {
        fowls,
        matchHistory: [...records, matchRecord(9, 6, 'Female A', 'Win')],
      });

      const card = screen.getByRole('article');
      expect(within(card).getByText(/Total \u00b7 Cocks only/i)).toBeInTheDocument();
      expect(within(card).getByText('2 of 3 cocks fought')).toBeInTheDocument();
      expect(within(card).getByText('2W-2L')).toBeInTheDocument();
      expect(within(card).getByText('50%')).toBeInTheDocument();
      expect(screen.queryByText(/3W-2L/)).not.toBeInTheDocument();
    });

    it('does not render collapse controls and always shows the table', () => {
      renderFamiliesDirectory(vi.fn(), { fowls, matchHistory: records });

      expect(screen.queryByRole('button', { name: /Expand family/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Collapse family/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Expand all/i })).not.toBeInTheDocument();
      expect(within(card()).getByRole('table')).toBeInTheDocument();
    });

    it('toggles between Full Family and Full Siblings', () => {
      const mixedFamilies: FowlRecord[] = [
        bird({ id: 1, name: 'Sire S', gender: 'Rooster', bird_code: 'S' }),
        bird({ id: 2, name: 'Dam S', gender: 'Hen', bird_code: 'DS' }),
        bird({ id: 3, name: 'Only Child', gender: 'Rooster', sire: 'Sire S', dam: 'Dam S', bird_code: 'S1' }),
        bird({ id: 10, name: 'Sire T', gender: 'Rooster', bird_code: 'T' }),
        bird({ id: 11, name: 'Dam T', gender: 'Hen', bird_code: 'DT' }),
        bird({ id: 12, name: 'Twin One', gender: 'Rooster', sire: 'Sire T', dam: 'Dam T', bird_code: 'T1' }),
        bird({ id: 13, name: 'Twin Two', gender: 'Hen', sire: 'Sire T', dam: 'Dam T', bird_code: 'T2' }),
      ];
      renderFamiliesDirectory(vi.fn(), { fowls: mixedFamilies });

      expect(screen.getAllByRole('article')).toHaveLength(2);
      fireEvent.click(screen.getByRole('button', { name: 'Full Siblings' }));
      expect(screen.getAllByRole('article')).toHaveLength(1);
      expect(screen.getByText('Twin One')).toBeInTheDocument();
      expect(screen.queryByText('Only Child')).not.toBeInTheDocument();
    });

    it('renders a family with no cocks and a family with no hens correctly', () => {
      const noCocks: FowlRecord[] = [
        bird({ id: 1, name: 'Sire H', gender: 'Rooster', bird_code: 'H' }),
        bird({ id: 2, name: 'Dam H', gender: 'Hen', bird_code: 'DH' }),
        bird({ id: 3, name: 'Hen One', gender: 'Hen', sire: 'Sire H', dam: 'Dam H', bird_code: 'H1' }),
        bird({ id: 4, name: 'Hen Two', gender: 'Hen', sire: 'Sire H', dam: 'Dam H', bird_code: 'H2' }),
      ];
      renderFamiliesDirectory(vi.fn(), { fowls: noCocks });
      expect(screen.getByText('No cocks yet')).toBeInTheDocument();
      expect(screen.getByText('Hen One')).toBeInTheDocument();
      expect(screen.getByText('Hen Two')).toBeInTheDocument();
    });

    it('hides the hens section when a family has no hens', () => {
      const noHens: FowlRecord[] = [
        bird({ id: 1, name: 'Sire C', gender: 'Rooster', bird_code: 'C' }),
        bird({ id: 2, name: 'Dam C', gender: 'Hen', bird_code: 'DC' }),
        bird({ id: 3, name: 'Cock One', gender: 'Rooster', sire: 'Sire C', dam: 'Dam C', bird_code: 'C1' }),
        bird({ id: 4, name: 'Cock Two', gender: 'Rooster', sire: 'Sire C', dam: 'Dam C', bird_code: 'C2' }),
      ];
      renderFamiliesDirectory(vi.fn(), { fowls: noHens });
      expect(screen.queryByText(/Hens \u00b7 No matches/i)).not.toBeInTheDocument();
    });

    it('sorts by win rate, offspring, fights, then name and keeps no-fight families last', () => {
      const multiFamily: FowlRecord[] = [
        bird({ id: 1, name: 'Sire B', gender: 'Rooster', bird_code: 'B' }),
        bird({ id: 2, name: 'Dam B', gender: 'Hen', bird_code: 'DB' }),
        ...Array.from({ length: 3 }, (_, i) =>
          bird({
            id: 10 + i,
            name: `B Male ${i + 1}`,
            gender: 'Rooster',
            sire: 'Sire B',
            dam: 'Dam B',
            bird_code: `B${i + 1}`,
          })
        ),
        bird({ id: 20, name: 'Sire A', gender: 'Rooster', bird_code: 'A' }),
        bird({ id: 21, name: 'Dam A', gender: 'Hen', bird_code: 'DA' }),
        ...Array.from({ length: 2 }, (_, i) =>
          bird({
            id: 30 + i,
            name: `A Male ${i + 1}`,
            gender: 'Rooster',
            sire: 'Sire A',
            dam: 'Dam A',
            bird_code: `A${i + 1}`,
          })
        ),
        bird({ id: 40, name: 'Sire C', gender: 'Rooster', bird_code: 'C' }),
        bird({ id: 41, name: 'Dam C', gender: 'Hen', bird_code: 'DC' }),
        ...Array.from({ length: 4 }, (_, i) =>
          bird({
            id: 50 + i,
            name: `C Male ${i + 1}`,
            gender: 'Rooster',
            sire: 'Sire C',
            dam: 'Dam C',
            bird_code: `C${i + 1}`,
          })
        ),
      ];
      const matches: MatchRecord[] = [
        matchRecord(1, 30, 'A Male 1', 'Win'),
        matchRecord(2, 31, 'A Male 2', 'Win'),
        matchRecord(3, 10, 'B Male 1', 'Loss'),
        matchRecord(4, 11, 'B Male 2', 'Loss'),
        matchRecord(5, 12, 'B Male 3', 'Loss'),
      ];

      renderFamiliesDirectory(vi.fn(), { fowls: multiFamily, matchHistory: matches });

      const order = () => screen.getAllByRole('article').map((c) => c.textContent || '');

      expect(order()[0]).toContain('Sire A');
      expect(order()[1]).toContain('Sire B');
      expect(order()[2]).toContain('Sire C');

      const sortSelect = screen.getByLabelText('Sort options');
      expect(within(sortSelect).getByRole('option', { name: 'Win rate' })).toBeInTheDocument();
      expect(within(sortSelect).getByRole('option', { name: 'Most offspring' })).toBeInTheDocument();
      expect(within(sortSelect).getByRole('option', { name: 'Most fights' })).toBeInTheDocument();

      fireEvent.change(sortSelect, { target: { value: 'offspring' } });
      expect(order()[0]).toContain('Sire C');
      expect(order()[1]).toContain('Sire B');
      expect(order()[2]).toContain('Sire A');

      fireEvent.change(sortSelect, { target: { value: 'fights' } });
      expect(order()[0]).toContain('Sire B');
      expect(order()[1]).toContain('Sire A');
      expect(order()[2]).toContain('Sire C');

      fireEvent.change(sortSelect, { target: { value: 'name' } });
      expect(order()[0]).toContain('Sire A');
      expect(order()[1]).toContain('Sire B');
      expect(order()[2]).toContain('Sire C');
    });
  });

  it('updates context bar summary text dynamically when switching to other tabs', () => {
    renderDirectory();
    fireEvent.click(familiesTab());
    const contextBar = screen.getByTestId('lineage-context-bar');
    expect(contextBar).toHaveTextContent(/0 of 2 cocks fought/i);
    expect(contextBar).toHaveTextContent(/0W-0L/);

    // Switch to Cock Offspring Tree
    fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));
    expect(contextBar).toHaveTextContent(/2 cocks/i);
    expect(contextBar).toHaveTextContent(/4 offspring sired/i);

    // Switch to Hen Offspring Tree
    fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
    expect(contextBar).toHaveTextContent(/2 hens/i);
    expect(contextBar).toHaveTextContent(/4 offspring produced/i);

    // Switch to Pedigree / Ancestors
    fireEvent.click(screen.getByRole('tab', { name: /Pedigree \/ Ancestors/i }));
    expect(contextBar).toHaveTextContent(/7 chickens tracked/i);
  });

  it('keeps one Sort and one Expand all/Collapse all pair in the Family Tree toolbar', () => {
    renderDirectory();

    expect(screen.getByLabelText('Sort')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Sort options/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Expand all/i })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Collapse all/i })).toHaveLength(1);
    expect(screen.queryByTestId('lineage-context-bar')).not.toBeInTheDocument();

    fireEvent.click(familiesTab());
    expect(screen.getByLabelText(/Sort options/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Expand all/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Collapse all/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Pedigree \/ Ancestors/i }));
    expect(screen.queryByLabelText(/Sort options/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Expand all/i })).not.toBeInTheDocument();
  });

  it('keeps context-bar tab tools responsive to prevent mobile overflow', () => {
    renderFamiliesDirectory();
    const sortDropdown = screen.getByLabelText(/Sort options/i);
    const toolsContainer = sortDropdown.closest('.flex-wrap');
    expect(toolsContainer).toBeInTheDocument();
    expect(toolsContainer).toHaveClass('w-full', 'justify-between', 'sm:w-auto', 'sm:justify-end');
  });

  it('filters content and reflects search count in context bar when typing', async () => {
    renderFamiliesDirectory();
    const searchInput = screen.getByLabelText(/Search family, Cock \(father\), Hen \(mother\) or chicken name/i);
    fireEvent.change(searchInput, { target: { value: '1A2' } });

    // Wait for debounced search
    await waitFor(() => {
      const contextBar = screen.getByTestId('lineage-context-bar');
      expect(contextBar).toHaveTextContent(/1 of 2 families/i);
    });

    // Clear search with Escape
    fireEvent.keyDown(searchInput, { key: 'Escape', code: 'Escape' });
    await waitFor(() => {
      expect(searchInput).toHaveValue('');
    });
  });

  it('supports keyboard navigation across tabs using arrow keys', () => {
    renderDirectory();
    const familiesTab = screen.getByRole('tab', { name: /Full Siblings & Families/i });
    familiesTab.focus();

    // Press ArrowRight to navigate to Sire tab
    fireEvent.keyDown(familiesTab, { key: 'ArrowRight' });
    const sireTab = screen.getByRole('tab', { name: /Cock Offspring Tree/i });
    expect(sireTab).toHaveAttribute('aria-selected', 'true');

    // Press ArrowLeft to navigate back to families tab
    fireEvent.keyDown(sireTab, { key: 'ArrowLeft' });
    expect(familiesTab).toHaveAttribute('aria-selected', 'true');
  });

  it('opens standalone fight history from a cock row', () => {
    renderFamiliesDirectory();
    fireEvent.click(screen.getByRole('button', { name: 'View all fights for Offspring 1A1' }));
    expect(screen.getByTestId('fight-probe')).toHaveTextContent('Offspring 1A1');
  });

  it('opens chicken profile when a cock row is clicked', () => {
    const onPick = vi.fn();
    renderFamiliesDirectory(onPick);
    fireEvent.click(screen.getByRole('button', { name: 'Full Siblings' }));
    const familyCard = screen.getByRole('article');
    fireEvent.click(within(familyCard).getByText('Offspring 1A1'));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'Offspring 1A1' }));
  });

  describe('Cock Offspring Tree & Hen Offspring Tree (horizontal parent strip, grouped by pair)', () => {
    it('renders a searchable sire combobox and automatically selects the sire with the most offspring', () => {
      renderDirectory();
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      const combobox = screen.getByRole('combobox', { name: /Select Cock/i });
      expect(combobox).toHaveAttribute('aria-expanded', 'false');
      expect(combobox).toHaveAccessibleName(/Sire 1/);
      expect(combobox).toHaveAccessibleName(/3 offspring/);
      expect(screen.getByRole('button', { name: 'Previous Cock' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Next Cock' })).toBeInTheDocument();

      fireEvent.click(combobox);
      expect(combobox).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('combobox', { name: 'Search cocks' })).toBeInTheDocument();
      const strip = screen.getByRole('listbox', { name: /Cocks list/i });
      expect(within(strip).getAllByRole('option')).toHaveLength(2);
      const sireOption = within(strip).getAllByRole('option')[0];
      expect(sireOption).toHaveAttribute('aria-selected', 'true');
      expect(sireOption).toHaveTextContent('1');
      expect(sireOption).toHaveTextContent('Sire 1');
      expect(sireOption).toHaveTextContent('3');
      expect(screen.getByLabelText('Sort cocks')).toHaveValue('most');
      expect(screen.getByTestId('parent-picker-count')).toHaveTextContent('Showing 2 of 2 cocks');

      const detailsRegion = screen.getByRole('region', { name: /Sire 1 details/i });
      expect(within(detailsRegion).getByTestId('parent-summary')).toHaveTextContent(/3 offspring/);
      expect(within(detailsRegion).getByTestId('parent-summary')).toHaveTextContent(/1M 2F/);
      expect(within(detailsRegion).getByRole('heading', { name: 'Sire 1' })).toBeInTheDocument();

      // Pair header is expanded by default with 0 clicks.
      expect(within(detailsRegion).getByText(/Sire 1 \(1\)/i)).toBeInTheDocument();
      expect(within(detailsRegion).getByText(/Dam A \(A\)/i)).toBeInTheDocument();
      expect(within(detailsRegion).getByText('1A')).toBeInTheDocument();
      expect(within(detailsRegion).getAllByText('Offspring 1A1').length).toBeGreaterThanOrEqual(1);
      expect(within(detailsRegion).getAllByText('Offspring 1A2').length).toBeGreaterThanOrEqual(1);
      expect(within(detailsRegion).getAllByText('Offspring 1A3').length).toBeGreaterThanOrEqual(1);

      // Table headers remain unchanged for the table view.
      expect(within(detailsRegion).getByRole('columnheader', { name: 'Code' })).toBeInTheDocument();
      expect(within(detailsRegion).getByRole('columnheader', { name: 'Chicken' })).toBeInTheDocument();
      expect(within(detailsRegion).getByRole('columnheader', { name: 'Sex' })).toBeInTheDocument();
      expect(within(detailsRegion).getByRole('columnheader', { name: 'Age' })).toBeInTheDocument();
      expect(within(detailsRegion).getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
      expect(within(detailsRegion).getByRole('columnheader', { name: 'Record' })).toBeInTheDocument();
      expect(within(detailsRegion).getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();

      expect(within(detailsRegion).getByRole('button', { name: /^All \(3\)$/i })).toBeInTheDocument();
      expect(within(detailsRegion).getByRole('button', { name: /^M Cocks \(1\)$/i })).toBeInTheDocument();
      expect(within(detailsRegion).getByRole('button', { name: /^F Hens \(2\)$/i })).toBeInTheDocument();
      expect(screen.queryByText(/Sibling Subgroups by Dam/i)).not.toBeInTheDocument();
    });

    it('switches selected sire in one click from the combobox', () => {
      renderDirectory();
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));
      fireEvent.click(screen.getByRole('combobox', { name: /Select Cock/i }));

      // Click second sire in the open list (Offspring 1A1).
      const secondSire = screen.getByRole('option', { name: /Offspring 1A1/i });
      fireEvent.click(secondSire);

      // Right pane now displays Offspring 1A1 details
      const detailsRegion = screen.getByRole('region', { name: /Offspring 1A1 details/i });
      expect(detailsRegion).toBeInTheDocument();
      expect(within(detailsRegion).getAllByText('Grandchild').length).toBeGreaterThanOrEqual(1);
    });

    it('uses the same non-sticky pair header and fixed table as the dam view', () => {
      renderDirectory();
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      const sireRegion = screen.getByRole('region', { name: /Sire 1 details/i });
      const sireTable = within(sireRegion).getByRole('table');
      expect(sireTable).toHaveClass('table-fixed');
      expect(sireTable.parentElement).not.toHaveClass('overflow-x-auto');

      const pairHeader = within(sireRegion)
        .getByText(/Sire 1 \(1\)/i)
        .closest('button')!;
      expect(pairHeader.className).not.toMatch(/sticky/);

      const sireHeaders = within(sireTable)
        .getAllByRole('columnheader')
        .map((header) => header.className);
      expect(sireHeaders).toHaveLength(7);
      expect(sireHeaders[5]).toMatch(/w-\[36%\]/);

      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
      const damRegion = screen.getByRole('region', { name: /Dam A details/i });
      const damTable = within(damRegion).getByRole('table');
      expect(damTable).toHaveClass('table-fixed');
      expect(damTable.parentElement).not.toHaveClass('overflow-x-auto');
      expect(
        within(damTable)
          .getAllByRole('columnheader')
          .map((header) => header.className)
      ).toEqual(sireHeaders);
    });

    it('filters offspring by sex inside the pair groups and persists filter state', () => {
      renderDirectory();
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      const detailsRegion = screen.getByRole('region', { name: /Sire 1 details/i });

      // Filter to Cocks
      fireEvent.click(within(detailsRegion).getByRole('button', { name: /^M Cocks \(1\)$/i }));
      expect(within(detailsRegion).getAllByText('[1A1]').length).toBeGreaterThanOrEqual(1);
      expect(within(detailsRegion).queryByText('[1A2]')).not.toBeInTheDocument();
      expect(within(detailsRegion).queryByText('[1A3]')).not.toBeInTheDocument();
      expect(within(detailsRegion).queryByText('Offspring 1A2')).not.toBeInTheDocument();
      expect(within(detailsRegion).queryByText('Offspring 1A3')).not.toBeInTheDocument();

      // Filter to Hens
      fireEvent.click(within(detailsRegion).getByRole('button', { name: /^F Hens \(2\)$/i }));
      expect(within(detailsRegion).queryByText('[1A1]')).not.toBeInTheDocument();
      expect(within(detailsRegion).getAllByText('[1A2]').length).toBeGreaterThanOrEqual(1);
      expect(within(detailsRegion).getAllByText('[1A3]').length).toBeGreaterThanOrEqual(1);
      expect(within(detailsRegion).getAllByText('Offspring 1A2').length).toBeGreaterThanOrEqual(1);
      expect(within(detailsRegion).getAllByText('Offspring 1A3').length).toBeGreaterThanOrEqual(1);

      // Reset to All
      fireEvent.click(within(detailsRegion).getByRole('button', { name: /^All \(3\)$/i }));
      expect(within(detailsRegion).getAllByText('[1A1]').length).toBeGreaterThanOrEqual(1);
      expect(within(detailsRegion).getAllByText('[1A2]').length).toBeGreaterThanOrEqual(1);
      expect(within(detailsRegion).getAllByText('[1A3]').length).toBeGreaterThanOrEqual(1);
    });

    it('renders the compact dam toolbar and selector', () => {
      renderDirectory();
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));

      expect(screen.queryByRole('complementary', { name: /Dams selection/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Back to all hens/i })).not.toBeInTheDocument();
      const combobox = screen.getByRole('combobox', { name: /Select Hen/i });
      expect(combobox).toHaveAccessibleName(/Dam A/);
      expect(combobox).toHaveAccessibleName(/3 offspring/);
      expect(screen.getByRole('button', { name: 'Previous Hen' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Next Hen' })).toBeInTheDocument();

      fireEvent.click(combobox);
      const strip = screen.getByRole('listbox', { name: /Hens list/i });
      const damA = within(strip).getAllByRole('option')[0];
      expect(damA).toHaveAttribute('aria-selected', 'true');
      expect(within(strip).getByRole('option', { name: /Dam C/i })).toBeInTheDocument();
      expect(screen.getByLabelText('Search hens')).toBeInTheDocument();

      const details = screen.getByRole('region', { name: /Dam A details/i });
      expect(details.className).not.toMatch(/max-h|overflow-y-auto/);
      const summary = within(details).getByTestId('parent-summary');
      expect(summary).toHaveTextContent(/3 offspring/);
      expect(summary).toHaveTextContent(/1M 2F/);
      expect(summary).toHaveTextContent(/1 cock/);
      expect(within(details).getByRole('button', { name: 'View profile' })).toBeInTheDocument();

      expect(within(details).getByText(/Sire 1 \(1\)/i)).toBeInTheDocument();
      expect(within(details).getByText(/Dam A \(A\)/i)).toBeInTheDocument();
      const table = within(details).getByRole('table');
      expect(table).toHaveClass('table-fixed');
      for (const name of ['Offspring 1A1', 'Offspring 1A2', 'Offspring 1A3']) {
        expect(within(details).getAllByText(name).length).toBeGreaterThanOrEqual(1);
      }
      expect(within(table).getAllByText(/Cock/).length).toBeGreaterThan(0);
      expect(within(table).getAllByText(/Hen/).length).toBeGreaterThan(0);
    });
    it('switches hens from the combobox and persists the selection in the URL', () => {
      renderDirectory();
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
      fireEvent.click(screen.getByRole('combobox', { name: /Select Hen/i }));

      fireEvent.click(screen.getByRole('option', { name: /Dam C/i }));

      const details = screen.getByRole('region', { name: /Dam C details/i });
      expect(details).toBeInTheDocument();
      expect(within(details).getByTestId('parent-summary')).toHaveTextContent(/1M 0F/);
      expect(window.location.search).toContain('dam=C');
    });

    it('restores the dam selection from the ?dam= query param', async () => {
      window.history.replaceState({}, '', '/lineage?tab=dam&dam=C');
      renderDirectory();

      expect(
        await screen.findByRole('region', { name: /Dam C details/i })
      ).toBeInTheDocument();
    });

    it('moves between hens with the previous/next controls', () => {
      renderDirectory();
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));

      expect(screen.getByRole('region', { name: /Dam A details/i })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Next Hen' }));
      expect(screen.getByRole('region', { name: /Dam C details/i })).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: /Select Hen/i })).toHaveAccessibleName(/Dam C/);

      fireEvent.click(screen.getByRole('button', { name: 'Previous Hen' }));
      expect(screen.getByRole('region', { name: /Dam A details/i })).toBeInTheDocument();
    });

    it('renders one breeding-pair section per sire and keeps offspring under the right pair', () => {
      const fowls: FowlRecord[] = [
        bird({ id: 1, name: 'Sire One', gender: 'Rooster', bird_code: '1' }),
        bird({ id: 2, name: 'Sire Two', gender: 'Rooster', bird_code: '2' }),
        bird({ id: 3, name: 'Dam Multi', gender: 'Hen', bird_code: 'M' }),
        bird({ id: 4, name: 'Child One', gender: 'Rooster', sire: 'Sire One', dam: 'Dam Multi', bird_code: '1M1' }),
        bird({ id: 5, name: 'Child Two', gender: 'Hen', sire: 'Sire Two', dam: 'Dam Multi', bird_code: '2M1' }),
      ];

      renderDirectory(vi.fn(), { fowls });
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));

      const details = screen.getByRole('region', { name: /Dam Multi details/i });
      expect(within(details).getByText(/Sire One \(1\)/i)).toBeInTheDocument();
      expect(within(details).getByText(/Sire Two \(2\)/i)).toBeInTheDocument();

      const pairOne = within(details)
        .getByText(/Sire One \(1\)/i)
        .closest<HTMLElement>('div.bg-card')!;
      const pairTwo = within(details)
        .getByText(/Sire Two \(2\)/i)
        .closest<HTMLElement>('div.bg-card')!;
      expect(within(pairOne).getAllByText('Child One').length).toBeGreaterThanOrEqual(1);
      expect(within(pairOne).queryByText('Child Two')).not.toBeInTheDocument();
      expect(within(pairTwo).getAllByText('Child Two').length).toBeGreaterThanOrEqual(1);
      expect(within(pairTwo).queryByText('Child One')).not.toBeInTheDocument();
      expect(within(pairOne).getByText(/Dam Multi \(M\)/i)).toBeInTheDocument();
      expect(within(pairTwo).getByText(/Dam Multi \(M\)/i)).toBeInTheDocument();
    });

    it('labels the selected parent by role while offspring keep their individual sex', () => {
      renderDirectory();

      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));
      const sireRegion = screen.getByRole('region', { name: /Sire 1 details/i });
      expect(within(sireRegion).getByRole('heading', { name: 'Sire 1' })).toBeInTheDocument();
      const sireTable = within(sireRegion).getByRole('table');
      expect(within(sireTable).getAllByText(/Cock/).length).toBeGreaterThan(0);
      expect(within(sireTable).getAllByText(/Hen/).length).toBeGreaterThan(0);

      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
      const damRegion = screen.getByRole('region', { name: /Dam A details/i });
      expect(within(damRegion).getByRole('heading', { name: 'Dam A' })).toBeInTheDocument();
      const damTable = within(damRegion).getByRole('table');
      expect(within(damTable).getAllByText(/Cock/).length).toBeGreaterThan(0);
      expect(within(damTable).getAllByText(/Hen/).length).toBeGreaterThan(0);
    });

    it('filters the dam combobox and applies the selector sort order', () => {
      renderDirectory(vi.fn(), { fowls: makeDamFamily(12) });
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));

      expect(screen.getByTestId('lineage-context-bar')).toHaveTextContent('12 hens');

      fireEvent.click(screen.getByRole('combobox', { name: /Select Hen/i }));
      const filter = screen.getByRole('combobox', { name: 'Search hens' });
      fireEvent.change(filter, { target: { value: 'Dam L' } });
      const filteredStrip = screen.getByRole('listbox', { name: /Hens list/i });
      expect(within(filteredStrip).getAllByRole('option')).toHaveLength(1);
      expect(screen.getByTestId('parent-picker-count')).toHaveTextContent('Showing 1 of 12 hens');

      fireEvent.click(within(filteredStrip).getByRole('option', { name: /Dam L/ }));
      expect(screen.getByRole('region', { name: /Dam L details/i })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('combobox', { name: /Select Hen/i }));
      const sort = screen.getByLabelText('Sort hens');
      fireEvent.change(sort, { target: { value: 'name' } });
      expect(sort).toHaveValue('name');
      const damList = screen.getByRole('listbox', { name: /Hens list/i });
      expect(within(damList).getAllByRole('option')[0]).toHaveTextContent('Dam A');
    });

    it('lists only cocks as cocks and only hens as hens, excluding role/sex mismatches', () => {
      const fowls = [
        bird({ id: 1, name: 'Real Sire', gender: 'Rooster', bird_code: '1' }),
        bird({ id: 2, name: 'Real Dam', gender: 'Hen', bird_code: 'A' }),
        bird({ id: 3, name: 'Hen Parent', gender: 'Hen', bird_code: 'B' }),
        bird({ id: 4, name: 'Cock Parent', gender: 'Rooster', bird_code: '2' }),
        bird({
          id: 5,
          name: 'Good Child',
          gender: 'Rooster',
          sire: 'Real Sire',
          dam: 'Real Dam',
          bird_code: '1A1',
        }),
        bird({
          id: 6,
          name: 'Bad Role Child',
          gender: 'Hen',
          sire: 'Hen Parent',
          dam: 'Cock Parent',
          bird_code: 'B2',
        }),
      ];

      renderDirectory(vi.fn(), { fowls });
      expect(screen.getByRole('tab', { name: /Cock Offspring Tree\s*1/i })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /Hen Offspring Tree\s*1/i })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));
      fireEvent.click(screen.getByRole('combobox', { name: /Select Cock/i }));
      const sireList = screen.getByRole('listbox', { name: /Cocks list/i });
      expect(within(sireList).getAllByRole('option')).toHaveLength(1);
      expect(within(sireList).getByRole('option', { name: /Real Sire/ })).toBeInTheDocument();
      expect(within(sireList).queryByRole('option', { name: /Hen Parent/ })).not.toBeInTheDocument();
      expect(screen.queryByText('Bad Role Child')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
      fireEvent.click(screen.getByRole('combobox', { name: /Select Hen/i }));
      const damList = screen.getByRole('listbox', { name: /Hens list/i });
      expect(within(damList).getAllByRole('option')).toHaveLength(1);
      expect(within(damList).getByRole('option', { name: /Real Dam/ })).toBeInTheDocument();
      expect(within(damList).queryByRole('option', { name: /Cock Parent/ })).not.toBeInTheDocument();
      expect(screen.queryByText('Bad Role Child')).not.toBeInTheDocument();
    });

    it('renders a dam with three mates as collapsible branches with expand/collapse all', () => {
      const fowls = [
        bird({ id: 1, name: 'Sire One', gender: 'Rooster', bird_code: '1' }),
        bird({ id: 2, name: 'Sire Two', gender: 'Rooster', bird_code: '2' }),
        bird({ id: 3, name: 'Sire Three', gender: 'Rooster', bird_code: '3' }),
        bird({ id: 4, name: 'Dam Multi', gender: 'Hen', bird_code: 'M' }),
        bird({ id: 5, name: 'Child One', gender: 'Rooster', sire: 'Sire One', dam: 'Dam Multi', bird_code: '1M1' }),
        bird({ id: 6, name: 'Child Two', gender: 'Hen', sire: 'Sire Two', dam: 'Dam Multi', bird_code: '2M1' }),
        bird({ id: 7, name: 'Child Three', gender: 'Rooster', sire: 'Sire Three', dam: 'Dam Multi', bird_code: '3M1' }),
      ];
      renderDirectory(vi.fn(), { fowls }, 'tree');
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));

      const pairRegions = screen.getAllByRole('region', {
        name: /Pair \d+: Dam Multi and Sire (One|Two|Three)/i,
      });
      expect(pairRegions).toHaveLength(3);
      expect(pairRegions.map((region) => region.getAttribute('aria-label'))).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Sire One'),
          expect.stringContaining('Sire Two'),
          expect.stringContaining('Sire Three'),
        ]),
      );

      expect(screen.getAllByText('Child One').length).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
      expect(screen.queryAllByText('Child One')).toHaveLength(0);
      expect(screen.queryAllByText('Child Two')).toHaveLength(0);
      expect(screen.queryAllByText('Child Three')).toHaveLength(0);

      fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
      expect(screen.getAllByText('Child One').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Child Two').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Child Three').length).toBeGreaterThan(0);
    });
    it('opens actions menu on ⋯ click and triggers View profile', () => {
      const onPick = vi.fn();
      renderDirectory(onPick);
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      const detailsRegion = screen.getByRole('region', { name: /Sire 1 details/i });
      const actionBtns = within(detailsRegion).getAllByRole('button', { name: /Actions for Offspring 1A1/i });
      expect(actionBtns.length).toBeGreaterThanOrEqual(1);
      fireEvent.click(actionBtns[0]);

      const detailsBtns = within(detailsRegion).getAllByRole('button', { name: /View details/i });
      expect(detailsBtns.length).toBeGreaterThanOrEqual(1);
      fireEvent.click(detailsBtns[0]);

      expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'Offspring 1A1' }));
    });

    it('sorts offspring rows inside pair when sort dropdown is changed', () => {
      renderDirectory();
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      const detailsRegion = screen.getByRole('region', { name: /Sire 1 details/i });
      const sortSelect = within(detailsRegion).getByLabelText(/Sort pair offspring/i);

      // Change sort to 'age'
      fireEvent.change(sortSelect, { target: { value: 'age' } });
      expect(sortSelect).toHaveValue('age');

      // Change sort to 'wins'
      fireEvent.change(sortSelect, { target: { value: 'wins' } });
      expect(sortSelect).toHaveValue('wins');
    });

    it('verifies pair header count equals the number of rows visible inside the pair', () => {
      renderDirectory();
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      const detailsRegion = screen.getByRole('region', { name: /Sire 1 details/i });

      // Header indicates 3 offspring
      expect(within(detailsRegion).getAllByText(/3\s*offspring/i).length).toBeGreaterThanOrEqual(1);

      // In default 'males-first' sort mode: 1 table header row + 2 sex sub-headers + 3 offspring rows + 1 pair total footer row = 7 rows
      const table = within(detailsRegion).getByRole('table');
      const rows = within(table).getAllByRole('row');
      expect(rows).toHaveLength(7);
      expect(within(table).getByText(/Pair total/i)).toBeInTheDocument();

      // Desktop table offspring action buttons match exactly 3
      const actionButtons = within(table).getAllByRole('button', { name: /Actions for/i });
      expect(actionButtons).toHaveLength(3);
    });

    it('renders males before females in natural birth code order with slim sub-headers, and removes sub-headers when switched to Code only', () => {
      const mixedFamily: FowlRecord[] = [
        bird({ id: 10, name: 'Sire M', gender: 'Rooster', bird_code: '1' }),
        bird({ id: 20, name: 'Dam F', gender: 'Hen', bird_code: 'A' }),
        bird({ id: 21, name: 'Child 1A1', gender: 'Hen', sire: 'Sire M', dam: 'Dam F', bird_code: '1A1' }),
        bird({ id: 22, name: 'Child 1A2', gender: 'Rooster', sire: 'Sire M', dam: 'Dam F', bird_code: '1A2' }),
        bird({ id: 23, name: 'Child 1A3', gender: 'Rooster', sire: 'Sire M', dam: 'Dam F', bird_code: '1A3' }),
        bird({ id: 24, name: 'Child 1A4', gender: 'Hen', sire: 'Sire M', dam: 'Dam F', bird_code: '1A4' }),
        bird({ id: 25, name: 'Child 1A10', gender: 'Rooster', sire: 'Sire M', dam: 'Dam F', bird_code: '1A10' }),
      ];

      sessionStorage.setItem('gallotrack:lineage-parent-view', 'table');
      render(
        <UIProvider theme="light" setTheme={() => {}}>
          <LineageDirectory
            fowls={mixedFamily}
            matchHistory={[]}
            pairingAnalytics={{ all: new Map<string, PairingStats>(), ranked: [] }}
            setSelectedFowlForDetails={vi.fn()}
          />
        </UIProvider>
      );

      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      // Sire M is automatically selected in the horizontal strip
      const detailsRegion = screen.getByRole('region', { name: /Sire M details/i });

      // Verify default sort is 'males-first'
      const sortSelect = within(detailsRegion).getByLabelText(/Sort pair offspring/i);
      expect(sortSelect).toHaveValue('males-first');

      const table = within(detailsRegion).getByRole('table');

      // Verify subheaders exist in the table
      expect(within(table).getByText('M Cocks (3)')).toBeInTheDocument();
      expect(within(table).getByText('F Hens (2)')).toBeInTheDocument();

      // In default 'males-first' sort:
      // Males: 1A2, 1A3, 1A10 (natural order where 1A2 < 1A10)
      // Females: 1A1, 1A4
      const getCodeOrder = () => {
        const rowList = within(table).getAllByRole('row');
        return rowList
          .map(r => r.querySelector('span.font-mono')?.textContent?.trim())
          .filter(Boolean);
      };

      expect(getCodeOrder()).toEqual(['[1A2]', '[1A3]', '[1A10]', '[1A1]', '[1A4]']);

      // Switch sort to 'code' (Code only)
      fireEvent.change(sortSelect, { target: { value: 'code' } });
      expect(sortSelect).toHaveValue('code');

      // Sub-headers must be removed
      expect(within(table).queryByText('M Cocks (3)')).not.toBeInTheDocument();
      expect(within(table).queryByText('F Hens (2)')).not.toBeInTheDocument();

      // In 'code' sort: natural birth code order 1A1, 1A2, 1A3, 1A4, 1A10
      expect(getCodeOrder()).toEqual(['[1A1]', '[1A2]', '[1A3]', '[1A4]', '[1A10]']);
    });

    it('defaults the parent tabs to Tree and persists Table for the session', () => {
      renderDirectory(vi.fn(), {}, null);
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      const group = screen.getByRole('group', { name: /Cock \(father\) offspring view/i });
      expect(within(group).getByRole('button', { name: 'tree' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getByTestId('parent-tree-pair-badge')).toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();

      fireEvent.click(within(group).getByRole('button', { name: 'table' }));
      expect(screen.getByRole('table')).toBeInTheDocument();
      expect(sessionStorage.getItem('gallotrack:lineage-parent-view')).toBe('table');

      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
      const damGroup = screen.getByRole('group', { name: /Hen \(mother\) offspring view/i });
      expect(within(damGroup).getByRole('button', { name: 'table' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });

    it('shows the parent-specific empty state when no offspring exist', () => {
      renderDirectory(
        vi.fn(),
        { fowls: [bird({ id: 1, name: 'Solo Sire', gender: 'Rooster', bird_code: '1' })] },
        'tree',
      );

      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));
      expect(
        screen.getByText('No offspring recorded for this Cock (father) yet'),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Register a chicken with this Cock \(father\) selected/i),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
      expect(
        screen.getByText('No offspring recorded for this Hen (mother) yet'),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Register a chicken with this Hen \(mother\) selected/i),
      ).toBeInTheDocument();
    });

    it('renders one mate as a sibling branch with root, pair badge, and offspring', () => {
      const onPick = vi.fn();
      renderDirectory(onPick, {}, 'tree');
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      expect(
        screen.getByRole('region', { name: /Pair 1: Sire 1 and Dam A/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', {
          name: /Breeding pair Sire 1 × Dam A, 3 offspring/i,
        }),
      ).toBeInTheDocument();
      expect(screen.getAllByTestId('parent-tree-bird-card')).toHaveLength(5);
      expect(screen.getAllByText('Offspring 1A1').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Offspring 1A2').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Offspring 1A3').length).toBeGreaterThanOrEqual(1);

      fireEvent.click(
        screen.getByRole('button', { name: /Offspring 1A1, Cock/i }),
      );
      expect(onPick).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Offspring 1A1' }),
      );

      fireEvent.click(screen.getByRole('button', { name: 'Cocks (1)' }));
      expect(screen.queryByText('Offspring 1A2')).not.toBeInTheDocument();
      expect(screen.queryByText('Offspring 1A3')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'All (3)' }));
      expect(screen.getAllByText('Offspring 1A2').length).toBeGreaterThanOrEqual(1);
    });

    it('renders the dam as root with each sire as the mate branch', () => {
      renderDirectory(vi.fn(), {}, 'tree');
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));

      expect(
        screen.getByRole('region', { name: /Pair 1: Dam A and Sire 1/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', {
          name: /Breeding pair Sire 1 × Dam A, 3 offspring/i,
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Dam A, Hen/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Sire 1, Cock/i }),
      ).toBeInTheDocument();
    });

    it('lays out multiple mates as clearly labeled sibling branches', () => {
      const fowls = [
        bird({ id: 1, name: 'Sire One', gender: 'Rooster', bird_code: '1' }),
        bird({ id: 2, name: 'Dam A', gender: 'Hen', bird_code: 'A' }),
        bird({ id: 3, name: 'Dam B', gender: 'Hen', bird_code: 'B' }),
        bird({ id: 4, name: 'Child A1', gender: 'Rooster', sire: 'Sire One', dam: 'Dam A', bird_code: '1A1' }),
        bird({ id: 5, name: 'Child A2', gender: 'Hen', sire: 'Sire One', dam: 'Dam A', bird_code: '1A2' }),
        bird({ id: 6, name: 'Child B1', gender: 'Rooster', sire: 'Sire One', dam: 'Dam B', bird_code: '1B1' }),
      ];

      renderDirectory(vi.fn(), { fowls }, 'tree');
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      expect(
        screen.getByRole('region', { name: /Pair 1: Sire One and Dam A/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('region', { name: /Pair 2: Sire One and Dam B/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Breeding pair Sire One × Dam A, 2 offspring/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Breeding pair Sire One × Dam B, 1 offspring/i }),
      ).toBeInTheDocument();
    });

    it('collapses large offspring groups behind a +N more control', () => {
      const fowls = [
        bird({ id: 1, name: 'Sire Big', gender: 'Rooster', bird_code: '1' }),
        bird({ id: 2, name: 'Dam Big', gender: 'Hen', bird_code: 'A' }),
        ...Array.from({ length: 12 }, (_, index) =>
          bird({
            id: 10 + index,
            name: `Big Child ${index + 1}`,
            gender: index % 2 === 0 ? 'Rooster' : 'Hen',
            sire: 'Sire Big',
            dam: 'Dam Big',
            bird_code: `1A${index + 1}`,
          }),
        ),
      ];

      renderDirectory(vi.fn(), { fowls }, 'tree');
      fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));

      expect(screen.getByTestId('parent-offspring-grid')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '+4 more' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '+4 more' }));
      expect(screen.queryByRole('button', { name: '+4 more' })).not.toBeInTheDocument();
      expect(screen.getAllByText('Big Child 12').length).toBeGreaterThanOrEqual(1);
    });
    it.each([1, 10, 50])('scales the dam combobox for %i hens', (count) => {
      renderDirectory(vi.fn(), { fowls: makeDamFamily(count) }, 'tree');
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));

      const combobox = screen.getByRole('combobox', { name: /Select Hen/i });
      expect(combobox).toHaveAccessibleName(/Dam A/);
      if (count === 1) {
        expect(screen.getByRole('button', { name: 'Next Hen' })).toBeDisabled();
      } else {
        expect(screen.getByRole('button', { name: 'Next Hen' })).toBeEnabled();
      }
      fireEvent.click(combobox);
      expect(screen.getByTestId('parent-picker-count')).toHaveTextContent(
        `Showing ${count} of ${count} hens`,
      );
      const list = screen.getByRole('listbox', { name: /Hens list/i });
      expect(within(list).getAllByRole('option')).toHaveLength(count);

      fireEvent.keyDown(screen.getByRole('combobox', { name: 'Search hens' }), {
        key: 'Escape',
      });
    });

    it('remembers the last selected dam for the session', () => {
      const first = renderDirectory(vi.fn(), { fowls: makeDamFamily(10) }, 'tree');
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
      fireEvent.click(screen.getByRole('combobox', { name: /Select Hen/i }));
      const list = screen.getByRole('listbox', { name: /Hens list/i });
      fireEvent.click(within(list).getAllByRole('option')[1]);
      expect(screen.getByRole('region', { name: /Dam B details/i })).toBeInTheDocument();
      first.unmount();

      renderDirectory(vi.fn(), { fowls: makeDamFamily(10) }, 'tree');
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
      expect(screen.getByRole('combobox', { name: /Select Hen/i })).toHaveAccessibleName(/Dam B/);
    });
    it('shows a no-results state in the dam combobox', () => {
      renderDirectory(vi.fn(), { fowls: makeDamFamily(10) }, 'tree');
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));
      fireEvent.click(screen.getByRole('combobox', { name: /Select Hen/i }));

      fireEvent.change(screen.getByRole('combobox', { name: 'Search hens' }), {
        target: { value: 'not-a-real-dam' },
      });
      expect(screen.getByText('No hens found')).toBeInTheDocument();
      expect(screen.getByTestId('parent-picker-count')).toHaveTextContent('Showing 0 of 10 hens');
    });

    it('supports keyboard selection in the dam combobox', () => {
      renderDirectory(vi.fn(), { fowls: makeDamFamily(10) }, 'tree');
      fireEvent.click(screen.getByRole('tab', { name: /Hen Offspring Tree/i }));

      const combobox = screen.getByRole('combobox', { name: /Select Hen/i });
      combobox.focus();
      fireEvent.keyDown(combobox, { key: 'ArrowDown' });
      expect(combobox).toHaveAttribute('aria-expanded', 'true');
      const search = screen.getByRole('combobox', { name: 'Search hens' });
      fireEvent.change(search, { target: { value: 'Dam C' } });
      fireEvent.keyDown(search, { key: 'Enter' });

      expect(screen.getByRole('region', { name: /Dam C details/i })).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: /Select Hen/i })).toHaveAccessibleName(/Dam C/);
    });
  });
});

describe('crisscross integration in the redesigned family cards', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/lineage');
    localStorage.clear();
    sessionStorage.clear();
  });

  const crisscrossFamily: FowlRecord[] = [
    bird({ id: 101, name: 'Lemon Sire', gender: 'Rooster', breed: 'Lemon', bird_code: 'L' }),
    bird({ id: 102, name: 'Hatch Dam', gender: 'Hen', breed: 'Hatch', bird_code: 'H' }),
    bird({
      id: 103,
      name: 'Cross Dam',
      gender: 'Hen',
      breed: 'Lemon x Hatch',
      sire: 'Lemon Sire',
      dam: 'Hatch Dam',
      bird_code: 'LH',
    }),
    bird({ id: 104, name: 'Hatch Sire', gender: 'Rooster', breed: 'Hatch', bird_code: '2' }),
    bird({
      id: 105,
      name: 'Cross Son 1',
      gender: 'Rooster',
      sire: 'Hatch Sire',
      dam: 'Cross Dam',
      bird_code: '2LH1',
    }),
    bird({
      id: 106,
      name: 'Cross Son 2',
      gender: 'Rooster',
      sire: 'Hatch Sire',
      dam: 'Cross Dam',
      bird_code: '2LH2',
    }),
  ];

  it('keeps the crisscross summary, pair filter and card tag', () => {
    renderFamiliesDirectory(vi.fn(), { fowls: crisscrossFamily });

    const summary = screen.getByTestId('family-type-summary');
    expect(within(summary).getByText('Crisscross')).toBeInTheDocument();
    expect(within(summary).getByText('Outcross')).toBeInTheDocument();
    expect(within(summary).getByText('Others')).toBeInTheDocument();

    const card = screen.getByText('Family 1').closest('article') as HTMLElement;
    expect(within(card).getByTestId('crisscross-badge')).toBeInTheDocument();

    const filter = screen.getByLabelText('Pair type filter');
    fireEvent.change(filter, { target: { value: 'crisscross' } });
    expect(window.location.search).toContain('pair=crisscross');
    expect(screen.getByText('Family 1')).toBeInTheDocument();

    fireEvent.change(filter, { target: { value: 'outcross' } });
    expect(screen.queryByText('Cross Son 1')).toBeNull();
    expect(screen.queryByText('Cross Son 2')).toBeNull();
  });

  it('keeps the crisscross tag on Sire and Dam pair headers', () => {
    renderDirectory(vi.fn(), { fowls: crisscrossFamily });

    fireEvent.click(screen.getByRole('tab', { name: /Cock Offspring Tree/i }));
    fireEvent.click(screen.getByRole('combobox', { name: /Select Cock/i }));
    const sireList = screen.getByRole('listbox', { name: /Cocks list/i });
    fireEvent.click(within(sireList).getByRole('option', { name: /Hatch Sire/ }));
    const sireRegion = screen.getByRole('region', { name: /Hatch Sire details/i });
    expect(within(sireRegion).getByTestId('crisscross-badge')).toBeInTheDocument();
  });

  it('renders the shared banner without rendering a page-level footer band', () => {
    renderDirectory();
    expect(
      screen.getByRole('heading', { level: 1, name: /Family Lineage Directory/i }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('footer-band')).not.toBeInTheDocument();
  });

  it('lists only feather colors that exist in the data', () => {
    const colored = family.map((fowl, index) => ({
      ...fowl,
      feather_color: index % 2 === 0 ? 'White' : 'Brown Red',
    }));
    renderDirectory(vi.fn(), { fowls: colored });
    const select = screen.getByLabelText('Feather color');
    const options = within(select)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toContain('White');
    expect(options).toContain('Brown Red');
    expect(options).not.toContain('Ginger');
  });

  it('dims non-matching birds, updates the live count and restores from the URL', async () => {
    renderDirectory();
    const count = screen.getByText(/7 birds match/i);
    expect(count).toBeInTheDocument();

    const cardCount = screen.getAllByTestId('lineage-bird-card').length;
    const connectorCount = screen
      .getByTestId('lineage-canvas')
      .querySelectorAll('svg path').length;

    fireEvent.change(screen.getByLabelText('Generation'), { target: { value: '2' } });
    expect(window.location.search).toContain('gen=2');
    expect(screen.getByText(/4 birds match/i)).toBeInTheDocument();
    expect(cardForTest('Sire 1').className).toMatch(/opacity-40/);
    expect(cardForTest('Offspring 1A1').className).not.toMatch(/opacity-40/);
    expect(screen.getAllByTestId('lineage-bird-card')).toHaveLength(cardCount);
    expect(
      screen.getByTestId('lineage-canvas').querySelectorAll('svg path'),
    ).toHaveLength(connectorCount);

    fireEvent.click(screen.getByRole('button', { name: /Clear filters/i }));
    expect(screen.getByText(/7 birds match/i)).toBeInTheDocument();
    expect(window.location.search).not.toContain('gen=');

    window.history.replaceState({}, '', '/lineage?tab=tree&gen=3&sex=male&pair=others');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Generation')).toHaveValue('3');
    });
    expect(screen.getByRole('button', { name: 'Cocks' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('Pair type')).toHaveValue('others');
  });

  it('switches to Table View, filters rows, sorts and opens the same details panel', async () => {
    renderDirectory();
    fireEvent.click(screen.getByRole('button', { name: 'Table View' }));
    expect(window.location.search).toContain('view=table');

    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(8);
    expect(within(table).getAllByText('Offspring 1A1').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('Generation'), { target: { value: '2' } });
    expect(screen.getAllByText(/4 of 7 birds/i).length).toBeGreaterThan(0);
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(
      within(table).queryByRole('button', { name: 'Open details for Sire 1' }),
    ).not.toBeInTheDocument();

    fireEvent.click(within(table).getByRole('button', { name: 'Name' }));
    expect(within(table).getByRole('columnheader', { name: 'Name' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    fireEvent.click(within(table).getByRole('button', { name: 'Name' }));
    expect(within(table).getByRole('columnheader', { name: 'Name' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );

    fireEvent.click(within(table).getByRole('button', { name: /Open details for Offspring 1A1/i }));
    expect(screen.getByTestId('lineage-details')).toHaveTextContent('Offspring 1A1');
    fireEvent.click(screen.getByRole('button', { name: /Back to insights/i }));
    expect(screen.getByTestId('lineage-insights')).toBeInTheDocument();

    window.history.pushState({}, '', '/lineage?tab=tree');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('lineage-canvas')).toBeInTheDocument();
    });
  });

  it('restores view and filters from the URL after a refresh', () => {
    window.history.replaceState({}, '', '/lineage?tab=tree&view=table&gen=2&sex=female');
    renderDirectory();

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByLabelText('Generation')).toHaveValue('2');
    expect(screen.getByRole('button', { name: 'Hens' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Table View' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows real insights figures and returns from details', () => {
    renderDirectory();
    const insights = screen.getByTestId('lineage-insights');
    expect(within(insights).getByText(/Sire 1/i)).toBeInTheDocument();
    expect(within(insights).getByText('Birds shown').nextElementSibling).toHaveTextContent('7');
    expect(
      within(insights).getByText('Generations shown').nextElementSibling,
    ).toHaveTextContent('3');
    expect(within(insights).getByText('Breeding pairs').nextElementSibling).toHaveTextContent(
      '2',
    );
    expect(within(insights).getByText('Cocks that fought').nextElementSibling).toHaveTextContent(
      '0 / 3',
    );

    fireEvent.click(cardForTest('Offspring 1A1'));
    expect(screen.getByTestId('lineage-details')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Back to insights/i }));
    expect(screen.getByTestId('lineage-insights')).toBeInTheDocument();

    fireEvent.click(cardForTest('Offspring 1A1'));
    fireEvent.click(screen.getByRole('button', { name: /View ancestors/i }));
    expect(screen.getByRole('tab', { name: /Pedigree \/ Ancestors/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

function cardForTest(name: string): HTMLElement {
  const card = screen
    .getAllByTestId('lineage-bird-card')
    .find((element) => element.textContent?.includes(name));
  if (!card) throw new Error(`No lineage card for ${name}`);
  return card;
}
