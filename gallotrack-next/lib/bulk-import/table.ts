import type { ImportKind } from './types';

export const IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 5000;

export type ImportTableRow = {
  row: number;
  cells: string[];
};

export type ImportTable = {
  headers: string[];
  rows: ImportTableRow[];
  fileIssues: string[];
};

export function normalizeHeader(value: string): string {
  return String(value ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** RFC 4180 CSV parser returning a raw cell matrix (row 0 is the header). */
export function parseCsvMatrix(text: string): string[][] {
  let clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  clean = clean.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (char === '"') {
        if (next === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (char === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }
  if (currentField !== '' || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }
  return rows;
}

type SheetCell = {
  t?: string;
  v?: unknown;
  z?: string;
};

type XlsxModule = {
  read: (
    data: ArrayBuffer,
    opts: Record<string, unknown>,
  ) => { SheetNames: string[]; Sheets: Record<string, unknown> };
  utils: {
    decode_range: (ref: string) => { s: { r: number; c: number }; e: { r: number; c: number } };
    encode_cell: (cell: { r: number; c: number }) => string;
  };
  SSF: {
    is_date: (format: string) => boolean;
    parse_date_code: (serial: number) => { y: number; m: number; d: number } | null;
  };
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

function excelDateCellToIso(value: unknown, XLSX: XlsxModule): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getUTCFullYear()}-${pad2(value.getUTCMonth() + 1)}-${pad2(value.getUTCDate())}`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y) {
      return `${String(parsed.y).padStart(4, '0')}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
  }
  return null;
}

/**
 * Reads the first worksheet of an .xlsx workbook into a string matrix.
 * Real Excel date cells are converted with the Excel serial-date parser, not
 * through a timezone-shifting JS Date string conversion.
 */
export async function parseXlsxMatrix(buffer: ArrayBuffer): Promise<string[][]> {
  const imported = (await import('xlsx')) as unknown as {
    default?: Partial<XlsxModule>;
  } & Partial<XlsxModule>;
  const XLSX = (imported.default ?? imported) as XlsxModule;
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false, cellNF: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName] as
    | (Record<string, SheetCell | undefined> & { '!ref'?: string })
    | undefined;
  const ref = sheet?.['!ref'];
  if (!sheet || typeof ref !== 'string') return [];
  const range = XLSX.utils.decode_range(ref);
  const matrix: string[][] = [];

  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const row: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })];
      if (!cell || cell.t === 'z' || cell.v === null || cell.v === undefined) {
        row.push('');
        continue;
      }
      if (cell.t === 'd') {
        const iso = excelDateCellToIso(cell.v, XLSX);
        row.push(iso ?? String(cell.v ?? ''));
        continue;
      }
      if (cell.t === 'n') {
        const isDateFormat =
          typeof cell.z === 'string' && XLSX.SSF.is_date(cell.z);
        if (isDateFormat) {
          const iso = excelDateCellToIso(cell.v, XLSX);
          row.push(iso ?? String(cell.v ?? ''));
        } else {
          row.push(String(cell.v ?? ''));
        }
        continue;
      }
      if (cell.t === 'b') {
        row.push(cell.v ? 'TRUE' : 'FALSE');
        continue;
      }
      row.push(String(cell.v ?? ''));
    }
    matrix.push(row);
  }
  return matrix;
}

export function matrixToTable(matrix: string[][], fileIssues: string[] = []): ImportTable {
  const cleanMatrix = matrix.filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''));
  if (cleanMatrix.length === 0) {
    return { headers: [], rows: [], fileIssues: [...fileIssues, 'The file is empty.'] };
  }
  const headerIndex = matrix.findIndex((row) => row.some((cell) => String(cell ?? '').trim() !== ''));
  const headers = (matrix[headerIndex] || []).map((cell) => String(cell ?? '').trim());
  const rows: ImportTableRow[] = [];
  for (let index = headerIndex + 1; index < matrix.length; index += 1) {
    const raw = matrix[index] || [];
    if (!raw.some((cell) => String(cell ?? '').trim() !== '')) continue;
    rows.push({
      row: index + 1,
      cells: raw.map((cell) => String(cell ?? '').trim()),
    });
  }
  return { headers, rows, fileIssues };
}

export async function readImportTableFromFile(file: File): Promise<ImportTable> {
  const name = String(file.name || '').toLowerCase();
  const isCsv = name.endsWith('.csv') || file.type === 'text/csv';
  const isXlsx = name.endsWith('.xlsx');

  if (!isCsv && !isXlsx) {
    return {
      headers: [],
      rows: [],
      fileIssues: ['Choose a .csv or .xlsx file.'],
    };
  }
  if (file.size <= 0) {
    return { headers: [], rows: [], fileIssues: ['The selected file is empty.'] };
  }
  if (file.size > IMPORT_MAX_FILE_BYTES) {
    return { headers: [], rows: [], fileIssues: ['The file must be 5 MB or smaller.'] };
  }

  if (isCsv) {
    const text = await file.text();
    return matrixToTable(parseCsvMatrix(text));
  }

  const buffer = await file.arrayBuffer();
  const matrix = await parseXlsxMatrix(buffer);
  return matrixToTable(matrix, [`Read the first worksheet of ${file.name || 'the workbook'}.`]);
}

export function resolveHeaderIndexes(
  kind: ImportKind,
  headers: string[],
  aliases: Record<string, string[]>,
): { indexes: Record<string, number>; unknownHeaders: string[]; duplicateHeaders: string[] } {
  const aliasToField = new Map<string, string>();
  for (const [field, values] of Object.entries(aliases)) {
    for (const alias of values) {
      aliasToField.set(normalizeHeader(alias), field);
    }
  }
  const indexes: Record<string, number> = {};
  const unknownHeaders: string[] = [];
  const duplicateHeaders: string[] = [];
  const seenFields = new Set<string>();

  headers.forEach((header, index) => {
    const normalized = normalizeHeader(header);
    if (!normalized) return;
    const field = aliasToField.get(normalized);
    if (!field) {
      unknownHeaders.push(header);
      return;
    }
    if (seenFields.has(field)) {
      if (!duplicateHeaders.includes(header)) duplicateHeaders.push(header);
      return;
    }
    seenFields.add(field);
    indexes[field] = index;
  });

  return { indexes, unknownHeaders, duplicateHeaders };
}

export function cellAt(cells: string[], indexes: Record<string, number>, field: string): string {
  const index = indexes[field];
  if (index === undefined) return '';
  return String(cells[index] ?? '').trim();
}
