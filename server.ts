import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  generateQuestionPaper,
  mapServiceError,
  solveUploadedFiles,
} from './server/questionService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/questions/generate', async (req, res) => {
    try {
      const paper = await generateQuestionPaper(req.body);
      res.json(paper);
    } catch (error: unknown) {
      console.error('Question generation error:', error);
      const mapped = mapServiceError(
        error,
        'প্রশ্ন তৈরি করতে সাময়িক সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
      res.status(mapped.status).json({ error: mapped.error });
    }
  });

  app.post('/api/questions/solve-file', async (req, res) => {
    try {
      const paper = await solveUploadedFiles(req.body);
      res.json(paper);
    } catch (error: unknown) {
      console.error('File solve error:', error);
      const mapped = mapServiceError(
        error,
        'আপলোডকৃত ফাইল বিশ্লেষণ করতে সমস্যা হয়েছে। অনুগ্রহ করে পরিষ্কার ছবি বা PDF দিয়ে আবার চেষ্টা করুন।'
      );
      res.status(mapped.status).json({ error: mapped.error });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
