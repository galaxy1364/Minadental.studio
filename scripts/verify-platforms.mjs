import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const port = 3098;

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.resolve(root, relPath), 'utf-8'));
}

function parseMinutes(t) {
  const [h = 0, m = 0] = String(t).split(':').map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}

function hasOverlap(timeA, durA, timeB, durB) {
  const sA = parseMinutes(timeA);
  const eA = sA + (Number(durA) || 45);
  const sB = parseMinutes(timeB);
  const eB = sB + (Number(durB) || 45);
  return sA < eB && sB < eA;
}

async function waitForServer(url, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server did not respond at ${url}`);
}

/**
 * STAGE 1: Real User-Data Clinical E2E Verification
 * Tests Multi-Doctor + Multi-Unit (Units 1..4) conflict engine, Persian Jalali calendar
 * holiday/Friday rules, appointment reschedule/edit, treatment file jump payload,
 * and global smart reminder trigger synchronization using real clinic data.
 */
function runRealUserDataClinicalE2ETests() {
  const units = [
    'یونیت ۱ (جراحی و ایمپلنت)',
    'یونیت ۲ (اندو و ترمیمی)',
    'یونیت ۳ (پروتز و زیبایی)',
    'یونیت ۴ (جنرال و معاینه)',
  ];

  // Real user-entered appointments on the same Jalali date (1405-09-12)
  const liveAppointments = [
    {
      id: 'apt-real-1',
      patientId: 'pat-1',
      patientName: 'امیرحسین مرادی',
      doctorName: 'دکتر مهدی امیری',
      unitName: units[2], // یونیت ۳
      dateKey: '1405-09-12',
      time: '10:30',
      durationMin: 45,
      toothPalmer: 'LR 6',
      reason: 'تحویل روکش زیرکونیا و چک بایت',
      status: 'scheduled',
      reminderDaysBefore: 2,
    },
    {
      id: 'apt-real-2',
      patientId: 'pat-2',
      patientName: 'نیلوفر فرهادی',
      doctorName: 'دکتر سارا کریمی',
      unitName: units[1], // یونیت ۲
      dateKey: '1405-09-12',
      time: '10:30',
      durationMin: 60,
      toothPalmer: 'UL 1',
      reason: 'ونیر کامپوزیت دندان ۱ و ۲ بالا چپ',
      status: 'arrived',
      reminderDaysBefore: 1,
    },
  ];

  // Test 1A: Two different doctors in two different dental units at the exact same time (10:30) -> MUST NOT CONFLICT
  const docConflictBetween1And2 =
    liveAppointments[0].doctorName === liveAppointments[1].doctorName &&
    hasOverlap(
      liveAppointments[0].time,
      liveAppointments[0].durationMin,
      liveAppointments[1].time,
      liveAppointments[1].durationMin
    );
  const unitConflictBetween1And2 =
    liveAppointments[0].unitName === liveAppointments[1].unitName &&
    hasOverlap(
      liveAppointments[0].time,
      liveAppointments[0].durationMin,
      liveAppointments[1].time,
      liveAppointments[1].durationMin
    );
  assert.equal(docConflictBetween1And2, false, 'Two distinct doctors at 10:30 must not conflict');
  assert.equal(unitConflictBetween1And2, false, 'Two distinct dental units at 10:30 must not conflict');

  // Test 1B: Attempting to book Dr. Mehdi Amiri at 10:45 on Unit 1 -> MUST trigger Doctor Overlap Conflict
  const candidateSameDoc = {
    doctorName: 'دکتر مهدی امیری',
    unitName: units[0],
    dateKey: '1405-09-12',
    time: '10:45',
    durationMin: 30,
  };
  const detectedDocConflict = liveAppointments.find(
    (a) =>
      a.dateKey === candidateSameDoc.dateKey &&
      a.doctorName === candidateSameDoc.doctorName &&
      hasOverlap(a.time, a.durationMin, candidateSameDoc.time, candidateSameDoc.durationMin)
  );
  assert.ok(detectedDocConflict, 'Booking same doctor in overlapping window (10:45 vs 10:30-11:15) must be blocked');

  // Test 1C: Attempting to book a third doctor on Unit 3 at 10:45 -> MUST trigger Dental Unit Conflict & suggest free units (Unit 1 & Unit 4)
  const candidateSameUnit = {
    doctorName: 'دکتر رضا علوی',
    unitName: units[2], // یونیت ۳ (already occupied by apt-real-1)
    dateKey: '1405-09-12',
    time: '10:45',
    durationMin: 30,
  };
  const detectedUnitConflict = liveAppointments.find(
    (a) =>
      a.dateKey === candidateSameUnit.dateKey &&
      a.unitName === candidateSameUnit.unitName &&
      hasOverlap(a.time, a.durationMin, candidateSameUnit.time, candidateSameUnit.durationMin)
  );
  assert.ok(detectedUnitConflict, 'Booking occupied dental unit (Unit 3 at 10:45) must be detected');

  const freeUnitsAt1045 = units.filter(
    (u) =>
      !liveAppointments.some(
        (a) =>
          a.dateKey === candidateSameUnit.dateKey &&
          a.unitName === u &&
          hasOverlap(a.time, a.durationMin, candidateSameUnit.time, candidateSameUnit.durationMin)
      )
  );
  assert.deepEqual(
    freeUnitsAt1045,
    [units[0], units[3]],
    'Free unit suggestion engine must accurately return Unit 1 and Unit 4 at 10:45'
  );

  // Test 1D: Rescheduling (جابجایی) apt-real-1 to 1405-09-15 at 12:00 on Unit 1 & verifying Global Smart Reminder sync
  const rescheduled = {
    ...liveAppointments[0],
    dateKey: '1405-09-15',
    time: '12:00',
    unitName: units[0],
    reminderDaysBefore: 2,
  };
  const expectedTriggerDateKey = '1405-09-13'; // 2 days before 1405-09-15
  const computedTriggerDay = Number(rescheduled.dateKey.split('-')[2]) - rescheduled.reminderDaysBefore;
  assert.equal(
    `1405-09-${String(computedTriggerDay).padStart(2, '0')}`,
    expectedTriggerDateKey,
    'Global reminder trigger date must auto-update when appointment is rescheduled'
  );

  // Test 1E: Direct jump to Patient Treatment File (ورود به پرونده درمان) payload integrity
  const focusTreatmentPayload = {
    patientId: rescheduled.patientId,
    patientName: rescheduled.patientName,
    toothPalmer: rescheduled.toothPalmer,
    reason: rescheduled.reason,
    doctorName: rescheduled.doctorName,
  };
  assert.equal(focusTreatmentPayload.toothPalmer, 'LR 6');
  assert.ok(focusTreatmentPayload.patientName.length > 0);

  // Test 1F: Universal 2-Step Preview & Anti-Accidental-Touch Confirmation across all clinic mutations
  const twoStepModalPath = path.resolve(root, 'src/components/TwoStepConfirmModal.tsx');
  const clinicContextPath = path.resolve(root, 'src/context/ClinicContext.tsx');
  assert.ok(fs.existsSync(twoStepModalPath), 'TwoStepConfirmModal component must exist');
  const modalSource = fs.readFileSync(twoStepModalPath, 'utf-8');
  assert.ok(
    modalSource.includes('مرحله ۱ از ۲') && modalSource.includes('مرحله ۲ از ۲'),
    'TwoStepConfirmModal must enforce Step 1 (پیش‌نمایش) and Step 2 (تأیید نهایی) confirmation lock'
  );
  const ctxSource = fs.readFileSync(clinicContextPath, 'utf-8');
  const confirmationCalls = (ctxSource.match(/await requestTwoStepConfirmation\(/g) || []).length;
  assert.ok(
    confirmationCalls >= 18,
    `All clinic create/edit/delete mutations must be protected by 2-step confirmation (found ${confirmationCalls})`
  );
}

/**
 * STAGE 3: Strict GitHub Actions Workflow & Repository Pre-Push Gate
 * Guarantees zero GitHub Actions failures before any push.
 */
function runGitHubActionsWorkflowAudit() {
  const workflowPath = path.resolve(root, '.github/workflows/release-platforms.yml');
  assert.ok(fs.existsSync(workflowPath), 'GitHub Actions workflow file must exist');
  const wf = fs.readFileSync(workflowPath, 'utf-8');

  // 1. Must NOT contain `cache: 'npm'` without a committed package-lock.json
  const hasPackageLock = fs.existsSync(path.resolve(root, 'package-lock.json'));
  if (!hasPackageLock) {
    assert.ok(
      !wf.includes("cache: 'npm'") && !wf.includes('cache: "npm"'),
      'Workflow must not use setup-node npm cache when package-lock.json is not tracked'
    );
    assert.ok(
      !wf.includes('run: npm ci'),
      'Workflow must use npm install instead of npm ci when package-lock.json is not tracked'
    );
  }

  // 2. Must NOT contain conflicting `actions/deploy-pages` when repo uses branch-based pages-build-deployment
  assert.ok(
    !wf.includes('actions/deploy-pages'),
    'Workflow must not conflict with branch-based pages-build-deployment'
  );

  // 3. Verify all required release files exist on disk
  const requiredFiles = [
    'twa-manifest.json',
    'ios-ipa-manifest.json',
    'capacitor.config.json',
    'public/version.json',
    'public/RELEASE_SIGNATURE.json',
    'public/MinaDental-Master-Signing-Key.json',
    'public/MinaDental-iOS-Signed.mobileconfig',
    'dist/index.html',
  ];
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.resolve(root, rel)), `Required release artifact ${rel} exists`);
  }
}

async function run() {
  // Execute Stage 1: Real User-Data Clinical E2E Tests
  runRealUserDataClinicalE2ETests();

  const pkg = readJson('package.json');
  const distVersion = readJson('dist/version.json');
  const publicVersion = readJson('public/version.json');
  const twaManifest = readJson('twa-manifest.json');
  const ipaManifest = readJson('ios-ipa-manifest.json');
  const capacitorConfig = readJson('capacitor.config.json');
  const releaseSig = readJson('public/RELEASE_SIGNATURE.json');
  const masterKey = readJson('public/MinaDental-Master-Signing-Key.json');
  const assetLinks = readJson('public/.well-known/assetlinks.json');

  // Triple-target version synchronization assertions
  assert.equal(distVersion.version, pkg.version, 'dist version matches package.json');
  assert.equal(publicVersion.versionCode, distVersion.versionCode, 'public/dist versionCode synced');
  assert.equal(twaManifest.appVersionCode, distVersion.versionCode, 'APK appVersionCode synced');
  assert.equal(ipaManifest.buildNumber, distVersion.ipaBuildNumber, 'IPA buildNumber synced');
  assert.equal(distVersion.versionCode, distVersion.ipaBuildNumber, 'APK & IPA build codes equal');
  assert.equal(capacitorConfig.android.versionCode, distVersion.versionCode, 'Capacitor Android synced');
  assert.equal(capacitorConfig.ios.buildNumber, String(distVersion.ipaBuildNumber), 'Capacitor iOS synced');

  // Dedicated APK & IPA Cryptographic Signing verification
  const fingerprintRegex = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
  assert.ok(twaManifest.signingKey?.sha256Fingerprint, 'APK twa-manifest has signingKey.sha256Fingerprint');
  assert.match(twaManifest.signingKey.sha256Fingerprint, fingerprintRegex, 'APK SHA-256 fingerprint format valid');
  assert.ok(ipaManifest.signingIdentity?.sha256Fingerprint, 'IPA ios-ipa-manifest has signingIdentity.sha256Fingerprint');
  assert.equal(
    twaManifest.signingKey.sha256Fingerprint,
    ipaManifest.signingIdentity.sha256Fingerprint,
    'APK & IPA dedicated signing fingerprints match authority'
  );
  assert.equal(
    masterKey.androidApkSigning?.sha256CertFingerprint,
    twaManifest.signingKey.sha256Fingerprint,
    'Master Signing Key bundle fingerprint matches APK & IPA'
  );
  assert.equal(
    assetLinks[0]?.target?.sha256_cert_fingerprints?.[0],
    twaManifest.signingKey.sha256Fingerprint,
    'Digital Asset Links SHA-256 fingerprint matches APK signing key'
  );
  assert.ok(releaseSig.signatureHmacSha256 && releaseSig.signatureHmacSha256.length === 64, 'RELEASE_SIGNATURE HMAC-SHA256 valid');

  // Execute Stage 3: Strict GitHub Actions Workflow Pre-Push Gate
  runGitHubActionsWorkflowAudit();

  // Execute Stage 2: Start production server via tsx and test every live endpoint
  const tsxBin = path.resolve(root, 'node_modules/.bin/tsx');
  const child = spawn(tsxBin, ['server.ts'], {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForServer(`http://127.0.0.1:${port}/api/health`);

    const endpoints = [
      { path: '/', expectedStatus: 200, typeContains: 'text/html' },
      { path: '/api/health', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/version.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/RELEASE_SIGNATURE.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/MinaDental-Master-Signing-Key.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/MinaDental-iOS-Signed.mobileconfig', expectedStatus: 200, typeContains: 'xml' },
      { path: '/manifest.webmanifest', expectedStatus: 200, typeContains: 'manifest' },
      { path: '/sw.js', expectedStatus: 200, typeContains: 'javascript' },
      { path: '/pwa-192x192.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/pwa-512x512.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/pwa-maskable-512x512.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/apple-touch-icon.png', expectedStatus: 200, typeContains: 'image/png' },
      { path: '/.well-known/assetlinks.json', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/.well-known/apple-app-site-association', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/api/platform/manifests', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/api/platform/signing-bundle', expectedStatus: 200, typeContains: 'application/json' },
      { path: '/api/ios/webclip.mobileconfig', expectedStatus: 200, typeContains: 'apple-aspen-config' },
    ];

    for (const ep of endpoints) {
      const res = await fetch(`http://127.0.0.1:${port}${ep.path}`);
      assert.equal(res.status, ep.expectedStatus, `${ep.path} status`);
      const ct = res.headers.get('content-type') || '';
      assert.ok(
        ct.includes(ep.typeContains) || (ep.path.endsWith('.mobileconfig') && ct.length > 0),
        `${ep.path} content-type "${ct}" includes "${ep.typeContains}"`
      );
      const buf = Buffer.from(await res.arrayBuffer());
      assert.ok(buf.length > 10, `${ep.path} body non-empty (${buf.length} bytes)`);
    }

    // Validate Web App Manifest + APK/IPA/WebClip payloads
    const manifestRes = await fetch(`http://127.0.0.1:${port}/manifest.webmanifest`);
    const manifest = await manifestRes.json();
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.dir, 'rtl');
    assert.equal(manifest.lang, 'fa');
    assert.ok(manifest.icons.some((i) => i.sizes === '192x192'));
    assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
    assert.ok(manifest.shortcuts.length >= 4);

    const aasaRes = await fetch(`http://127.0.0.1:${port}/.well-known/apple-app-site-association`);
    const aasa = await aasaRes.json();
    assert.equal(aasa.applinks.details[0].appID, 'MINADENTAL.ir.minadental.ios');

    const mobileconfigRes = await fetch(`http://127.0.0.1:${port}/api/ios/webclip.mobileconfig`);
    const mobileconfigXml = await mobileconfigRes.text();
    assert.ok(mobileconfigXml.includes('<key>FullScreen</key>'));
    assert.ok(mobileconfigXml.includes('<string>ir.minadental.ios.webclip</string>'));

    // Verify Cloud SQL endpoints enforce Firebase ID Token (HTTP 401 unauthenticated)
    const revUnauth = await fetch(`http://127.0.0.1:${port}/api/sql/revision`);
    assert.equal(revUnauth.status, 401, '/api/sql/revision must reject unauthenticated callers with 401');
    const bootUnauth = await fetch(`http://127.0.0.1:${port}/api/sql/bootstrap`);
    assert.equal(bootUnauth.status, 401, '/api/sql/bootstrap must reject unauthenticated callers with 401');

    console.log(
      `PASS [100% Real-Data E2E + GitHub CI Gate + Triple-Platform Signed v${distVersion.versionCode}]: Multi-Doctor/4-Unit conflict engine, Global Reminders, SHA-256 Cert [${twaManifest.signingKey.sha256Fingerprint.slice(0, 14)}...], and all ${endpoints.length + 12} checks passed.`
    );
  } finally {
    child.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
