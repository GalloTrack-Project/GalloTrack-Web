import { describe, expect, it } from 'vitest';
import {
  FOWL_IMPORT_TEMPLATE_CSV,
  parseFowlImportCsv,
  toFowlInsertPayload,
} from './fowl-import';

const existing = [
  { name: 'Existing Bird', bird_code: '1', chicken_code: '1', wing_band: 'WB-1' },
];

const csv = (rows: string[]) =>
  ['Name,Sex,Breed,Code,Feather Color,Color Category,Birthdate,Wing Band,Status,Cock (father),Hen (mother)', ...rows].join(
    '\n',
  );

describe('fowl CSV import', () => {
  it('parses the template and common aliases', () => {
    const preview = parseFowlImportCsv(
      [
        'Name,Sex,Breed,Code,Feather Color,Color Category,Growth Stage,Trait,Eye Variant,Birthdate,Age,Weight,Height,Leg Color,Wing Band,Status,Cock (father),Hen (mother),Bloodline %,Notes',
        'Thunder Hatch,Rooster,Hatch,2,Brown Red,Red,Cock,Calm,Standard Eye,2024-01-15,12 Months,2.4,48,Yellow,SF-001,Active,,,100,Sample',
      ].join('\n'),
    );

    expect(preview.totalRows).toBe(1);
    expect(preview.issues).toEqual([]);
    expect(preview.rows[0]).toMatchObject({
      name: 'Thunder Hatch',
      gender: 'Rooster',
      breed: 'Hatch',
      code: '2',
      featherColor: 'Brown Red',
      growthStage: 'Cock',
      status: 'Active',
      bloodlinePct: 100,
    });
  });

  it('accepts the exported Cock/Hen parent columns without linking parents', () => {
    const preview = parseFowlImportCsv(
      [
        'Bird Code,Name,Gender,Breed,Feather Color,Birthdate,Cock (father),Hen (mother)',
        '2,Thunder Hatch,Rooster,Hatch,Brown Red,2024-01-15,Old Cock,Old Hen',
      ].join('\n'),
    );

    expect(preview.rows[0].sire).toBe('Old Cock');
    expect(preview.rows[0].dam).toBe('Old Hen');
    const payload = toFowlInsertPayload(preview.rows[0], 'user-1');
    expect(payload.sire_id).toBeUndefined();
    expect(payload.dam_id).toBeUndefined();
    expect(payload.sire_pct).toBe(50);
  });

  it('generates a missing code against existing codes', () => {
    const preview = parseFowlImportCsv(csv(['New Bird,Hen,Kelso,,Grey,Red,,,Active,,']), existing);
    expect(preview.rows).toHaveLength(1);
    expect(preview.rows[0].code).toBeTruthy();
    expect(preview.rows[0].code.toLowerCase()).not.toBe('1');
  });

  it('skips duplicate names, codes, and wing bands', () => {
    const preview = parseFowlImportCsv(
      csv([
        'Existing Bird,Rooster,Kelso,2,,Red,,,Active,,',
        'Another Bird,Rooster,Kelso,1,,Red,,,Active,,',
        'Third Bird,Hen,Kelso,3,,Red,,WB-1,Active,,',
      ]),
      existing,
    );

    expect(preview.rows).toHaveLength(0);
    expect(preview.duplicateCount).toBe(3);
    expect(preview.issues.filter((issue) => issue.severity === 'warning')).toHaveLength(3);
  });

  it('rejects missing required fields and invalid codes', () => {
    const preview = parseFowlImportCsv(
      csv([
        ',Rooster,Kelso,4,,Red,,,Active,,',
        'No Sex,,Kelso,5,,Red,,,Active,,',
        'No Breed,Rooster,,6,,Red,,,Active,,',
        'Bad Code,Rooster,Kelso,bad!code,,Red,,,Active,,',
      ]),
    );

    expect(preview.rows).toHaveLength(0);
    expect(preview.issues.filter((issue) => issue.severity === 'error')).toHaveLength(4);
  });

  it('builds a foundation payload when parent text is blank', () => {
    const preview = parseFowlImportCsv(csv(['Foundation Bird,Rooster,Kelso,7,,Red,,,Active,,']));
    const payload = toFowlInsertPayload(preview.rows[0], 'user-1');
    expect(payload).toMatchObject({
      user_id: 'user-1',
      name: 'Foundation Bird',
      sire: 'Foundation Stock',
      dam: 'Foundation Stock',
      sire_pct: 100,
      dam_pct: 100,
      bird_code: '7',
    });
    expect(payload.sire_id).toBeUndefined();
    expect(payload.dam_id).toBeUndefined();
  });

  it('ships a parseable template', () => {
    const preview = parseFowlImportCsv(FOWL_IMPORT_TEMPLATE_CSV);
    expect(preview.totalRows).toBe(1);
    expect(preview.rows[0].name).toBe('Thunder Hatch');
    expect(preview.issues).toEqual([]);
  });
});
