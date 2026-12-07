/**
 * Visible-wording guard.
 *
 * Fails when the whole words "Sire" or "Dam" appear in user-visible copy.
 * Whole-word matching means desire, damage, Adam, Amsterdam and dampen pass.
 * Database columns, types, URL values, test IDs, stored legacy values and the
 * one Cock/Hen glossary tooltip are explicitly allowlisted in lib/wording-guard.
 *
 * Usage: npm run check:wording
 */
import path from 'node:path';
import { findWordingIssuesInRepository } from '../lib/wording-guard';

const root = path.resolve(__dirname, '..');
const issues = findWordingIssuesInRepository(root);

if (issues.length === 0) {
  console.log('Wording check passed: no visible "Sire" or "Dam" labels.');
  process.exit(0);
}

console.error(`Wording check failed: ${issues.length} visible "Sire"/"Dam" occurrence(s).`);
for (const issue of issues) {
  console.error(`  ${issue.file}:${issue.line}  [${issue.word}]  ${issue.text}`);
}
process.exit(1);
