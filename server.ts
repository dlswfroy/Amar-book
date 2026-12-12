import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function detectCategory(subject: string): { isScience: boolean; isMath: boolean; isEnglish: boolean } {
  const s = subject.toLowerCase();
  const isEnglish = s.includes('ইংরেজি') || s.includes('english');
  const isMath = s.includes('গণিত') || s.includes('math') || s.includes('জ্যামিতি') || s.includes('বীজগণিত');
  const isScience =
    s.includes('বিজ্ঞান') ||
    s.includes('পদার্থ') ||
    s.includes('রসায়ন') ||
    s.includes('জীব') ||
    s.includes('physics') ||
    s.includes('chemistry') ||
    s.includes('biology') ||
    s.includes('science') ||
    s.includes('ict') ||
    s.includes('প্রযুক্তি');
  return { isScience, isMath, isEnglish };
}

function calculateDifficultySplit(total: number): { easy: number; medium: number; hard: number } {
  if (total <= 0) return { easy: 0, medium: 0, hard: 0 };
  const targets = [
    { key: 'easy' as const, exact: total * 0.2, priority: 1 },
    { key: 'medium' as const, exact: total * 0.3, priority: 2 },
    { key: 'hard' as const, exact: total * 0.5, priority: 3 },
  ];
  const counts = {
    easy: Math.floor(targets[0].exact),
    medium: Math.floor(targets[1].exact),
    hard: Math.floor(targets[2].exact),
  };
  let remaining = total - (counts.easy + counts.medium + counts.hard);
  const sorted = [...targets].sort((a, b) => {
    const remDiff = (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact));
    if (Math.abs(remDiff) > 1e-6) return remDiff;
    return b.priority - a.priority;
  });
  let idx = 0;
  while (remaining > 0) {
    counts[sorted[idx % sorted.length].key] += 1;
    remaining -= 1;
    idx += 1;
  }
  return counts;
}

const handNoteSchema = {
  type: Type.OBJECT,
  properties: {
    coreIdea: {
      type: Type.STRING,
      description: 'এক লাইনে মূল উত্তর বা মূল ধারণা (সহজ সরল বাংলায়, ইংরেজি বিষয়ে বাংলা+ইংরেজি)।',
    },
    explanation: {
      type: Type.STRING,
      description: 'হ্যান্ড নোটের মতো সহজ ও প্রাঞ্জল ভাষায় ধাপে ধাপে বিস্তারিত উত্তর।',
    },
    bulletPoints: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'দ্রুত মুখস্থ বা রিভিশনের জন্য ৩-৪টি ছোট সহজ পয়েন্ট।',
    },
    memoryTip: {
      type: Type.STRING,
      description: 'পরীক্ষায় মনে রাখার সহজ কৌশল বা টিপস।',
    },
  },
  required: ['coreIdea', 'explanation', 'bulletPoints'],
};

const questionPaperResponseSchema = {
  type: Type.OBJECT,
  properties: {
    curriculumNote: {
      type: Type.STRING,
      description: 'জাতীয় শিক্ষাক্রম (NCTB) অনুযায়ী অধ্যায়ের শিখনফল ও প্রশ্নের কাঠামোর সংক্ষিপ্ত বিবরণ।',
    },
    cqQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.INTEGER },
          difficulty: { type: Type.STRING, description: 'Must be exactly one of: সহজ, মধ্যমান, কঠিন' },
          topicTag: { type: Type.STRING },
          stem: { type: Type.STRING, description: 'সৃজনশীল প্রশ্নের মৌলিক ও বাস্তবমুখী উদ্দীপক।' },
          diagramCaption: { type: Type.STRING, description: 'যদি চিত্র থাকে তবে চিত্রের শিরোনাম (যেমন: চিত্র: উদ্ভিদ কোষের গঠন)।' },
          svgDiagram: {
            type: Type.STRING,
            description: 'পরিষ্কার, লেবেলযুক্ত ইনলাইন SVG কোড (viewBox="0 0 420 230" xmlns="http://www.w3.org/2000/svg")। চিত্র না থাকলে খালি স্ট্রিং দিন।',
          },
          subQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING, description: 'ক, খ, গ, অথবা ঘ' },
                cognitiveLevel: { type: Type.STRING, description: 'জ্ঞানমূলক, অনুধাবনমূলক, প্রয়োগমূলক, অথবা উচ্চতর দক্ষতা' },
                marks: { type: Type.INTEGER },
                question: { type: Type.STRING },
                handNote: handNoteSchema,
              },
              required: ['label', 'cognitiveLevel', 'marks', 'question', 'handNote'],
            },
          },
        },
        required: ['number', 'difficulty', 'topicTag', 'stem', 'subQuestions'],
      },
    },
    shortQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.INTEGER },
          difficulty: { type: Type.STRING, description: 'Must be exactly one of: সহজ, মধ্যমান, কঠিন' },
          topicTag: { type: Type.STRING },
          marks: { type: Type.INTEGER },
          question: { type: Type.STRING },
          diagramCaption: { type: Type.STRING },
          svgDiagram: { type: Type.STRING },
          handNote: handNoteSchema,
        },
        required: ['number', 'difficulty', 'topicTag', 'marks', 'question', 'handNote'],
      },
    },
    mcqQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.INTEGER },
          difficulty: { type: Type.STRING, description: 'Must be exactly one of: সহজ, মধ্যমান, কঠিন' },
          topicTag: { type: Type.STRING },
          question: { type: Type.STRING },
          diagramCaption: { type: Type.STRING },
          svgDiagram: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING, description: 'ক, খ, গ, বা ঘ' },
                text: { type: Type.STRING },
              },
              required: ['label', 'text'],
            },
          },
          correctLabel: { type: Type.STRING, description: 'ক, খ, গ, বা ঘ' },
          handNote: handNoteSchema,
        },
        required: ['number', 'difficulty', 'topicTag', 'question', 'options', 'correctLabel', 'handNote'],
      },
    },
    englishItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.INTEGER },
          category: { type: Type.STRING, description: 'Grammar or Vocabulary' },
          subType: { type: Type.STRING },
          difficulty: { type: Type.STRING, description: 'Must be exactly one of: সহজ, মধ্যমান, কঠিন' },
          marks: { type: Type.INTEGER },
          instruction: { type: Type.STRING },
          promptText: { type: Type.STRING },
          options: { type: Type.ARRAY, items: { type: Type.STRING } },
          correctAnswer: { type: Type.STRING },
          handNote: handNoteSchema,
        },
        required: ['number', 'category', 'subType', 'difficulty', 'marks', 'instruction', 'promptText', 'correctAnswer', 'handNote'],
      },
    },
  },
  required: ['curriculumNote', 'cqQuestions', 'shortQuestions', 'mcqQuestions', 'englishItems'],
};

