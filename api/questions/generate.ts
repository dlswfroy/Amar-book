import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

class ServiceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new ServiceError(
      500,
      'সার্ভারে GEMINI_API_KEY সেট করা নেই। অনুগ্রহ করে Vercel-এর Environment Variables-এ GEMINI_API_KEY যোগ করে Redeploy করুন।'
    );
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
    const remDiff = b.exact - Math.floor(b.exact) - (a.exact - Math.floor(a.exact));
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
          diagramCaption: { type: Type.STRING },
          svgDiagram: { type: Type.STRING },
          subQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING, description: 'ক, খ, গ, অথবা ঘ' },
                cognitiveLevel: { type: Type.STRING },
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
                label: { type: Type.STRING },
                text: { type: Type.STRING },
              },
              required: ['label', 'text'],
            },
          },
          correctLabel: { type: Type.STRING },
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
          category: { type: Type.STRING },
          subType: { type: Type.STRING },
          difficulty: { type: Type.STRING },
          marks: { type: Type.INTEGER },
          instruction: { type: Type.STRING },
          promptText: { type: Type.STRING },
          options: { type: Type.ARRAY, items: { type: Type.STRING } },
          correctAnswer: { type: Type.STRING },
          handNote: handNoteSchema,
        },
        required: [
          'number',
          'category',
          'subType',
          'difficulty',
          'marks',
          'instruction',
          'promptText',
          'correctAnswer',
          'handNote',
        ],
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

function normalizeDifficulty(
  val: string | undefined,
  fallbackIdx: number,
  split: { easy: number; medium: number; hard: number }
): 'সহজ' | 'মধ্যমান' | 'কঠিন' {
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

async function generateWithFallback(
  ai: GoogleGenAI,
  contents: string,
  systemInstruction: string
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
        responseSchema: questionPaperResponseSchema,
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
    error: 'প্রশ্ন তৈরি করতে সাময়িক সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
  };
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}) as Record<string, any>;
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
    const enableDiagrams = body.enableDiagrams === undefined ? isScience : Boolean(body.enableDiagrams);
    const rawDiagramTypes = Array.isArray(body.diagramQuestionTypes)
      ? body.diagramQuestionTypes.map(String)
      : ['cq', 'short', 'mcq'];
    const allowedDiagramTypes = new Set(
      rawDiagramTypes.filter((t: string) => t === 'cq' || t === 'short' || t === 'mcq')
    );
    if (enableDiagrams && allowedDiagramTypes.size === 0) {
      allowedDiagramTypes.add('cq');
      allowedDiagramTypes.add('short');
      allowedDiagramTypes.add('mcq');
    }
    const enableEquations =
      isScience || isMath ? Boolean(body.enableEquations ?? true) : Boolean(body.enableEquations);

    const englishFocus = String(body.englishFocus || 'both');
    const englishTopics: string[] = Array.isArray(body.englishTopics) ? body.englishTopics : [];
    const customInstructions = String(body.customInstructions || '').trim();

    const effectiveEnglishItems = isEnglish ? englishItemCount : 0;
    const totalQuestions = cqCount + shortCount + mcqCount + effectiveEnglishItems;

    if (totalQuestions <= 0) {
      throw new ServiceError(400, 'অনুগ্রহ করে অন্তত ১টি প্রশ্ন সংখ্যা নির্বাচন করুন।');
    }
    if (!chapter) {
      throw new ServiceError(400, 'অনুগ্রহ করে অধ্যায়ের নাম লিখুন বা নির্বাচন করুন।');
    }

    const diffSplit = calculateDifficultySplit(totalQuestions);
    const eligibleDiagramPool =
      (allowedDiagramTypes.has('cq') ? cqCount : 0) +
      (allowedDiagramTypes.has('short') ? shortCount : 0) +
      (allowedDiagramTypes.has('mcq') ? mcqCount : 0);

    const minDiagrams =
      !enableDiagrams || eligibleDiagramPool === 0
        ? 0
        : isScience
          ? Math.min(eligibleDiagramPool, Math.ceil(totalQuestions * 0.3))
          : Math.min(eligibleDiagramPool, Math.max(1, Math.round(eligibleDiagramPool * 0.3)));

    const diagramTypeLabels: string[] = [];
    if (allowedDiagramTypes.has('cq')) diagramTypeLabels.push('সৃজনশীল (cqQuestions)');
    if (allowedDiagramTypes.has('short')) diagramTypeLabels.push('সংক্ষিপ্ত (shortQuestions)');
    if (allowedDiagramTypes.has('mcq')) diagramTypeLabels.push('বহুনির্বাচনী (mcqQuestions)');

    const ai = getAiClient();

    const systemInstruction = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) অনুমোদিত একজন অভিজ্ঞ পাঠ্যক্রম বিশেষজ্ঞ, সৃজনশীল প্রশ্নপ্রণেতা ও জনপ্রিয় হ্যান্ড-নোট লেখক।

