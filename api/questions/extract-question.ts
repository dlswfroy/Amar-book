import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function cleanText(raw: unknown): string {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r(?=[a-zA-Z])/g, '\\r')
    .replace(/\r/g, '\n')
    .replace(/\\n(?!(?:eq?|u|abla|eg|ot(?:in)?|i|less|gtr|leq|geq|atural|ewline)\b)/g, '\n')
    .trim();
}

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

function normalizeOptionLabel(raw: unknown): 'ক' | 'খ' | 'গ' | 'ঘ' | 'BLANK' {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'A' || s === 'ক' || s === '(A)' || s === '(ক)' || s === '1') return 'ক';
  if (s === 'B' || s === 'খ' || s === '(B)' || s === '(খ)' || s === '2') return 'খ';
  if (s === 'C' || s === 'গ' || s === '(C)' || s === '(গ)' || s === '3') return 'গ';
  if (s === 'D' || s === 'ঘ' || s === '(D)' || s === '(ঘ)' || s === '4') return 'ঘ';
  return 'BLANK';
}

const questionExtractSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    totalMarks: { type: Type.INTEGER },
    questionText: { type: Type.STRING },
    mcqAnswerKey: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.INTEGER },
          question: { type: Type.STRING },
          correctLabel: { type: Type.STRING },
        },
        required: ['number', 'correctLabel'],
      },
    },
  },
  required: ['title', 'totalMarks', 'questionText', 'mcqAnswerKey'],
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
    { model: 'gemini-3.5-flash-lite', delayMs: 0 },
    { model: 'gemini-3.5-flash-lite', delayMs: 250 },
    { model: 'gemini-3.5-flash-lite', delayMs: 500 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 400 },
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
        responseSchema: questionExtractSchema,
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
    error: 'প্রশ্নপত্র পড়তে সমস্যা হয়েছে। পরিষ্কার ছবি বা PDF দিয়ে আবার চেষ্টা করুন।',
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
    const rawFiles = Array.isArray(body.files) ? body.files : [];
    if (rawFiles.length === 0) {
      return res.status(400).json({ error: 'অনুগ্রহ করে প্রশ্নপত্রের ছবি বা PDF আপলোড করুন।' });
    }
    if (rawFiles.length > 30) {
      return res.status(400).json({ error: 'একবারে সর্বোচ্চ ৩০টি পাতা আপলোড বা স্ক্যান করা যাবে।' });
    }

    const allowedMimeTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
    const fileParts: Array<Record<string, unknown>> = [];
    for (const f of rawFiles) {
      let mime = String(f?.mimeType || '').toLowerCase().trim();
      if (mime === 'image/jpg') mime = 'image/jpeg';
      if (!allowedMimeTypes.has(mime)) {
        return res.status(400).json({ error: 'শুধুমাত্র PDF, JPG বা PNG ফাইল আপলোড করুন।' });
      }
      const base64 = String(f?.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
      if (!base64) return res.status(400).json({ error: 'ফাইলটি খালি বা ত্রুটিপূর্ণ।' });
      fileParts.push({ inlineData: { mimeType: mime, data: base64 } });
    }

    const classLevel = String(body.classLevel || '').trim();
    const subject = String(body.subject || '').trim();

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: rawFiles.length > 8 ? 55000 : 28000,
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const systemInstruction = `তুমি বাংলাদেশের NCTB ও এসএসসি বোর্ড পরীক্ষার প্রশ্নপত্র পাঠক, সংকলক ও উত্তর সমাধানকারী বিশেষজ্ঞ। আপলোডকৃত প্রশ্নপত্রের ছবি/PDF থেকে প্রতিটি প্রশ্ন, উদ্দীপক, উপ-প্রশ্ন (ক, খ, গ, ঘ), MCQ বিকল্প এবং নির্ধারিত নম্বর হুবহু টেক্সট আকারে বের করবে। প্রশ্নপত্রে বহুনির্বাচনী (MCQ) থাকলে প্রতিটি MCQ সমাধান করে সঠিক উত্তর (ক/খ/গ/ঘ) mcqAnswerKey-তে দেবে।`;
    const userPrompt = `এই প্রশ্নপত্রটি (${rawFiles.length}টি পাতা) পড়ে সব প্রশ্ন, নম্বর বণ্টন ও MCQ উত্তরমালা বের করো:
${classLevel ? `- শ্রেণি: ${classLevel}` : ''}
${subject ? `- বিষয়: ${subject}` : ''}
- title ফিল্ডে সংক্ষিপ্ত শিরোনাম, totalMarks ফিল্ডে পূর্ণমান, questionText ফিল্ডে ক্রমিক নম্বরসহ পূর্ণাঙ্গ প্রশ্নপত্র এবং mcqAnswerKey ফিল্ডে সব MCQ-এর সঠিক উত্তর (number, question, correctLabel: ক/খ/গ/ঘ) অটো-সমাধান করে লিখবে (MCQ না থাকলে [])।`;

    const response = await generateWithFallback(
      ai,
      { parts: [...fileParts, { text: userPrompt }] },
      systemInstruction
    );

    if (!response.text) {
      throw new ServiceError(500, 'প্রশ্নপত্র পড়া সম্ভব হয়নি। পরিষ্কার ছবি বা PDF দিয়ে আবার চেষ্টা করুন।');
    }

    const parsed = parseJsonSafe(response.text);
    const mcqAnswerKey = (Array.isArray(parsed.mcqAnswerKey) ? parsed.mcqAnswerKey : [])
      .slice(0, 100)
      .map((m: any, idx: number) => {
        const lbl = normalizeOptionLabel(m?.correctLabel);
        return {
          number: Math.max(1, Math.round(Number(m?.number || idx + 1))),
          question: m?.question ? cleanText(m.question).slice(0, 220) : undefined,
          correctLabel: (['ক', 'খ', 'গ', 'ঘ'].includes(lbl) ? lbl : 'ক') as 'ক' | 'খ' | 'গ' | 'ঘ',
        };
      });

    return res.status(200).json({
      title: String(parsed.title || `${subject || 'বিষয়'} - আপলোডকৃত প্রশ্নপত্র`).trim().slice(0, 200),
      totalMarks: Math.max(1, Math.min(500, Number(parsed.totalMarks || 20))),
      questionText: cleanText(parsed.questionText).slice(0, 29000),
      mcqAnswerKey,
    });
  } catch (error) {
    console.error('Vercel extract-question error:', error);
    const mapped = mapError(error);
    return res.status(mapped.status).json({ error: mapped.error });
  }
}
