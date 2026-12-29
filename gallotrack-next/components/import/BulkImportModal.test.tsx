import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BulkImportModal from './BulkImportModal';

const mocks = vi.hoisted(() => ({
  fetchDatabaseResources: vi.fn().mockResolvedValue(undefined),
  getSession: vi.fn().mockResolvedValue({
    data: { session: { access_token: 'token-123' } },
  }),
}));
const { fetchDatabaseResources } = mocks;

vi.mock('@/lib/contexts/fowl-context', () => ({
  useFowl: () => ({
    fowls: [
      {
        id: 10,
        name: 'Old Cock',
        breed: 'Hatch',
        gender: 'Rooster',
        bird_code: '1',
        wing_band: null,
        status: 'Active',
      },
    ],
    matchHistory: [],
    fetchDatabaseResources: mocks.fetchDatabaseResources,
  }),
}));
vi.mock('@/lib/hooks/use-user-settings', () => ({
  useUserSettings: () => ({ match_location_required: false }),
}));
vi.mock('@/lib/registry', () => ({
  supabase: { auth: { getSession: mocks.getSession } },
}));
vi.mock('@/lib/toast-bus', () => ({
  toastMessage: vi.fn(),
}));

function csvFile(name: string, content: string): File {
  return new File([content], name, { type: 'text/csv' });
}

describe('BulkImportModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, inserted: 1 }),
      }),
    );
  });

  it('previews chicken rows, confirms, posts selected rows, and shows summary', async () => {
    render(<BulkImportModal open onClose={vi.fn()} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /download chicken template/i })).toBeInTheDocument();

    const file = csvFile(
      'chickens.csv',
      'Name,Sex,Breed,Birthdate\nNew Cock,Cock,Hatch,2024-01-15\n',
    );
    fireEvent.change(screen.getByLabelText('Choose chicken import file'), {
      target: { files: [file] },
    });

    expect(await screen.findByText('Ready')).toBeInTheDocument();
    expect(await screen.findByText('2024-01-15')).toBeInTheDocument();
    expect(screen.getByText('1 ready to import')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /review & import/i }));
    expect(screen.getByText(/Import 1 chicken row into your farm/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /confirm import/i }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(1);
    });
    const [url, options] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe('/api/import');
    expect(options.headers.Authorization).toBe('Bearer token-123');
    const body = JSON.parse(options.body);
    expect(body.kind).toBe('chickens');
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0]).toMatchObject({ name: 'New Cock', sex: 'Cock' });

    expect(await screen.findByText('Import complete')).toBeInTheDocument();
    expect(screen.getByText(/Imported 1 chicken record from chickens.csv/i)).toBeInTheDocument();
    expect(fetchDatabaseResources).toHaveBeenCalled();
  });

  it('shows duplicate match warnings and skips unchecked duplicate rows by default', async () => {
    render(<BulkImportModal open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Match Logs' }));
    const file = csvFile(
      'matches.csv',
      'Date,Chicken Code,Opponent,Outcome\n' +
        '2025-02-01,1,Opponent One,Win\n' +
        '2025-02-01,1,Opponent One,Win\n' +
        '2025-02-02,1,Opponent Two,Win\n',
    );
    fireEvent.change(screen.getByLabelText('Choose match import file'), {
      target: { files: [file] },
    });

    expect(await screen.findByText('1 duplicate warning')).toBeInTheDocument();
    expect(screen.getAllByText(/Duplicate of row/i).length).toBeGreaterThan(0);
    expect(screen.getByText('2 ready to import')).toBeInTheDocument();

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(1);
    expect(checkboxes[0]).not.toBeChecked();
    fireEvent.click(checkboxes[0]);
    expect(checkboxes[0]).toBeChecked();
    expect(screen.getByText('3 ready to import')).toBeInTheDocument();
  });
});