তোমার আবশ্যিক নীতিমালা:
১. জাতীয় শিক্ষাক্রম (NCTB): প্রতিটি প্রশ্ন অবশ্যই বাংলাদেশের সংশ্লিষ্ট শ্রেণি ও বিষয়ের জাতীয় শিক্ষাক্রমের শিখনফল, মানদণ্ড ও সৃজনশীল (CQ) কাঠামো অনুসারে হতে হবে।
২. হ্যান্ড নোট আকারে উত্তর: প্রতিটি প্রশ্নের উত্তর (handNote) হবে শিক্ষার্থীবান্ধব "হ্যান্ড নোট" স্টাইলে—খুবই সহজ, সরল, প্রাঞ্জল ও স্পষ্ট ভাষায় লেখা। জটিল বইয়ের ভাষার বদলে মূল কথা (coreIdea), বুলেট পয়েন্ট (bulletPoints) ও মনে রাখার কৌশল (memoryTip) থাকতে হবে।
   - গুরুত্বপূর্ণ (লাইনের নিচে লাইন নিয়ম): গণিত ও বিজ্ঞান বিষয়ের সমাধানে (explanation) কখনোই সব ধাপ এক লাইনে বা এক প্যারাগ্রাফে মিশিয়ে লিখবে না। প্রতিটি ধাপ (যেমন: "দেওয়া আছে,", "আমরা জানি,", "বা,", "সুতরাং,", "বামপক্ষ =", "ডানপক্ষ =", "উত্তর:") আলাদা নতুন লাইনে (প্রকৃত লাইন-ব্রেক দিয়ে) লাইনের নিচে লাইন সাজিয়ে লিখবে; লেখার ভেতরে দৃশ্যমান "\\n" অক্ষর বসাবে না।
