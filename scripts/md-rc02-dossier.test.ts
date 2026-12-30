/**
 * MD-RC02 Dossier Isolation & Queue Epoch Regression Test
 *
 * Verifies:
 *  - D20: fetchPatientDossierSql never queries clinicMessages by targetPhone and returns messages: [].
 *  - D01-D24: ClinicContext.hydratePatientDossier uses session-scoped dossierSession,
 *    useLayoutEffect cleanup, latest-request Symbol token, before/after idbReadOutboxSnapshot,
 *    strict patientId ownership checks on all 5 arrays, and does not merge dossier.messages.
 *  - D17: clinicIndexedDb tracks queueEpoch:<owner> atomically across enqueue/update/remove
 *    and exposes it in idbReadOutboxSnapshot().generation.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const ROOT = process.cwd();

test('MD-RC02-D20: getPatientDossierSql rejects phone-only message lookup', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/db/clinicRepo.ts'), 'utf8');
  const start = src.indexOf('export async function getPatientDossierSql');
  assert.ok(start !== -1, 'getPatientDossierSql must exist');
  const end = src.indexOf('\nexport ', start + 1);
  const body = src.slice(start, end === -1 ? src.length : end);

  assert.ok(!body.includes('clinicMessages.targetPhone'), 'Must not query clinicMessages by targetPhone');
  assert.ok(/messages\s*:\s*\[\]/.test(body), 'Must return messages: [] until patientId link exists');
});

test('MD-RC02-D01..D24: ClinicContext hydratePatientDossier enforces session, token, outbox epoch, and strict patientId', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/context/ClinicContext.tsx'), 'utf8');
  assert.ok(src.includes('const dossierSession = useMemo('), 'dossierSession must exist');
  assert.ok(src.includes('dossierSession.active = false;'), 'useLayoutEffect cleanup must deactivate session');
  assert.ok(src.includes('dossierSession.requests.clear();'), 'useLayoutEffect cleanup must clear requests');
  assert.ok(src.includes('dossierSession.cache.clear();'), 'useLayoutEffect cleanup must clear cache');

  const start = src.indexOf('const hydratePatientDossier = useCallback(');
  assert.ok(start !== -1, 'hydratePatientDossier must exist');
  const end = src.indexOf('const hasPermission = useCallback(', start);
  const body = src.slice(start, end);

  assert.ok(body.includes('const token = Symbol();'), 'Must tag each request with a Symbol token');
  assert.ok(body.includes('idbReadOutboxSnapshot()'), 'Must check outbox snapshot');
  assert.ok(body.includes('after.generation !== before.generation'), 'Must reject stale response on epoch change');
  assert.ok(body.includes('dossier.patient?.id !== cleanId'), 'Must verify patient.id === cleanId');
  for (const col of ['appointments', 'treatments', 'financials', 'labOrders', 'implants']) {
    assert.ok(body.includes(`dossier.${col}`), `Must validate ${col} ownership`);
  }
  assert.ok(body.includes('row.patientId !== cleanId'), 'Must reject any child row belonging to another patient');
  assert.ok(!body.includes('setMessages('), 'Must not merge phone-only dossier messages into state');
});

test('MD-RC02-D17: clinicIndexedDb atomically updates queueEpoch in SNAPSHOT_STORE', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/utils/clinicIndexedDb.ts'), 'utf8');
  assert.ok(src.includes('function queueEpochKey('), 'queueEpochKey helper must exist');
  assert.ok(src.includes('function nextQueueEpochToken('), 'nextQueueEpochToken helper must exist');
  const matches = src.match(/nextQueueEpochToken\(\)/g) ?? [];
  assert.ok(matches.length >= 4, `Expected >=4 atomic queueEpoch bumps, found ${matches.length}`);
  assert.ok(src.includes('generation: epoch ?? computeOutboxGeneration(items)'), 'idbReadOutboxSnapshot must prefer epoch');
});
