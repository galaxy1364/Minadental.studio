import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runPsqlSql } from '../phase3/pgLocalHelper.ts';
import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  bootPhase12Stack,
  createRecordedDeviceContext,
  createTempVideoDir,
  launchDeviceBrowser,
  loginUiAsStaff,
  transcodeWebmsToDeviceMp4,
  writeDevSignoffArtifact,
} from './devHarness.ts';

async function main(): Promise<void> {
  const stack = await bootPhase12Stack('dev_005');
  const browser = await launchDeviceBrowser();
  const tmpDir = createTempVideoDir('dev-005');

  try {
    // Seed patient + unpaid treatment balance (15M fee - 5M payment = 10M IRR debt) for Caller ID
    runPsqlSql(
      stack.dbName,
      `
      INSERT INTO patients (id, clinic_id, file_number, full_name, phone, national_id, birth_year, medical_alerts, notes, created_by_uid)
      VALUES ('pat-caller-1', 'minadental_main', '1099', 'مهسا فرهادی', '09123334455', '0077665544', '1371', 'فشار خون کنترل‌شده', 'بیمار تست تماس‌گیرنده', 'seed');

      INSERT INTO treatments (id, clinic_id, patient_id, patient_name, doctor_id, doctor_name, tooth_palmer, service_id, title, base_price, discount, final_price, paid_amount, lab_cost, date_key, status)
      VALUES ('trt-caller-1', 'minadental_main', 'pat-caller-1', 'مهسا فرهادی', 'st-doc-1', 'دکتر سارا کریمی', 'UR1', 'srv_crown', 'روکش زیرکونیا', 15000000, 0, 15000000, 0, 3000000, '${stack.todayKey}', 'completed');

      INSERT INTO financial_items (id, clinic_id, patient_id, patient_name, doctor_name, tooth_palmer, kind, title, amount, due_date_key, status)
      VALUES ('fin-caller-1', 'minadental_main', 'pat-caller-1', 'مهسا فرهادی', 'دکتر سارا کریمی', 'UR1', 'payment', 'پیش‌پرداخت درمان', 5000000, '${stack.todayKey}', 'paid');

      INSERT INTO appointments (id, clinic_id, patient_id, patient_name, patient_phone, doctor_name, unit_name, date_key, time, duration_min, reason, tooth_palmer, status)
      VALUES ('apt-caller-1', 'minadental_main', 'pat-caller-1', 'مهسا فرهادی', '09123334455', 'دکتر سارا کریمی', 'یونیت ۱', '${stack.todayKey}', '16:30', 30, 'قالب‌گیری نهایی', 'UR1', 'scheduled');
      `
    );

    // 1. Server Caller Lookup (/api/sql/patients/by-phone) as Admin -> receives patient + 10M debt
    const adminLookupRes = await fetch(
      `${stack.baseUrl}/api/sql/patients/by-phone?phone=${encodeURIComponent('09123334455')}`,
      { headers: { Authorization: `Bearer ${stack.tokens.admin}` } }
    );
    assert.equal(adminLookupRes.status, 200);
    const adminLookup = (await adminLookupRes.json()) as {
      patients: Array<{ id: string; fullName: string; fileNumber: string }>;
      debtByPatientId: Record<string, { totalDebt: number }>;
      nextAppointmentByPatientId: Record<string, { time: string }>;
    };
    assert.equal(adminLookup.patients.length, 1);
    assert.equal(adminLookup.patients[0].fullName, 'مهسا فرهادی');
    assert.equal(adminLookup.debtByPatientId['pat-caller-1']?.totalDebt, 10000000);
    assert.equal(adminLookup.nextAppointmentByPatientId['pat-caller-1']?.time, '16:30');

    // 2. RBAC Redaction: Doctor WITHOUT finance_view receives patient identity, NEVER financial debt
    const docLookupRes = await fetch(
      `${stack.baseUrl}/api/sql/patients/by-phone?phone=${encodeURIComponent('+989123334455')}`,
      { headers: { Authorization: `Bearer ${stack.tokens.doctor}` } }
    );
    assert.equal(docLookupRes.status, 200);
    const docLookup = (await docLookupRes.json()) as {
      patients: Array<{ id: string }>;
      debtByPatientId: Record<string, unknown>;
    };
    assert.equal(docLookup.patients.length, 1);
    assert.equal(Object.keys(docLookup.debtByPatientId).length, 0, 'Doctor without finance_view must see redacted debtByPatientId={}');

    // 3. Native Caller Hook Endpoint (/api/native/caller-hook)
    const hookRes = await fetch(`${stack.baseUrl}/api/native/caller-hook`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stack.tokens.secretary}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ phone: '09123334455' }),
    });
    assert.equal(hookRes.status, 200);
    const hookJson = (await hookRes.json()) as {
      patients: Array<{ id: string }>;
      debtByPatientId: Record<string, { totalDebt: number }>;
    };
    assert.equal(hookJson.patients[0]?.id, 'pat-caller-1');
    assert.equal(hookJson.debtByPatientId['pat-caller-1']?.totalDebt, 10000000);

    // 4. Live Mobile Browser Caller Bridge (`window.MinaDentalCallerBridge`, DOM Event, & `?call=` deep-link)
    const { context, page, stopAndCaptureClip } = await createRecordedDeviceContext({
      browser,
      videoDir: tmpDir,
      viewport: { width: 412, height: 915 },
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    });

    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await loginUiAsStaff(page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
    await page.waitForTimeout(450);

    // Trigger incoming call via window.MinaDentalCallerBridge & Custom DOM Event
    const bridgeStatus = await page.evaluate(() => {
      const bridge = window.MinaDentalCallerBridge;
      if (!bridge) return { present: false, enabled: false };
      bridge.onIncomingCall('09123334455');
      window.dispatchEvent(new CustomEvent('minadental:incoming-call', { detail: { phone: '09123334455' } }));
      return { present: true, enabled: bridge.isEnabled() };
    });
    assert.equal(bridgeStatus.present, true, 'window.MinaDentalCallerBridge must be installed');
    assert.equal(bridgeStatus.enabled, true, 'Caller ID bridge must default to enabled');
    await page.waitForTimeout(600);

    // Check deep-link trigger (`?call=09123334455&state=ringing`) clears query cleanly & stays interactive
    await page.goto(`${stack.baseUrl}/?module=patients&call=09123334455&state=ringing`, {
      waitUntil: 'domcontentloaded',
    });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(550);

    const callerMatchedText = await page.evaluate(() => document.body.innerText.includes('مهسا فرهادی'));
    assert.equal(callerMatchedText, true, 'Patient matched by Caller ID must render cleanly in UI');
    assert.equal(pageErrors.length, 0, `Runtime errors during Caller ID flow: ${pageErrors.join(' | ')}`);

    const vidPath = await stopAndCaptureClip();
    await context.close();
    const mp4 = transcodeWebmsToDeviceMp4([vidPath], 'device_screen.mp4');

    writeDevSignoffArtifact('T-DEV-005', [
      `- CALLER_LOOKUP_MATCH=${adminLookup.patients[0].fullName} (file=${adminLookup.patients[0].fileNumber})`,
      `- CALLER_DEBT_ADMIN=${adminLookup.debtByPatientId['pat-caller-1']?.totalDebt} IRR`,
      `- CALLER_DEBT_RBAC_DOCTOR=REDACTED ({})`,
      `- NATIVE_CALLER_HOOK=200`,
      `- CALLER_BRIDGE_AND_DEEPLINK=ACTIVE (0 runtime errors)`,
      `- DEVICE_VIDEO_MP4_BYTES=${mp4.bytes}`,
      `- RESULT=PASS_CANDIDATE`,
    ]);

    console.log(
      `PASS_CANDIDATE T-DEV-005 | CALLER_ID=مهسا فرهادی (debt=10000000, doctorRedacted=true) | VIDEO=${mp4.bytes}B`
    );
  } finally {
    await browser.close().catch(() => {});
    await stack.teardown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('T-DEV-005 FAILED:', err);
  process.exit(1);
});
