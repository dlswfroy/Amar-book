import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function parseJsonSafe(rawText: string) {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return JSON.parse(cleaned.replace(/\\(?!["\\/bfnrtu])/g, '\\\\'));
  }
}

const omrCheckSchema = {
  type: Type.OBJECT,
  properties: {
    detectedAnswers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.INTEGER },
          markedLabel: { type: Type.STRING, description: 'ক, খ, গ, ঘ, BLANK, অথবা MULTIPLE' },
        },
        required: ['number', 'markedLabel'],
      },
    },
    summaryNote: { type: Type.STRING },
  },
  required: ['detectedAnswers', 'summaryNote'],
};

class ServiceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('500') ||
    msg.includes('INTERNAL') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET')
  );
}

async function generateWithFallback(
  ai: GoogleGenAI,
  contents: { parts: Array<Record<string, unknown>> },
  systemInstruction: string
) {
  const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 1200 },
    { model: 'gemini-3.5-flash-lite', delayMs: 800 },
    { model: 'gemini-3.5-flash-lite', delayMs: 1600 },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.delayMs));
    }
    try {
      const config: Record<string, unknown> = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: omrCheckSchema,
      };
      if (attempt.thinkingLevel !== undefined) {
        config.thinkingConfig = { thinkingLevel: attempt.thinkingLevel };
      }
      return await ai.models.generateContent({
        model: attempt.model,
        contents,
        config,
      });
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('400') ||
        msg.includes('403') ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED')
      ) {
        throw err;
      }
      console.warn(`Attempt failed for model ${attempt.model}:`, msg);
      if (!isTransientError(err)) {
        throw err;
      }
    }
  }
  throw lastErr;
}

function mapError(error: unknown): { status: number; error: string } {
  if (error instanceof ServiceError) {
    return { status: error.status, error: error.message };
  }
  const message = error instanceof Error ? error.message : String(error || '');
  if (message.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      error: 'সার্ভারে GEMINI_API_KEY সেট করা নেই। অনুগ্রহ করে Vercel Environment Variables-এ GEMINI_API_KEY যোগ করুন।',
    };
  }
  if (message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      error: 'GEMINI_API_KEY সঠিক নয় বা অনুমোদন নেই। অনুগ্রহ করে আপনার API Key যাচাই করুন।',
    };
  }
  if (message.includes('503') || message.includes('UNAVAILABLE') || message.includes('high demand')) {
    return {
      status: 503,
      error: 'এআই সার্ভারে সাময়িকভাবে অতিরিক্ত চাপ রয়েছে। অনুগ্রহ করে কয়েক সেকেন্ড পর আবার চেষ্টা করুন।',
    };
  }
  if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      error: 'API কোটা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
    };
  }
  return {
    status: 500,
    error: 'OMR শিট যাচাই করতে সমস্যা হয়েছে। পর্যাপ্ত আলোতে তোলা পরিষ্কার ছবি দিন।',
  };
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new ServiceError(
        500,
        'সার্ভারে GEMINI_API_KEY সেট করা নেই। অনুগ্রহ করে Vercel-এর Environment Variables-এ GEMINI_API_KEY যোগ করে Redeploy করুন।'
      );
    }

    const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}) as Record<string, any>;
    const file = body.file;
    const answerKey: Array<{ number: number; correctLabel: string }> = Array.isArray(body.answerKey)
      ? body.answerKey
      : [];

    if (!file?.dataBase64) {
      return res.status(400).json({ error: 'অনুগ্রহ করে পূরণকৃত OMR শিটের ছবি আপলোড করুন।' });
    }
    if (answerKey.length === 0) {
      return res.status(400).json({ error: 'উত্তরপত্র যাচাইয়ের জন্য প্রশ্নের MCQ উত্তরমালা প্রয়োজন।' });
    }

    let mime = String(file.mimeType || 'image/jpeg').toLowerCase().trim();
    if (mime === 'image/jpg') mime = 'image/jpeg';
    const base64 = String(file.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!base64) {
      return res.status(400).json({ error: 'OMR শিটের ছবি খালি বা ত্রুটিপূর্ণ।' });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction = `তুমি একটি নিখুঁত OMR উত্তরপত্র স্ক্যানার। ছবি থেকে ১ থেকে ${answerKey.length} নম্বর পর্যন্ত প্রতিটি প্রশ্নের কোন বৃত্তটি (ক, খ, গ, অথবা ঘ) ভরাট করা হয়েছে তা শনাক্ত করো। খালি থাকলে "BLANK" এবং একাধিক ভরাট থাকলে "MULTIPLE" লিখবে।`;
    const userPrompt = `এই OMR শিটের ছবি থেকে ১ থেকে ${answerKey.length} পর্যন্ত ভরাট করা উত্তরগুলো বের করো।`;

    const response = await generateWithFallback(
      ai,
      { parts: [{ inlineData: { mimeType: mime, data: base64 } }, { text: userPrompt }] },
      systemInstruction
    );

    if (!response.text) {
      throw new ServiceError(500, 'OMR শিট পড়া সম্ভব হয়নি। পর্যাপ্ত আলোতে তোলা পরিষ্কার ছবি দিন।');
    }

    const parsed = parseJsonSafe(response.text);
    const detectedMap = new Map<number, string>();
    for (const row of Array.isArray(parsed.detectedAnswers) ? parsed.detectedAnswers : []) {
      const num = Number(row?.number);
      const label = String(row?.markedLabel || 'BLANK').trim().toUpperCase();
      const mapped =
        label === 'A'
          ? 'ক'
          : label === 'B'
            ? 'খ'
            : label === 'C'
              ? 'গ'
              : label === 'D'
                ? 'ঘ'
                : ['ক', 'খ', 'গ', 'ঘ', 'BLANK', 'MULTIPLE'].includes(label)
                  ? label
                  : 'BLANK';
      if (num >= 1) detectedMap.set(num, mapped);
    }

    let correctCount = 0;
    let wrongCount = 0;
    let blankCount = 0;

    const results = answerKey.map((item) => {
      const det = detectedMap.get(item.number) || 'BLANK';
      let status: 'correct' | 'wrong' | 'blank' | 'multiple' = 'blank';
      if (det === 'BLANK') {
        blankCount++;
        status = 'blank';
      } else if (det === 'MULTIPLE') {
        wrongCount++;
        status = 'multiple';
      } else if (det === item.correctLabel) {
        correctCount++;
        status = 'correct';
      } else {
        wrongCount++;
        status = 'wrong';
      }
      return {
        number: item.number,
        detectedLabel: det === 'BLANK' ? 'খালি' : det === 'MULTIPLE' ? 'একাধিক' : det,
        correctLabel: item.correctLabel,
        status,
      };
    });

    const totalMcq = answerKey.length;
    return res.status(200).json({
      totalMcq,
      correctCount,
      wrongCount,
      blankCount,
      score: correctCount,
      percentage: totalMcq > 0 ? Math.round((correctCount / totalMcq) * 100) : 0,
      results,
      summaryNote: String(parsed.summaryNote || 'OMR উত্তরপত্র যাচাই সম্পন্ন হয়েছে।'),
    });
  } catch (error) {
    console.error('Vercel check-omr error:', error);
    const mapped = mapError(error);
    return res.status(mapped.status).json({ error: mapped.error });
  }
}
