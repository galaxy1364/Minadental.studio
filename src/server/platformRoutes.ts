import express from 'express';
import fs from 'fs';
import path from 'path';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resolveSafeBaseUrl(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      console.warn('[platform] invalid APP_URL env value; falling back to request host');
    }
  }
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = rawProto === 'http' ? 'http' : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : 'localhost:3000';
  return `${proto}://${safeHost}`;
}

export function readJsonSafe(rootDir: string, relPath: string): unknown {
  try {
    const fullPath = path.resolve(rootDir, relPath);
    if (fs.existsSync(fullPath)) {
      return JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
    }
  } catch (err) {
    console.warn(
      '[platform] json read/parse failed:',
      relPath,
      err instanceof Error ? err.message : String(err)
    );
  }
  return null;
}

export function registerPlatformRoutes(app: express.Express, rootDir: string): void {
  const readJson = (relPath: string): unknown => readJsonSafe(rootDir, relPath);

  app.get('/.well-known/apple-app-site-association', (_req, res) => {
    const aasa =
      readJson('public/.well-known/apple-app-site-association') ??
      readJson('dist/.well-known/apple-app-site-association');
    if (!aasa) {
      res.status(404).json({ error: 'AASA not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.json(aasa);
  });

  app.get(['/version.json', '/api/platform/version'], (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const version = readJson('public/version.json') ?? readJson('dist/version.json');
    if (!version) {
      res.status(404).json({ error: 'version.json not found' });
      return;
    }
    res.json(version);
  });

  app.get('/api/platform/manifests', (_req, res) => {
    const version = readJson('public/version.json') ?? readJson('dist/version.json');
    const apk = readJson('twa-manifest.json');
    const ipa = readJson('ios-ipa-manifest.json');
    const capacitor = readJson('capacitor.config.json');
    const masterSigning =
      readJson('public/MinaDental-Master-Signing-Key.json') ??
      readJson('dist/MinaDental-Master-Signing-Key.json');
    res.json({
      ok: true,
      version,
      apk,
      ipa,
      capacitor,
      masterSigning,
    });
  });

  app.get('/api/platform/signing-bundle', (_req, res) => {
    const bundle =
      readJson('public/MinaDental-Master-Signing-Key.json') ??
      readJson('dist/MinaDental-Master-Signing-Key.json') ??
      readJson('public/RELEASE_SIGNATURE.json');
    if (!bundle) {
      res.status(404).json({ error: 'Signing bundle not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="MinaDental-Master-Signing-Key.json"');
    res.send(JSON.stringify(bundle, null, 2));
  });

  app.get('/api/platform/download-pwa-zip', (_req, res) => {
    const releaseDir = path.resolve(rootDir, 'release-bundle');
    const files = fs.existsSync(releaseDir) ? fs.readdirSync(releaseDir) : [];
    const targetZip = files.find((f) => f.startsWith('MinaDental-PWA-Web-') && f.endsWith('.zip'));
    if (!targetZip) {
      res.status(404).json({ error: 'بسته zip آماده دانلود پیدا نشد. لطفاً بیلد را دوباره اجرا کنید.' });
      return;
    }
    const fullPath = path.resolve(releaseDir, targetZip);
    if (!fullPath.startsWith(releaseDir + path.sep)) {
      res.status(400).json({ error: 'مسیر فایل نامعتبر است.' });
      return;
    }
    res.download(fullPath, targetZip);
  });

  app.get('/api/ios/webclip.mobileconfig', (req, res) => {
    const baseUrl = resolveSafeBaseUrl(req);
    const rawMood = typeof req.query.mood === 'string' ? req.query.mood : '';
    const moodSuffix =
      rawMood === 'happy' || rawMood === 'surprised' || rawMood === 'crying' ? `-${rawMood}` : '';
    const iconCandidates = [
      ...(moodSuffix
        ? [
            path.resolve(rootDir, `public/apple-touch-icon${moodSuffix}.png`),
            path.resolve(rootDir, `dist/apple-touch-icon${moodSuffix}.png`),
          ]
        : []),
      path.resolve(rootDir, 'public/apple-touch-icon.png'),
      path.resolve(rootDir, 'dist/apple-touch-icon.png'),
    ];
    let iconBase64 = '';
    for (const candidate of iconCandidates) {
      if (fs.existsSync(candidate)) {
        iconBase64 = fs.readFileSync(candidate).toString('base64');
        break;
      }
    }

    const mobileconfig = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>مینادنتال</string>
      <key>PayloadDescription</key>
      <string>مدیریت هوشمند مطب دندانپزشکی مینادنتال</string>
      <key>PayloadDisplayName</key>
      <string>مینادنتال</string>
      <key>PayloadIdentifier</key>
      <string>ir.minadental.ios.webclip</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>9db5ef30-f95e-4c9d-8dfc-a0a050e56133</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${escapeXml(baseUrl)}</string>${
      iconBase64
        ? `
      <key>Icon</key>
      <data>${iconBase64}</data>`
        : ''
    }
    </dict>
  </array>
  <key>PayloadDisplayName</key>
  <string>مینادنتال (iOS App Profile)</string>
  <key>PayloadIdentifier</key>
  <string>ir.minadental.ios.profile</string>
  <key>PayloadOrganization</key>
  <string>MinaDental Clinic</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>71b9c630-895c-415c-8814-97a3451c113c</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>`;

    res.setHeader('Content-Type', 'application/x-apple-aspen-config; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="MinaDental-iOS.mobileconfig"');
    res.send(mobileconfig);
  });
}
