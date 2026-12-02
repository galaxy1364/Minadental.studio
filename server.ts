import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'MinaDental' });
  });

  const readJsonSafe = (relPath: string): unknown => {
    try {
      const fullPath = path.resolve(__dirname, relPath);
      if (fs.existsSync(fullPath)) {
        return JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
      }
    } catch {
      // ignore parse failures
    }
    return null;
  };

  app.get('/.well-known/apple-app-site-association', (_req, res) => {
    const aasa =
      readJsonSafe('public/.well-known/apple-app-site-association') ??
      readJsonSafe('dist/.well-known/apple-app-site-association');
    if (!aasa) {
      res.status(404).json({ error: 'AASA not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.json(aasa);
  });

  app.get('/api/platform/manifests', (_req, res) => {
    const version = readJsonSafe('public/version.json') ?? readJsonSafe('dist/version.json');
    const apk = readJsonSafe('twa-manifest.json');
    const ipa = readJsonSafe('ios-ipa-manifest.json');
    const capacitor = readJsonSafe('capacitor.config.json');
    res.json({
      ok: true,
      version,
      apk,
      ipa,
      capacitor,
    });
  });

  app.get('/api/ios/webclip.mobileconfig', (req, res) => {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
    const baseUrl = process.env.APP_URL || `${proto}://${host}`;
    const iconCandidates = [
      path.resolve(__dirname, 'public/apple-touch-icon.png'),
      path.resolve(__dirname, 'dist/apple-touch-icon.png'),
    ];
    let iconBase64 = '';
    for (const candidate of iconCandidates) {
      if (fs.existsSync(candidate)) {
        iconBase64 = fs.readFileSync(candidate).toString('base64');
        break;
      }
    }

    const escapeXml = (str: string) =>
      str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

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

  app.post('/api/ai/chat', async (req, res) => {
    try {
      const { prompt, context, mode } = req.body as {
        prompt?: string;
        context?: Record<string, unknown>;
        mode?: string;
      };

      if (!prompt || typeof prompt !== 'string') {
        res.status(400).json({ error: 'لطفاً متن درخواست خود را وارد کنید.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'کلید هوش مصنوعی پیکربندی نشده است. لطفاً در بخش Settings > Secrets کلید را بررسی کنید.',
        });
        return;
      }

      const systemInstruction = [
        'شما دستیار هوشمند تخصصی کلینیک دندانپزشکی مینادنتال هستید.',
        'تمام پاسخ‌ها را به زبان فارسی روان، دقیق، حرفه‌ای و کاربردی برای دندانپزشک (دکتر مهدی امیری) و پرسنل مطب بنویسید.',
        'از سیستم شماره‌گذاری پالمر (UR, UL, LR, LL با شماره ۱ تا ۸ یا A-E) در مباحث دندانی استفاده کنید.',
        mode === 'sms'
          ? 'حالت فعلی: نگارش پیامک حرفه‌ای و مودبانه برای بیمار جهت یادآوری نوبت، قسط، چک یا مراقبت‌های بعد از درمان.'
          : mode === 'finance'
          ? 'حالت فعلی: تحلیل دقیق مالی، اقساط، چک‌ها، لابراتوار و سهم پزشکان مطب با اعداد واضح.'
          : mode === 'clinical'
          ? 'حالت فعلی: دستیار کلینیکی برای طرح درمان، پروتکل ایمپلنت، دارونامه، مراقبت پس از جراحی و مراحل لابراتوار.'
          : 'حالت فعلی: مشاور جامع مدیریت کلینیک دندانپزشکی.',
      ].join('\n');

      const userMessage = context
        ? `اطلاعات خلاصه مطب:\n${JSON.stringify(context)}\n\nدرخواست کاربر:\n${prompt}`
        : prompt;

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userMessage,
        config: {
          systemInstruction,
        },
      });

      res.json({
        reply: response.text ?? 'پاسخی دریافت نشد.',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'خطا در ارتباط با سرویس هوش مصنوعی';
      console.error('Gemini API error:', message);
      res.status(500).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE) ||
      Boolean(process.env.APP_URL);
    if (disableHmr) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ...(disableHmr ? { ws: false } : {}),
      },
      plugins: disableHmr
        ? [
            {
              name: 'minadental-disable-hmr-client-ws',
              enforce: 'post',
              transform(code, id) {
                if (id.includes('vite/dist/client/client.mjs')) {
                  return {
                    code: code
                      .replace(
                        'await wsTransport.connect(handlers);',
                        'return; /* HMR disabled in preview: WebSocket connection skipped */',
                      )
                      .replace(
                        'wsTransport.send(data);',
                        '/* HMR disabled in preview: transport.send skipped */',
                      ),
                    map: null,
                  };
                }
              },
            },
          ]
        : [],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MinaDental server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
