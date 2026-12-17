import assert from 'node:assert/strict';
import { bootPhase11Harness, writeSignoffArtifact } from './cmpHarness.ts';

async function main() {
  const h = await bootPhase11Harness('002_sms_optout');
  const webhookSecret = process.env.SMS_WEBHOOK_SECRET || 'phase4-deterministic-sms-webhook-secret';
  const testPhone = '09125551122';

  try {
    // 1. Outbound SMS automatically includes «لغو ۱۱» footer & passes during daytime (11:30 IRST = 08:00 UTC)
    const dayPolicyRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/compliance/sms-policy-check',
      token: h.tokens.admin,
      label: 'SMS_DAYTIME_POLICY',
      body: {
        phone: testPhone,
        message: 'یادآوری نوبت فردا ساعت ۱۰ صبح کلینیک مینادنتال',
        enforceQuietHours: true,
        tehranNowIso: '2026-12-16T08:00:00.000Z', // 11:30 Asia/Tehran
      },
    });
    assert.equal(dayPolicyRes.status, 200);
    const dayJson = dayPolicyRes.json as {
      allowed: boolean;
      compliantMessage: string;
      footerApplied: boolean;
    };
    assert.equal(dayJson.allowed, true);
    assert.equal(dayJson.footerApplied, true);
    assert.ok(dayJson.compliantMessage.includes('لغو ۱۱'));

    // 2. Quiet hours check: 23:30 IRST (20:00 UTC) MUST block marketing/reminder SMS with 409
    const quietBlockRes = await h.httpCall({
      method: 'POST',
      path: '/api/sql/compliance/sms-policy-check',
      token: h.tokens.admin,
      label: 'SMS_QUIET_HOURS_BLOCK',
      body: {
        phone: testPhone,
        message: 'یادآوری نوبت فردا',
        enforceQuietHours: true,
        tehranNowIso: '2026-12-16T20:00:00.000Z', // 23:30 Asia/Tehran
      },
    });
    assert.equal(quietBlockRes.status, 409);
    assert.equal((quietBlockRes.json as { blockReason: string }).blockReason, 'SMS_QUIET_HOURS_ACTIVE');

    // Direct /api/sms/send enforcement in quiet hours MUST also reject 409
    const sendQuietRes = await h.httpCall({
      method: 'POST',
      path: '/api/sms/send',
      token: h.tokens.admin,
      label: 'SEND_QUIET_HOURS_BLOCK',
      body: {
        receptor: testPhone,
        message: 'یادآوری نوبت',
        enforceQuietHours: true,
        tehranNowIso: '2026-12-16T20:00:00.000Z',
      },
    });
    assert.equal(sendQuietRes.status, 409);

    // 3. Incoming webhook "لغو 11" -> opts out phone in PostgreSQL
    const optOutHook = await h.httpCall({
      method: 'POST',
      path: '/api/sms/webhook/incoming',
      headers: { 'x-webhook-secret': webhookSecret },
      label: 'INCOMING_OPT_OUT_11',
      body: { from: testPhone, message: 'لغو ۱۱' },
    });
    assert.equal(optOutHook.status, 200);
    assert.equal((optOutHook.json as { subscriptionAction: string }).subscriptionAction, 'opted_out');

    // Verify outbound SMS to opted-out phone is strictly blocked (403 SMS_OPTED_OUT)
    const blockedAfterOptOut = await h.httpCall({
      method: 'POST',
      path: '/api/sms/send',
      token: h.tokens.admin,
      label: 'SEND_AFTER_OPT_OUT_BLOCKED',
      body: {
        receptor: testPhone,
        message: 'پیام تبلیغاتی یا یادآوری',
        enforceQuietHours: false,
      },
    });
    assert.equal(blockedAfterOptOut.status, 403);
    assert.equal((blockedAfterOptOut.json as { code: string }).code, 'SMS_OPTED_OUT');

    // 4. Incoming webhook "۱۲" -> re-subscribes phone in PostgreSQL
    const optInHook = await h.httpCall({
      method: 'POST',
      path: '/api/sms/webhook/incoming',
      headers: { 'x-webhook-secret': webhookSecret },
      label: 'INCOMING_OPT_IN_12',
      body: { from: '+989125551122', message: '۱۲' },
    });
    assert.equal(optInHook.status, 200);
    assert.equal((optInHook.json as { subscriptionAction: string }).subscriptionAction, 'opted_in');

    // Policy check after "۱۲" re-subscribe MUST allow sending again
    const allowedAfterOptIn = await h.httpCall({
      method: 'POST',
      path: '/api/sql/compliance/sms-policy-check',
      token: h.tokens.admin,
      label: 'POLICY_AFTER_OPT_IN_12',
      body: {
        phone: testPhone,
        message: 'خوش آمدید، دریافت پیامک مجدداً فعال شد.',
        enforceQuietHours: true,
        tehranNowIso: '2026-12-16T08:00:00.000Z',
      },
    });
    assert.equal(allowedAfterOptIn.status, 200);
    assert.equal((allowedAfterOptIn.json as { allowed: boolean }).allowed, true);

    writeSignoffArtifact('T-CMP-002', [
      `- FOOTER_AUTO_APPLIED="لغو ۱۱" (verified=${dayJson.footerApplied})`,
      `- QUIET_HOURS_23_30_IRST_BLOCKED=${quietBlockRes.status} & /api/sms/send=${sendQuietRes.status}`,
      `- WEBHOOK_CMD_11_OPTOUT=${(optOutHook.json as { subscriptionAction: string }).subscriptionAction}`,
      `- SEND_WHILE_OPTED_OUT_BLOCKED=${blockedAfterOptOut.status} (code=SMS_OPTED_OUT)`,
      `- WEBHOOK_CMD_12_OPTIN=${(optInHook.json as { subscriptionAction: string }).subscriptionAction}`,
      `- POLICY_AFTER_RE_SUBSCRIBE=${allowedAfterOptIn.status} (allowed=true)`,
      `- RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      'PASS_CANDIDATE T-CMP-002 | FOOTER=لغو ۱۱ | OPT_OUT_403=true | OPT_IN_12=true | QUIET_HOURS_409=true'
    );
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-CMP-002 FAILED:', err);
  process.exit(1);
});
