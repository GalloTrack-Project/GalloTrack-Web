export function csvEscape(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return `\uFEFF${rows.map((row) => row.map(csvEscape).join(',')).join('\r\n')}`;
}

export const CHICKEN_TEMPLATE_HEADERS = [
  'Chicken Code',
  'Name',
  'Sex',
  'Breed',
  'Feather Color',
  'Color Category',
  'Growth Stage',
  'Trait',
  'Eye Variant',
  'Birthdate',
  'Age',
  'Weight',
  'Height',
  'Leg Color',
  'Wing Band',
  'Status',
  'Cock (father)',
  'Hen (mother)',
  'Bloodline %',
  'Notes',
] as const;

export const CHICKEN_TEMPLATE_CSV = buildCsv([
  [...CHICKEN_TEMPLATE_HEADERS],
  [
    '1',
    'Sample Cock',
    'Cock',
    'Hatch',
    'Brown Red',
    'Red',
    'Cock',
    'Calm',
    'Standard Eye',
    '2024-01-15',
    '12 Months',
    '2.4',
    '48',
    'Yellow',
    'SF-001',
    'Active',
    '',
    '',
    '100',
    'Example row - delete before importing',
  ],
  [
    'A',
    'Sample Hen',
    'Hen',
    'Hatch',
    'Brown Red',
    'Red',
    'Hen',
    'Calm',
    'Standard Eye',
    '2024-01-15',
    '12 Months',
    '1.8',
    '42',
    'Yellow',
    'SF-002',
    'Active',
    '',
    '',
    '100',
    'Example row - delete before importing',
  ],
  [
    '',
    'Sample Offspring',
    'Cock',
    'Hatch',
    'Brown Red',
    'Red',
    'Cock',
    'Calm',
    'Standard Eye',
    '2025-01-15',
    '12 Months',
    '2.0',
    '45',
    'Yellow',
    'SF-003',
    'Active',
    '1',
    'A',
    '100',
    'Example row - parents can refer to Code or Name in this file',
  ],
]);

export const MATCH_TEMPLATE_HEADERS = [
  'Date',
  'Chicken Code',
  'Chicken Name',
  'Opponent',
  'Opponent Breed',
  'Opponent Bloodline',
  'Opponent Hatch Date',
  'Event Type',
  'Match Type',
  'Location',
  'Outcome',
  'Post-Fight Condition',
  'Cock Count',
  'Chicken Class',
  'Side',
  'Notes',
  'Derby Match Number',
] as const;

export const MATCH_TEMPLATE_CSV = buildCsv([
  [...MATCH_TEMPLATE_HEADERS],
  [
    '2025-02-01',
    '1',
    'Sample Cock',
    'Opponent Entry',
    'Kelso',
    '',
    '',
    'Derby',
    'Main Event',
    'Sample Arena',
    'Win',
    'Fit / Recovered',
    '2',
    'Cock',
    '',
    'Example row - delete before importing',
    '1',
  ],
]);

export const CHICKEN_TEMPLATE_FILENAME = 'gallotrack-chicken-import-template.csv';
export const MATCH_TEMPLATE_FILENAME = 'gallotrack-match-import-template.csv';

export function downloadImportTemplate(filename: string, content: string): void {
  if (typeof window === 'undefined') return;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
