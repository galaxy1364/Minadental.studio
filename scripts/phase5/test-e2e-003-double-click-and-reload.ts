import {
  ADMIN_EMAIL,
  STAFF_PASSWORDS,
  assertNoUncaughtErrors,
  bootPhase5E2E,
  openAppAndLogin,
} from './e2eHarness.ts';

function buildValidNationalId(seed: number): string {
  const baseDigits = [0, 4, 6, 2, 1, 5, (seed % 8) + 1, ((seed >> 3) % 7) + 1, ((seed >> 5) % 9)];
  let weightedSum = 0;
  for (let i = 0; i < 9; i += 1) {
    weightedSum += baseDigits[i] * (10 - i);
  }
  const rem = weightedSum % 11;
  const check = rem < 2 ? rem : 11 - rem;
  return `${baseDigits.join('')}${check}`;
}

async function main() {
  const seed = Number(process.env.TEST_SEED || '20261214');
  const suffix = String((seed + 17) % 10000).padStart(4, '0');
  const committedPatient = `کیانوش نادری ${suffix}`;
  const committedPhone = `0912771${suffix}`;
  const committedNid = buildValidNationalId(seed + 17);
  const unsavedPatient = `بیمار ناتمام ${suffix}`;
  const redProofLines: string[] = [];

  const session = await bootPhase5E2E('e2e_003_double_click_reload');
  const { browser, context, page } = await session.createRecordedSession({
    engine: 'chromium',
    viewport: { width: 1280, height: 840 },
  });

  try {
    await openAppAndLogin(page, session.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');

    // RED PROOF 1: Open patient modal, type partial data, reload mid-operation without saving -> 0 DB rows
    await page.locator('button[aria-label="بیمار جدید"]').click();
    const form = page.locator('#patient-main-form');
    await form.waitFor({ state: 'visible', timeout: 8000 });
    await form.locator('input[name="name"]').fill(unsavedPatient);
    await form.locator('input[name="tel"]').fill(`0912000${suffix}`);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(600);
    const unsavedDbCheck = session.queryDb(
      `SELECT count(*) AS cnt FROM patients WHERE full_name = '${unsavedPatient}';`
    );
    if (!unsavedDbCheck.includes(' 0\n') && !unsavedDbCheck.includes('\n 0')) {
      throw new Error(`Unsaved form persisted unexpectedly on reload: ${unsavedDbCheck}`);
    }
    redProofLines.push(`[RED-PROOF-MID-RELOAD] Reloading mid-form left 0 partial records for ${unsavedPatient}`);

    // 2. Rapid Double-Click Submit + TwoStepConfirm Idempotency Check on Patient Creation
    await page.locator('button[aria-label="بیمار جدید"]').click();
    await form.waitFor({ state: 'visible', timeout: 8000 });
    await form.locator('input[name="name"]').fill(committedPatient);
    await form.locator('input[name="tel"]').fill(committedPhone);
    await form.locator('input[name="national-id"]').fill(committedNid);
    await form.locator('select').nth(1).selectOption('male');

    await page.waitForTimeout(950);
    const saveBtn = page.getByRole('button', { name: 'ذخیره پرونده بیمار' });
    await saveBtn.dblclick();
    await page.waitForTimeout(1100);

    const step1 = page.getByRole('button', { name: /مرحله ۱: پیش‌نمایش صحیح است/i });
    if (!(await step1.isVisible().catch(() => false)) && (await saveBtn.isVisible().catch(() => false))) {
      await saveBtn.click();
    }
    if (await step1.isVisible({ timeout: 3500 }).catch(() => false)) {
      await step1.click();
      const step2 = page.locator('button:has-text("مرحله ۲:")');
      await step2.waitFor({ state: 'visible', timeout: 5000 });
      await step2.dblclick().catch(() => step2.click());
      await step2.waitFor({ state: 'hidden', timeout: 8000 });
    }

    // Immediate reload right after save completes
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(700);
    await page.getByText(committedPatient).first().waitFor({ state: 'visible', timeout: 10000 });

    // Verify PostgreSQL created exactly ONE patient record (no duplicate from double-click)
    const patCountOut = session.queryDb(
      `SELECT count(*) AS cnt FROM patients WHERE national_id = '${committedNid}';`
    );
    if (!patCountOut.includes(' 1\n') && !patCountOut.includes('\n 1')) {
      throw new Error(`Expected exactly 1 patient row after double-click, got:\n${patCountOut}`);
    }
    redProofLines.push(`[IDEMPOTENCY-PATIENT] Double-click + reload created exactly 1 DB record for ${committedNid}`);

    // 3. Double-Click Idempotency on Finance Payment Creation + Reload Verification
    await page.goto(`${session.baseUrl}/?module=finance`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator('button[aria-label="ثبت سند مالی"], button[aria-label="تراکنش جدید"]').first().click();
    const finForm = page.locator('#fin-entry-form');
    await finForm.waitFor({ state: 'visible', timeout: 8000 });

    const paymentTitle = `پرداخت تست دابل‌کلیک ${suffix}`;
    await finForm.locator('select').first().selectOption('payment');
    await finForm.locator('select').nth(1).selectOption({ label: committedPatient });
    const doctorSelect = finForm
      .locator('select')
      .filter({ has: page.locator('option', { hasText: 'دکتر سارا کریمی' }) })
      .first();
    if (await doctorSelect.isVisible().catch(() => false)) {
      await doctorSelect.selectOption({ label: 'دکتر سارا کریمی' });
    }
    const methodSelect = finForm
      .locator('select')
      .filter({ has: page.locator('option[value="cash"]') })
      .first();
    await methodSelect.selectOption('cash');
    const amountInput = finForm.locator('input[inputmode="numeric"]').first();
    await amountInput.fill('350000');
    await finForm.locator('input[type="text"][required]').fill(paymentTitle);

    await page.waitForTimeout(950);
    const finSaveBtn = page.getByRole('button', { name: 'ذخیره' });
    await finSaveBtn.dblclick();
    await page.waitForTimeout(1100);
    if (!(await step1.isVisible().catch(() => false)) && (await finSaveBtn.isVisible().catch(() => false))) {
      await finSaveBtn.click();
    }
    if (await step1.isVisible({ timeout: 3500 }).catch(() => false)) {
      await step1.click();
      const step2 = page.locator('button:has-text("مرحله ۲:")');
      await step2.waitFor({ state: 'visible', timeout: 5000 });
      await step2.dblclick().catch(() => step2.click());
      await step2.waitFor({ state: 'hidden', timeout: 8000 });
    }

    await page.waitForTimeout(900);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(700);

    const finCountOut = session.queryDb(
      `SELECT count(*) AS cnt FROM financial_items WHERE title = '${paymentTitle}';`
    );
    if (!finCountOut.includes(' 1\n') && !finCountOut.includes('\n 1')) {
      throw new Error(`Expected exactly 1 financial row after double-click, got:\n${finCountOut}`);
    }
    redProofLines.push(`[IDEMPOTENCY-FINANCE] Double-click + reload created exactly 1 DB row for "${paymentTitle}"`);

    assertNoUncaughtErrors(session);
  } finally {
    await session.finalizeAndTeardown({
      contexts: [{ browser, context }],
      primaryTraceContext: context,
      primaryVideoPage: page,
      redProofLines,
      report: {
        testId: 'T-E2E-003',
        seed,
        committedPatient,
        committedNid,
        status: 'PASS_CANDIDATE',
      },
      extraDbSql: `
        SELECT id, full_name, national_id FROM patients WHERE national_id = '${committedNid}' OR full_name = '${unsavedPatient}';
        SELECT id, title, amount, patient_name FROM financial_items WHERE patient_name = '${committedPatient}';
      `,
    });
  }
}

main().catch((err) => {
  console.error('T-E2E-003 FAILED:', err);
  process.exit(1);
});