৩. কাঠিন্য বণ্টন (অবশ্যই পালনীয়): মোট ${totalQuestions}টি প্রশ্নের মধ্যে ঠিক ${diffSplit.easy}টি "সহজ" (২০%), ${diffSplit.medium}টি "মধ্যমান" (৩০%), এবং ${diffSplit.hard}টি "কঠিন" (৫০%) স্তরের হতে হবে এবং প্রতিটি প্রশ্নের difficulty ফিল্ডে ঠিক "সহজ", "মধ্যমান" বা "কঠিন" লিখতে হবে।
৪. চিত্র ও ডায়াগ্রাম নীতি: ${
      minDiagrams > 0
        ? `কমপক্ষে ${minDiagrams}টি প্রশ্নে অবশ্যই পরিষ্কার, নির্ভুল ও লেবেলযুক্ত ইনলাইন SVG চিত্র (svgDiagram) যুক্ত করবে। তবে চিত্র শুধুমাত্র এই নির্বাচিত বিভাগেই দেবে: ${diagramTypeLabels.join(', ')}। অনির্বাচিত বিভাগে svgDiagram অবশ্যই খালি স্ট্রিং "" রাখবে।`
        : `এই প্রশ্নপত্রে কোনো চিত্রের প্রয়োজন নেই—সব প্রশ্নে svgDiagram খালি স্ট্রিং "" রাখো।`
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
${minDiagrams > 0 ? `- ডায়াগ্রাম / চিত্রযুক্ত প্রশ্ন: কমপক্ষে ${minDiagrams}টি প্রশ্নে অবশ্যই নির্ভুল svgDiagram এবং diagramCaption দিতে হবে (শুধুমাত্র ${diagramTypeLabels.join(', ')} বিভাগে চিত্র যুক্ত করো)।` : '- ডায়াগ্রাম / চিত্র: সব বিভাগে svgDiagram খালি স্ট্রিং "" রাখো।'}
${customInstructions ? `- শিক্ষকের অতিরিক্ত নির্দেশনা: ${customInstructions}` : ''}

সব JSON ফিল্ড যথাযথভাবে পূরণ করো।`;

    const response = await generateWithFallback(ai, userPrompt, systemInstruction);
    const rawText = response.text;
    if (!rawText) {
      throw new ServiceError(500, 'AI থেকে কোনো উত্তর পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
    }

    const parsed = parseJsonSafe(rawText);

    let runningIndex = 0;
    const cqQuestions = (Array.isArray(parsed.cqQuestions) ? parsed.cqQuestions : [])
      .slice(0, cqCount)
      .map((q: any, idx: number) => {
        const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, diffSplit);
        const svgDiagram =
          enableDiagrams && allowedDiagramTypes.has('cq') ? sanitizeSvg(q.svgDiagram) : undefined;
        return {
          id: `cq-${idx + 1}-${Date.now()}`,
          number: idx + 1,
          difficulty,
          topicTag: String(q.topicTag || chapter),
          stem: cleanHandNoteText(q.stem),
          diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${chapter}`) : undefined,
          svgDiagram,
          subQuestions: (Array.isArray(q.subQuestions) ? q.subQuestions : []).map(
            (sq: any, sIdx: number) => {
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
            }
          ),
        };
      });

    const shortQuestions = (Array.isArray(parsed.shortQuestions) ? parsed.shortQuestions : [])
      .slice(0, shortCount)
      .map((q: any, idx: number) => {
        const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, diffSplit);
        const svgDiagram =
          enableDiagrams && allowedDiagramTypes.has('short') ? sanitizeSvg(q.svgDiagram) : undefined;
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

    const mcqQuestions = (Array.isArray(parsed.mcqQuestions) ? parsed.mcqQuestions : [])
      .slice(0, mcqCount)
      .map((q: any, idx: number) => {
        const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, diffSplit);
        const svgDiagram =
          enableDiagrams && allowedDiagramTypes.has('mcq') ? sanitizeSvg(q.svgDiagram) : undefined;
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
          correctLabel: (['ক', 'খ', 'গ', 'ঘ'].includes(q.correctLabel) ? q.correctLabel : 'ক') as
            | 'ক'
            | 'খ'
            | 'গ'
            | 'ঘ',
          handNote: formatHandNoteObject(q.handNote),
        };
      });

    const englishItems = isEnglish
      ? (Array.isArray(parsed.englishItems) ? parsed.englishItems : [])
          .slice(0, effectiveEnglishItems)
          .map((item: any, idx: number) => {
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
    const diagramCount = [...cqQuestions, ...shortQuestions, ...mcqQuestions].filter((i) =>
      Boolean(i.svgDiagram)
    ).length;

    const totalMarks =
      cqQuestions.reduce(
        (acc: number, q: { subQuestions: { marks: number }[] }) =>
          acc + q.subQuestions.reduce((s: number, sq: { marks: number }) => s + sq.marks, 0),
        0
      ) +
      shortQuestions.reduce((acc: number, q: { marks: number }) => acc + q.marks, 0) +
      mcqQuestions.length +
      englishItems.reduce((acc: number, i: { marks: number }) => acc + i.marks, 0);

    return res.status(200).json({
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
      curriculumNote: String(
        parsed.curriculumNote || 'জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) অনুযায়ী প্রণীত।'
      ),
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
    });
  } catch (error: unknown) {
    console.error('Vercel generate error:', error);
    const mapped = mapError(error);
    return res.status(mapped.status).json({ error: mapped.error });
  }
}
