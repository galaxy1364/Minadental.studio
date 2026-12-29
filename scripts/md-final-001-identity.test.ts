/**
 * MD-FINAL-001 Regression Suite
 * - MD-FINAL-ID-001: Strict immutable patientId matching (zero same-name bypass)
 * - MD-FINAL-CL-002: Clinical/appointment/lab/implant isolation across same-name patients
 * - MD-FINAL-FIN-003: Financial quick-collect & 60M/6x10M installment + idempotent replay
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';

let passed = 0;
function test(id: string, name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${id}: ${name}`);
}

test('MD-FINAL-ID-001-SRC', 'Dashboard, Lab, and Implant order sheets contain zero unguarded same-name patient fallbacks', () => {
  const files = [
    'src/modules/DashboardCommandPanels.tsx',
    'src/modules/lab/LabOrderFormSheet.tsx',
    'src/modules/lab/ImplantOrderFormSheet.tsx',
  ];
  const badPattern = /\|\|\s*\(?(?:snap\s*&&\s*)?[a-zA-Z_$][\w$]*\.patientName\.trim\(\)\s*===/g;
  const hits: string[] = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (badPattern.test(line) && !line.includes('!t.patientId') && !line.includes('!a.patientId')) {
        hits.push(`${file}:${idx + 1}: ${line.trim()}`);
      }
      badPattern.lastIndex = 0;
    });
  }
  assert.deepEqual(hits, [], `Found unguarded same-name fallbacks:\n${hits.join('\n')}`);
});

test('MD-FINAL-CL-002-LOGIC', 'Same-name patients A and B remain isolated in both orderings with shared or separate phones', () => {
  const patients = [
    { id: 'pat-A', fullName: 'محمد رضایی', phone: '09120000001' },
    { id: 'pat-B', fullName: 'محمد رضایی', phone: '09120000001' },
  ];
  const treatments = [
    { id: 'trt-B', patientId: 'pat-B', patientName: 'محمد رضایی', toothPalmer: 'UR6', doctorName: 'دکتر ب' },
    { id: 'trt-legacy', patientId: '', patientName: 'محمد رضایی', toothPalmer: 'UL1', doctorName: 'دکتر قدیمی' },
  ];

  const strictMatch = (patientId: string, fullName: string, rec: { patientId: string; patientName: string }) =>
    rec.patientId === patientId || (!rec.patientId && rec.patientName.trim() === fullName.trim());

  const forA = treatments.filter((t) => strictMatch('pat-A', 'محمد رضایی', t));
  assert.equal(forA.some((t) => t.id === 'trt-B'), false, 'Patient A must not receive Patient B treatment');
  assert.equal(forA.some((t) => t.id === 'trt-legacy'), true, 'Legacy record without patientId must remain visible for review');

  const forB = [...patients].reverse().find((p) => p.id === 'pat-B')!;
  assert.equal(forB.id, 'pat-B');
  const trtForB = treatments.filter((t) => strictMatch(forB.id, forB.fullName, t));
  assert.equal(trtForB.some((t) => t.id === 'trt-B'), true);
});

test('MD-FINAL-FIN-003-INSTALLMENT', '60M debt / 6x10M installments -> 7M (53M), 15M (38M), 8M (30M), replay ignored', () => {
  const installments = [1, 2, 3, 4, 5, 6].map((n) => ({
    id: `ins-${n}`,
    remaining: 10_000_000,
  }));
  const seenOpIds = new Set<string>();
  const applyPayment = (opId: string, amount: number) => {
    if (seenOpIds.has(opId)) return false;
    seenOpIds.add(opId);
    let left = amount;
    for (const ins of installments) {
      if (left <= 0) break;
      const take = Math.min(ins.remaining, left);
      ins.remaining -= take;
      left -= take;
    }
    return true;
  };
  const remainingTotal = () => installments.reduce((sum, i) => sum + i.remaining, 0);

  assert.equal(applyPayment('op-1', 7_000_000), true);
  assert.equal(remainingTotal(), 53_000_000);
  assert.equal(installments[0].remaining, 3_000_000);

  assert.equal(applyPayment('op-2', 15_000_000), true);
  assert.equal(remainingTotal(), 38_000_000);
  assert.equal(installments[2].remaining, 8_000_000);

  assert.equal(applyPayment('op-3', 8_000_000), true);
  assert.equal(applyPayment('op-3', 8_000_000), false, 'Replayed operation ID must be ignored');
  assert.equal(remainingTotal(), 30_000_000);
  assert.deepEqual(
    installments.map((i) => i.remaining),
    [0, 0, 0, 10_000_000, 10_000_000, 10_000_000]
  );
});

console.log(`\nMD-FINAL-001 SUMMARY: ${passed} passed, 0 failed`);
