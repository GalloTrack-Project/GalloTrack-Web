'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { Modal } from '@/components/ui';
import { useFowl } from '@/lib/contexts/fowl-context';
import { useUserSettings } from '@/lib/hooks/use-user-settings';
import { supabase } from '@/lib/registry';
import { toastMessage } from '@/lib/toast-bus';
import {
  buildImportPreview,
  CHICKEN_TEMPLATE_CSV,
  CHICKEN_TEMPLATE_FILENAME,
  downloadImportTemplate,
  MATCH_TEMPLATE_CSV,
  MATCH_TEMPLATE_FILENAME,
  type ChickenImportInput,
  type ImportKind,
  type ImportValidationResult,
  type MatchImportInput,
} from '@/lib/bulk-import';

type Props = {
  open: boolean;
  onClose: () => void;
};

type ImportTab = 'chickens' | 'matches';

type ImportSummary = {
  kind: ImportKind;
  inserted: number;
  skippedDuplicates: number;
  fileName: string;
};

export default function BulkImportModal({ open, onClose }: Props) {
  const fowl = useFowl();
  const settings = useUserSettings();
  const [tab, setTab] = useState<ImportTab>('chickens');
  const [fileName, setFileName] = useState('');
  const [inputs, setInputs] = useState<Array<ChickenImportInput | MatchImportInput>>([]);
  const [validation, setValidation] = useState<ImportValidationResult | null>(null);
  const [fileIssues, setFileIssues] = useState<string[]>([]);
  const [includedRows, setIncludedRows] = useState<Record<number, boolean>>({});
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<string[]>([]);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resetPreview = () => {
    setFileName('');
    setInputs([]);
    setValidation(null);
    setFileIssues([]);
    setIncludedRows({});
    setConfirming(false);
    setServerError(null);
    setServerIssues([]);
  };

  const resetAll = () => {
    resetPreview();
    setSummary(null);
    setTab('chickens');
  };

  const closeModal = () => {
    if (importing) return;
    resetAll();
    onClose();
  };

  const switchTab = (next: ImportTab) => {
    if (importing || next === tab) return;
    setTab(next);
    resetPreview();
  };

  const hasErrors = useMemo(
    () => Boolean(validation?.rows.some((row) => row.issues.some((i) => i.severity === 'error'))),
    [validation],
  );
  const duplicateWarnings = useMemo(
    () => validation?.rows.filter((row) => row.toggleable).length ?? 0,
    [validation],
  );
  const includedCount = useMemo(() => {
    if (!validation) return 0;
    return validation.rows.filter(
      (row) =>
        includedRows[row.row] !== false &&
        !row.issues.some((issue) => issue.severity === 'error'),
    ).length;
  }, [validation, includedRows]);
  const skippedDuplicateCount = useMemo(() => {
    if (!validation) return 0;
    return validation.rows.filter(
      (row) => row.toggleable && includedRows[row.row] === false,
    ).length;
  }, [validation, includedRows]);

  const canImport =
    Boolean(validation) &&
    fileIssues.length === 0 &&
    !hasErrors &&
    includedCount > 0 &&
    !parsing &&
    !importing;

  const handleTemplateDownload = () => {
    if (tab === 'chickens') {
      downloadImportTemplate(CHICKEN_TEMPLATE_FILENAME, CHICKEN_TEMPLATE_CSV);
    } else {
      downloadImportTemplate(MATCH_TEMPLATE_FILENAME, MATCH_TEMPLATE_CSV);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    resetPreview();
    setSummary(null);
    setFileName(file.name);
    setParsing(true);
    try {
      const parsed = await buildImportPreview(tab, file, {
        existingFowls: fowl.fowls,
        existingMatches: fowl.matchHistory,
        matchLocationRequired: Boolean(settings.match_location_required),
      });
      setInputs(parsed.inputs);
      setFileIssues(parsed.fileIssues);
      setValidation(parsed.validation);
      const nextIncluded: Record<number, boolean> = {};
      for (const row of parsed.validation.rows) {
        nextIncluded[row.row] = row.includedDefault;
      }
      setIncludedRows(nextIncluded);
    } catch (error: unknown) {
      setFileIssues([
        `Could not read the file: ${error instanceof Error ? error.message : String(error)}`,
      ]);
      setValidation(null);
      setInputs([]);
    } finally {
      setParsing(false);
    }
  };

  const toggleRow = (rowNumber: number) => {
    setIncludedRows((prev) => ({ ...prev, [rowNumber]: prev[rowNumber] === false }));
    setConfirming(false);
  };

  const handleConfirmImport = async () => {
    if (!validation || !canImport || importing) return;
    const selectedInputs = inputs.filter((input) => includedRows[input.row] !== false);
    if (selectedInputs.length === 0) return;
    setImporting(true);
    setServerError(null);
    setServerIssues([]);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setServerError('You must be signed in to import records.');
        return;
      }
      const response = await fetch('/api/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ kind: tab, rows: selectedInputs }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const issues = Array.isArray(body.issues)
          ? body.issues.map((issue: { row?: number; message?: string }) =>
              issue.row ? `Row ${issue.row}: ${issue.message}` : String(issue.message || ''),
            )
          : [];
        setServerError(
          typeof body.error === 'string' && body.error
            ? body.error
            : 'The import could not be completed.',
        );
        setServerIssues(issues.filter(Boolean));
        return;
      }
      const inserted = Number(body.inserted) || selectedInputs.length;
      setSummary({
        kind: tab,
        inserted,
        skippedDuplicates: skippedDuplicateCount,
        fileName,
      });
      setConfirming(false);
      toastMessage(
        `Imported ${inserted} ${tab === 'chickens' ? 'chicken' : 'match'}${
          inserted === 1 ? '' : tab === 'chickens' ? 's' : 'es'
        } successfully.`,
        'success',
      );
      await fowl.fetchDatabaseResources();
    } catch (error: unknown) {
      setServerError(
        `Import failed: ${error instanceof Error ? error.message : String(error)}. No records were saved.`,
      );
    } finally {
      setImporting(false);
    }
  };

  const footer = summary ? (
    <button
      type="button"
      onClick={closeModal}
      className="bg-primary text-primary-foreground hover:bg-primary/90 min-h-11 cursor-pointer rounded-md px-4 text-sm font-black"
    >
      Done
    </button>
  ) : (
    <>
      <button
        type="button"
        onClick={closeModal}
        disabled={importing}
        className="border-border bg-card text-foreground hover:bg-muted min-h-11 cursor-pointer rounded-md border px-4 text-sm font-bold disabled:opacity-50"
      >
        Close
      </button>
      {validation && !summary && (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={!canImport || confirming}
          className="bg-primary text-primary-foreground hover:bg-primary/90 min-h-11 cursor-pointer rounded-md px-4 text-sm font-black disabled:cursor-not-allowed disabled:opacity-50"
        >
          Review &amp; import
        </button>
      )}
    </>
  );

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Import chickens and match logs"
      description="Upload a .csv or .xlsx file, review every row, then confirm a single all-or-nothing import for your farm."
      icon={<FileSpreadsheet className="h-5 w-5" aria-hidden="true" />}
      className="max-w-5xl"
      footer={footer}
    >
      {summary ? (
        <div className="space-y-4 py-2">
          <div
            role="status"
            className="border-success/30 bg-success/10 flex items-start gap-3 rounded-lg border p-4"
          >
            <CheckCircle2 className="text-success mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <p className="text-foreground text-sm font-black">Import complete</p>
              <p className="text-muted-foreground text-sm font-semibold">
                Imported {summary.inserted}{' '}
                {summary.kind === 'chickens'
                  ? `chicken record${summary.inserted === 1 ? '' : 's'}`
                  : `match record${summary.inserted === 1 ? '' : 's'}`}{' '}
                from {summary.fileName} into your farm.
              </p>
              {summary.skippedDuplicates > 0 && (
                <p className="text-muted-foreground text-xs font-semibold">
                  {summary.skippedDuplicates} duplicate match row
                  {summary.skippedDuplicates === 1 ? '' : 's'} skipped.
                </p>
              )}
            </div>
          </div>
          <p className="text-muted-foreground text-xs font-semibold">
            The registry and match logs have been refreshed.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="bg-muted inline-flex rounded-lg p-1" role="tablist" aria-label="Import type">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'chickens'}
                onClick={() => switchTab('chickens')}
                className={`min-h-9 cursor-pointer rounded-md px-3 text-xs font-black ${
                  tab === 'chickens'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Chickens
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'matches'}
                onClick={() => switchTab('matches')}
                className={`min-h-9 cursor-pointer rounded-md px-3 text-xs font-black ${
                  tab === 'matches'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Match Logs
              </button>
            </div>
            <button
              type="button"
              onClick={handleTemplateDownload}
              className="border-border bg-card text-foreground hover:bg-muted inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-bold"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download {tab === 'chickens' ? 'chicken' : 'match'} template (CSV)
            </button>
          </div>

          <div className="border-border bg-muted/30 space-y-3 rounded-lg border border-dashed p-4">
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                aria-label={tab === 'chickens' ? 'Choose chicken import file' : 'Choose match import file'}
                onChange={handleFileChange}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={parsing || importing}
                className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-4 text-xs font-black disabled:opacity-50"
              >
                {parsing ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {parsing ? 'Reading file...' : 'Choose .csv or .xlsx file'}
              </button>
              {fileName && (
                <span className="text-muted-foreground break-all text-xs font-semibold">
                  {fileName}
                </span>
              )}
            </div>
            <p className="text-muted-foreground text-xs font-semibold">
              {tab === 'chickens'
                ? 'Required: Name, Sex (Cock, Hen, or Rooster), Breed. Cock (father) and Hen (mother) can refer to a Chicken Code or Name in the same file or your farm.'
                : 'Date, Opponent, Outcome, and a Chicken Code or Name are required. Match rows can only reference Cock chickens; Hen rows are rejected.'}
            </p>
            <p className="text-muted-foreground text-xs font-semibold">
              Dates are normalized to YYYY-MM-DD and shown in the preview so you can verify them before saving.
            </p>
          </div>

          {fileIssues.length > 0 && (
            <ul className="border-danger/30 bg-danger/10 text-danger space-y-1 rounded-md border p-3 text-xs font-bold">
              {fileIssues.map((issue, index) => (
                <li key={`${issue}-${index}`}>{issue}</li>
              ))}
            </ul>
          )}

          {serverError && (
            <div role="alert" className="border-danger/30 bg-danger/10 text-danger space-y-1 rounded-md border p-3 text-xs font-bold">
              <p>{serverError} No records were saved.</p>
              {serverIssues.length > 0 && (
                <ul className="space-y-0.5 font-semibold">
                  {serverIssues.slice(0, 8).map((issue, index) => (
                    <li key={`${issue}-${index}`}>{issue}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {validation && (
            <>
              <div className="flex flex-wrap gap-2 text-xs font-bold">
                <span className="border-border bg-card rounded-full border px-3 py-1">
                  {validation.rows.length} total row{validation.rows.length === 1 ? '' : 's'}
                </span>
                <span className="border-success/30 bg-success/10 text-success rounded-full border px-3 py-1">
                  {includedCount} ready to import
                </span>
                {hasErrors && (
                  <span className="border-danger/30 bg-danger/10 text-danger rounded-full border px-3 py-1">
                    {validation.rows.filter((row) =>
                      row.issues.some((issue) => issue.severity === 'error'),
                    ).length}{' '}
                    row
                    {validation.rows.filter((row) =>
                      row.issues.some((issue) => issue.severity === 'error'),
                    ).length === 1
                      ? ''
                      : 's'}{' '}
                    with errors
                  </span>
                )}
                {duplicateWarnings > 0 && (
                  <span className="border-warning/30 bg-warning/10 text-warning rounded-full border px-3 py-1">
                    {duplicateWarnings} duplicate warning{duplicateWarnings === 1 ? '' : 's'}
                  </span>
                )}
                {duplicateWarnings > 0 && (
                  <span className="text-muted-foreground font-semibold">
                    Duplicate matches are skipped by default; tick a row to include it.
                  </span>
                )}
              </div>

              <div className="border-border max-h-[45vh] overflow-auto rounded-lg border">
                <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                  <thead className="bg-muted sticky top-0 z-10">
                    <tr>
                      <th className="border-border border-b px-2 py-2 font-black">Row</th>
                      {validation.columns.map((column) => (
                        <th
                          key={column.key}
                          className="border-border border-b px-2 py-2 font-black whitespace-nowrap"
                        >
                          {column.label}
                        </th>
                      ))}
                      <th className="border-border border-b px-2 py-2 font-black">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validation.rows.map((row) => {
                      const errors = row.issues.filter((issue) => issue.severity === 'error');
                      const warnings = row.issues.filter((issue) => issue.severity === 'warning');
                      const attached = includedRows[row.row] !== false;
                      return (
                        <tr key={row.row} className="border-border border-b align-top last:border-b-0">
                          <td className="text-muted-foreground px-2 py-2 font-mono font-bold">
                            {row.row}
                          </td>
                          {validation.columns.map((column) => (
                            <td
                              key={column.key}
                              className="text-foreground max-w-[220px] px-2 py-2 font-semibold break-words"
                            >
                              {row.display[column.key] || '—'}
                            </td>
                          ))}
                          <td className="min-w-[190px] space-y-1 px-2 py-2">
                            {errors.map((issue, index) => (
                              <p
                                key={`${issue.code}-${index}`}
                                className="text-danger flex items-start gap-1 font-bold"
                              >
                                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{issue.message}</span>
                              </p>
                            ))}
                            {warnings.map((issue, index) => (
                              <p
                                key={`${issue.code}-${index}`}
                                className="text-warning flex items-start gap-1 font-bold"
                              >
                                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{issue.message}</span>
                              </p>
                            ))}
                            {row.toggleable && errors.length === 0 && (
                              <label className="text-foreground flex cursor-pointer items-center gap-2 text-xs font-black">
                                <input
                                  type="checkbox"
                                  checked={attached}
                                  onChange={() => toggleRow(row.row)}
                                  aria-label={`Include duplicate row ${row.row}`}
                                />
                                {attached ? 'Include this row' : 'Skip this row'}
                              </label>
                            )}
                            {errors.length === 0 && warnings.length === 0 && (
                              <p className="text-success font-bold">Ready</p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {confirming && (
                <div
                  role="region"
                  aria-label="Confirm import"
                  className="border-primary/30 bg-accent-soft space-y-2 rounded-lg border p-3 text-xs font-semibold"
                >
                  <p className="text-foreground font-black">
                    Import {includedCount}{' '}
                    {tab === 'chickens'
                      ? `chicken row${includedCount === 1 ? '' : 's'}`
                      : `match row${includedCount === 1 ? '' : 's'}`}{' '}
                    into your farm?
                  </p>
                  <p className="text-muted-foreground">
                    All selected rows are saved together in one transaction. If any row fails, nothing is saved.
                    {skippedDuplicateCount > 0
                      ? ` ${skippedDuplicateCount} duplicate match row${
                          skippedDuplicateCount === 1 ? '' : 's'
                        } will be skipped.`
                      : ''}
                  </p>
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setConfirming(false)}
                      disabled={importing}
                      className="border-border bg-card text-foreground hover:bg-muted min-h-9 cursor-pointer rounded-md border px-3 font-bold disabled:opacity-50"
                    >
                      Back to preview
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmImport}
                      disabled={importing}
                      className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-3 font-black disabled:opacity-50"
                    >
                      {importing && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                      {importing ? 'Importing...' : 'Confirm import'}
                    </button>
                  </div>
                </div>
              )}

              {hasErrors && (
                <p className="text-danger text-xs font-bold">
                  Fix the highlighted rows and upload the file again before importing. No rows have been saved.
                </p>
              )}
            </>
          )}
        </>
      )}
    </Modal>
  );
}
