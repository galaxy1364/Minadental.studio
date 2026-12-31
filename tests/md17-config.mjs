import test from 'node:test';
import assert from 'node:assert/strict';
import {checkQaConfig} from '../src/db/qa-start.mjs';

const env = {
  NODE_ENV:'production', SQL_SSL:'true', STAFF_SESSION_SECRET:'x'.repeat(48),
  DELETE_LOCK_SECRET:'y'.repeat(48), MD_VERIFIED_STORAGE_UNIT:'TOMAN', DATABASE_URL:'postgresql://tester:fixture@db.invalid/md_qa_test'
};
test('accept the isolated QA configuration', () => checkQaConfig(env));
for (const field of Object.keys(env)) {
  test('deny missing ' + field, () =>
    assert.throws(() => checkQaConfig({...env,[field]:undefined}),/Invalid QA/));
}
for (const [name,changes] of Object.entries({
  productionDb:{DATABASE_URL:env.DATABASE_URL.replace('md_qa_test','postgres')},
  shortDeleteSecret:{DELETE_LOCK_SECRET:'abc'},
  sharedSecret:{DELETE_LOCK_SECRET:env.STAFF_SESSION_SECRET},
  shortSecret:{STAFF_SESSION_SECRET:'abc'},
  tlsOff:{SQL_SSL:'false'},
  params:{DATABASE_URL:env.DATABASE_URL+'?sslmode=disable'},
  badUnit:{MD_VERIFIED_STORAGE_UNIT:'unknown'},
  malformed:{DATABASE_URL:'bad-secret-url'},
  loopback:{DATABASE_URL:env.DATABASE_URL.replace('db.invalid','localhost')}
})) test('deny '+name, () => assert.throws(() => checkQaConfig({...env,...changes}),
  e => e.message.startsWith('Invalid QA') && !/fixture|bad-secret-url/.test(e.message)));
