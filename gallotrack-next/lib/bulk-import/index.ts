import {
  parseChickenImportTable,
  validateChickenImport,
} from './chickens';
import {
  parseMatchImportTable,
  validateMatchImport,
} from './matches';
import { readImportTableFromFile } from './table';
import type { FowlRecord, MatchRecord } from '@/lib/types';
import type {
  ChickenImportInput,
  ImportFileParseResult,
  ImportKind,
  ImportValidationResult,
  MatchImportInput,
} from './types';

export * from './dates';
export * from './table';
export * from './templates';
export * from './chickens';
export * from './matches';
export * from './types';

export type ParsedImportFile =
  | ImportFileParseResult<ChickenImportInput>
  | ImportFileParseResult<MatchImportInput>;

export async function parseImportFile(
  kind: ImportKind,
  file: File,
): Promise<ParsedImportFile> {
  const table = await readImportTableFromFile(file);
  if (kind === 'chickens') {
    const parsed = parseChickenImportTable(table);
    return {
      kind,
      fileName: file.name,
      inputs: parsed.inputs,
      fileIssues: parsed.fileIssues,
    };
  }
  const parsed = parseMatchImportTable(table);
  return {
    kind,
    fileName: file.name,
    inputs: parsed.inputs,
    fileIssues: parsed.fileIssues,
  };
}

export async function buildImportPreview(
  kind: ImportKind,
  file: File,
  options: {
    existingFowls: FowlRecord[];
    existingMatches: MatchRecord[];
    matchLocationRequired?: boolean;
    today?: string;
  },
): Promise<{
  fileName: string;
  fileIssues: string[];
  inputs: Array<ChickenImportInput | MatchImportInput>;
  validation: ImportValidationResult;
}> {
  const parsed = await parseImportFile(kind, file);
  const validation =
    kind === 'chickens'
      ? validateChickenImport(parsed.inputs as ChickenImportInput[], {
          existingFowls: options.existingFowls,
          today: options.today,
        })
      : validateMatchImport(parsed.inputs as MatchImportInput[], {
          existingFowls: options.existingFowls,
          existingMatches: options.existingMatches,
          matchLocationRequired: options.matchLocationRequired,
          today: options.today,
        });
  return {
    fileName: parsed.fileName,
    fileIssues: parsed.fileIssues,
    inputs: parsed.inputs,
    validation,
  };
}
