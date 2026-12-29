import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import express from 'express';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { writeArtifact } from '../phase3/pgLocalHelper.ts';
import {
  ADMIN_EMAIL,
  DOCTOR_EMAIL,
  PHASE9_STAFF_SECRET,
  SECRETARY_EMAIL,
  STAFF_PASSWORDS,
  dismissInstallModalIfPresent,
  findChromiumExecutablePath,
  loginUiAsStaff,
  mintPhase9StaffToken,
  seedBaselineClinicDatabase,
} from '../phase9/resHarness.ts';
import { PG_HOST, PG_PORT, PG_USER } from '../phase3/pgLocalHelper.ts';

export {
  ADMIN_EMAIL,
  DOCTOR_EMAIL,
  SECRETARY_EMAIL,
  STAFF_PASSWORDS,
  dismissInstallModalIfPresent,
  loginUiAsStaff,
};

export interface Phase12Stack {
  dbName: string;
  port: number;
  baseUrl: string;
  todayKey: string;
  tokens: {
    admin: string;
    doctor: string;
    secretary: string;
  };
  teardown: () => Promise<void>;
}

export async function bootPhase12Stack(testSlug: string): Promise<Phase12Stack> {
  const safeSlug = testSlug.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const dbName = `phase12_${safeSlug}_${Date.now().toString(36)}`;
  const todayKey = await seedBaselineClinicDatabase(dbName);

  process.env.SQL_HOST = PG_HOST;
  process.env.SQL_PORT = String(PG_PORT);
  process.env.SQL_USER = PG_USER;
  process.env.SQL_PASSWORD = '';
  process.env.SQL_DB_NAME = dbName;
  process.env.MINADENTAL_NO_AUTO_START = '1';
  process.env.MINADENTAL_ALLOW_LOOPBACK_SANDBOX = '1';
  process.env.STAFF_SESSION_SECRET = PHASE9_STAFF_SECRET;
  process.env.SMS_WEBHOOK_SECRET = 'phase12-deterministic-sms-webhook-secret';
  process.env.NODE_ENV = 'production';

  const { createClinicApiApp } = await import('../../server.ts');
  const { assertClinicStaffAccess, setStaffPasswordSql } = await import('../../src/db/clinicRepo.ts');
  const { pool } = await import('../../src/db/index.ts');

  const adminCtx = await assertClinicStaffAccess(ADMIN_EMAIL);
  await setStaffPasswordSql({
    staffId: 'st-admin',
    newPassword: STAFF_PASSWORDS.admin,
    actorUid: 'seed-admin',
    actorEmail: ADMIN_EMAIL,
    ctx: adminCtx,
  });
  await setStaffPasswordSql({
    staffId: 'st-doc-1',
    newPassword: STAFF_PASSWORDS.doctor,
    actorUid: 'seed-admin',
    actorEmail: ADMIN_EMAIL,
    ctx: adminCtx,
  });
  await setStaffPasswordSql({
    staffId: 'st-sec-1',
    newPassword: STAFF_PASSWORDS.secretary,
    actorUid: 'seed-admin',
    actorEmail: ADMIN_EMAIL,
    ctx: adminCtx,
  });

  const apiApp = await createClinicApiApp();
  const outerApp = express();
  const distPath = path.resolve(process.cwd(), 'dist');
  if (!fs.existsSync(path.join(distPath, 'index.html'))) {
    throw new Error('dist/index.html missing — run npm run build before Phase 12 tests.');
  }

  outerApp.use((req, res, next) => {
    if (
      req.path.startsWith('/api/') ||
      req.path.startsWith('/.well-known/') ||
      req.path === '/version.json'
    ) {
      return apiApp(req, res, next);
    }
    return express.static(distPath, {
      setHeaders(staticRes, filePath) {
        if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('version.json')) {
          staticRes.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    })(req, res, next);
  });

  outerApp.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'API route not found' });
      return;
    }
    res.sendFile(path.join(distPath, 'index.html'));
  });

  const server = http.createServer(outerApp);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind Phase 12 Express server');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const tokens = {
    admin: await mintPhase9StaffToken({
      staffId: 'st-admin',
      email: ADMIN_EMAIL,
      name: 'دکتر مهدی امیری',
      role: 'admin',
    }),
    doctor: await mintPhase9StaffToken({
      staffId: 'st-doc-1',
      email: DOCTOR_EMAIL,
      name: 'دکتر سارا کریمی',
      role: 'doctor',
    }),
    secretary: await mintPhase9StaffToken({
      staffId: 'st-sec-1',
      email: SECRETARY_EMAIL,
      name: 'خانم زهرا رضایی (منشی)',
      role: 'secretary',
    }),
  };

  async function teardown(): Promise<void> {
    server.closeIdleConnections?.();
    server.closeAllConnections?.();
    await Promise.race([
      new Promise<void>((resolve) => server.close(() => resolve())),
      new Promise<void>((resolve) => setTimeout(resolve, 2000)),
    ]);
    await Promise.race([
      pool.end().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 2000)),
    ]);
  }

  return {
    dbName,
    port: addr.port,
    baseUrl,
    todayKey,
    tokens,
    teardown,
  };
}

export async function launchDeviceBrowser(): Promise<Browser> {
  const exe = findChromiumExecutablePath();
  return chromium.launch({
    headless: true,
    ...(exe ? { executablePath: exe } : {}),
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--js-flags=--max-old-space-size=256',
      '--disable-extensions',
      '--disable-background-networking',
    ],
  });
}

