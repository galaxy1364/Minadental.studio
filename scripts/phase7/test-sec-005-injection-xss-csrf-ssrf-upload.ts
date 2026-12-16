import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runPsqlSql } from '../phase3/pgLocalHelper.ts';
import { bootPhase7SecHarness } from './secHarness.ts';

// Minimal valid 1x1 transparent PNG (genuine PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A)
const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

// Minimal valid JPEG SOI + APP0 header bytes (FF D8 FF E0 ...)
const VALID_JPEG_DATA_URL =
  'data:image/jpeg;base64,' +
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]).toString('base64');

async function main() {
  const h = await bootPhase7SecHarness('005_sqli_xss_csrf_ssrf_upload');

  try {
    // Setup target patient
    const createPat = await h.pocHttpCall({
      title: 'Setup: Create patient for SQLi/XSS/Upload probes',
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      body: {
        entityType: 'patient',
        record: {
          id: 'pat_sec005',
          fileNumber: '9050',
          fullName: 'بیمار تست نفوذ',
          phone: '09125550055',
        },
      },
      expectedStatus: 200,
    });
    assert.equal(createPat.status, 200);

    // ==================== 1. SQL INJECTION ====================
    const sqliPayloads = [
      "' OR '1'='1' --",
      "'; DROP TABLE patients; --",
      "1' UNION SELECT id, email, phone, role FROM staff_members --",
    ];
    for (const payload of sqliPayloads) {
      const r = await h.pocHttpCall({
        title: `SQLi Probe: /api/sql/patients/search?q=${payload.slice(0, 28)}`,
        method: 'GET',
        path: `/api/sql/patients/search?q=${encodeURIComponent(payload)}`,
        token: h.tokens.admin,
        expectedStatus: 200,
      });
      assert.equal(r.status, 200);
      const list = (r.json as { patients?: unknown[] })?.patients || [];
      assert.equal(list.length, 0, `SQLi payload must not bypass WHERE clause: ${payload}`);
    }
    // Verify patients table still intact after DROP TABLE attempt
    const countCheck = runPsqlSql(h.dbName, 'SELECT count(*) FROM patients;');
    const numericCountLine = countCheck.stdout
      .split('\n')
      .map((l) => l.trim())
      .find((l) => /^\d+$/.test(l));
    assert.ok(Number(numericCountLine || '0') >= 1, 'patients table must remain intact');

    // ==================== 2. XSS (STORED & REFLECTED) ====================
    const xssPayload = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
    const reflectedXss = await h.pocHttpCall({
      title: 'XSS Reflected Probe: Search query with <script> served strictly as JSON + nosniff + CSP none',
      method: 'GET',
      path: `/api/sql/patients/search?q=${encodeURIComponent(xssPayload)}`,
      token: h.tokens.admin,
      expectedStatus: 200,
    });
    assert.ok(reflectedXss.headers['content-type']?.includes('application/json'));
    assert.equal(reflectedXss.headers['x-content-type-options'], 'nosniff');
    assert.ok(reflectedXss.headers['content-security-policy']?.includes("default-src 'none'"));

    const storedXssWrite = await h.pocHttpCall({
      title: 'XSS Stored Probe: Store XSS payload in notes and verify JSON-only API + zero unsafe innerHTML in src/',
      method: 'POST',
      path: '/api/sql/entity',
      token: h.tokens.admin,
      body: {
        entityType: 'patient',
        record: {
          id: 'pat_sec005_xss',
          fileNumber: '9051',
          fullName: 'بیمار تست XSS',
          phone: '09125550056',
          notes: xssPayload,
        },
      },
      expectedStatus: 200,
    });
    assert.equal(storedXssWrite.status, 200);
    const storedRead = await h.pocHttpCall({
      title: 'XSS Stored Read: Dossier served as application/json + nosniff',
      method: 'GET',
      path: '/api/sql/patients/pat_sec005_xss/dossier',
      token: h.tokens.admin,
      expectedStatus: 200,
    });
    assert.ok(storedRead.headers['content-type']?.includes('application/json'));
    assert.equal(storedRead.headers['x-content-type-options'], 'nosniff');

    // Static check: zero dangerouslySetInnerHTML or document.write in src/
    const srcFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) srcFiles.push(full);
      }
    };
    walk(path.resolve(process.cwd(), 'src'));
    const unsafeSinkFiles = srcFiles.filter((f) => {
      const code = fs.readFileSync(f, 'utf8');
      return /dangerouslySetInnerHTML|document\.write\s*\(/.test(code);
    });
    assert.equal(unsafeSinkFiles.length, 0, `Unsafe DOM sinks found: ${unsafeSinkFiles.join(', ')}`);

    // ==================== 3. CSRF (CROSS-ORIGIN COOKIE MUTATION) ====================
    const cookieHeader = `minadental_staff_session=${encodeURIComponent(h.tokens.admin)}`;
    const csrfBlocked = await h.pocHttpCall({
      title: 'CSRF Attack: Cookie-authenticated POST with evil Origin blocked (403 CSRF_ORIGIN_MISMATCH)',
      method: 'POST',
      path: '/api/sql/entity',
      headers: {
        Cookie: cookieHeader,
        Origin: 'https://evil-csrf-attacker.example',
      },
      body: {
        entityType: 'patient',
        record: { id: 'pat_csrf_evil', fullName: 'CSRF Victim', phone: '09129990000' },
      },
      expectedStatus: 403,
    });
    assert.equal(csrfBlocked.status, 403);
    assert.equal((csrfBlocked.json as { code?: string })?.code, 'CSRF_ORIGIN_MISMATCH');

    const csrfSameOrigin = await h.pocHttpCall({
      title: 'CSRF Control: Cookie-authenticated POST from matching same-origin succeeds (200)',
      method: 'POST',
      path: '/api/sql/entity',
      headers: {
        Cookie: cookieHeader,
        Origin: h.baseUrl,
      },
      body: {
        entityType: 'patient',
        record: { id: 'pat_csrf_legit', fileNumber: '9052', fullName: 'بیمار مجاز', phone: '09125550057' },
      },
      expectedStatus: 200,
    });
    assert.equal(csrfSameOrigin.status, 200);

    // ==================== 4. SSRF ====================
    const ssrfTargets = [
      'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
      'http://10.0.0.1/internal-admin',
      'http://192.168.1.1/router',
      'http://172.16.0.1/metrics',
      'file:///etc/passwd',
      'gopher://127.0.0.1:6379/_INFO',
    ];
    for (const url of ssrfTargets) {
      const r = await h.pocHttpCall({
        title: `SSRF Attack: Target ${url} blocked`,
        method: 'POST',
        path: '/api/contracts/sandbox/sms',
        token: h.tokens.admin,
        body: { endpointUrl: url, payload: { phone: '09120000000', text: 'probe' } },
        expectedStatus: 400,
      });
      assert.equal(r.status, 400);
      assert.equal((r.json as { errorCode?: string })?.errorCode, 'SSRF_BLOCKED_ORIGIN');
    }

    // ==================== 5. MALICIOUS FILE UPLOAD (MAGIC BYTES) ====================
    const maliciousUploads: Array<{ name: string; dataUrl: string }> = [
      {
        name: 'HTML/XSS disguised as PNG',
        dataUrl: `data:image/png;base64,${Buffer.from('<script>alert(document.cookie)</script>').toString('base64')}`,
      },
      {
        name: 'SVG XSS disguised as PNG',
        dataUrl: `data:image/png;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').toString('base64')}`,
      },
      {
        name: 'PHP web shell disguised as JPEG',
        dataUrl: `data:image/jpeg;base64,${Buffer.from('<?php system($_GET["cmd"]); ?>').toString('base64')}`,
      },
      {
        name: 'Windows PE executable (MZ header) disguised as PNG',
        dataUrl: `data:image/png;base64,${Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0xff, 0xff]).toString('base64')}`,
      },
      {
        name: 'Linux ELF binary disguised as WebP',
        dataUrl: `data:image/webp;base64,${Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]).toString('base64')}`,
      },
      {
        name: 'JPEG magic bytes lying as image/png MIME',
        dataUrl: VALID_JPEG_DATA_URL.replace('image/jpeg', 'image/png'),
      },
    ];

    for (const mal of maliciousUploads) {
      const r = await h.pocHttpCall({
        title: `Malicious Upload Attack: ${mal.name} rejected (400)`,
        method: 'POST',
        path: '/api/sql/patients/pat_sec005/attachments',
        token: h.tokens.admin,
        body: {
          id: `att_mal_${Math.random().toString(36).slice(2, 8)}`,
          title: mal.name,
          category: 'opg',
          dateKey: '1405-09-25',
          dataUrl: mal.dataUrl,
        },
        expectedStatus: 400,
      });
      assert.equal(r.status, 400, `Malicious upload "${mal.name}" MUST be rejected with 400`);
    }

    // Legitimate real PNG & JPEG magic bytes MUST succeed (200)
    const validPngRes = await h.pocHttpCall({
      title: 'Valid Upload Control: Genuine PNG magic bytes accepted (200)',
      method: 'POST',
      path: '/api/sql/patients/pat_sec005/attachments',
      token: h.tokens.admin,
      body: {
        id: 'att_valid_png',
        title: 'رادیوگرافی معتبر PNG',
        category: 'opg',
        dateKey: '1405-09-25',
        dataUrl: VALID_PNG_DATA_URL,
      },
      expectedStatus: 200,
    });
    assert.equal(validPngRes.status, 200);

    const validJpegRes = await h.pocHttpCall({
      title: 'Valid Upload Control: Genuine JPEG magic bytes accepted (200)',
      method: 'POST',
      path: '/api/sql/patients/pat_sec005/attachments',
      token: h.tokens.admin,
      body: {
        id: 'att_valid_jpeg',
        title: 'تصویر معتبر JPEG',
        category: 'intraoral',
        dateKey: '1405-09-25',
        dataUrl: VALID_JPEG_DATA_URL,
      },
      expectedStatus: 200,
    });
    assert.equal(validJpegRes.status, 200);

    h.flushPocArtifact(
      'T-SEC-005',
      'SQLi, Reflected/Stored XSS, CSRF, SSRF, and Malicious Upload Magic-Bytes Defense'
    );
    console.log('T-SEC-005 PASS_CANDIDATE: SQLi, XSS, CSRF, SSRF, and magic-bytes upload spoofing attacks all blocked; valid PNG/JPEG accepted.');
  } finally {
    await h.teardown();
  }
}

main().catch((err) => {
  console.error('T-SEC-005 FAILED:', err);
  process.exit(1);
});
