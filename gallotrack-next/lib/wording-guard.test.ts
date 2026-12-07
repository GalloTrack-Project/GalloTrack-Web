import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findWordingIssuesInRepository, findWordingIssuesInText } from './wording-guard';

describe('visible wording guard', () => {
  it('fails on visible "Sire" copy and attributes', () => {
    const fixture = [
      '<section aria-label="Sire picker">',
      '  <p>Sire</p>',
      '  <p>Choose a Dam below</p>',
      '</section>',
    ].join('\n');
    const issues = findWordingIssuesInText('fixture.tsx', fixture);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.map((issue) => issue.line)).toEqual([1, 2, 3]);
  });

  it('does not match whole-word lookalikes', () => {
    const fixture = [
      '<p>desire damage Adam Amsterdam dampen</p>',
      "const value = 'desire';",
    ].join('\n');
    expect(findWordingIssuesInText('fixture.tsx', fixture)).toEqual([]);
  });

  it('allows placeholders, URL values and the glossary tooltip', () => {
    const fixture = [
      "const pair = '{sire} × {dam}';",
      "const tab = 'sire';",
      "const glossary = 'Cock = the father (sire). Hen = the mother (dam).';",
    ].join('\n');
    expect(findWordingIssuesInText('fixture.tsx', fixture)).toEqual([]);
  });

  it('passes on the repository', () => {
    const root = path.resolve(__dirname, '..');
    expect(findWordingIssuesInRepository(root)).toEqual([]);
  });
});
