import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDeleteSecurityHeaders } from '../src/utils/sqlSyncClient.ts';

test('MD-DEL-HDR-01: returns undefined when all header inputs are empty or whitespace', () => {
  assert.equal(buildDeleteSecurityHeaders({}), undefined);
  assert.equal(buildDeleteSecurityHeaders({ unlockToken: '   ', idempotencyKey: '', reason: '   ' }), undefined);
});

test('MD-DEL-HDR-02: encodes Persian delete reason, trims tokens, and forwards idempotency key', () => {
  const headers = buildDeleteSecurityHeaders({
    unlockToken: ' tok.abc ',
    idempotencyKey: ' idem-123 ',
    reason: '  لغو با درخواست بیمار  ',
  });
  assert.deepEqual(headers, {
    'X-MinaDental-Delete-Unlock': 'tok.abc',
    'X-Idempotency-Key': 'idem-123',
    'X-MinaDental-Delete-Reason': encodeURIComponent('لغو با درخواست بیمار'),
  });
  assert.equal(decodeURIComponent(headers!['X-MinaDental-Delete-Reason']), 'لغو با درخواست بیمار');
});

test('MD-DEL-HDR-03: truncates excessively long delete reasons to 300 chars before encoding', () => {
  const longReason = 'د'.repeat(420);
  const headers = buildDeleteSecurityHeaders({ reason: longReason });
  assert.ok(headers && headers['X-MinaDental-Delete-Reason']);
  assert.equal(decodeURIComponent(headers['X-MinaDental-Delete-Reason']).length, 300);
});
