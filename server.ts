import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  checkOmrSheet,
  extractLectureSheetFromFiles,
  extractQuestionPaper,
  generateQuestionPaper,
  gradeStudentScript,
  mapServiceError,
  regenerateSingleQuestion,
  solveUploadedFiles,
} from './server/questionService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '50mb' }));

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

  app.post('/api/questions/regenerate-single', async (req, res) => {
    try {
      const result = await regenerateSingleQuestion(req.body);
      res.json(result);
    } catch (error: unknown) {
      console.error('Regenerate single error:', error);
      const mapped = mapServiceError(
        error,
        'প্রশ্নটি পুনরায় তৈরি করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
      res.status(mapped.status).json({ error: mapped.error });
    }
  });

  app.post('/api/questions/grade-script', async (req, res) => {
    try {
      const result = await gradeStudentScript(req.body);
      res.json(result);
    } catch (error: unknown) {
      console.error('Grade script error:', error);
      const mapped = mapServiceError(
        error,
        'উত্তরপত্র মূল্যায়ন করতে সমস্যা হয়েছে। পরিষ্কার ছবি দিয়ে আবার চেষ্টা করুন।'
      );
      res.status(mapped.status).json({ error: mapped.error });
    }
  });

  app.post('/api/questions/extract-question', async (req, res) => {
    try {
      const result = await extractQuestionPaper(req.body);
      res.json(result);
    } catch (error: unknown) {
      console.error('Extract question error:', error);
      const mapped = mapServiceError(
        error,
        'প্রশ্নপত্র পড়তে সমস্যা হয়েছে। পরিষ্কার ছবি বা PDF দিয়ে আবার চেষ্টা করুন।'
      );
      res.status(mapped.status).json({ error: mapped.error });
    }
  });

  app.post('/api/questions/check-omr', async (req, res) => {
    try {
      const result = await checkOmrSheet(req.body);
      res.json(result);
    } catch (error: unknown) {
      console.error('Check OMR error:', error);
      const mapped = mapServiceError(
        error,
        'OMR শিট যাচাই করতে সমস্যা হয়েছে। পরিষ্কার ছবি দিয়ে আবার চেষ্টা করুন।'
      );
      res.status(mapped.status).json({ error: mapped.error });
    }
  });

  app.post('/api/lecture-sheet/extract', async (req, res) => {
    try {
      const result = await extractLectureSheetFromFiles(req.body);
      res.json(result);
    } catch (error: unknown) {
      console.error('Extract lecture sheet error:', error);
      const mapped = mapServiceError(
        error,
        'লেকচার সিটের ছবি থেকে তথ্য পড়তে সমস্যা হয়েছে। অনুগ্রহ করে আরও পরিষ্কার ছবি দিয়ে চেষ্টা করুন।'
      );
      res.status(mapped.status).json({ error: mapped.error });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: { server: httpServer },
        ws: { server: httpServer },
      },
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
