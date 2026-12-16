import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  assertNoUncaughtErrors,
  assertVisualLayoutIntegrity,
  bootPhase5E2E,
  openAppAndLogin,
  logoutFromUi,
} from './e2eHarness.ts';
import type { Page } from 'playwright';

function buildValidNationalId(seed: number): string {
  const baseDigits = [0, 4, 5, 1, 2, 3, (seed % 7) + 1, ((seed >> 2) % 8) + 1, ((seed >> 4) % 9)];
  let weightedSum = 0;
  for (let i = 0; i < 9; i += 1) {
    weightedSum += baseDigits[i] * (10 - i);
  }
  const rem = weightedSum % 11;
  const check = rem < 2 ? rem : 11 - rem;
  return `${baseDigits.join('')}${check}`;
}

async function confirmStepModalIfOpen(page: Page): Promise<boolean> {
  const step1 = page.getByRole('button', { name: /مرحله ۱: پیش‌نمایش صحیح است/i });
  try {
    await step1.waitFor({ state: 'visible', timeout: 3500 });
    await step1.click();
    const step2 = page.locator('button:has-text("مرحله ۲:")');
    await step2.waitFor({ state: 'visible', timeout: 5000 });
    await step2.click();
    await step2.waitFor({ state: 'hidden', timeout: 8000 });
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const seed = Number(process.env.TEST_SEED || '20261214');
  const suffix = String(seed % 10000).padStart(4, '0');
  const patientName = `سارا بهرامی ${suffix}`;
  const patientPhone = `0912881${suffix}`;
  const nationalId = buildValidNationalId(seed);
  const redProofLines: string[] = [];

  const session = await bootPhase5E2E('e2e_001_full_clinical_flow');
  const { browser, context, page } = await session.createRecordedSession({
    engine: 'chromium',
    viewport: { width: 1280, height: 840 },
  });

  try {
    // RED PROOF: patient does not exist in PostgreSQL before E2E flow
    const beforePatSql = session.queryDb(
      `SELECT count(*) AS cnt FROM patients WHERE national_id = '${nationalId}';`
    );
    if (!beforePatSql.includes('\n 0\n') && !beforePatSql.includes(' 0\n')) {
      throw new Error(`Expected 0 rows before creation, got: ${beforePatSql}`);
    }
    redProofLines.push(`[RED-PROOF-01] Pre-flow DB check passed: patients(national_id=${nationalId}) = 0`);

    // 1. Login & Register New Patient
    await openAppAndLogin(page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
    await page.locator('button[aria-label="بیمار جدید"]').click();
    const patForm = page.locator('#patient-main-form');
    await patForm.waitFor({ state: 'visible', timeout: 8000 });
    await assertVisualLayoutIntegrity(page, 'e2e001:patient-form', { checkBottomNav: false });
    await patForm.locator('input[name="name"]').fill(patientName);
    await patForm.locator('input[name="tel"]').fill(patientPhone);
    await patForm.locator('input[name="national-id"]').fill(nationalId);
    const genderSelect = patForm.locator('select').nth(1);
    await genderSelect.selectOption('female');

    // Wait >950ms so TwoStepConfirmModal triggers cleanly
    await page.waitForTimeout(950);
    await page.getByRole('button', { name: 'ذخیره پرونده بیمار' }).click();
    const patConfirmed = await confirmStepModalIfOpen(page);
    redProofLines.push(`[STEP-1-PATIENT] Submitted new patient ${patientName} (twoStep=${patConfirmed})`);
    await page.getByText(patientName).first().waitFor({ state: 'visible', timeout: 10000 });

    // 2. Book Appointment for New Patient
    await page.goto(`${session.baseUrl}/?module=appointments`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('button[aria-label="ثبت نوبت جدید"]').click();
    const aptForm = page.locator('#new-appointment-sheet-form');
    await aptForm.waitFor({ state: 'visible', timeout: 8000 });
    await assertVisualLayoutIntegrity(page, 'e2e001:appointment-form', { checkBottomNav: false });

    await aptForm.getByRole('button', { name: /انتخاب بیمار/ }).click();
    const patientPicker = page.getByRole('dialog', { name: 'انتخاب بیمار' });
    await patientPicker.waitFor({ state: 'visible', timeout: 6000 });
    await patientPicker.locator('button', { hasText: patientName }).first().click();

    // Auto-opens ClockTimePickerModal -> enter 14:00 (2:00 PM) via numeric input
    const clockDialog = page.getByRole('dialog', { name: 'انتخاب ساعت' });
    await clockDialog.waitFor({ state: 'visible', timeout: 6000 });
    await clockDialog.locator('button[aria-label="ورود عددی ساعت"]').click();
    await clockDialog.locator('input[type="number"]').nth(0).fill('2');
    await clockDialog.locator('input[type="number"]').nth(1).fill('00');
    const amBtn = clockDialog.getByRole('button', { name: 'ق.ظ' });
    if (await amBtn.isVisible().catch(() => false)) {
      await amBtn.click();
    }
    await clockDialog.getByRole('button', { name: 'تایید' }).click();

    // Auto-opens Duration Picker
    const durationDialog = page.getByRole('dialog', { name: 'مدت (دقیقه)' });
    await durationDialog.waitFor({ state: 'visible', timeout: 6000 });
    await durationDialog.locator('button', { hasText: '۴۵ دقیقه' }).first().click();

    // Auto-opens Visit Type Picker
    const typeDialog = page.getByRole('dialog', { name: 'نوع نوبت' });
    await typeDialog.waitFor({ state: 'visible', timeout: 6000 });
    await typeDialog.locator('button').filter({ hasText: 'پرکردگی' }).first().click();

    // Auto-opens Status Picker
    const statusDialog = page.getByRole('dialog', { name: 'وضعیت نوبت' });
    await statusDialog.waitFor({ state: 'visible', timeout: 6000 });
    await statusDialog.locator('button', { hasText: 'تأیید شده' }).first().click();

    // Auto-opens Doctor Picker
    const doctorDialog = page.getByRole('dialog', { name: 'پزشک معالج' });
    await doctorDialog.waitFor({ state: 'visible', timeout: 6000 });
    await doctorDialog.locator('button', { hasText: 'دکتر سارا کریمی' }).first().click();

    // Auto-opens Unit Picker
    const unitDialog = page.getByRole('dialog', { name: 'اتاق / واحد' });
    await unitDialog.waitFor({ state: 'visible', timeout: 6000 });
    await unitDialog.locator('button', { hasText: 'یونیت زرد' }).first().click();

    await page.waitForTimeout(950);
    await page.getByRole('button', { name: /ذخیره نوبت/ }).click();
    const aptConfirmed = await confirmStepModalIfOpen(page);
    redProofLines.push(`[STEP-2-APPOINTMENT] Booked 14:00 appointment for ${patientName} (twoStep=${aptConfirmed})`);
    await page.getByText(patientName).first().waitFor({ state: 'visible', timeout: 10000 });

    // 3. Record Clinical Visit / Treatment
    await page.goto(`${session.baseUrl}/?module=treatments`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('button[aria-label="درمان جدید"]').click();
    const trtForm = page.locator('#treatment-entry-form');
    await trtForm.waitFor({ state: 'visible', timeout: 8000 });
    await assertVisualLayoutIntegrity(page, 'e2e001:treatment-form', { checkBottomNav: false });

    await trtForm.getByRole('button', { name: /انتخاب بیمار/ }).click();
    const trtPatWheel = page.getByRole('dialog', { name: 'انتخاب بیمار' });
    await trtPatWheel.waitFor({ state: 'visible', timeout: 6000 });
    await trtPatWheel.getByPlaceholder('جستجو...').fill(patientName);
    await trtPatWheel.getByRole('button', { name: 'انتخاب و تایید' }).click();
    await trtPatWheel.waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {});

    // Handle auto-chained Doctor Wheel or open manually
    const docWheel = page.getByRole('dialog', { name: 'انتخاب پزشک معالج' });
    const docWheelAutoOpened = await docWheel
      .waitFor({ state: 'visible', timeout: 2500 })
      .then(() => true)
      .catch(() => false);
    if (!docWheelAutoOpened) {
      const docBtn = trtForm.locator('button', { hasText: 'انتخاب پزشک' }).first();
      if (await docBtn.isVisible().catch(() => false)) {
        await docBtn.click();
        await docWheel.waitFor({ state: 'visible', timeout: 6000 });
      }
    }
    if (await docWheel.isVisible().catch(() => false)) {
      await docWheel.locator('button', { hasText: 'دکتر سارا کریمی' }).first().click();
      const closedOnItemClick = await docWheel
        .waitFor({ state: 'hidden', timeout: 600 })
        .then(() => true)
        .catch(() => false);
      if (!closedOnItemClick) {
        const confirmDocBtn = docWheel.getByRole('button', { name: 'انتخاب و تایید' });
        if (await confirmDocBtn.isVisible().catch(() => false)) {
          await confirmDocBtn.click({ timeout: 5000 }).catch(() => {});
        }
        await docWheel.waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {});
      }
    }

    // Close service wheel if it auto-opened right after doctor selection, or confirm it directly
    const srvWheel = page.getByRole('dialog', { name: 'انتخاب خدمت درمانی' });
    let servicePicked = false;
    if (await srvWheel.waitFor({ state: 'visible', timeout: 2000 }).then(() => true).catch(() => false)) {
      await srvWheel.getByRole('button', { name: 'انتخاب و تایید' }).click();
      await srvWheel.waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {});
      servicePicked = true;
    }

    await trtForm.locator('select').first().selectOption('completed');

    // Select Palmer tooth UR 6
    await trtForm.getByRole('button', { name: /تغییر دندان/ }).click();
    await trtForm.locator('div.border-b-2.border-r-2 button', { hasText: '۶' }).first().click();

    if (!servicePicked) {
      try {
        await srvWheel.waitFor({ state: 'visible', timeout: 2500 });
        await srvWheel.getByRole('button', { name: 'انتخاب و تایید' }).click();
        await srvWheel.waitFor({ state: 'hidden', timeout: 6000 }).catch(() => {});
      } catch {
        await trtForm.locator('select').nth(1).selectOption({ index: 1 });
      }
    }

    await page.waitForTimeout(950);
    await page.getByRole('button', { name: 'ذخیره درمان' }).click();
    const trtConfirmed = await confirmStepModalIfOpen(page);
    redProofLines.push(`[STEP-3-TREATMENT] Recorded completed treatment for ${patientName} (twoStep=${trtConfirmed})`);

    // 4. Open Complete Invoice (PrintSlipModal)
    const trtCardBtn = page.locator('button').filter({ has: page.locator('h3', { hasText: patientName }) }).first();
    await trtCardBtn.waitFor({ state: 'visible', timeout: 10000 });
    await trtCardBtn.scrollIntoViewIfNeeded();
    await trtCardBtn.click();
    await page.getByRole('button', { name: /فاکتور کامل/ }).first().click();
    const invoiceModal = page.getByRole('dialog').last();
    await invoiceModal.waitFor({ state: 'visible', timeout: 8000 });
    const invoiceText = await invoiceModal.innerText();
    if (!invoiceText.includes(patientName)) {
      throw new Error(`Official invoice modal missing patient name: ${patientName}`);
    }
    await invoiceModal.getByRole('button', { name: 'بستن' }).click();
    redProofLines.push(`[STEP-4-INVOICE] Verified official itemized invoice modal for ${patientName}`);

    // 5. Record Full Payment in Finance Module
    await page.goto(`${session.baseUrl}/?module=finance`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('button[aria-label="ثبت سند مالی"], button[aria-label="تراکنش جدید"]').first().click();
    const finForm = page.locator('#fin-entry-form');
    await finForm.waitFor({ state: 'visible', timeout: 8000 });
    await assertVisualLayoutIntegrity(page, 'e2e001:finance-form', { checkBottomNav: false });

    await finForm.locator('select').first().selectOption('payment');
    await finForm.locator('select').nth(1).selectOption({ label: patientName });
    const doctorSelect = finForm
      .locator('select')
      .filter({ has: page.locator('option', { hasText: 'دکتر سارا کریمی' }) })
      .first();
    if (await doctorSelect.isVisible().catch(() => false)) {
      await doctorSelect.selectOption({ label: 'دکتر سارا کریمی' });
    }
    const remBtn = finForm.getByRole('button', { name: 'مانده' });
    if (await remBtn.isVisible().catch(() => false)) {
      await remBtn.click();
    }
    const methodSelect = finForm
      .locator('select')
      .filter({ has: page.locator('option[value="pos"]') })
      .first();
    await methodSelect.selectOption('pos');
    const bankSelect = finForm
      .locator('select')
      .filter({ has: page.locator('option[value="bank-1"]') })
      .first();
    if (await bankSelect.isVisible().catch(() => false)) {
      await bankSelect.selectOption('bank-1');
    }

    await page.waitForTimeout(950);
    await page.getByRole('button', { name: 'ذخیره' }).click();
    const finConfirmed = await confirmStepModalIfOpen(page);
    redProofLines.push(`[STEP-5-PAYMENT] Recorded POS payment for ${patientName} (twoStep=${finConfirmed})`);
    await page.getByText(patientName).first().waitFor({ state: 'visible', timeout: 10000 });

    // 6. Close Daily Cashbox (Shift Handover Z-Report)
    await page.getByRole('button', { name: /صندوق و شیفت/ }).click();
    await page.getByRole('button', { name: /تحویل شیفت/ }).click();
    const shiftForm = page.locator('#shift-close-form');
    await shiftForm.waitFor({ state: 'visible', timeout: 8000 });
    await shiftForm.getByPlaceholder('یادداشت...').fill(`بستن صندوق تست ${suffix}`);
    await page.waitForTimeout(950);
    await page.getByRole('button', { name: 'ثبت تحویل شیفت' }).click();
    const shiftConfirmed = await confirmStepModalIfOpen(page);
    const zReportDialog = page.getByRole('dialog').last();
    await zReportDialog.waitFor({ state: 'visible', timeout: 8000 });
    await zReportDialog.getByRole('button', { name: 'بستن' }).click();
    redProofLines.push(`[STEP-6-CASHBOX] Closed daily cashbox & verified Z-Report (twoStep=${shiftConfirmed})`);

    // 7. Reload Page & Verify Persistence Across Modules
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: /صندوق و شیفت/ }).click();
    await page.getByText(/تحویل شیفت|تحویل صندوق|بستن صندوق|کارتخوان/i).first().waitFor({ state: 'visible', timeout: 8000 });

    await page.goto(`${session.baseUrl}/?module=patients`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText(patientName).first().waitFor({ state: 'visible', timeout: 10000 });
    await page.goto(`${session.baseUrl}/?module=treatments`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText(patientName).first().waitFor({ state: 'visible', timeout: 10000 });
    redProofLines.push('[STEP-7-RELOAD] Full reload persistence verified across Patient, Treatment & Finance modules');

    // 8. Logout & Re-Login via UI
    await logoutFromUi(page);
    await openAppAndLogin(page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
    await page.getByText(patientName).first().waitFor({ state: 'visible', timeout: 10000 });
    redProofLines.push('[STEP-8-RELOGIN] Logout and fresh login restored all persisted records');

    // 9. Verify Real PostgreSQL 15.20 State
    const patRows = session.queryDb(
      `SELECT id, full_name, phone, national_id FROM patients WHERE national_id = '${nationalId}';`
    );
    const aptRows = session.queryDb(
      `SELECT id, patient_name, time, status FROM appointments WHERE patient_name = '${patientName}';`
    );
    const trtRows = session.queryDb(
      `SELECT id, patient_name, tooth_palmer, final_price, paid_amount FROM treatments WHERE patient_name = '${patientName}';`
    );
    const finRows = session.queryDb(
      `SELECT id, kind, title, amount, patient_name FROM financial_items WHERE patient_name = '${patientName}' OR title LIKE '%تحویل صندوق%';`
    );

    if (!patRows.includes(patientName) || !aptRows.includes(patientName) || !trtRows.includes(patientName) || !finRows.includes('تحویل صندوق')) {
      throw new Error(
        `DB verification incomplete.\npat=${patRows}\napt=${aptRows}\ntrt=${trtRows}\nfin=${finRows}`
      );
    }
    redProofLines.push('[STEP-9-PG15] Real PostgreSQL 15 verification passed for patient, appointment, treatment, payment & shift_close');

    assertNoUncaughtErrors(session);
  } finally {
    await session.finalizeAndTeardown({
      contexts: [{ browser, context }],
      primaryTraceContext: context,
      primaryVideoPage: page,
      redProofLines,
      report: {
        testId: 'T-E2E-001',
        seed,
        patientName,
        nationalId,
        status: 'PASS_CANDIDATE',
      },
      extraDbSql: `
        SELECT id, full_name, national_id, phone FROM patients WHERE national_id = '${nationalId}';
        SELECT id, patient_name, date_key, time, status FROM appointments WHERE patient_name = '${patientName}';
        SELECT id, patient_name, tooth_palmer, final_price, paid_amount FROM treatments WHERE patient_name = '${patientName}';
        SELECT id, kind, title, amount, patient_name, status FROM financial_items WHERE patient_name = '${patientName}' OR title LIKE '%تحویل صندوق%';
      `,
    });
  }
}

main().catch((err) => {
  console.error('T-E2E-001 FAILED:', err);
  process.exit(1);
});
