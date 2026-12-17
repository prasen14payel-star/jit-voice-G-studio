import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ttsHandler from './api/tts.ts';
import extractDocumentHandler from './api/extract-document.ts';
import formatScriptHandler from './api/format-script.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '25mb' }));

app.all('/api/tts', (req, res) => {
  void ttsHandler(req, res);
});

app.all('/api/extract-document', (req, res) => {
  void extractDocumentHandler(req, res);
});

app.all('/api/format-script', (req, res) => {
  void formatScriptHandler(req, res);
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JIT Radio Drama & AI Voice Studio listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
