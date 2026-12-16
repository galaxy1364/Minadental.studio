import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';

async function boot() {
  process.env.MINADENTAL_NO_AUTO_START = '1';
  const port = Number(process.env.PORT || '0');
  const { createClinicApiApp } = await import('../../server.ts');
  const { pool } = await import('../../src/db/index.ts');

  const apiApp = await createClinicApiApp();
  const outerApp = express();
  const distPath = path.resolve(process.cwd(), 'dist');

  if (fs.existsSync(path.join(distPath, 'index.html'))) {
    outerApp.use((req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      return express.static(distPath)(req, res, next);
    });
  }

  outerApp.use((req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return apiApp(req, res, next);
    }
    const idx = path.join(distPath, 'index.html');
    if (fs.existsSync(idx)) return res.sendFile(idx);
    return res.status(404).send('Not found');
  });

  const server = http.createServer(outerApp);
  await new Promise<void>((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const actualPort = addr && typeof addr !== 'string' ? addr.port : port;
  console.log(`PHASE9_SERVER_READY port=${actualPort} pid=${process.pid}`);

  const shutdown = async () => {
    server.closeAllConnections?.();
    await new Promise<void>((r) => server.close(() => r()));
    await pool.end().catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

boot().catch((err) => {
  console.error('STANDALONE_SERVER_BOOT_ERR:', err);
  process.exit(1);
});
