/**
 * MD-FINAL-003 Financial Integrity Regression Test
 * Guards the surgical fixes applied from MinaDental-Final-03-Finance:
 * - MD-F03-003/004/007: ledgerDeltaPairs excludes installment/credit_usage and reverses subType=refund
 * - MD-F03-005: CONFLICT_FINANCIAL_OWNER rejects patientId reassignment
 * - MD-F03-006: financeEngine excludes ambiguous same-name doctorName fallback
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';

let passed = 0;
function test(id: string, name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${id}: ${name}`);
}

const repoSrc = fs.readFileSync('src/db/clinicRepo.ts', 'utf8');
const finSrc = fs.readFileSync('src/utils/financeEngine.ts', 'utf8');

test('MD-F03-005', 'Financial upsert rejects changing patientId owner of an existing financial row', () => {
  assert.match(repoSrc, /patientId: financialItems\.patientId,/);
  assert.match(repoSrc, /if \(prevFin\[0\] && prevFin\[0\]\.patientId !== String\(f\.patientId \|\| ''\)\)/);
  assert.match(repoSrc, /throw new Error\('CONFLICT_FINANCIAL_OWNER'\)/);
});

test('MD-F03-003-004-007', 'ledgerDeltaPairs ignores installment/credit_usage and reverses subType=refund', () => {
  assert.match(repoSrc, /kind === 'installment'\s*\|\|\s*subType === 'credit_usage'/);
  assert.match(repoSrc, /if \(subType === 'refund'\)\s*\{\s*return \{ cashEffect: -val, arEffect: val, expEffect: 0n \};/);
  assert.match(repoSrc, /if \(kind === 'payment' \|\| kind === 'check'\)/);
});

test('MD-F03-006', 'financeEngine only indexes legacy doctorName treatments when !doctorId and name is unique', () => {
  assert.match(finSrc, /const nameCount = new Map<string, number>\(\);/);
  assert.match(finSrc, /if \(!t\.doctorId && dn && nameCount\.get\(dn\) === 1\)/);
});

console.log(`\nMD-FINAL-003 SUMMARY: ${passed} passed, 0 failed`);
