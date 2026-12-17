import assert from 'node:assert/strict';
import fs from 'node:fs';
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

async function checkNoHorizontalOverflow(page: import('playwright').Page, label: string): Promise<void> {
  const m = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }));
  assert.ok(
    m.scrollW <= m.clientW + 2,
    `${label}: horizontal overflow detected (${m.scrollW} > ${m.clientW})`
  );
}

async function main(): Promise<void> {
  const stack = await bootPhase12Stack('dev_002');
  const browser = await launchDeviceBrowser();
  const tmpDir = createTempVideoDir('dev-002');
  const checks: string[] = [];

  try {
    const { context, page, stopAndCaptureClip } = await createRecordedDeviceContext({
      browser,
      videoDir: tmpDir,
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    });

    await loginUiAsStaff(page, stack.baseUrl, ADMIN_EMAIL, STAFF_PASSWORDS.admin, '?module=patients');
    await page.waitForTimeout(350);

    // 1. Portrait -> Landscape -> Portrait Rotation
    await checkNoHorizontalOverflow(page, 'portrait_390x844');
    checks.push('- PORTRAIT_390x844: overflow=0');

    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(350);
    await checkNoHorizontalOverflow(page, 'landscape_844x390');
    checks.push('- LANDSCAPE_844x390: overflow=0');

    // Also test compact Android portrait/landscape (360x740 <-> 740x360)
    await page.setViewportSize({ width: 740, height: 360 });
    await page.waitForTimeout(250);
    await checkNoHorizontalOverflow(page, 'android_landscape_740x360');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    checks.push('- ANDROID_ROTATION_740x360: overflow=0');

    // 2. Dynamic Address Bar Height (100dvh viewport shrink simulation: 844 -> 748)
    await page.setViewportSize({ width: 390, height: 748 });
    await page.waitForTimeout(250);
    const navVisibleWithBar = await page.locator('nav[aria-label="منوی اصلی"]').isVisible();
    assert.equal(navVisibleWithBar, true, 'Bottom nav must remain visible when browser address bar expands');
    await checkNoHorizontalOverflow(page, 'address_bar_390x748');
    checks.push('- ADDRESS_BAR_COLLAPSE_390x748: bottom nav visible, overflow=0');

    // 3. Soft Keyboard Open in New Patient Sheet (viewport 390x420 + active input visibility)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: 'بیمار جدید' }).first().click();
    await page.waitForTimeout(350);
    const patInput = page.locator('[role="dialog"] input:not([type="hidden"]), [role="dialog"] textarea').last();
    await patInput.click();
    await page.setViewportSize({ width: 390, height: 420 });
    await page.evaluate(() => {
      document.documentElement.classList.add('keyboard-open');
      window.dispatchEvent(new Event('resize'));
    });
    await page.waitForTimeout(350);
    const kbMetrics = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      const r = el ? el.getBoundingClientRect() : null;
      const dockHidden = Array.from(document.querySelectorAll('.hide-on-keyboard')).every(
        (d) => getComputedStyle(d).display === 'none'
      );
      return {
        top: r ? Math.round(r.top) : -1,
        bottom: r ? Math.round(r.bottom) : -1,
        dockHidden,
      };
    });
    assert.ok(kbMetrics.top >= -2 && kbMetrics.bottom <= 424, `Focused input obscured: ${JSON.stringify(kbMetrics)}`);
    assert.equal(kbMetrics.dockHidden, true, '.hide-on-keyboard must hide bottom dock under .keyboard-open');
    await checkNoHorizontalOverflow(page, 'keyboard_open_390x420');
    checks.push(`- SOFT_KEYBOARD_390x420: input=[${kbMetrics.top}..${kbMetrics.bottom}], dockHidden=true, overflow=0`);

    // Restore normal viewport and close dialog
    await page.evaluate(() => document.documentElement.classList.remove('keyboard-open'));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);

    // 4. Font Scaling (xlarge + 130% zoom) across dashboard & treatments
    await page.goto(`${stack.baseUrl}/?module=treatments`, { waitUntil: 'domcontentloaded' });
    await page.locator('nav[aria-label="منوی اصلی"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-font-scale', 'xlarge');
      document.documentElement.style.fontSize = '130%';
    });
    await page.waitForTimeout(300);
    const fontScalePx = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    assert.ok(fontScalePx >= 20, `Expected zoomed font size >= 20px, got ${fontScalePx}`);
    await checkNoHorizontalOverflow(page, 'font_zoom_130_xlarge');
    checks.push(`- FONT_SCALING_130_XLARGE: rootFontPx=${Math.round(fontScalePx * 10) / 10}, overflow=0`);

    const vidPath = await stopAndCaptureClip();
    await context.close();
    const mp4 = transcodeWebmsToDeviceMp4([vidPath], 'device_screen.mp4');

    writeDevSignoffArtifact('T-DEV-002', [
      ...checks,
      `- DEVICE_VIDEO_MP4_BYTES=${mp4.bytes}`,
      `- RESULT=PASS_CANDIDATE`,
    ]);

    console.log(`PASS_CANDIDATE T-DEV-002 | ROTATION+ADDRBAR+KEYBOARD+FONT130=PASS | VIDEO=${mp4.bytes}B`);
  } finally {
    await browser.close().catch(() => {});
    await stack.teardown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('T-DEV-002 FAILED:', err);
  process.exit(1);
});