let clipCounter = 0;

export async function createRecordedDeviceContext(opts: {
  browser: Browser;
  videoDir: string;
  viewport: { width: number; height: number };
  userAgent?: string;
  isMobile?: boolean;
  hasTouch?: boolean;
  deviceScaleFactor?: number;
  cpuThrottleRate?: number;
}): Promise<{
  context: BrowserContext;
  page: Page;
  stopAndCaptureClip: () => Promise<string>;
}> {
  clipCounter += 1;
  const clipDir = path.join(opts.videoDir, `clip-${clipCounter}`);
  fs.mkdirSync(clipDir, { recursive: true });

  const context = await opts.browser.newContext({
    viewport: opts.viewport,
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    isMobile: opts.isMobile ?? true,
    hasTouch: opts.hasTouch ?? true,
    deviceScaleFactor: opts.deviceScaleFactor ?? 2,
    ...(opts.userAgent ? { userAgent: opts.userAgent } : {}),
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (opts.cpuThrottleRate && opts.cpuThrottleRate > 1) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.cpuThrottleRate });
  }

  let frameIndex = 0;
  let stopped = false;
  cdp.on('Page.screencastFrame', (ev: { data: string; sessionId: number }) => {
    if (!stopped && frameIndex < 150) {
      frameIndex += 1;
      const fname = path.join(clipDir, `frame_${String(frameIndex).padStart(5, '0')}.jpg`);
      try {
        fs.writeFileSync(fname, Buffer.from(ev.data, 'base64'));
      } catch {
        // ignore write races during teardown
      }
    }
    void cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
  });

  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 80,
    everyNthFrame: 1,
  });

  async function stopAndCaptureClip(): Promise<string> {
    if (!stopped) {
      // Ensure at least 3 key screenshots are captured in case page didn't animate many frames
      for (let i = 0; i < 3; i += 1) {
        try {
          const jpg = await page.screenshot({ type: 'jpeg', quality: 80 });
          frameIndex += 1;
          fs.writeFileSync(
            path.join(clipDir, `frame_${String(frameIndex).padStart(5, '0')}.jpg`),
            jpg
          );
        } catch {
          // page may already be closed
        }
      }
      stopped = true;
      await cdp.send('Page.stopScreencast').catch(() => {});
    }

    const frames = fs
      .readdirSync(clipDir)
      .filter((f) => f.endsWith('.jpg'))
      .sort();
    if (frames.length === 0) {
      throw new Error(`No frames captured in ${clipDir}`);
    }

    const clipMp4 = path.join(opts.videoDir, `segment-${path.basename(clipDir)}.mp4`);
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-framerate',
        '6',
        '-i',
        path.join(clipDir, 'frame_%05d.jpg'),
        '-vf',
        'scale=432:864:force_original_aspect_ratio=decrease,pad=432:864:(ow-iw)/2:(oh-ih)/2,setsar=1',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        clipMp4,
      ],
      { stdio: 'pipe' }
    );
    return clipMp4;
  }

  return { context, page, stopAndCaptureClip };
}

export function transcodeWebmsToDeviceMp4(
  clipPaths: string[],
  outFilename = 'device_screen.mp4'
): { path: string; bytes: number } {
  const validClips = clipPaths.filter((p) => fs.existsSync(p) && fs.statSync(p).size > 0);
  if (validClips.length === 0) {
    throw new Error('No non-empty recorded device clips to bundle into MP4');
  }
  const outPath = path.resolve(process.cwd(), outFilename);
  if (validClips.length === 1) {
    fs.copyFileSync(validClips[0], outPath);
  } else {
    const listFile = path.join(path.dirname(validClips[0]), 'concat.txt');
    const listContent = validClips.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
    fs.writeFileSync(listFile, listContent, 'utf8');
    execFileSync(
      'ffmpeg',
      ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', '-movflags', '+faststart', outPath],
      { stdio: 'pipe' }
    );
  }

  const stat = fs.statSync(outPath);
  if (stat.size < 2048) {
    throw new Error(`Generated ${outFilename} too small (${stat.size} bytes)`);
  }
  const header = fs.readFileSync(outPath).subarray(0, 16).toString('latin1');
  if (!header.includes('ftyp')) {
    throw new Error(`Generated ${outFilename} missing MP4 ftyp header`);
  }
  return { path: outPath, bytes: stat.size };
}

export function createTempVideoDir(slug: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), `minadental-${slug}-`));
}

export function writeDevSignoffArtifact(testId: string, lines: string[]): void {
  const tz = process.env.TZ || 'Asia/Tehran';
  const seed = process.env.TEST_SEED || '20261214';
  const content = [
    `# Phase 12 Device QA Signoff — ${testId}`,
    '',
    `- **TEST_ID:** ${testId}`,
    `- **TZ:** ${tz}`,
    `- **TEST_SEED:** ${seed}`,
    `- **GENERATED_AT_UTC:** ${new Date().toISOString()}`,
    `- **SIGNED_OFF_BY:** PENDING_INDEPENDENT_HUMAN_REVIEW (automated script cannot sign off)`,
    `- **QA_RUNBOOK:** docs/device-qa/PHASE12_DEVICE_QA_SIGNOFF.md`,
    '',
    '## Device Verification Checks',
    ...lines,
    '',
  ].join('\n');
  writeArtifact('signoff.md', content);
}
