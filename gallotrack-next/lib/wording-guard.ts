import fs from 'node:fs';
import path from 'node:path';

export interface WordingIssue {
  file: string;
  line: number;
  text: string;
  word: string;
}

/**
 * Stored/legacy identifiers that intentionally keep the old literature terms
 * are allowlisted by normalizedForMatch (Sire Material, shared-sibling enums).
 * The only glossary is the single line exported from parent-role-labels.ts.
 */
const GLOSSARY = 'Cock = the father (sire). Hen = the mother (dam).';

const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.next',
  '.git',
  'coverage',
  'dist',
  'docs',
  'supabase',
  'scripts',
  'public',
  'venv',
  '__pycache__',
]);

const EXCLUDED_FILE = /(?:\.test|\.spec|\.fixture\.test)\.(?:ts|tsx)$/i;

const PER_FILE_ALLOWED = new Map<string, string[]>([
  // CSV role column values parsed from the sample farm, not displayed labels.
  ['lib/sample-farm-validator.ts', ['Sire', 'Dam']],
]);
const SOURCE_DIRS = ['app', 'components', 'lib'];
const LOCALE_JSON_DIR = 'locales';
const I18N_TS_DIR = 'lib/i18n';

function lineAt(text: string, index: number): number {
  return text.slice(0, index).split(/\r?\n/).length;
}

function lineText(text: string, line: number): string {
  return (text.split(/\r?\n/)[line - 1] ?? '').trim().slice(0, 200);
}

function isCommentLine(line: string): boolean {
  const trimmed = line.trim();
  return (
    trimmed.startsWith('//') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('*') ||
    trimmed.startsWith('{/*')
  );
}

/**
 * Removes placeholders and lowercase identifier literals before matching so
 * `{sire}` / 'dam' / sire_id never count as visible copy.
 */
function normalizedForMatch(value: string): string {
  return value
    .replace(/\$\{[^{}]*\}/g, ' ')
    .replace(/\{[a-zA-Z0-9_]+\}/g, ' ')
    .replace(/['"](sire|dam)['"]/g, ' ')
    .replace(/\b(sire|dam)_[a-zA-Z0-9_]*/g, ' ')
    .replace(/\b(sire|dam)(?=[A-Z])/g, ' ')
    .replace(new RegExp(GLOSSARY.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), ' ')
    .replace(/\b(?:Sire Material|SIRE MATERIAL|Half-Sibling \(Shared Sire\)|Half-Sibling \(Shared Dam\))/g, ' ');
}

function matchWord(value: string): string | null {
  const match = /\b(Sire|Dam)\b/i.exec(normalizedForMatch(value));
  return match ? match[1] : null;
}

function allowedExact(file: string, value: string): boolean {
  const allowed = PER_FILE_ALLOWED.get(file.replace(/\\/g, '/'));
  return Boolean(allowed?.includes(value.trim()));
}

function looksLikeIdentifierList(value: string): boolean {
  const items = value.split(',').map((item) => item.trim());
  return items.length > 1 && items.every((item) => /^[a-z_][a-z0-9_]*$/.test(item));
}

function extractCandidates(line: string): string[] {
  const candidates: string[] = [];

  // Only copy-bearing attributes; id/htmlFor/test ids are identifiers.
  const attrs =
    /\b(aria-label|aria-description|title|placeholder|alt|label|description|hint|summary)\s*=\s*(['"`])([\s\S]*?)\2/g;
  let match: RegExpExecArray | null;
  while ((match = attrs.exec(line)) !== null) {
    candidates.push(match[3] ?? '');
  }

  // String and template literals that look like copy (contain whitespace) or
  // are a single capitalised role word. This skips 'sire' / 'dam' identifiers.
  const quoted = /'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)"|`([^`\\]*(?:\\.[^`\\]*)*)`/g;
  while ((match = quoted.exec(line)) !== null) {
    const value = match[1] ?? match[2] ?? match[3] ?? '';
    if (value.includes('|||') || looksLikeIdentifierList(value)) continue;
    if (/\s/.test(value) || /^(Sire|Dam|SIRE|DAM)$/.test(value.trim())) {
      candidates.push(value);
    }
  }

  // JSX text nodes, including copy interrupted by {expressions} or <tags>.
  const jsxText = /(?<![=!-])>([^<>{}]*[A-Za-z][^<>{}]*)(?=\{|<)/g;
  while ((match = jsxText.exec(line)) !== null) {
    if (!match[1].includes('|||')) candidates.push(match[1]);
  }

  return candidates;
}

/** Scan one file's text; exported for the fixture test. */
export function findWordingIssuesInText(file: string, text: string): WordingIssue[] {
  const issues: WordingIssue[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (isCommentLine(line)) return;
    for (const candidate of extractCandidates(line)) {
      if (allowedExact(file, candidate)) continue;
      const word = matchWord(candidate);
      if (word) {
        issues.push({
          file: file.replace(/\\/g, '/'),
          line: index + 1,
          text: lineText(text, index + 1),
          word,
        });
        break;
      }
    }
  });
  return issues;
}

function walk(dir: string, extensions: Set<string>, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), extensions, out);
    } else if (extensions.has(path.extname(entry.name))) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function scanLocaleJson(root: string): WordingIssue[] {
  const issues: WordingIssue[] = [];
  const dir = path.join(root, LOCALE_JSON_DIR);
  if (!fs.existsSync(dir)) return issues;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const file = path.join(dir, name);
    const text = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const visit = (value: unknown) => {
      if (typeof value === 'string') {
        const word = matchWord(value);
        if (word) {
          const needle = JSON.stringify(value).slice(1, -1);
          const index = text.indexOf(needle);
          issues.push({
            file: `${LOCALE_JSON_DIR}/${name}`,
            line: index >= 0 ? lineAt(text, index) : 0,
            text: value.slice(0, 200),
            word,
          });
        }
      } else if (value && typeof value === 'object') {
        Object.values(value as Record<string, unknown>).forEach(visit);
      }
    };
    visit(parsed);
  }
  return issues;
}

/** Scan the repository's user-visible surface. */
export function findWordingIssuesInRepository(root = process.cwd()): WordingIssue[] {
  const issues: WordingIssue[] = [];

  const sourceFiles = SOURCE_DIRS.flatMap((dir) =>
    walk(path.join(root, dir), new Set(['.ts', '.tsx'])),
  ).filter((file) => !EXCLUDED_FILE.test(file));

  for (const file of sourceFiles) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    // i18n TS dictionaries are checked value-by-value through the locale JSON
    // export, so only scan the non-dictionary source here.
    if (rel.startsWith(`${I18N_TS_DIR}/`) && !rel.endsWith('.test.ts')) continue;
    if (rel === 'lib/wording-guard.ts') continue;
    issues.push(...findWordingIssuesInText(rel, fs.readFileSync(file, 'utf8')));
  }

  issues.push(...scanLocaleJson(root));

  return issues.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}
