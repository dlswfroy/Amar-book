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

const handNoteSchema = {
  type: Type.OBJECT,
  properties: {
    coreIdea: { type: Type.STRING },
    explanation: { type: Type.STRING },
    bulletPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
    memoryTip: { type: Type.STRING },
  },
  required: ['coreIdea', 'explanation', 'bulletPoints'],
};

const scriptGradingSchema = {
  type: Type.OBJECT,
  properties: {
    studentDetectedName: { type: Type.STRING },
    subject: { type: Type.STRING },
    totalAwarded: { type: Type.NUMBER },
    totalPossible: { type: Type.NUMBER },
    gradeSummary: { type: Type.STRING },
    overallFeedback: { type: Type.STRING },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          questionLabel: { type: Type.STRING },
          maxMarks: { type: Type.NUMBER },
          awardedMarks: { type: Type.NUMBER },
          studentSummary: { type: Type.STRING },
          feedback: { type: Type.STRING },
          mistakes: { type: Type.ARRAY, items: { type: Type.STRING } },
          correctedAnswer: handNoteSchema,
        },
        required: [
          'questionLabel',
          'maxMarks',
          'awardedMarks',
          'studentSummary',
          'feedback',
          'mistakes',
          'correctedAnswer',
        ],
      },
    },
  },
  required: [
    'studentDetectedName',
    'subject',
    'totalAwarded',
    'totalPossible',
    'gradeSummary',
    'overallFeedback',
    'items',
  ],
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
        responseSchema: scriptGradingSchema,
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
    error: 'উত্তরপত্র মূল্যায়ন করতে সমস্যা হয়েছে। পরিষ্কার ছবি দিয়ে আবার চেষ্টা করুন।',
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
      return res.status(400).json({ error: 'অনুগ্রহ করে শিক্ষার্থীর উত্তরপত্রের ছবি বা PDF আপলোড করুন।' });
    }
    if (rawFiles.length > 5) {
      return res.status(400).json({ error: 'একবারে সর্বোচ্চ ৫টি পাতা আপলোড করা যাবে।' });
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

    const subject = String(body.subject || '').trim();
    const classLevel = String(body.classLevel || '৯ম-১০ম শ্রেণি (এসএসসি)').trim();
    const questionContext = String(body.questionContext || '').trim();
    const selectedQuestionTitle = String(body.selectedQuestionTitle || '').trim();
    const totalMarksHint = Number(body.totalMarks || 0);

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { timeout: 24000, headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction = `তুমি বাংলাদেশের NCTB ও এসএসসি বোর্ড পরীক্ষার একজন অভিজ্ঞ পরীক্ষক। শিক্ষার্থীর উত্তরপত্র পড়ে প্রতিটি উত্তরের ন্যায্য নম্বর, ভুল চিহ্নিতকরণ এবং সংক্ষিপ্ত ও নির্ভুল হ্যান্ড-নোট সমাধান (১ লাইনে coreIdea, ২-৩ লাইনে ধাপে ধাপে explanation, ২টি bulletPoints) তৈরি করো। ${
      questionContext
        ? 'অবশ্যই নিচে প্রদত্ত নির্বাচিত প্রশ্নপত্রের প্রশ্ন নম্বর, উপ-প্রশ্ন (ক, খ, গ, ঘ) এবং বরাদ্দকৃত নম্বরের (maxMarks) সাথে শিক্ষার্থীর উত্তর মিলিয়ে মূল্যায়ন করবে।'
        : ''
    }`;
    const userPrompt = `এই উত্তরপত্র (খাতা) মূল্যায়ন করো:
- শ্রেণি: ${classLevel}
${subject ? `- বিষয়: ${subject}` : '- বিষয়: খাতা পড়ে শনাক্ত করো'}
${totalMarksHint > 0 ? `- পূর্ণমান: ${totalMarksHint}` : ''}
${selectedQuestionTitle ? `- নির্বাচিত প্রশ্নপত্র: ${selectedQuestionTitle}` : ''}
${questionContext ? `\n=== নির্বাচিত প্রশ্নপত্র ও উত্তর নির্দেশনা (এই প্রশ্ন অনুযায়ী খাতা মূল্যায়ন করো) ===\n${questionContext}\n=== প্রশ্নপত্রের শেষ ===` : ''}`;

    const response = await generateWithFallback(
      ai,
      { parts: [...fileParts, { text: userPrompt }] },
      systemInstruction
    );

    if (!response.text) {
      throw new ServiceError(500, 'খাতা মূল্যায়ন করা সম্ভব হয়নি। পরিষ্কার ছবি বা PDF দিয়ে আবার চেষ্টা করুন।');
    }

    const parsed = parseJsonSafe(response.text);
    const items = (Array.isArray(parsed.items) ? parsed.items : []).map((it: any) => ({
      questionLabel: String(it.questionLabel || 'প্রশ্ন'),
      maxMarks: Math.max(1, Number(it.maxMarks || 1)),
      awardedMarks: Math.max(0, Number(it.awardedMarks || 0)),
      studentSummary: cleanText(it.studentSummary),
      feedback: cleanText(it.feedback),
      mistakes: Array.isArray(it.mistakes) ? it.mistakes.map(cleanText) : [],
      correctedAnswer: {
        coreIdea: cleanText(it.correctedAnswer?.coreIdea),
        explanation: cleanText(it.correctedAnswer?.explanation),
        bulletPoints: Array.isArray(it.correctedAnswer?.bulletPoints)
          ? it.correctedAnswer.bulletPoints.map(cleanText)
          : [],
        memoryTip: it.correctedAnswer?.memoryTip ? cleanText(it.correctedAnswer.memoryTip) : undefined,
      },
    }));

    const calcAwarded = items.reduce((s: number, i: any) => s + i.awardedMarks, 0);
    const calcPossible = items.reduce((s: number, i: any) => s + i.maxMarks, 0);

    return res.status(200).json({
      studentDetectedName: String(parsed.studentDetectedName || 'শিক্ষার্থী'),
      subject: String(parsed.subject || subject || 'সাধারণ বিষয়'),
      totalAwarded: Number(parsed.totalAwarded ?? calcAwarded),
      totalPossible: Number(parsed.totalPossible ?? (calcPossible || totalMarksHint || 10)),
      gradeSummary: cleanText(parsed.gradeSummary || 'মূল্যায়ন সম্পন্ন'),
      overallFeedback: cleanText(parsed.overallFeedback),
      items,
    });
  } catch (error) {
    console.error('Vercel grade-script error:', error);
    const mapped = mapError(error);
    return res.status(mapped.status).json({ error: mapped.error });
  }
}
