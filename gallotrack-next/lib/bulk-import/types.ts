import type { FowlRecord, MatchRecord } from '@/lib/types';

export type ImportKind = 'chickens' | 'matches';

export type IssueSeverity = 'error' | 'warning';

export type ImportIssue = {
  row: number;
  field?: string;
  severity: IssueSeverity;
  code: string;
  message: string;
};

export type PreviewColumn = {
  key: string;
  label: string;
};

export type ValidatedImportRow = {
  row: number;
  issues: ImportIssue[];
  display: Record<string, string>;
  /** Whether the row is included when the user confirms the import. */
  includedDefault: boolean;
  /** True only for match duplicate warnings where the user may include/skip. */
  toggleable: boolean;
};

export type ImportValidationResult = {
  kind: ImportKind;
  columns: PreviewColumn[];
  rows: ValidatedImportRow[];
  /** Ordered rows sent to the transactional import RPC. */
  payloadRows: Record<string, unknown>[];
};

export type ChickenImportInput = {
  row: number;
  code: string;
  name: string;
  sex: string;
  breed: string;
  featherColor: string;
  colorCategory: string;
  growthStage: string;
  trait: string;
  eyeVariant: string;
  birthdate: string;
  age: string;
  weight: string;
  height: string;
  legColor: string;
  wingBand: string;
  status: string;
  sireName: string;
  damName: string;
  bloodlinePct: string;
  notes: string;
};

export type MatchImportInput = {
  row: number;
  date: string;
  chickenCode: string;
  chickenName: string;
  opponent: string;
  opponentBreed: string;
  opponentBloodline: string;
  opponentHatchDate: string;
  eventType: string;
  matchType: string;
  location: string;
  outcome: string;
  postFightCondition: string;
  cockCount: string;
  chickenClass: string;
  side: string;
  notes: string;
  derbyMatchNumber: string;
};

export type ImportFileParseResult<TInput> = {
  fileName: string;
  kind: ImportKind;
  inputs: TInput[];
  fileIssues: string[];
};

export type ChickenValidationOptions = {
  existingFowls: FowlRecord[];
  /** Override for deterministic tests (YYYY-MM-DD). */
  today?: string;
};

export type MatchValidationOptions = {
  existingFowls: FowlRecord[];
  existingMatches: MatchRecord[];
  matchLocationRequired?: boolean;
  today?: string;
};

export type ImportApiResult = {
  inserted: number;
  ids?: number[];
  skippedDuplicates?: number;
};
