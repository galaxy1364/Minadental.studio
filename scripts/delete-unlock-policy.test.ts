import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeOtpChallengeHash,
  hydrateDeleteUnlockCutoffs,
  issueDeleteUnlockToken,
  issueScopedDeleteUnlockToken,
  revokeDeleteUnlockForUid,
  verifyDeleteUnlockToken,
  verifyOtpChallengeHash,
  verifyScopedDeleteUnlockToken,
} from '../src/server/deleteUnlock.ts';

test('MD-DEL-LOCK-01: general delete unlock token binds strictly to issuing admin UID', () => {
  const uid = 'admin-uid-01';
  const { unlockToken, expiresAtMs } = issueDeleteUnlockToken(uid);
  assert.ok(expiresAtMs > Date.now());
  assert.equal(verifyDeleteUnlockToken(unlockToken, uid), true);
  assert.equal(verifyDeleteUnlockToken(unlockToken, 'other-admin-uid'), false);
  assert.equal(verifyDeleteUnlockToken(unlockToken, ''), false);
});

test('MD-DEL-LOCK-02: scoped token binds strictly to exact uid, entityType, and entityId', () => {
  const uid = 'admin-uid-02';
  const { unlockToken, expiresAtMs } = issueScopedDeleteUnlockToken({
    uid,
    entityType: 'financial',
    entityId: 'fin-12345',
    reason: 'اصلاح ثبت تکراری طبق دستور مدیر',
  });
  assert.ok(expiresAtMs > Date.now());
  assert.equal(verifyScopedDeleteUnlockToken(unlockToken, uid, 'financial', 'fin-12345'), true);
  // Cross-record replay must fail
  assert.equal(verifyScopedDeleteUnlockToken(unlockToken, uid, 'financial', 'fin-99999'), false);
  // Cross-module replay must fail
  assert.equal(verifyScopedDeleteUnlockToken(unlockToken, uid, 'patient', 'fin-12345'), false);
  // Cross-user replay must fail
  assert.equal(verifyScopedDeleteUnlockToken(unlockToken, 'admin-uid-other', 'financial', 'fin-12345'), false);
});

test('MD-DEL-LOCK-03: general and scoped tokens cannot substitute for each other', () => {
  const uid = 'admin-uid-03';
  const general = issueDeleteUnlockToken(uid);
  const scoped = issueScopedDeleteUnlockToken({
    uid,
    entityType: 'patient',
    entityId: 'pat-77',
    reason: 'بایگانی پرونده آزمایشی',
  });
  assert.equal(verifyDeleteUnlockToken(scoped.unlockToken, uid), false);
  assert.equal(verifyScopedDeleteUnlockToken(general.unlockToken, uid, 'patient', 'pat-77'), false);
});

test('MD-DEL-LOCK-04: scoped token requires meaningful reason and valid target identifiers', () => {
  assert.throws(
    () =>
      issueScopedDeleteUnlockToken({
        uid: 'admin-uid-04',
        entityType: 'treatment',
        entityId: 'tr-1',
        reason: '   ',
      }),
    /INVALID_SCOPED_DELETE_REQUEST/
  );
  assert.throws(
    () =>
      issueScopedDeleteUnlockToken({
        uid: 'admin-uid-04',
        entityType: 'treatment',
        entityId: 'tr-1',
        reason: 'abc',
      }),
    /INVALID_SCOPED_DELETE_REQUEST/
  );
  assert.throws(
    () =>
      issueScopedDeleteUnlockToken({
        uid: 'admin-uid-04',
        entityType: '',
        entityId: 'tr-1',
        reason: 'دلیل معتبر ثبت شده',
      }),
    /INVALID_SCOPED_DELETE_REQUEST/
  );
});

test('MD-DEL-LOCK-05: tampered signatures and malformed tokens fail closed', () => {
  const uid = 'admin-uid-05';
  const { unlockToken } = issueScopedDeleteUnlockToken({
    uid,
    entityType: 'appointment',
    entityId: 'apt-10',
    reason: 'لغو نوبت آزمایشی',
  });
  const [payload, sig] = unlockToken.split('.');
  const flipped = sig.endsWith('A') ? sig.slice(0, -1) + 'B' : sig.slice(0, -1) + 'A';
  assert.equal(verifyScopedDeleteUnlockToken(`${payload}.${flipped}`, uid, 'appointment', 'apt-10'), false);
  assert.equal(verifyScopedDeleteUnlockToken('not-a-valid-token', uid, 'appointment', 'apt-10'), false);
  assert.equal(verifyDeleteUnlockToken(`${payload}.short`, uid), false);
});

test('MD-DEL-LOCK-06: revocation cutoff invalidates previously issued general and scoped tokens', () => {
  const uid = 'admin-uid-06';
  const general = issueDeleteUnlockToken(uid);
  const scoped = issueScopedDeleteUnlockToken({
    uid,
    entityType: 'labOrder',
    entityId: 'lab-55',
    reason: 'ابطال سفارش اشتباه',
  });
  assert.equal(verifyDeleteUnlockToken(general.unlockToken, uid), true);
  assert.equal(verifyScopedDeleteUnlockToken(scoped.unlockToken, uid, 'labOrder', 'lab-55'), true);

  const cutoff = Date.now() + 1000;
  revokeDeleteUnlockForUid(uid, cutoff);

  assert.equal(verifyDeleteUnlockToken(general.unlockToken, uid), false);
  assert.equal(verifyScopedDeleteUnlockToken(scoped.unlockToken, uid, 'labOrder', 'lab-55'), false);

  // Monotonic hydrate must never lower an existing cutoff
  hydrateDeleteUnlockCutoffs([{ uid, cutoffMs: 1 }]);
  assert.equal(verifyDeleteUnlockToken(general.unlockToken, uid), false);
});

test('MD-DEL-LOCK-07: OTP HMAC hash verifies exact match and rejects mismatches', () => {
  const hash = computeOtpChallengeHash('phone-digest-abc', '482910');
  assert.equal(hash.length, 64);
  assert.equal(verifyOtpChallengeHash('phone-digest-abc', '482910', hash), true);
  assert.equal(verifyOtpChallengeHash('phone-digest-abc', '482911', hash), false);
  assert.equal(verifyOtpChallengeHash('phone-digest-xyz', '482910', hash), false);
});