function sanitizeSvg(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed.includes('<svg') || !trimmed.includes('</svg>')) return undefined;
  const start = trimmed.indexOf('<svg');
  const end = trimmed.lastIndexOf('</svg>') + 6;
  let svg = trimmed.slice(start, end);
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son\w+\s*=\s*(['"]).*?\1/gi, '');
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace('<svg', '<svg viewBox="0 0 420 230"');
  }
  return svg;
}

function normalizeDifficulty(val: string | undefined, fallbackIdx: number, split: { easy: number; medium: number; hard: number }): 'সহজ' | 'মধ্যমান' | 'কঠিন' {
  const v = (val || '').trim();
  if (v === 'সহজ' || v === 'মধ্যমান' || v === 'কঠিন') return v;
  if (v.toLowerCase().includes('easy')) return 'সহজ';
  if (v.toLowerCase().includes('medium')) return 'মধ্যমান';
  if (v.toLowerCase().includes('hard')) return 'কঠিন';
  if (fallbackIdx < split.easy) return 'সহজ';
  if (fallbackIdx < split.easy + split.medium) return 'মধ্যমান';
  return 'কঠিন';
}

function parseJsonSafe(rawText: string) {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

function cleanHandNoteText(raw: unknown): string {
  return String(raw || '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n(?!(?:eq?|u|abla|eg|ot(?:in)?|i|less|gtr|leq|geq|atural|ewline)\b)/g, '\n')
    .trim();
}

function formatHandNoteObject(raw: any) {
  return {
    coreIdea: cleanHandNoteText(raw?.coreIdea),
    explanation: cleanHandNoteText(raw?.explanation),
    bulletPoints: Array.isArray(raw?.bulletPoints) ? raw.bulletPoints.map(cleanHandNoteText) : [],
    memoryTip: raw?.memoryTip ? cleanHandNoteText(raw.memoryTip) : undefined,
  };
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

const fileSolveResponseSchema = {
  type: Type.OBJECT,
  properties: {
    detectedClass: { type: Type.STRING, description: 'ফাইল থেকে শনাক্তকৃত শ্রেণি (যেমন: ৯ম-১০ম শ্রেণি)' },
    detectedSubject: { type: Type.STRING, description: 'ফাইল থেকে শনাক্তকৃত বিষয় (যেমন: গণিত, পদার্থবিজ্ঞান, ইংরেজি)' },
    detectedChapter: { type: Type.STRING, description: 'ফাইল থেকে শনাক্তকৃত অধ্যায় বা টপিক' },
    ...questionPaperResponseSchema.properties,
  },
  required: [
    'detectedClass',
    'detectedSubject',
    'detectedChapter',
    'curriculumNote',
    'cqQuestions',
    'shortQuestions',
    'mcqQuestions',
    'englishItems',
  ],
};

async function generateWithFallback(
  ai: GoogleGenAI,
  contents: string | { parts: Array<Record<string, unknown>> },
  systemInstruction: string,
  schema: Record<string, unknown> = questionPaperResponseSchema
) {
  const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 1200 },
    { model: 'gemini-3.5-flash-lite', delayMs: 1000 },
    { model: 'gemini-3.5-flash-lite', delayMs: 2000 },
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
        responseSchema: schema,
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/questions/generate', async (req, res) => {
    try {
      const body = req.body || {};
      const institutionName = String(body.institutionName || 'জাতীয় শিক্ষাক্রম মডেল একাডেমি').trim();
      const examTitle = String(body.examTitle || 'শ্রেণি মূল্যায়ন পরীক্ষা').trim();
      const classLevel = String(body.classLevel || '৯ম-১০ম শ্রেণি (এসএসসি)').trim();
      const subject = String(body.subject || 'বিজ্ঞান').trim();
      const chapter = String(body.chapter || '').trim();
      const setCode = String(body.setCode || 'সেট - ক').trim();
      const duration = String(body.duration || '২ ঘণ্টা ৩০ মিনিট').trim();

      const cqCount = Math.max(0, Math.min(10, Number(body.cqCount ?? 2)));
      const shortCount = Math.max(0, Math.min(15, Number(body.shortCount ?? 3)));
      const mcqCount = Math.max(0, Math.min(30, Number(body.mcqCount ?? 5)));
      const englishItemCount = Math.max(0, Math.min(20, Number(body.englishItemCount ?? 0)));

      const { isScience, isMath, isEnglish } = detectCategory(subject);
      const enableDiagrams = isScience ? true : Boolean(body.enableDiagrams);
      const enableEquations = isScience || isMath ? Boolean(body.enableEquations ?? true) : Boolean(body.enableEquations);

      const englishFocus = String(body.englishFocus || 'both');
      const englishTopics: string[] = Array.isArray(body.englishTopics) ? body.englishTopics : [];
      const customInstructions = String(body.customInstructions || '').trim();

      const effectiveEnglishItems = isEnglish ? englishItemCount : 0;
      const totalQuestions = cqCount + shortCount + mcqCount + effectiveEnglishItems;

      if (totalQuestions <= 0) {
        return res.status(400).json({ error: 'অনুগ্রহ করে অন্তত ১টি প্রশ্ন সংখ্যা নির্বাচন করুন।' });
      }

      if (!chapter) {
        return res.status(400).json({ error: 'অনুগ্রহ করে অধ্যায়ের নাম লিখুন বা নির্বাচন করুন।' });
      }

      const diffSplit = calculateDifficultySplit(totalQuestions);
      const minDiagrams = isScience
        ? Math.ceil(totalQuestions * 0.3)
        : enableDiagrams
          ? Math.max(1, Math.round(totalQuestions * 0.25))
          : 0;

      const ai = getAiClient();

      const systemInstruction = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) অনুমোদিত একজন অভিজ্ঞ পাঠ্যক্রম বিশেষজ্ঞ, সৃজনশীল প্রশ্নপ্রণেতা ও জনপ্রিয় হ্যান্ড-নোট লেখক।

তোমার আবশ্যিক নীতিমালা:
১. জাতীয় শিক্ষাক্রম (NCTB): প্রতিটি প্রশ্ন অবশ্যই বাংলাদেশের সংশ্লিষ্ট শ্রেণি ও বিষয়ের জাতীয় শিক্ষাক্রমের শিখনফল, মানদণ্ড ও সৃজনশীল (CQ) কাঠামো অনুসারে হতে হবে।
২. হ্যান্ড নোট আকারে উত্তর: প্রতিটি প্রশ্নের উত্তর (handNote) হবে শিক্ষার্থীবান্ধব "হ্যান্ড নোট" স্টাইলে—খুবই সহজ, সরল, প্রাঞ্জল ও স্পষ্ট ভাষায় লেখা। জটিল বইয়ের ভাষার বদলে মূল কথা (coreIdea), বুলেট পয়েন্ট (bulletPoints) ও মনে রাখার কৌশল (memoryTip) থাকতে হবে।
   - গুরুত্বপূর্ণ (লাইনের নিচে লাইন নিয়ম): গণিত ও বিজ্ঞান বিষয়ের সমাধানে (explanation) কখনোই সব ধাপ এক লাইনে বা এক প্যারাগ্রাফে মিশিয়ে লিখবে না। প্রতিটি ধাপ (যেমন: "দেওয়া আছে,", "আমরা জানি,", "বা,", "সুতরাং,", "বামপক্ষ =", "ডানপক্ষ =", "উত্তর:") আলাদা নতুন লাইনে (প্রকৃত লাইন-ব্রেক দিয়ে) লাইনের নিচে লাইন সাজিয়ে লিখবে; লেখার ভেতরে দৃশ্যমান "\\n" অক্ষর বসাবে না।
৩. কাঠিন্য বণ্টন (অবশ্যই পালনীয়): মোট ${totalQuestions}টি প্রশ্নের মধ্যে ঠিক ${diffSplit.easy}টি "সহজ" (২০%), ${diffSplit.medium}টি "মধ্যমান" (৩০%), এবং ${diffSplit.hard}টি "কঠিন" (৫০%) স্তরের হতে হবে এবং প্রতিটি প্রশ্নের difficulty ফিল্ডে ঠিক "সহজ", "মধ্যমান" বা "কঠিন" লিখতে হবে।
৪. বিজ্ঞান ও চিত্র নীতি: ${
        isScience
          ? `যেহেতু এটি বিজ্ঞান/প্রযুক্তি বিষয়, তাই মোট ${totalQuestions}টি প্রশ্নের মধ্যে কমপক্ষে ${minDiagrams}টি প্রশ্নে (অর্থাৎ অন্তত ৩০% বা তার বেশি প্রশ্নে) অবশ্যই পরিষ্কার, নির্ভুল ও লেবেলযুক্ত ইনলাইন SVG চিত্র (svgDiagram) যুক্ত করতে হবে।`
          : enableDiagrams
            ? `গণিত/বিষয়ের প্রয়োজনে কমপক্ষে ${minDiagrams}টি প্রশ্নে পরিষ্কার জ্যামিতিক বা ধারণাগত SVG চিত্র (svgDiagram) যুক্ত করবে।`
            : `যদি প্রয়োজন না হয় তবে svgDiagram খালি স্ট্রিং "" রাখো।`
      }
৫. SVG চিত্রের নিয়ম: svgDiagram ফিল্ডে অবশ্যই বৈধ <svg viewBox="0 0 420 230" xmlns="http://www.w3.org/2000/svg">...</svg> কোড দেবে। সাদা ব্যাকগ্রাউন্ড (#ffffff), গাঢ় স্লেট রেখা (#0f172a, stroke-width="2"), স্পষ্ট বাংলা বা ইংরেজি <text> লেবেল, তীরচিহ্ন এবং শিক্ষামূলক রঙ (#0284c7, #059669, #d97706) ব্যবহার করবে যাতে প্রিন্ট ও স্ক্রিনে নিখুঁত দেখায়। কোনো লেখা যেন চিত্রের বাইরে কেটে না যায়।
৬. সমীকরণ ও গাণিতিক চিহ্ন: ${
        enableEquations
          ? `গণিত ও বিজ্ঞানের সূত্র, গাণিতিক রাশি, ভগ্নাংশ, সূচক ও রাসায়নিক সমীকরণ অবশ্যই LaTeX ফরম্যাটে লিখবে—লাইন-মধ্যে $...$ (যেমন $F = ma$, $\\frac{a}{b}$, $H_2SO_4 \\rightarrow 2H^+ + SO_4^{2-}$) ব্যবহার করবে।`
          : `প্রয়োজনে গাণিতিক চিহ্ন স্পষ্টভাবে লিখবে।`
      }
৭. সৃজনশীল প্রশ্ন (CQ): প্রতিটি সৃজনশীল প্রশ্নে একটি বাস্তবমুখী ও মৌলিক উদ্দীপক (stem) এবং ৪টি উপ-প্রশ্ন থাকবে: ক (জ্ঞানমূলক, ১ নম্বর), খ (অনুধাবনমূলক, ২ নম্বর), গ (প্রয়োগমূলক, ৩ নম্বর), ঘ (উচ্চতর দক্ষতা, ৪ নম্বর)।
৮. বহুনির্বাচনী (MCQ): প্রতিটি প্রশ্নে ক, খ, গ, ঘ নামে ৪টি বিকল্প, সঠিক উত্তর (correctLabel) এবং হ্যান্ড নোটে কেন সেটি সঠিক তার সহজ ব্যাখ্যা থাকবে।
৯. ইংরেজি বিশেষ ফিচার: ${
        isEnglish
          ? `বিষয়টি ইংরেজি হওয়ায় প্রশ্ন ও Prompt ইংরেজিতে হবে, তবে handNote অংশে শিক্ষার্থীদের সহজে বোঝানোর জন্য বাংলা ও ইংরেজির মিশ্রণে (Grammar rule / বাংলা অর্থ সহ) সহজ সরল হ্যান্ড নোট লিখবে।`
          : `সব প্রশ্ন ও উত্তর শুদ্ধ বাংলায় (প্রয়োজনীয় বৈজ্ঞানিক/ইংরেজি পরিভাষা ব্র্যাকেটে রেখে) তৈরি করবে।`
      }`;

      const userPrompt = `নিচের বিবরণ অনুযায়ী একটি পূর্ণাঙ্গ প্রশ্নপত্র ও সহজ সরল হ্যান্ড-নোট উত্তরপত্র তৈরি করো:

- শ্রেণি: ${classLevel}
- বিষয়: ${subject}
- অধ্যায় / টপিক: ${chapter}
- প্রশ্ন সেট: ${setCode}
- পরীক্ষার নাম: ${examTitle}
- মোট প্রশ্ন চাহিদা:
  * সৃজনশীল প্রশ্ন (cqQuestions): ঠিক ${cqCount}টি
  * সংক্ষিপ্ত প্রশ্ন (shortQuestions): ঠিক ${shortCount}টি
  * বহুনির্বাচনী প্রশ্ন (mcqQuestions): ঠিক ${mcqCount}টি
  ${isEnglish ? `* ইংরেজি বিশেষ Grammar & Vocabulary আইটেম (englishItems): ঠিক ${effectiveEnglishItems}টি (ফোকাস: ${englishFocus}, নির্বাচিত টপিক: ${englishTopics.length > 0 ? englishTopics.join(', ') : 'Grammar & Vocabulary combined'})` : '* englishItems: খালি অ্যারে [] রাখো।'}

আবশ্যিক বণ্টন:
- মোট প্রশ্ন = ${totalQuestions}টি -> সহজ (২০%): ${diffSplit.easy}টি, মধ্যমান (৩০%): ${diffSplit.medium}টি, কঠিন (৫০%): ${diffSplit.hard}টি।
${minDiagrams > 0 ? `- ডায়াগ্রাম / চিত্রযুক্ত প্রশ্ন: কমপক্ষে ${minDiagrams}টি প্রশ্নে অবশ্যই নির্ভুল svgDiagram এবং diagramCaption দিতে হবে (বিশেষ করে প্রথম ${minDiagrams}টি সৃজনশীল/সংক্ষিপ্ত/বহুনির্বাচনী প্রশ্নে চিত্র যুক্ত করো)।` : ''}
${customInstructions ? `- শিক্ষকের অতিরিক্ত নির্দেশনা: ${customInstructions}` : ''}

সব JSON ফিল্ড যথাযথভাবে পূরণ করো।`;

      const response = await generateWithFallback(ai, userPrompt, systemInstruction);

      const rawText = response.text;
      if (!rawText) {
        throw new Error('AI থেকে কোনো উত্তর পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
      }

      const parsed = parseJsonSafe(rawText);

      let runningIndex = 0;
      const cqQuestions = (Array.isArray(parsed.cqQuestions) ? parsed.cqQuestions : []).slice(0, cqCount).map((q: any, idx: number) => {
        const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, diffSplit);
        const svgDiagram = sanitizeSvg(q.svgDiagram);
        return {
          id: `cq-${idx + 1}-${Date.now()}`,
          number: idx + 1,
          difficulty,
          topicTag: String(q.topicTag || chapter),
          stem: cleanHandNoteText(q.stem),
          diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${chapter}`) : undefined,
          svgDiagram,
          subQuestions: (Array.isArray(q.subQuestions) ? q.subQuestions : []).map((sq: any, sIdx: number) => {
            const labels = ['ক', 'খ', 'গ', 'ঘ'] as const;
            const levels = ['জ্ঞানমূলক', 'অনুধাবনমূলক', 'প্রয়োগমূলক', 'উচ্চতর দক্ষতা'] as const;
            const defaultMarks = [1, 2, 3, 4];
            return {
              label: labels[sIdx] || sq.label || 'ক',
              cognitiveLevel: levels[sIdx] || sq.cognitiveLevel || 'জ্ঞানমূলক',
              marks: Number(sq.marks || defaultMarks[sIdx] || 1),
              question: cleanHandNoteText(sq.question),
              handNote: formatHandNoteObject(sq.handNote),
            };
          }),
        };
      });

      const shortQuestions = (Array.isArray(parsed.shortQuestions) ? parsed.shortQuestions : []).slice(0, shortCount).map((q: any, idx: number) => {
        const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, diffSplit);
        const svgDiagram = sanitizeSvg(q.svgDiagram);
        return {
          id: `short-${idx + 1}-${Date.now()}`,
          number: idx + 1,
          difficulty,
          topicTag: String(q.topicTag || chapter),
          marks: Number(q.marks || 2),
          question: cleanHandNoteText(q.question),
          diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${chapter}`) : undefined,
          svgDiagram,
          handNote: formatHandNoteObject(q.handNote),
        };
      });

      const mcqQuestions = (Array.isArray(parsed.mcqQuestions) ? parsed.mcqQuestions : []).slice(0, mcqCount).map((q: any, idx: number) => {
        const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, diffSplit);
        const svgDiagram = sanitizeSvg(q.svgDiagram);
        return {
          id: `mcq-${idx + 1}-${Date.now()}`,
          number: idx + 1,
          difficulty,
          topicTag: String(q.topicTag || chapter),
          question: cleanHandNoteText(q.question),
          diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${chapter}`) : undefined,
          svgDiagram,
          options: (Array.isArray(q.options) ? q.options : []).slice(0, 4).map((opt: any, oIdx: number) => {
            const labels = ['ক', 'খ', 'গ', 'ঘ'] as const;
            return {
              label: labels[oIdx] || opt.label || 'ক',
              text: cleanHandNoteText(opt.text),
            };
          }),
          correctLabel: (['ক', 'খ', 'গ', 'ঘ'].includes(q.correctLabel) ? q.correctLabel : 'ক') as 'ক' | 'খ' | 'গ' | 'ঘ',
          handNote: formatHandNoteObject(q.handNote),
        };
      });

      const englishItems = isEnglish
        ? (Array.isArray(parsed.englishItems) ? parsed.englishItems : []).slice(0, effectiveEnglishItems).map((item: any, idx: number) => {
            const difficulty = normalizeDifficulty(item.difficulty, runningIndex++, diffSplit);
            return {
              id: `eng-${idx + 1}-${Date.now()}`,
              number: idx + 1,
              category: item.category === 'Vocabulary' ? 'Vocabulary' : 'Grammar',
              subType: String(item.subType || 'Grammar Practice'),
              difficulty,
              marks: Number(item.marks || 1),
              instruction: cleanHandNoteText(item.instruction),
              promptText: cleanHandNoteText(item.promptText),
              options: Array.isArray(item.options) ? item.options.map(cleanHandNoteText) : undefined,
              correctAnswer: cleanHandNoteText(item.correctAnswer),
              handNote: formatHandNoteObject(item.handNote),
            };
          })
        : [];

      const allItems = [...cqQuestions, ...shortQuestions, ...mcqQuestions, ...englishItems];
      const actualTotal = allItems.length || 1;
      const easyCount = allItems.filter((i) => i.difficulty === 'সহজ').length;
      const mediumCount = allItems.filter((i) => i.difficulty === 'মধ্যমান').length;
      const hardCount = allItems.filter((i) => i.difficulty === 'কঠিন').length;
      const diagramCount = [...cqQuestions, ...shortQuestions, ...mcqQuestions].filter((i) => Boolean(i.svgDiagram)).length;

      const totalMarks =
        cqQuestions.reduce(
          (acc: number, q: { subQuestions: { marks: number }[] }) =>
            acc + q.subQuestions.reduce((s: number, sq: { marks: number }) => s + sq.marks, 0),
          0
        ) +
        shortQuestions.reduce((acc: number, q: { marks: number }) => acc + q.marks, 0) +
        mcqQuestions.length +
        englishItems.reduce((acc: number, i: { marks: number }) => acc + i.marks, 0);

      const paper = {
        id: `paper-${Date.now()}`,
        createdAt: new Date().toISOString(),
        institutionName,
        examTitle,
        classLevel,
        subject,
        chapter,
        setCode,
        duration,
        totalMarks,
        curriculumNote: String(parsed.curriculumNote || 'জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) অনুযায়ী প্রণীত।'),
        isScience,
        isMath,
        isEnglish,
        summary: {
          easyCount,
          mediumCount,
          hardCount,
          easyPercent: Math.round((easyCount / actualTotal) * 100),
          mediumPercent: Math.round((mediumCount / actualTotal) * 100),
          hardPercent: Math.round((hardCount / actualTotal) * 100),
          diagramCount,
          totalQuestions: actualTotal,
          diagramPercent: Math.round((diagramCount / actualTotal) * 100),
        },
        cqQuestions,
        shortQuestions,
        mcqQuestions,
        englishItems,
      };

      res.json(paper);
    } catch (error: unknown) {
      console.error('Question generation error:', error);
      const message = error instanceof Error ? error.message : 'প্রশ্ন তৈরিতে সমস্যা হয়েছে।';
      if (message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        return res.status(403).json({
          error: 'GEMINI_API_KEY সঠিক নয় বা অনুমোদন নেই। অনুগ্রহ করে Settings > Secrets প্যানেলে গিয়ে আপনার API Key যাচাই করুন।',
        });
      }
      if (message.includes('503') || message.includes('UNAVAILABLE') || message.includes('high demand')) {
        return res.status(503).json({
          error: 'এআই সার্ভারে সাময়িকভাবে অতিরিক্ত চাপ রয়েছে। অনুগ্রহ করে কয়েক সেকেন্ড পর আবার "প্রশ্ন ও হ্যান্ড নোট তৈরি করুন" বাটনে ক্লিক করুন।',
        });
      }
      if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
        return res.status(429).json({
          error: 'API কোটা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
        });
      }
      res.status(500).json({ error: 'প্রশ্ন তৈরি করতে সাময়িক সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।' });
    }
  });

  app.post('/api/questions/solve-file', async (req, res) => {
    try {
      const body = req.body || {};
      const rawFiles = Array.isArray(body.files) ? body.files : [];
      if (rawFiles.length === 0) {
        return res.status(400).json({ error: 'অনুগ্রহ করে অন্তত একটি PDF, JPG বা PNG ফাইল আপলোড করুন।' });
      }
      if (rawFiles.length > 5) {
        return res.status(400).json({ error: 'একবারে সর্বোচ্চ ৫টি ফাইল আপলোড করা যাবে।' });
      }

      const allowedMimeTypes = new Set([
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp',
      ]);

      const fileParts: Array<Record<string, unknown>> = [];
      const fileNames: string[] = [];

      for (const f of rawFiles) {
        let mime = String(f.mimeType || '').toLowerCase().trim();
        if (mime === 'image/jpg') mime = 'image/jpeg';
        if (!allowedMimeTypes.has(mime)) {
          return res.status(400).json({
            error: `অসমর্থিত ফাইল ফরম্যাট (${mime || 'অজানা'})। শুধুমাত্র PDF, JPG বা PNG ফাইল আপলোড করুন।`,
          });
        }
        const base64 = String(f.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
        if (!base64) {
          return res.status(400).json({ error: 'আপলোড করা ফাইলটি খালি বা ত্রুটিপূর্ণ।' });
        }
        fileNames.push(String(f.name || 'uploaded-file'));
        fileParts.push({
          inlineData: {
            mimeType: mime,
            data: base64,
          },
        });
      }

      const hintClass = String(body.classLevel || '').trim();
      const hintSubject = String(body.subject || '').trim();
      const hintChapter = String(body.chapter || '').trim();
      const institutionName = String(body.institutionName || 'আপলোডকৃত ফাইলের এআই হ্যান্ড নোট').trim();
      const customInstructions = String(body.customInstructions || '').trim();

      const ai = getAiClient();

      const systemInstruction = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম (NCTB) ও সকল বিষয়ের একজন অত্যন্ত দক্ষ শিক্ষক, সৃজনশীল প্রশ্ন বিশ্লেষক এবং সহজ সরল হ্যান্ড-নোট সমাধানকারী।

তোমার কাজ:
১. আপলোড করা PDF বা ছবি (JPG/PNG) খুব মনোযোগ দিয়ে পড়া এবং ভেতরের সমস্ত প্রশ্ন, উদ্দীপক, অঙ্ক, সমীকরণ, চিত্র বা পাঠ্যাংশ নির্ভুলভাবে বের করা।
২. যদি ফাইলে সৃজনশীল (CQ), সংক্ষিপ্ত প্রশ্ন, বহুনির্বাচনী (MCQ) বা ইংরেজি Grammar/Vocabulary প্রশ্ন থাকে, তবে সেগুলোকে যথাক্রমে cqQuestions, shortQuestions, mcqQuestions ও englishItems-এ সঠিকভাবে সাজিয়ে প্রতিটির **শতভাগ সঠিক ও সহজ সরল হ্যান্ড নোট সমাধান** তৈরি করা।
৩. যদি ফাইলে সরাসরি প্রশ্ন না থেকে বইয়ের পাতা, লেকচার শিট বা প্যাসেজ থাকে, তবে সেই বিষয়বস্তুর ওপর ভিত্তি করে গুরুত্বপূর্ণ প্রশ্ন তৈরি করে প্রতিটির বিস্তারিত হ্যান্ড নোট সমাধান তৈরি করা।
৪. প্রতিটি হ্যান্ড নোট উত্তরে (handNote) অবশ্যই থাকবে:
   - coreIdea: এক লাইনে মূল উত্তর বা ফলাফল
   - explanation: একদম সহজ-সরল ভাষায় ধাপে ধাপে নির্ভুল সমাধান। **অবশ্যই লাইনের নিচে লাইন (Line-by-Line) নিয়ম মানবে**: গণিত বা বিজ্ঞানের সমাধানে প্রতিটি সমীকরণ, "দেওয়া আছে,", "আমরা জানি,", "বা,", "সুতরাং,", "বামপক্ষ =", "ডানপক্ষ =" আলাদা নতুন লাইনে লিখবে—কখনোই এক প্যারাগ্রাফে গাদাগাদি করে লিখবে না এবং লেখার ভেতরে দৃশ্যমান "\\n" অক্ষর রাখবে না।
   - bulletPoints: মনে রাখার ৩-৪টি মূল পয়েন্ট
   - memoryTip: সহজ কৌশল বা টিপস
৫. গাণিতিক ও বৈজ্ঞানিক সমীকরণ পরিষ্কার LaTeX ফরম্যাটে ($...$) লিখবে (cosec লিখতে \\csc বা cosec ব্যবহার করবে, \\operatorname{...} ব্যবহার করবে না)।
৬. ফাইলে কোনো প্রশ্ন বা সমস্যার সাথে জ্যামিতিক/বৈজ্ঞানিক চিত্র বোঝানোর প্রয়োজন হলে svgDiagram-এ পরিষ্কার ও লেবেলযুক্ত <svg viewBox="0 0 420 230" xmlns="http://www.w3.org/2000/svg">...</svg> তৈরি করে দেবে।
৭. প্রতিটি প্রশ্নের difficulty ফিল্ডে "সহজ", "মধ্যমান" অথবা "কঠিন" লিখবে।`;

      const userPrompt = `আপলোড করা ফাইল (${fileNames.join(', ')}) বিশ্লেষণ করে প্রতিটি প্রশ্ন/সমস্যার সঠিক উত্তর ও সহজ সরল হ্যান্ড নোট সমাধান তৈরি করো।
${hintClass ? `- সম্ভাব্য শ্রেণি: ${hintClass}` : '- শ্রেণি: ফাইল দেখে নিজে শনাক্ত করো (detectedClass)।'}
${hintSubject ? `- সম্ভাব্য বিষয়: ${hintSubject}` : '- বিষয়: ফাইল দেখে নিজে শনাক্ত করো (detectedSubject)।'}
${hintChapter ? `- সম্ভাব্য অধ্যায়/টপিক: ${hintChapter}` : '- অধ্যায়/টপিক: ফাইল দেখে নিজে শনাক্ত করো (detectedChapter)।'}
${customInstructions ? `- ব্যবহারকারীর অতিরিক্ত নির্দেশনা: ${customInstructions}` : ''}

ফাইলের কোনো প্রশ্ন যেন বাদ না পড়ে এবং প্রতিটি সমাধান যেন নির্ভুল ও শিক্ষার্থীবান্ধব হ্যান্ড নোট আকারে হয়, তা নিশ্চিত করো।`;

      const response = await generateWithFallback(
        ai,
        { parts: [...fileParts, { text: userPrompt }] },
        systemInstruction,
        fileSolveResponseSchema
      );

      const rawText = response.text;
      if (!rawText) {
        throw new Error('আপলোড করা ফাইল থেকে উত্তর পাওয়া যায়নি।');
      }

      const parsed = parseJsonSafe(rawText);
      const finalClass = hintClass || String(parsed.detectedClass || 'সাধারণ শ্রেণি');
      const finalSubject = hintSubject || String(parsed.detectedSubject || 'সাধারণ বিষয়');
      const finalChapter = hintChapter || String(parsed.detectedChapter || fileNames[0]);
      const { isScience, isMath, isEnglish } = detectCategory(finalSubject);

      const fallbackSplit = { easy: 1, medium: 2, hard: 2 };
      let runningIndex = 0;

      const cqQuestions = (Array.isArray(parsed.cqQuestions) ? parsed.cqQuestions : []).map((q: any, idx: number) => {
        const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, fallbackSplit);
        const svgDiagram = sanitizeSvg(q.svgDiagram);
        return {
          id: `file-cq-${idx + 1}-${Date.now()}`,
          number: idx + 1,
          difficulty,
          topicTag: String(q.topicTag || finalChapter),
          stem: cleanHandNoteText(q.stem),
          diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${finalChapter}`) : undefined,
          svgDiagram,
          subQuestions: (Array.isArray(q.subQuestions) ? q.subQuestions : []).map((sq: any, sIdx: number) => {
            const labels = ['ক', 'খ', 'গ', 'ঘ'] as const;
            const levels = ['জ্ঞানমূলক', 'অনুধাবনমূলক', 'প্রয়োগমূলক', 'উচ্চতর দক্ষতা'] as const;
            const defaultMarks = [1, 2, 3, 4];
            return {
              label: labels[sIdx] || sq.label || 'ক',
              cognitiveLevel: levels[sIdx] || sq.cognitiveLevel || 'জ্ঞানমূলক',
              marks: Number(sq.marks || defaultMarks[sIdx] || 1),
              question: cleanHandNoteText(sq.question),
              handNote: formatHandNoteObject(sq.handNote),
            };
          }),
        };
      });

      const shortQuestions = (Array.isArray(parsed.shortQuestions) ? parsed.shortQuestions : []).map((q: any, idx: number) => {
        const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, fallbackSplit);
        const svgDiagram = sanitizeSvg(q.svgDiagram);
        return {
          id: `file-short-${idx + 1}-${Date.now()}`,
          number: idx + 1,
          difficulty,
          topicTag: String(q.topicTag || finalChapter),
          marks: Number(q.marks || 2),
          question: cleanHandNoteText(q.question),
          diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${finalChapter}`) : undefined,
          svgDiagram,
          handNote: formatHandNoteObject(q.handNote),
        };
      });

      const mcqQuestions = (Array.isArray(parsed.mcqQuestions) ? parsed.mcqQuestions : []).map((q: any, idx: number) => {
        const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, fallbackSplit);
        const svgDiagram = sanitizeSvg(q.svgDiagram);
        return {
          id: `file-mcq-${idx + 1}-${Date.now()}`,
          number: idx + 1,
          difficulty,
          topicTag: String(q.topicTag || finalChapter),
          question: cleanHandNoteText(q.question),
          diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${finalChapter}`) : undefined,
          svgDiagram,
          options: (Array.isArray(q.options) ? q.options : []).slice(0, 4).map((opt: any, oIdx: number) => {
            const labels = ['ক', 'খ', 'গ', 'ঘ'] as const;
            return {
              label: labels[oIdx] || opt.label || 'ক',
              text: cleanHandNoteText(opt.text),
            };
          }),
          correctLabel: (['ক', 'খ', 'গ', 'ঘ'].includes(q.correctLabel) ? q.correctLabel : 'ক') as 'ক' | 'খ' | 'গ' | 'ঘ',
          handNote: formatHandNoteObject(q.handNote),
        };
      });

      const englishItems = (Array.isArray(parsed.englishItems) ? parsed.englishItems : []).map((item: any, idx: number) => {
        const difficulty = normalizeDifficulty(item.difficulty, runningIndex++, fallbackSplit);
        return {
          id: `file-eng-${idx + 1}-${Date.now()}`,
          number: idx + 1,
          category: item.category === 'Vocabulary' ? 'Vocabulary' : 'Grammar',
          subType: String(item.subType || 'Grammar Practice'),
          difficulty,
          marks: Number(item.marks || 1),
          instruction: cleanHandNoteText(item.instruction),
          promptText: cleanHandNoteText(item.promptText),
          options: Array.isArray(item.options) ? item.options.map(cleanHandNoteText) : undefined,
          correctAnswer: cleanHandNoteText(item.correctAnswer),
          handNote: formatHandNoteObject(item.handNote),
        };
      });

      const allItems = [...cqQuestions, ...shortQuestions, ...mcqQuestions, ...englishItems];
      const actualTotal = allItems.length || 1;
      const easyCount = allItems.filter((i) => i.difficulty === 'সহজ').length;
      const mediumCount = allItems.filter((i) => i.difficulty === 'মধ্যমান').length;
      const hardCount = allItems.filter((i) => i.difficulty === 'কঠিন').length;
      const diagramCount = [...cqQuestions, ...shortQuestions, ...mcqQuestions].filter((i) => Boolean(i.svgDiagram)).length;

      const totalMarks =
        cqQuestions.reduce(
          (acc: number, q: { subQuestions: { marks: number }[] }) =>
            acc + q.subQuestions.reduce((s: number, sq: { marks: number }) => s + sq.marks, 0),
          0
        ) +
        shortQuestions.reduce((acc: number, q: { marks: number }) => acc + q.marks, 0) +
        mcqQuestions.length +
        englishItems.reduce((acc: number, i: { marks: number }) => acc + i.marks, 0);

      const paper = {
        id: `file-paper-${Date.now()}`,
        createdAt: new Date().toISOString(),
        institutionName,
        examTitle: `আপলোডকৃত ফাইল (${fileNames[0]}) — এআই হ্যান্ড নোট সমাধান`,
        classLevel: finalClass,
        subject: finalSubject,
        chapter: finalChapter,
        setCode: 'ফাইল সমাধান',
        duration: 'স্ব-অধ্যয়ন ও অনুশীলন',
        totalMarks,
        curriculumNote: String(
          parsed.curriculumNote || `আপলোডকৃত ফাইল (${fileNames.join(', ')}) থেকে এআই দ্বারা নির্ভুল হ্যান্ড নোট সমাধান প্রস্তুত করা হয়েছে।`
        ),
        isScience,
        isMath,
        isEnglish: isEnglish || englishItems.length > 0,
        summary: {
          easyCount,
          mediumCount,
          hardCount,
          easyPercent: Math.round((easyCount / actualTotal) * 100),
          mediumPercent: Math.round((mediumCount / actualTotal) * 100),
          hardPercent: Math.round((hardCount / actualTotal) * 100),
          diagramCount,
          totalQuestions: actualTotal,
          diagramPercent: Math.round((diagramCount / actualTotal) * 100),
        },
        cqQuestions,
        shortQuestions,
        mcqQuestions,
        englishItems,
      };

      res.json(paper);
    } catch (error: unknown) {
      console.error('File solve error:', error);
      const message = error instanceof Error ? error.message : 'ফাইল থেকে হ্যান্ড নোট তৈরিতে সমস্যা হয়েছে।';
      if (message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        return res.status(403).json({
          error: 'GEMINI_API_KEY সঠিক নয় বা অনুমোদন নেই। অনুগ্রহ করে Settings > Secrets প্যানেলে গিয়ে আপনার API Key যাচাই করুন।',
        });
      }
      if (message.includes('503') || message.includes('UNAVAILABLE') || message.includes('high demand')) {
        return res.status(503).json({
          error: 'এআই সার্ভারে সাময়িকভাবে অতিরিক্ত চাপ রয়েছে। অনুগ্রহ করে কয়েক সেকেন্ড পর আবার চেষ্টা করুন।',
        });
      }
      if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
        return res.status(429).json({
          error: 'API কোটা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
        });
      }
      res.status(500).json({ error: 'আপলোডকৃত ফাইল বিশ্লেষণ করতে সমস্যা হয়েছে। অনুগ্রহ করে পরিষ্কার ছবি বা PDF দিয়ে আবার চেষ্টা করুন।' });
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
