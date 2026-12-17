import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export class ServiceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getAiClient(timeoutMs = 24000): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new ServiceError(
      500,
      'সার্ভারে GEMINI_API_KEY সেট করা নেই। অনুগ্রহ করে হোস্টিং/Vercel-এর Environment Variables-এ GEMINI_API_KEY যোগ করুন।'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: timeoutMs,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

type PaperPatternType = 'standard' | 'bangla_1st' | 'bangla_2nd' | 'english_1st' | 'english_2nd';

function detectPaperPattern(subject: string): PaperPatternType {
  const s = subject.toLowerCase();
  if (
    s.includes('বাংলা ২য়') ||
    s.includes('বাংলা দ্বিতীয়') ||
    s.includes('ব্যাকরণ ও নির্মিতি') ||
    s.includes('bangla 2nd')
  ) {
    return 'bangla_2nd';
  }
  if (
    s.includes('বাংলা ১ম') ||
    s.includes('বাংলা প্রথম') ||
    s.includes('বাংলা সাহিত্য') ||
    s.includes('bangla 1st')
  ) {
    return 'bangla_1st';
  }
  if (
    s.includes('ইংরেজি ১ম') ||
    s.includes('ইংরেজি প্রথম') ||
    s.includes('english 1st') ||
    s.includes('english for today')
  ) {
    return 'english_1st';
  }
  if (
    s.includes('ইংরেজি ২য়') ||
    s.includes('ইংরেজি দ্বিতীয়') ||
    s.includes('english 2nd') ||
    s.includes('ইংরেজি') ||
    s.includes('english')
  ) {
    return 'english_2nd';
  }
  return 'standard';
}

function detectCategory(subject: string): {
  isScience: boolean;
  isMath: boolean;
  isEnglish: boolean;
  paperPattern: PaperPatternType;
} {
  const paperPattern = detectPaperPattern(subject);
  const s = subject.toLowerCase();
  const isEnglish = paperPattern === 'english_1st' || paperPattern === 'english_2nd';
  const isMath = s.includes('গণিত') || s.includes('math') || s.includes('জ্যামিতি') || s.includes('বীজগণিত');
  const isScience =
    s.includes('বিজ্ঞান') ||
    s.includes('পদার্থ') ||
    s.includes('রসায়ন') ||
    s.includes('জীব') ||
    s.includes('কৃষি') ||
    s.includes('physics') ||
    s.includes('chemistry') ||
    s.includes('biology') ||
    s.includes('science') ||
    s.includes('ict') ||
    s.includes('প্রযুক্তি');
  return { isScience, isMath, isEnglish, paperPattern };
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
          diagramCaption: {
            type: Type.STRING,
            description: 'যদি চিত্র থাকে তবে চিত্রের শিরোনাম (যেমন: চিত্র: উদ্ভিদ কোষের গঠন)।',
          },
          svgDiagram: {
            type: Type.STRING,
            description:
              'পরিষ্কার, লেবেলযুক্ত ইনলাইন SVG কোড (viewBox="0 0 420 230" xmlns="http://www.w3.org/2000/svg")। চিত্র না থাকলে খালি স্ট্রিং দিন।',
          },
          subQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING, description: 'ক, খ, গ, অথবা ঘ' },
                cognitiveLevel: {
                  type: Type.STRING,
                  description: 'জ্ঞানমূলক, অনুধাবনমূলক, প্রয়োগমূলক, অথবা উচ্চতর দক্ষতা',
                },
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

const fileSolveResponseSchema = {
  type: Type.OBJECT,
  properties: {
    detectedClass: { type: Type.STRING, description: 'ফাইল থেকে শনাক্তকৃত শ্রেণি (যেমন: ৯ম-১০ম শ্রেণি)' },
    detectedSubject: {
      type: Type.STRING,
      description: 'ফাইল থেকে শনাক্তকৃত বিষয় (যেমন: গণিত, পদার্থবিজ্ঞান, ইংরেজি)',
    },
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
  try {
    return JSON.parse(cleaned);
  } catch {
    const escaped = cleaned.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
    return JSON.parse(escaped);
  }
}

function sanitizeLatexControlChars(text: string): string {
  if (!text) return '';
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r(?=[a-zA-Z])/g, '\\r')
    .replace(/\r/g, '\n')
    .replace(/\u000c(?=[a-zA-Z])/g, '\\f')
    .replace(/\u0008(?=[a-zA-Z])/g, '\\b')
    .replace(/\t(?=(?:ext|imes|heta|an|frac|dfrac|riangle|herefore|o\b|op|au|ilde|iny|hick))/g, '\\t');
}

function cleanHandNoteText(raw: unknown): string {
  let s = sanitizeLatexControlChars(String(raw || ''))
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n(?!(?:eq?|u|abla|eg|ot(?:in)?|i|less|gtr|leq|geq|atural|ewline)\b)/g, '\n')
    .replace(/(?<![a-zA-Z\\])ight(?=\s*[)\]}|.])/g, '\\right')
    .replace(/(?<![a-zA-Z\\])ightarrow\b/g, '\\rightarrow');

  s = s.replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g, (mathSeg) =>
    mathSeg
      .replace(/(?<![a-zA-Z\\])ho\b/g, '\\rho')
      .replace(/(?<![a-zA-Z\\])rac(?=\s*\{)/g, '\\frac')
      .replace(/(?<![a-zA-Z\\])heta\b/g, '\\theta')
      .replace(/(?<![a-zA-Z\\])imes\b/g, '\\times')
      .replace(/(?<![a-zA-Z\\])ext(?=\s*\{)/g, '\\text')
      .replace(/(?<![a-zA-Z\\])riangle\b/g, '\\triangle')
      .replace(/(?<![a-zA-Z\\])herefore\b/g, '\\therefore')
      .replace(/_([0-9]{2,})/g, '_{$1}')
      .replace(/\^([0-9]{2,})/g, '^{$1}')
  );

  return s.trim();
}

function isValidCq(q: any, requiredSubCount = 4): boolean {
  return (
    Boolean(q && typeof q.stem === 'string' && q.stem.trim()) &&
    Array.isArray(q.subQuestions) &&
    q.subQuestions.length >= requiredSubCount &&
    q.subQuestions
      .slice(0, requiredSubCount)
      .every((sq: any) => sq && typeof sq.question === 'string' && sq.question.trim())
  );
}

function isValidShort(q: any): boolean {
  return Boolean(q && typeof q.question === 'string' && q.question.trim());
}

function isValidMcq(q: any): boolean {
  return Boolean(
    q &&
      typeof q.question === 'string' &&
      q.question.trim() &&
      Array.isArray(q.options) &&
      q.options.length >= 4
  );
}

function isValidEng(item: any): boolean {
  return Boolean(item && typeof item.promptText === 'string' && item.promptText.trim());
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
  contents: string | { parts: Array<Record<string, unknown>> },
  systemInstruction: string,
  schema: Record<string, unknown> = questionPaperResponseSchema,
  fastMode = true
) {
  const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel; delayMs: number }> = fastMode
    ? [
        { model: 'gemini-3.5-flash-lite', delayMs: 0 },
        { model: 'gemini-3.5-flash-lite', delayMs: 350 },
        { model: 'gemini-3.5-flash-lite', delayMs: 800 },
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 500 },
      ]
    : [
        { model: 'gemini-3.5-flash-lite', delayMs: 0 },
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 350 },
        { model: 'gemini-3.5-flash-lite', delayMs: 700 },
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

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const current = cursor++;
      results[current] = await fn(items[current], current);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function splitCount(total: number, chunkSize: number): number[] {
  const out: number[] = [];
  let rem = total;
  while (rem > 0) {
    const take = Math.min(rem, chunkSize);
    out.push(take);
    rem -= take;
  }
  return out;
}

interface ChunkSpec {
  cqCount: number;
  shortCount: number;
  mcqCount: number;
  englishItemCount: number;
}

export async function generateQuestionPaper(rawBody: unknown) {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, any>;
  const institutionName = String(body.institutionName || 'টপ গ্রেড টিউটোরিয়াল').trim();
  const examTitle = String(body.examTitle || 'শ্রেণি মূল্যায়ন পরীক্ষা').trim();
  const classLevel = String(body.classLevel || '৯ম-১০ম শ্রেণি (এসএসসি)').trim();
  const subject = String(body.subject || 'বিজ্ঞান').trim();
  const chapter = String(body.chapter || '').trim();
  const setCode = String(body.setCode || 'সেট - ক').trim();
  const duration = String(body.duration || '২ ঘণ্টা ৩০ মিনিট').trim();

  const { isScience, isMath, isEnglish, paperPattern } = detectCategory(subject);
  const allowsCq = paperPattern === 'standard' || paperPattern === 'bangla_1st';
  const isBangla2nd = paperPattern === 'bangla_2nd';
  const isEnglish1st = paperPattern === 'english_1st';
  const isEnglish2nd = paperPattern === 'english_2nd';
  const usesSpecialItems = isBangla2nd || isEnglish1st || isEnglish2nd;

  const cqCount = allowsCq ? Math.max(0, Math.min(100, Number(body.cqCount ?? 2))) : 0;
  const shortCount = Math.max(0, Math.min(100, Number(body.shortCount ?? 3)));
  const mcqCount = Math.max(0, Math.min(100, Number(body.mcqCount ?? 5)));
  const englishItemCount = Math.max(0, Math.min(100, Number(body.englishItemCount ?? 0)));

  const enableDiagrams =
    body.enableDiagrams === undefined ? isScience : Boolean(body.enableDiagrams);
  const rawDiagramTypes = Array.isArray(body.diagramQuestionTypes)
    ? body.diagramQuestionTypes.map(String)
    : allowsCq
      ? ['cq', 'short', 'mcq']
      : ['short', 'mcq'];
  const allowedDiagramTypes = new Set(
    rawDiagramTypes.filter(
      (t: string) => (allowsCq && t === 'cq') || t === 'short' || t === 'mcq'
    )
  );
  if (enableDiagrams && allowedDiagramTypes.size === 0) {
    if (allowsCq) allowedDiagramTypes.add('cq');
    allowedDiagramTypes.add('short');
    allowedDiagramTypes.add('mcq');
  }
  const enableEquations =
    isScience || isMath ? Boolean(body.enableEquations ?? true) : Boolean(body.enableEquations);

  const englishFocus = String(body.englishFocus || 'both');
  const englishTopics: string[] = Array.isArray(body.englishTopics) ? body.englishTopics : [];
  const customInstructions = String(body.customInstructions || '').trim();
  const boardStyleMode = Boolean(body.boardStyleMode);

  const effectiveEnglishItems = usesSpecialItems ? englishItemCount : 0;
  const totalQuestions = cqCount + shortCount + mcqCount + effectiveEnglishItems;

  if (totalQuestions <= 0) {
    throw new ServiceError(400, 'অনুগ্রহ করে অন্তত ১টি প্রশ্ন সংখ্যা নির্বাচন করুন।');
  }

  if (!chapter) {
    throw new ServiceError(400, 'অনুগ্রহ করে অধ্যায়ের নাম লিখুন বা নির্বাচন করুন।');
  }

  const compactMode = body.compactMode !== false;
  const externalBatchIndex = Number(body.batchIndex || 0);
  const externalTotalBatches = Number(body.totalBatches || 0);

  const diagramTypeLabels: string[] = [];
  if (allowedDiagramTypes.has('cq')) diagramTypeLabels.push('সৃজনশীল (cqQuestions)');
  if (allowedDiagramTypes.has('short')) diagramTypeLabels.push('সংক্ষিপ্ত (shortQuestions)');
  if (allowedDiagramTypes.has('mcq')) diagramTypeLabels.push('বহুনির্বাচনী (mcqQuestions)');

  const ai = getAiClient();

  const chunks: ChunkSpec[] = [];
  if (
    totalQuestions <= 5 &&
    cqCount <= 1 &&
    shortCount <= 5 &&
    mcqCount <= 5 &&
    effectiveEnglishItems <= 5
  ) {
    chunks.push({ cqCount, shortCount, mcqCount, englishItemCount: effectiveEnglishItems });
  } else {
    for (const c of splitCount(cqCount, 1)) {
      chunks.push({ cqCount: c, shortCount: 0, mcqCount: 0, englishItemCount: 0 });
    }
    for (const s of splitCount(shortCount, 6)) {
      chunks.push({ cqCount: 0, shortCount: s, mcqCount: 0, englishItemCount: 0 });
    }
    for (const m of splitCount(mcqCount, 10)) {
      chunks.push({ cqCount: 0, shortCount: 0, mcqCount: m, englishItemCount: 0 });
    }
    for (const e of splitCount(effectiveEnglishItems, 8)) {
      chunks.push({ cqCount: 0, shortCount: 0, mcqCount: 0, englishItemCount: e });
    }
  }

  const totalChunks = chunks.length;

  const syllabusStructureRule = isBangla2nd
    ? `৫. বাংলা ২য় পত্রের সিলেবাস কাঠামো (সৃজনশীল হয় না):
   - cqQuestions অবশ্যই খালি অ্যারে [] রাখবে (কোনো সৃজনশীল প্রশ্ন বা উদ্দীপক তৈরি করবে না)।
   - shortQuestions: ব্যাকরণিক সংক্ষিপ্ত ও প্রয়োগমূলক প্রশ্ন (যেমন: সন্ধি বিচ্ছেদ, ব্যাসবাক্যসহ সমাস নির্ণয়, কারক ও বিভক্তি, প্রত্যয়, বাক্য/বাচ্য রূপান্তর, এক কথায় প্রকাশ, বাগধারা, বানান শুদ্ধি)।
   - mcqQuestions: বোর্ড মানের ব্যাকরণ বহুনির্বাচনী (MCQ) প্রশ্ন (ক, খ, গ, ঘ বিকল্পসহ)।
   - englishItems: বাংলা ২য় পত্রের নির্মিতি ও রচনামূলক প্রশ্ন (যেমন: অনুচ্ছেদ রচনা, সারাংশ/সারমর্ম, ভাবসম্প্রসারণ, ব্যক্তিগত পত্র/আবেদনপত্র/মানপত্র, প্রতিবেদন প্রণয়ন, প্রবন্ধ/রচনা)। category ফিল্ডে 'নির্মিতি' বা 'ব্যাকরণ' লিখবে, subType-এ আইটেমের ধরন লিখবে, instruction ও promptText শুদ্ধ বাংলায় লিখবে, correctAnswer-এ মূল শিরোনাম/সারসংক্ষেপ ও handNote-এ পূর্ণাঙ্গ নমুনা উত্তর শুদ্ধ বাংলায় দেবে।`
    : isEnglish1st
      ? `৫. ইংরেজি ১ম পত্রের (English For Today) সিলেবাস কাঠামো (সৃজনশীল হয় না):
   - cqQuestions অবশ্যই খালি অ্যারে [] রাখবে (ইংরেজি ১ম পত্রে সৃজনশীল হয় না)।
   - mcqQuestions: Seen/Reading Passage ভিত্তিক MCQ (প্রশ্ন ও ৪টি option সম্পূর্ণ ইংরেজিতে লিখবে; option.label 'ক','খ','গ','ঘ' ও correctLabel 'ক'/'খ'/'গ'/'ঘ' রাখবে)।
   - shortQuestions: Reading Passage ভিত্তিক Open-Ended Short Questions (প্রশ্ন ইংরেজিতে; handNote-এ সহজ ইংরেজি উত্তর + বাংলা বুঝিয়ে দেওয়ার নোট)।
   - englishItems: NCTB English 1st Paper Reading & Writing Test আইটেম (যেমন: Seen/Unseen Passage + Information Transfer, Gap Filling without Clues, Matching Column, Summarizing, Paragraph Writing, Completing a Story, Email/Letter, Dialogue, Describing Graph/Chart)। category ফিল্ডে 'Reading' অথবা 'Writing' লিখবে, instruction ও promptText ইংরেজিতে লিখবে, এবং handNote-এ বাংলা+ইংরেজি সহজ নমুনা উত্তর ও টিপস দেবে।`
      : isEnglish2nd
        ? `৫. ইংরেজি ২য় পত্রের (Grammar & Composition) সিলেবাস কাঠামো (সৃজনশীল হয় না):
   - cqQuestions অবশ্যই খালি অ্যারে [] রাখবে (ইংরেজি ২য় পত্রে সৃজনশীল হয় না)।
   - englishItems: NCTB English 2nd Paper Grammar ও Composition আইটেম (Part A: Gap Filling with/without Clues, Substitution Table, Right Form of Verbs, Narrative Style, Changing Sentences, Completing Sentences, Suffix-Prefix, Tag Questions, Connectors, Punctuation; Part B: CV with Cover Letter, Formal Letter/Email/Application, Paragraph, Composition)। category ফিল্ডে 'Grammar' বা 'Composition' লিখবে, প্রশ্ন ও correctAnswer ইংরেজিতে এবং handNote বাংলা+ইংরেজি নিয়ম ও নমুনা উত্তরসহ দেবে।
   - shortQuestions ও mcqQuestions (সংখ্যা > ০ হলে): Grammar অনুশীলনের প্রশ্ন সম্পূর্ণ ইংরেজিতে দেবে।`
        : paperPattern === 'bangla_1st'
          ? `৫. বাংলা ১ম পত্রের সিলেবাস কাঠামো:
   - সৃজনশীল প্রশ্ন (cqQuestions): নির্বাচিত গদ্য/কবিতা/সহপাঠের মূলভাব ও শিখনফলের সাথে সামঞ্জস্যপূর্ণ মৌলিক উদ্দীপক (stem) এবং অবশ্যই ঠিক ৪টি উপ-প্রশ্ন ক (১), খ (২), গ (৩), ঘ (৪) শুদ্ধ বাংলায় তৈরি করবে।
   - shortQuestions ও mcqQuestions: নির্বাচিত পাঠ্যবইয়ের গদ্য/কবিতা/সহপাঠ থেকে মানসম্মত সংক্ষিপ্ত ও বহুনির্বাচনী প্রশ্ন তৈরি করবে।`
          : isMath
            ? `৫. গণিত সৃজনশীল প্রশ্ন (CQ — ৩টি উপ-প্রশ্ন কাঠামো): জাতীয় শিক্ষাক্রম (NCTB) অনুযায়ী গণিত বিষয়ে প্রতিটি সৃজনশীল প্রশ্নে একটি মৌলিক উদ্দীপক (stem) এবং অবশ্যই ঠিক ৩টি উপ-প্রশ্ন থাকবে — ক (২ নম্বর — সহজ), খ (৪ নম্বর — মধ্যমান), গ (৪ নম্বর — কঠিন), মোট ১০ নম্বর। গণিতে কখনোই ৪র্থ উপ-প্রশ্ন (ঘ) দেবে না এবং অনুরোধকৃত ঠিক সংখ্যক সৃজনশীল প্রশ্ন দেবে।`
            : `৫. সৃজনশীল প্রশ্ন (CQ): প্রতিটি সৃজনশীল প্রশ্নে অবশ্যই একটি মৌলিক উদ্দীপক (stem) এবং ঠিক ৪টি সম্পূর্ণ উপ-প্রশ্ন (ক: ১ নম্বর, খ: ২ নম্বর, গ: ৩ নম্বর, ঘ: ৪ নম্বর) থাকবে — কখনোই ৩টি উপ-প্রশ্ন দিয়ে শেষ করবে না এবং অনুরোধকৃত ঠিক সংখ্যক সৃজনশীল প্রশ্ন দেবে।`;

  const systemInstruction = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) অনুমোদিত একজন অভিজ্ঞ পাঠ্যক্রম বিশেষজ্ঞ, প্রশ্নপ্রণেতা ও জনপ্রিয় হ্যান্ড-নোট লেখক।

তোমার আবশ্যিক নীতিমালা:
১. জাতীয় শিক্ষাক্রম (NCTB): প্রতিটি প্রশ্ন অবশ্যই বাংলাদেশের সংশ্লিষ্ট শ্রেণি, পত্র ও বিষয়ের জাতীয় শিক্ষাক্রমের শিখনফল ও প্রশ্নের কাঠামো অনুসারে হতে হবে।
২. হ্যান্ড নোট আকারে উত্তর: প্রতিটি প্রশ্নের উত্তর (handNote) সহজ, সরল, প্রাঞ্জল ও স্পষ্ট ভাষায় লিখবে—coreIdea, explanation, bulletPoints ও প্রয়োজনীয় memoryTip থাকবে।
   ${
     compactMode
       ? '- দ্রুত ও সংক্ষিপ্ত হ্যান্ড-নোট মোড: coreIdea ১টি ছোট লাইনে, explanation ২-৩টি স্পষ্ট ও সংক্ষিপ্ত লাইনে (গণিতে শুধু জরুরি ধাপ), bulletPoints ঠিক ২টি ছোট পয়েন্টে লিখবে এবং memoryTip ১ ছোট লাইনে বা খালি রাখবে যাতে অপ্রয়োজনীয় কথা ছাড়াই দ্রুত তৈরি হয়।'
       : ''
   }
   - লাইনের নিচে লাইন নিয়ম: গণিত ও বিজ্ঞান বিষয়ের সমাধানে প্রতিটি ধাপ ("দেওয়া আছে,", "আমরা জানি,", "বা,", "সুতরাং,", "বামপক্ষ =", "ডানপক্ষ =", "উত্তর:") আলাদা নতুন লাইনে লিখবে; দৃশ্যমান "\\n" অক্ষর বসাবে না।
৩. চিত্র ও ডায়াগ্রাম নীতি: ${
    enableDiagrams && diagramTypeLabels.length > 0
      ? `নির্বাচিত বিভাগে (${diagramTypeLabels.join(', ')}) প্রয়োজনীয় প্রশ্নে পরিষ্কার লেবেলযুক্ত ইনলাইন <svg viewBox="0 0 420 230" xmlns="http://www.w3.org/2000/svg">...</svg> যুক্ত করো; অনির্বাচিত বিভাগে svgDiagram খালি স্ট্রিং "" রাখো।`
      : `সব প্রশ্নে svgDiagram খালি স্ট্রিং "" রাখো।`
  }
৪. সমীকরণ: ${
    enableEquations
      ? `গণিত ও বিজ্ঞানের সূত্র ও সমীকরণ $...$ LaTeX ফরম্যাটে লিখবে। JSON স্ট্রিংয়ের ভেতরে প্রতিটি LaTeX ব্যাকস্ল্যাশ অবশ্যই ডাবল ব্যাকস্ল্যাশ দিয়ে লিখবে (যেমন \\\\frac, \\\\left, \\\\right, \\\\rho, \\\\theta, \\\\times) এবং দুই বা ততোধিক অঙ্কের subscript/superscript অবশ্যই বন্ধনীতে দেবে (যেমন \\\\log_{10}, \\\\log_{27}, 10^{12})।`
      : `গাণিতিক চিহ্ন স্পষ্টভাবে লিখবে।`
  }
${syllabusStructureRule}
৬. বহুনির্বাচনী (MCQ): ক, খ, গ, ঘ ৪টি বিকল্প, সঠিক উত্তর (correctLabel) এবং হ্যান্ড নোটে সংক্ষিপ্ত ব্যাখ্যা থাকবে।
৭. ভাষা নীতি: ${
    isEnglish
      ? `ইংরেজি পত্রের প্রশ্ন, বিকল্প ও সঠিক উত্তর নির্ভুল ইংরেজিতে এবং handNote শিক্ষার্থীদের সহজে বোঝার জন্য বাংলা+ইংরেজির মিশ্রণে লিখবে।`
      : `সব প্রশ্ন ও উত্তর সম্পূর্ণ শুদ্ধ বাংলায় তৈরি করবে।`
  }`;

  const chunkOutputs = await runPool(chunks, 4, async (chunk, cIdx) => {
    const collectedCqs: any[] = [];
    const fallbackCqs: any[] = [];
    const collectedShorts: any[] = [];
    const collectedMcqs: any[] = [];
    const collectedEngs: any[] = [];
    let chunkCurriculumNote = '';

    for (let attemptIdx = 0; attemptIdx < 2; attemptIdx++) {
      const reqCq = attemptIdx === 0 ? chunk.cqCount : Math.max(0, chunk.cqCount - collectedCqs.length);
      const reqShort =
        attemptIdx === 0 ? chunk.shortCount : Math.max(0, chunk.shortCount - collectedShorts.length);
      const reqMcq =
        attemptIdx === 0 ? chunk.mcqCount : Math.max(0, chunk.mcqCount - collectedMcqs.length);
      const reqEng =
        attemptIdx === 0
          ? usesSpecialItems
            ? chunk.englishItemCount
            : 0
          : Math.max(0, (usesSpecialItems ? chunk.englishItemCount : 0) - collectedEngs.length);

      if (attemptIdx > 0 && reqCq === 0 && reqShort === 0 && reqMcq === 0 && reqEng === 0) {
        break;
      }

      const chunkTotal = reqCq + reqShort + reqMcq + reqEng;
      const chunkSplit = calculateDifficultySplit(chunkTotal);
      const chunkPool =
        (allowedDiagramTypes.has('cq') ? reqCq : 0) +
        (allowedDiagramTypes.has('short') ? reqShort : 0) +
        (allowedDiagramTypes.has('mcq') ? reqMcq : 0);
      const chunkMinDiagrams =
        !enableDiagrams || chunkPool === 0
          ? 0
          : isScience
            ? Math.min(chunkPool, Math.max(1, Math.ceil(chunkTotal * 0.3)))
            : Math.min(chunkPool, Math.max(1, Math.round(chunkPool * 0.3)));

      const batchHint =
        externalTotalBatches > 1 || totalChunks > 1 || attemptIdx > 0
          ? `\n- বৈচিত্র্য নির্দেশনা: এটি সেটের অংশ (${
              externalTotalBatches > 1 ? `ব্যাচ ${externalBatchIndex}/${externalTotalBatches}, ` : ''
            }অংশ ${cIdx + 1}/${totalChunks}${attemptIdx > 0 ? `, পূরণ ধাপ ${attemptIdx}` : ''})। অধ্যায়ের ভিন্ন ভিন্ন টপিক, উদাহরণ ও দৃষ্টিকোণ থেকে সম্পূর্ণ নতুন ও মৌলিক প্রশ্ন তৈরি করো যাতে কোনো প্রশ্নের পুনরাবৃত্তি না হয়।`
          : '';

      const retryNotice =
        attemptIdx > 0
          ? isMath
            ? `\n- জরুরি সংশোধন: আগের ধাপে অনুরোধকৃত সংখ্যক প্রশ্ন বা গণিত সৃজনশীলের ৩টি উপ-প্রশ্ন (ক, খ, গ) অসম্পূর্ণ ছিল। এবার অবশ্যই অনুরোধকৃত ঠিক সংখ্যক পূর্ণাঙ্গ সৃজনশীল প্রশ্ন ও প্রতিটিতে ঠিক ৩টি উপ-প্রশ্ন (ক: ২ নম্বর, খ: ৪ নম্বর, গ: ৪ নম্বর) দেবে — ঘ দেবে না।`
            : `\n- জরুরি সংশোধন: আগের ধাপে কিছু প্রশ্ন বা সৃজনশীলের ৪র্থ উপ-প্রশ্ন (ঘ) বাদ পড়েছিল। এবার অবশ্যই অনুরোধকৃত ঠিক সংখ্যক প্রশ্ন ও প্রতিটি সৃজনশীলে সম্পূর্ণ ৪টি উপ-প্রশ্ন (ক, খ, গ, ঘ) দেবে।`
          : '';

      const specialItemsPromptLine =
        usesSpecialItems && reqEng > 0
          ? isBangla2nd
            ? `* নির্মিতি ও ব্যাকরণ প্রয়োগমূলক আইটেম (englishItems): ঠিক ${reqEng}টি (ফোকাস: ${englishFocus}, টপিক: ${englishTopics.length > 0 ? englishTopics.join(', ') : 'অনুচ্ছেদ, সারাংশ/সারমর্ম, ভাবসম্প্রসারণ, পত্র, প্রতিবেদন, রচনা'})`
            : isEnglish1st
              ? `* ইংরেজি ১ম পত্র Reading ও Writing আইটেম (englishItems): ঠিক ${reqEng}টি (ফোকাস: ${englishFocus}, টপিক: ${englishTopics.length > 0 ? englishTopics.join(', ') : 'Seen/Unseen Passage, Gap Filling, Matching, Summarizing, Paragraph, Story, Email/Letter, Dialogue'})`
              : `* ইংরেজি ২য় পত্র Grammar ও Composition আইটেম (englishItems): ঠিক ${reqEng}টি (ফোকাস: ${englishFocus}, টপিক: ${englishTopics.length > 0 ? englishTopics.join(', ') : 'Gap Filling, Right Form of Verbs, Narration, Changing Sentences, Tag Questions, CV/Letter/Paragraph'})`
          : '* englishItems: খালি অ্যারে [] রাখো।';

      const boardModeHint = boardStyleMode
        ? '\n- এসএসসি বোর্ড ও টেস্ট পেপার স্টাইল: প্রশ্নগুলো বিগত এসএসসি বোর্ড পরীক্ষা (ঢাকা, রাজশাহী, চট্টগ্রাম, কুমিল্লা, সিলেট, যশোর, দিনাজপুর ও ময়মনসিংহ বোর্ড) এবং শীর্ষস্থানীয় ক্যাডেট ও স্কুলের টেস্ট পেপারের মানদণ্ডে উচ্চ-গুরুত্বপূর্ণ ও বিশ্লেষণধর্মী উদ্দীপকসহ তৈরি করো।'
        : '';

      const userPrompt = `নিচের বিবরণ অনুযায়ী প্রশ্নপত্র ও হ্যান্ড-নোট তৈরি করো:

- শ্রেণি: ${classLevel}
- বিষয় / পত্র: ${subject}
- অধ্যায় / টপিক: ${chapter}
- প্রশ্ন সেট: ${setCode}
- পরীক্ষার নাম: ${examTitle}
- ঠিক যতগুলো প্রশ্ন তৈরি করতে হবে:
  * সৃজনশীল প্রশ্ন (cqQuestions): ঠিক ${reqCq}টি${!allowsCq ? ' (এই বিষয়ে সৃজনশীল হয় না, তাই অবশ্যই খালি [] রাখবে)' : reqCq > 0 ? (isMath ? ' (গণিতে প্রতিটি সৃজনশীলে ঠিক ৩টি উপ-প্রশ্ন ক: ২ নম্বর, খ: ৪ নম্বর, গ: ৪ নম্বর থাকবে — ঘ দেবে না; এবং ঠিক এতগুলো পূর্ণাঙ্গ সৃজনশীল প্রশ্নই দেবে)' : ' (প্রতিটি সৃজনশীলে অবশ্যই ৪টি উপ-প্রশ্ন ক, খ, গ, ঘ থাকতে হবে — ৩টি নয়)') : ''}
  * সংক্ষিপ্ত প্রশ্ন (shortQuestions): ঠিক ${reqShort}টি
  * বহুনির্বাচনী প্রশ্ন (mcqQuestions): ঠিক ${reqMcq}টি
  ${specialItemsPromptLine}
- কাঠিন্য বণ্টন: সহজ ${chunkSplit.easy}টি, মধ্যমান ${chunkSplit.medium}টি, কঠিন ${chunkSplit.hard}টি।
${
  chunkMinDiagrams > 0
    ? `- ডায়াগ্রাম: অন্তত ${chunkMinDiagrams}টি প্রশ্নে svgDiagram দাও (${diagramTypeLabels.join(', ')})।`
    : '- ডায়াগ্রাম: svgDiagram খালি "" রাখো।'
}${boardModeHint}${batchHint}${retryNotice}${customInstructions ? `\n- অতিরিক্ত নির্দেশনা: ${customInstructions}` : ''}

সব JSON ফিল্ড যথাযথভাবে পূরণ করো।`;

      const response = await generateWithFallback(
        ai,
        userPrompt,
        systemInstruction,
        questionPaperResponseSchema,
        attemptIdx < 2
      );
      const rawText = response.text;
      if (!rawText) {
        if (attemptIdx === 0) {
          throw new ServiceError(500, 'AI থেকে কোনো উত্তর পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
        }
        continue;
      }

      const parsed = parseJsonSafe(rawText);
      if (!chunkCurriculumNote && parsed?.curriculumNote) {
        chunkCurriculumNote = String(parsed.curriculumNote);
      }

      const requiredSubCount = isMath ? 3 : 4;
      if (reqCq > 0 && Array.isArray(parsed?.cqQuestions)) {
        for (const q of parsed.cqQuestions) {
          if (collectedCqs.length >= chunk.cqCount) break;
          if (isValidCq(q, requiredSubCount)) {
            collectedCqs.push(q);
          } else if (
            q &&
            typeof q.stem === 'string' &&
            q.stem.trim() &&
            Array.isArray(q.subQuestions) &&
            q.subQuestions.length > 0
          ) {
            fallbackCqs.push(q);
          }
        }
      }
      if (reqShort > 0 && Array.isArray(parsed?.shortQuestions)) {
        for (const q of parsed.shortQuestions) {
          if (collectedShorts.length >= chunk.shortCount) break;
          if (isValidShort(q)) collectedShorts.push(q);
        }
      }
      if (reqMcq > 0 && Array.isArray(parsed?.mcqQuestions)) {
        for (const q of parsed.mcqQuestions) {
          if (collectedMcqs.length >= chunk.mcqCount) break;
          if (isValidMcq(q)) collectedMcqs.push(q);
        }
      }
      if (reqEng > 0 && Array.isArray(parsed?.englishItems)) {
        for (const item of parsed.englishItems) {
          if (collectedEngs.length >= chunk.englishItemCount) break;
          if (isValidEng(item)) collectedEngs.push(item);
        }
      }
    }

    if (collectedCqs.length < chunk.cqCount && fallbackCqs.length > 0) {
      for (const fq of fallbackCqs) {
        if (collectedCqs.length >= chunk.cqCount) break;
        collectedCqs.push(fq);
      }
    }

    return {
      parsed: {
        curriculumNote: chunkCurriculumNote,
        cqQuestions: collectedCqs,
        shortQuestions: collectedShorts,
        mcqQuestions: collectedMcqs,
        englishItems: collectedEngs,
      },
      chunk,
    };
  });

  const nowTs = Date.now();
  const diffSplit = calculateDifficultySplit(totalQuestions);
  let runningIndex = 0;

  const cqQuestions: any[] = [];
  const shortQuestions: any[] = [];
  const mcqQuestions: any[] = [];
  const englishItems: any[] = [];
  let curriculumNote = '';

  for (const { parsed, chunk } of chunkOutputs) {
    if (!curriculumNote && parsed?.curriculumNote) {
      curriculumNote = String(parsed.curriculumNote);
    }

    const cqs = (Array.isArray(parsed?.cqQuestions) ? parsed.cqQuestions : []).slice(0, chunk.cqCount);
    for (const q of cqs) {
      const idx = cqQuestions.length;
      const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, diffSplit);
      const svgDiagram =
        enableDiagrams && allowedDiagramTypes.has('cq') ? sanitizeSvg(q.svgDiagram) : undefined;
      cqQuestions.push({
        id: `cq-${idx + 1}-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
        number: idx + 1,
        difficulty,
        topicTag: String(q.topicTag || chapter),
        stem: cleanHandNoteText(q.stem),
        diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${chapter}`) : undefined,
        svgDiagram,
        subQuestions: (Array.isArray(q.subQuestions) ? q.subQuestions : [])
          .slice(0, isMath ? 3 : 4)
          .map((sq: any, sIdx: number) => {
            const labels = isMath ? (['ক', 'খ', 'গ'] as const) : (['ক', 'খ', 'গ', 'ঘ'] as const);
            const levels = isMath
              ? (['জ্ঞানমূলক', 'প্রয়োগমূলক', 'উচ্চতর দক্ষতা'] as const)
              : (['জ্ঞানমূলক', 'অনুধাবনমূলক', 'প্রয়োগমূলক', 'উচ্চতর দক্ষতা'] as const);
            const defaultMarks = isMath ? [2, 4, 4] : [1, 2, 3, 4];
            return {
              label: labels[sIdx] || sq.label || 'ক',
              cognitiveLevel: levels[sIdx] || sq.cognitiveLevel || 'জ্ঞানমূলক',
              marks: isMath ? defaultMarks[sIdx] : Number(sq.marks || defaultMarks[sIdx] || 1),
              question: cleanHandNoteText(sq.question),
              handNote: formatHandNoteObject(sq.handNote),
            };
          }),
      });
    }

    const shorts = (Array.isArray(parsed?.shortQuestions) ? parsed.shortQuestions : []).slice(
      0,
      chunk.shortCount
    );
    for (const q of shorts) {
      const idx = shortQuestions.length;
      const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, diffSplit);
      const svgDiagram =
        enableDiagrams && allowedDiagramTypes.has('short') ? sanitizeSvg(q.svgDiagram) : undefined;
      shortQuestions.push({
        id: `short-${idx + 1}-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
        number: idx + 1,
        difficulty,
        topicTag: String(q.topicTag || chapter),
        marks: Number(q.marks || 2),
        question: cleanHandNoteText(q.question),
        diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${chapter}`) : undefined,
        svgDiagram,
        handNote: formatHandNoteObject(q.handNote),
      });
    }

    const mcqs = (Array.isArray(parsed?.mcqQuestions) ? parsed.mcqQuestions : []).slice(
      0,
      chunk.mcqCount
    );
    for (const q of mcqs) {
      const idx = mcqQuestions.length;
      const difficulty = normalizeDifficulty(q.difficulty, runningIndex++, diffSplit);
      const svgDiagram =
        enableDiagrams && allowedDiagramTypes.has('mcq') ? sanitizeSvg(q.svgDiagram) : undefined;
      mcqQuestions.push({
        id: `mcq-${idx + 1}-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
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
      });
    }

    if (usesSpecialItems) {
      const defaultCategory = isBangla2nd ? 'নির্মিতি' : isEnglish1st ? 'Reading' : 'Grammar';
      const defaultSubType = isBangla2nd
        ? 'নির্মিতি ও প্রয়োগ'
        : isEnglish1st
          ? 'Reading / Writing'
          : 'Grammar Practice';
      const engs = (Array.isArray(parsed?.englishItems) ? parsed.englishItems : []).slice(
        0,
        chunk.englishItemCount
      );
      for (const item of engs) {
        const idx = englishItems.length;
        const difficulty = normalizeDifficulty(item.difficulty, runningIndex++, diffSplit);
        englishItems.push({
          id: `eng-${idx + 1}-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
          number: idx + 1,
          category: String(item.category || defaultCategory).trim() || defaultCategory,
          subType: String(item.subType || defaultSubType),
          difficulty,
          marks: Number(item.marks || (isBangla2nd ? 5 : 1)),
          instruction: cleanHandNoteText(item.instruction),
          promptText: cleanHandNoteText(item.promptText),
          options: Array.isArray(item.options) ? item.options.map(cleanHandNoteText) : undefined,
          correctAnswer: cleanHandNoteText(item.correctAnswer),
          handNote: formatHandNoteObject(item.handNote),
        });
      }
    }
  }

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

  return {
    id: `paper-${nowTs}`,
    createdAt: new Date().toISOString(),
    institutionName,
    examTitle,
    classLevel,
    subject,
    chapter,
    setCode,
    duration,
    totalMarks,
    curriculumNote:
      curriculumNote || 'জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) অনুযায়ী প্রণীত।',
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
    boardStyleMode,
  };
}

export async function solveUploadedFiles(rawBody: unknown) {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, any>;
  const rawFiles = Array.isArray(body.files) ? body.files : [];
  if (rawFiles.length === 0) {
    throw new ServiceError(400, 'অনুগ্রহ করে অন্তত একটি PDF, JPG বা PNG ফাইল আপলোড করুন।');
  }
  if (rawFiles.length > 5) {
    throw new ServiceError(400, 'একবারে সর্বোচ্চ ৫টি ফাইল আপলোড করা যাবে।');
  }

  const allowedMimeTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  const fileParts: Array<Record<string, unknown>> = [];
  const fileNames: string[] = [];

  for (const f of rawFiles) {
    let mime = String(f?.mimeType || '').toLowerCase().trim();
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (!allowedMimeTypes.has(mime)) {
      throw new ServiceError(
        400,
        `অসমর্থিত ফাইল ফরম্যাট (${mime || 'অজানা'})। শুধুমাত্র PDF, JPG বা PNG ফাইল আপলোড করুন।`
      );
    }
    const base64 = String(f?.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!base64) {
      throw new ServiceError(400, 'আপলোড করা ফাইলটি খালি বা ত্রুটিপূর্ণ।');
    }
    fileNames.push(String(f?.name || 'uploaded-file'));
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
   - explanation: সংক্ষিপ্ত, সহজ ও স্পষ্ট ধাপে ধাপে সমাধান। **অবশ্যই লাইনের নিচে লাইন নিয়ম মানবে**: গণিত/বিজ্ঞানের সমাধানে প্রতিটি সমীকরণ, "দেওয়া আছে,", "আমরা জানি,", "বা,", "সুতরাং,", "বামপক্ষ =", "ডানপক্ষ =" আলাদা নতুন লাইনে লিখবে; দৃশ্যমান "\\n" অক্ষর রাখবে না।
   - bulletPoints: মনে রাখার ২টি মূল পয়েন্ট
   - memoryTip: ১ ছোট লাইনে সহজ টিপস (ঐচ্ছিক)
৫. গাণিতিক ও বৈজ্ঞানিক সমীকরণ পরিষ্কার LaTeX ফরম্যাটে ($...$) লিখবে (JSON-এ ব্যাকস্ল্যাশ ডাবল করবে যেমন \\\\frac, \\\\left, \\\\right এবং multi-digit subscript বন্ধনীতে যেমন \\\\log_{10} লিখবে; cosec লিখতে \\\\csc বা cosec ব্যবহার করবে, \\\\operatorname{...} ব্যবহার করবে না)।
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
    fileSolveResponseSchema,
    true
  );

  const rawText = response.text;
  if (!rawText) {
    throw new ServiceError(500, 'আপলোড করা ফাইল থেকে উত্তর পাওয়া যায়নি।');
  }

  const parsed = parseJsonSafe(rawText);
  const finalClass = hintClass || String(parsed.detectedClass || 'সাধারণ শ্রেণি');
  const finalSubject = hintSubject || String(parsed.detectedSubject || 'সাধারণ বিষয়');
  const finalChapter = hintChapter || String(parsed.detectedChapter || fileNames[0]);
  const { isScience, isMath, isEnglish } = detectCategory(finalSubject);

  const fallbackSplit = { easy: 1, medium: 2, hard: 2 };
  let runningIndex = 0;

  const cqQuestions = (Array.isArray(parsed.cqQuestions) ? parsed.cqQuestions : []).map(
    (q: any, idx: number) => {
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
        subQuestions: (Array.isArray(q.subQuestions) ? q.subQuestions : []).map(
          (sq: any, sIdx: number) => {
            const labels = isMath ? (['ক', 'খ', 'গ'] as const) : (['ক', 'খ', 'গ', 'ঘ'] as const);
            const levels = isMath
              ? (['জ্ঞানমূলক', 'প্রয়োগমূলক', 'উচ্চতর দক্ষতা'] as const)
              : (['জ্ঞানমূলক', 'অনুধাবনমূলক', 'প্রয়োগমূলক', 'উচ্চতর দক্ষতা'] as const);
            const defaultMarks = isMath ? [2, 4, 4] : [1, 2, 3, 4];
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
    }
  );

  const shortQuestions = (Array.isArray(parsed.shortQuestions) ? parsed.shortQuestions : []).map(
    (q: any, idx: number) => {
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
    }
  );

  const mcqQuestions = (Array.isArray(parsed.mcqQuestions) ? parsed.mcqQuestions : []).map(
    (q: any, idx: number) => {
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
        correctLabel: (['ক', 'খ', 'গ', 'ঘ'].includes(q.correctLabel) ? q.correctLabel : 'ক') as
          | 'ক'
          | 'খ'
          | 'গ'
          | 'ঘ',
        handNote: formatHandNoteObject(q.handNote),
      };
    }
  );

  const englishItems = (Array.isArray(parsed.englishItems) ? parsed.englishItems : []).map(
    (item: any, idx: number) => {
      const difficulty = normalizeDifficulty(item.difficulty, runningIndex++, fallbackSplit);
      return {
        id: `file-eng-${idx + 1}-${Date.now()}`,
        number: idx + 1,
        category: String(item.category || 'Grammar').trim() || 'Grammar',
        subType: String(item.subType || 'Grammar Practice'),
        difficulty,
        marks: Number(item.marks || 1),
        instruction: cleanHandNoteText(item.instruction),
        promptText: cleanHandNoteText(item.promptText),
        options: Array.isArray(item.options) ? item.options.map(cleanHandNoteText) : undefined,
        correctAnswer: cleanHandNoteText(item.correctAnswer),
        handNote: formatHandNoteObject(item.handNote),
      };
    }
  );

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

  return {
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
      parsed.curriculumNote ||
        `আপলোডকৃত ফাইল (${fileNames.join(', ')}) থেকে এআই দ্বারা নির্ভুল হ্যান্ড নোট সমাধান প্রস্তুত করা হয়েছে।`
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
}

const scriptGradingSchema = {
  type: Type.OBJECT,
  properties: {
    studentDetectedName: { type: Type.STRING },
    detectedRoll: {
      type: Type.STRING,
      description: 'কভার পেজ বা খাতার প্রথম পাতা থেকে শিক্ষার্থীর রোল নম্বর (না থাকলে খালি স্ট্রিং "")',
    },
    detectedClass: {
      type: Type.STRING,
      description: 'কভার পেজ থেকে শিক্ষার্থীর শ্রেণি যেমন ৬ষ্ঠ/৭ম/৮ম/৯ম/১০ম (না থাকলে খালি স্ট্রিং "")',
    },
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
    mcqAnswersDetected: {
      type: Type.ARRAY,
      description:
        'খাতায় কোনো বহুনির্বাচনী (MCQ / OMR / বৃত্ত ভরাট / টিক চিহ্ন) উত্তর থাকলে প্রতিটির প্রশ্ন নম্বর, শিক্ষার্থীর দেওয়া উত্তর (ক/খ/গ/ঘ/BLANK/MULTIPLE) এবং সঠিক উত্তর (ক/খ/গ/ঘ)। MCQ না থাকলে [] দেবে।',
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.INTEGER },
          markedLabel: { type: Type.STRING },
          expectedCorrectLabel: { type: Type.STRING },
        },
        required: ['number', 'markedLabel'],
      },
    },
  },
  required: [
    'studentDetectedName',
    'detectedRoll',
    'detectedClass',
    'subject',
    'totalAwarded',
    'totalPossible',
    'gradeSummary',
    'overallFeedback',
    'items',
    'mcqAnswersDetected',
  ],
};

const omrCheckSchema = {
  type: Type.OBJECT,
  properties: {
    detectedAnswers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.INTEGER },
          markedLabel: {
            type: Type.STRING,
            description: 'ক, খ, গ, ঘ, BLANK, অথবা MULTIPLE',
          },
        },
        required: ['number', 'markedLabel'],
      },
    },
    summaryNote: { type: Type.STRING },
  },
  required: ['detectedAnswers', 'summaryNote'],
};

const questionExtractSchema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'প্রশ্নপত্রের সংক্ষিপ্ত শিরোনাম (যেমন: অর্ধবার্ষিক পরীক্ষা - অধ্যায় ৩)',
    },
    totalMarks: {
      type: Type.INTEGER,
      description: 'প্রশ্নপত্রে উল্লিখিত পূর্ণমান বা প্রশ্নের মোট নম্বর',
    },
    questionText: {
      type: Type.STRING,
      description: 'সব প্রশ্ন, উপ-প্রশ্ন (ক, খ, গ, ঘ), নম্বর বণ্টন ও প্রযোজ্য ক্ষেত্রে MCQ বিকল্পের পূর্ণাঙ্গ টেক্সট',
    },
    mcqAnswerKey: {
      type: Type.ARRAY,
      description:
        'প্রশ্নপত্রে বহুনির্বাচনী (MCQ) প্রশ্ন থাকলে প্রতিটির ক্রমিক নম্বর, সংক্ষিপ্ত প্রশ্ন ও নির্ভুল সঠিক উত্তর (ক/খ/গ/ঘ)। MCQ না থাকলে খালি [] দেবে।',
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.INTEGER },
          question: { type: Type.STRING },
          correctLabel: { type: Type.STRING, description: 'অবশ্যই ক, খ, গ অথবা ঘ' },
        },
        required: ['number', 'correctLabel'],
      },
    },
  },
  required: ['title', 'totalMarks', 'questionText', 'mcqAnswerKey'],
};

export async function regenerateSingleQuestion(rawBody: unknown) {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, any>;
  const kind = String(body.kind || 'mcq') as 'cq' | 'short' | 'mcq' | 'english';
  const classLevel = String(body.classLevel || '৯ম-১০ম শ্রেণি (এসএসসি)').trim();
  const subject = String(body.subject || 'বিজ্ঞান').trim();
  const chapter = String(body.chapter || '').trim();
  const difficulty = String(body.difficulty || 'মধ্যমান').trim();
  const enableDiagrams = Boolean(body.enableDiagrams);
  const enableEquations = Boolean(body.enableEquations ?? true);
  const boardStyleMode = Boolean(body.boardStyleMode);
  const previousPrompt = String(body.previousPrompt || '').trim();
  const customInstructions = String(body.customInstructions || '').trim();

  if (!chapter) {
    throw new ServiceError(400, 'অধ্যায়ের তথ্য পাওয়া যায়নি।');
  }

  const { isMath, isEnglish, paperPattern } = detectCategory(subject);
  const ai = getAiClient();

  const cqRule = isMath
    ? 'গণিত সৃজনশীল: অবশ্যই ঠিক ৩টি উপ-প্রশ্ন (ক: ২ নম্বর, খ: ৪ নম্বর, গ: ৪ নম্বর) রাখবে — ঘ দেবে না।'
    : 'সৃজনশীল প্রশ্ন: অবশ্যই ঠিক ৪টি উপ-প্রশ্ন (ক: ১, খ: ২, গ: ৩, ঘ: ৪) রাখবে।';

  const systemInstruction = `তুমি বাংলাদেশের NCTB পাঠ্যক্রম বিশেষজ্ঞ। শুধুমাত্র ১টি নতুন, মৌলিক ও মানসম্মত প্রশ্ন ও তার সহজ সরল হ্যান্ড-নোট সমাধান তৈরি করো।
- গণিত ও বিজ্ঞানের সমাধানে প্রতিটি ধাপ আলাদা নতুন লাইনে লিখবে এবং LaTeX ব্যাকস্ল্যাশ JSON-এ ডাবল (\\\\frac, \\\\rho) করবে।
- ${enableDiagrams ? 'প্রয়োজন হলে পরিষ্কার <svg viewBox="0 0 420 230" xmlns="http://www.w3.org/2000/svg">...</svg> দেবে।' : 'svgDiagram খালি "" রাখো।'}
- ${enableEquations ? 'সমীকরণ $...$ LaTeX ফরম্যাটে লিখবে।' : ''}
- ${isEnglish ? 'প্রশ্ন ইংরেজিতে এবং হ্যান্ড নোট বাংলা+ইংরেজিতে লিখবে।' : 'সম্পূর্ণ শুদ্ধ বাংলায় লিখবে।'}`;

  const reqCq = kind === 'cq' ? 1 : 0;
  const reqShort = kind === 'short' ? 1 : 0;
  const reqMcq = kind === 'mcq' ? 1 : 0;
  const reqEng = kind === 'english' ? 1 : 0;

  const userPrompt = `নিচের বিবরণ অনুযায়ী ঠিক ১টি সম্পূর্ণ নতুন প্রশ্ন তৈরি করো:
- শ্রেণি: ${classLevel}
- বিষয়: ${subject} (${paperPattern})
- অধ্যায়: ${chapter}
- প্রশ্নের ধরন: ${kind === 'cq' ? cqRule : kind === 'short' ? '১টি সংক্ষিপ্ত উত্তর প্রশ্ন' : kind === 'mcq' ? '১টি বহুনির্বাচনী (MCQ) প্রশ্ন' : '১টি সিলেবাসভিত্তিক বিশেষ আইটেম (Grammar/Writing/Reading/নির্মিতি)'}
- কাঠিন্য স্তর: ${difficulty}
- ঠিক যতগুলো দেবে: cqQuestions=${reqCq}, shortQuestions=${reqShort}, mcqQuestions=${reqMcq}, englishItems=${reqEng}
${boardStyleMode ? '- এসএসসি বোর্ড ও টেস্ট পেপার মানের মৌলিক প্রশ্ন তৈরি করো।' : ''}
${previousPrompt ? `- আগের প্রশ্নটি পরিবর্তন করে সম্পূর্ণ নতুন উদ্দীপক ও প্রশ্ন বানাও (আগেরটি ছিল: ${previousPrompt.slice(0, 220)})` : ''}
${customInstructions ? `- নির্দেশনা: ${customInstructions}` : ''}`;

  const response = await generateWithFallback(
    ai,
    userPrompt,
    systemInstruction,
    questionPaperResponseSchema,
    true
  );

  const rawText = response.text;
  if (!rawText) {
    throw new ServiceError(500, 'নতুন প্রশ্ন তৈরি করা যায়নি। আবার চেষ্টা করুন।');
  }

  const parsed = parseJsonSafe(rawText);
  const ts = Date.now();
  const split = { easy: 1, medium: 1, hard: 1 };

  if (kind === 'cq') {
    const q = Array.isArray(parsed?.cqQuestions) ? parsed.cqQuestions[0] : null;
    if (!q || !q.stem) throw new ServiceError(500, 'সৃজনশীল প্রশ্ন পুনরায় তৈরি করতে ব্যর্থ হয়েছে।');
    const svgDiagram = enableDiagrams ? sanitizeSvg(q.svgDiagram) : undefined;
    return {
      kind: 'cq',
      item: {
        id: `cq-regen-${ts}-${Math.random().toString(36).slice(2, 6)}`,
        number: 1,
        difficulty: normalizeDifficulty(q.difficulty || difficulty, 0, split),
        topicTag: String(q.topicTag || chapter),
        stem: cleanHandNoteText(q.stem),
        diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${chapter}`) : undefined,
        svgDiagram,
        subQuestions: (Array.isArray(q.subQuestions) ? q.subQuestions : [])
          .slice(0, isMath ? 3 : 4)
          .map((sq: any, sIdx: number) => {
            const labels = isMath ? (['ক', 'খ', 'গ'] as const) : (['ক', 'খ', 'গ', 'ঘ'] as const);
            const levels = isMath
              ? (['জ্ঞানমূলক', 'প্রয়োগমূলক', 'উচ্চতর দক্ষতা'] as const)
              : (['জ্ঞানমূলক', 'অনুধাবনমূলক', 'প্রয়োগমূলক', 'উচ্চতর দক্ষতা'] as const);
            const defaultMarks = isMath ? [2, 4, 4] : [1, 2, 3, 4];
            return {
              label: labels[sIdx] || sq.label || 'ক',
              cognitiveLevel: levels[sIdx] || sq.cognitiveLevel || 'জ্ঞানমূলক',
              marks: isMath ? defaultMarks[sIdx] : Number(sq.marks || defaultMarks[sIdx] || 1),
              question: cleanHandNoteText(sq.question),
              handNote: formatHandNoteObject(sq.handNote),
            };
          }),
      },
    };
  }

  if (kind === 'short') {
    const q = Array.isArray(parsed?.shortQuestions) ? parsed.shortQuestions[0] : null;
    if (!q || !q.question) throw new ServiceError(500, 'সংক্ষিপ্ত প্রশ্ন তৈরি করতে ব্যর্থ হয়েছে।');
    const svgDiagram = enableDiagrams ? sanitizeSvg(q.svgDiagram) : undefined;
    return {
      kind: 'short',
      item: {
        id: `short-regen-${ts}-${Math.random().toString(36).slice(2, 6)}`,
        number: 1,
        difficulty: normalizeDifficulty(q.difficulty || difficulty, 0, split),
        topicTag: String(q.topicTag || chapter),
        marks: Number(q.marks || 2),
        question: cleanHandNoteText(q.question),
        diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${chapter}`) : undefined,
        svgDiagram,
        handNote: formatHandNoteObject(q.handNote),
      },
    };
  }

  if (kind === 'mcq') {
    const q = Array.isArray(parsed?.mcqQuestions) ? parsed.mcqQuestions[0] : null;
    if (!q || !q.question) throw new ServiceError(500, 'MCQ তৈরি করতে ব্যর্থ হয়েছে।');
    const svgDiagram = enableDiagrams ? sanitizeSvg(q.svgDiagram) : undefined;
    return {
      kind: 'mcq',
      item: {
        id: `mcq-regen-${ts}-${Math.random().toString(36).slice(2, 6)}`,
        number: 1,
        difficulty: normalizeDifficulty(q.difficulty || difficulty, 0, split),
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
      },
    };
  }

  const item = Array.isArray(parsed?.englishItems) ? parsed.englishItems[0] : null;
  if (!item || !item.promptText) throw new ServiceError(500, 'আইটেম তৈরি করতে ব্যর্থ হয়েছে।');
  return {
    kind: 'english',
    item: {
      id: `eng-regen-${ts}-${Math.random().toString(36).slice(2, 6)}`,
      number: 1,
      category: String(item.category || 'Practice'),
      subType: String(item.subType || 'Board Style'),
      difficulty: normalizeDifficulty(item.difficulty || difficulty, 0, split),
      marks: Number(item.marks || 5),
      instruction: cleanHandNoteText(item.instruction),
      promptText: cleanHandNoteText(item.promptText),
      options: Array.isArray(item.options) ? item.options.map(cleanHandNoteText) : undefined,
      correctAnswer: cleanHandNoteText(item.correctAnswer),
      handNote: formatHandNoteObject(item.handNote),
    },
  };
}

function normalizeOptionLabel(raw: unknown): 'ক' | 'খ' | 'গ' | 'ঘ' | 'BLANK' | 'MULTIPLE' {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'A' || s === 'ক' || s === '(A)' || s === '(ক)' || s === '1') return 'ক';
  if (s === 'B' || s === 'খ' || s === '(B)' || s === '(খ)' || s === '2') return 'খ';
  if (s === 'C' || s === 'গ' || s === '(C)' || s === '(গ)' || s === '3') return 'গ';
  if (s === 'D' || s === 'ঘ' || s === '(D)' || s === '(ঘ)' || s === '4') return 'ঘ';
  if (s === 'MULTIPLE' || s === 'একাধিক') return 'MULTIPLE';
  return 'BLANK';
}

export async function gradeStudentScript(rawBody: unknown) {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, any>;
  const rawFiles = Array.isArray(body.files) ? body.files : [];
  if (rawFiles.length === 0) {
    throw new ServiceError(400, 'অনুগ্রহ করে শিক্ষার্থীর উত্তরপত্রের ছবি বা PDF আপলোড করুন।');
  }
  if (rawFiles.length > 30) {
    throw new ServiceError(400, 'একবারে সর্বোচ্চ ৩০টি পাতা আপলোড বা স্ক্যান করা যাবে।');
  }

  const allowedMimeTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  const fileParts: Array<Record<string, unknown>> = [];

  for (const f of rawFiles) {
    let mime = String(f?.mimeType || '').toLowerCase().trim();
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (!allowedMimeTypes.has(mime)) {
      throw new ServiceError(400, 'শুধুমাত্র PDF, JPG বা PNG ফাইল আপলোড করুন।');
    }
    const base64 = String(f?.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!base64) throw new ServiceError(400, 'ফাইলটি খালি বা ত্রুটিপূর্ণ।');
    fileParts.push({ inlineData: { mimeType: mime, data: base64 } });
  }

  const subject = String(body.subject || '').trim();
  const classLevel = String(body.classLevel || '').trim();
  const questionContext = String(body.questionContext || '').trim();
  const selectedQuestionTitle = String(body.selectedQuestionTitle || '').trim();
  const totalMarksHint = Number(body.totalMarks || 0);
  const providedAnswerKey: Array<{ number: number; correctLabel: string; question?: string }> =
    Array.isArray(body.mcqAnswerKey)
      ? body.mcqAnswerKey
          .map((k: any, idx: number) => ({
            number: Math.max(1, Math.round(Number(k?.number || idx + 1))),
            correctLabel: normalizeOptionLabel(k?.correctLabel),
            question: k?.question ? String(k.question) : undefined,
          }))
          .filter((k: any) => ['ক', 'খ', 'গ', 'ঘ'].includes(k.correctLabel))
      : [];

  const ai = getAiClient(rawFiles.length > 8 ? 58000 : 30000);
  const systemInstruction = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) ও এসএসসি বোর্ড পরীক্ষার একজন অভিজ্ঞ পরীক্ষক (Head Examiner)।

তোমার দায়িত্ব:
১. আপলোড/স্ক্যান করা শিক্ষার্থীর খাতার সব পাতা (কভার পেজ, লিখিত উত্তর ও বহুনির্বাচনী/OMR পাতা সহ) ক্রমানুসারে মনোযোগ দিয়ে পড়া।
২. কভার পেজ বা প্রথম পাতায় লেখা শিক্ষার্থীর নাম (studentDetectedName), রোল নম্বর (detectedRoll — যেমন ১০১, 12 ইত্যাদি; শুধু রোল সংখ্যা/текস্ট দেবে), শ্রেণি (detectedClass — যেমন ৬ষ্ঠ, ৭ম, ৮ম, ৯ম, ১০ম; না থাকলে "") এবং বিষয় (subject) স্বয়ংক্রিয়ভাবে শনাক্ত করা।
৩. ${questionContext ? 'নিচে নির্বাচিত প্রশ্নপত্র দেওয়া আছে। অবশ্যই সেই প্রশ্নপত্রের প্রতিটি প্রশ্ন নম্বর, উপ-প্রশ্ন (ক, খ, গ, ঘ) ও বরাদ্দকৃত নম্বরের (maxMarks) সাথে শিক্ষার্থীর লিখিত উত্তর মিলিয়ে মূল্যায়ন করবে।' : 'প্রতিটি লিখিত প্রশ্নের উত্তর আলাদা আলাদা করে (questionLabel যেমন "১(ক)", "১(খ)" বা "প্রশ্ন ২") বোর্ডের রুব্রিক অনুযায়ী ন্যায্য নম্বর (awardedMarks / maxMarks) দেবে।'} লিখিত/সৃজনশীল/সংক্ষিপ্ত প্রশ্নগুলো items অ্যারেতে রাখবে।
৪. যদি খাতায় বহুনির্বাচনী (MCQ / OMR বৃত্ত ভরাট বা টিক দেওয়া উত্তর) থাকে, তবে প্রতিটি প্রশ্নের নম্বর ও শিক্ষার্থীর দেওয়া উত্তর (ক/খ/গ/ঘ/BLANK/MULTIPLE) এবং জানা থাকলে সঠিক উত্তর (expectedCorrectLabel) mcqAnswersDetected অ্যারেতে দেবে। (items-এ আলাদা করে MCQ নম্বর যোগ করবে না।)
৫. প্রতিটি লিখিত প্রশ্নে ভুল থাকলে mistakes তালিকায় উল্লেখ করবে এবং correctedAnswer-এ সংক্ষিপ্ত ও নির্ভুল হ্যান্ড-নোট সমাধান দেবে।`;

  const keySummary =
    providedAnswerKey.length > 0
      ? `\nসংরক্ষিত MCQ উত্তরমালা: ${providedAnswerKey.map((k) => `${k.number}:${k.correctLabel}`).join(', ')}`
      : '';

  const userPrompt = `শিক্ষার্থীর এই উত্তরপত্রটি (মোট ${rawFiles.length}টি পাতা) কভার পেজ, লিখিত অংশ ও MCQ সহ একসাথে মূল্যায়ন করো:
${classLevel ? `- নির্বাচিত শ্রেণি (প্রাথমিক): ${classLevel}` : '- শ্রেণি: কভার পেজ থেকে শনাক্ত করো'}
${subject ? `- নির্বাচিত বিষয় (প্রাথমিক): ${subject}` : '- বিষয়: কভার পেজ বা খাতা পড়ে শনাক্ত করো'}
${totalMarksHint > 0 ? `- পূর্ণমান ধারণা: ${totalMarksHint}` : ''}
${selectedQuestionTitle ? `- নির্বাচিত প্রশ্নপত্রের শিরোনাম: ${selectedQuestionTitle}` : ''}
${questionContext ? `\n=== নির্বাচিত প্রশ্নপত্র ও উত্তর নির্দেশনা (এই প্রশ্ন অনুযায়ী খাতা মূল্যায়ন করো) ===\n${questionContext}\n=== প্রশ্নপত্রের শেষ ===` : ''}${keySummary}

কভার পেজ থেকে নাম, রোল নম্বর ও শ্রেণি পেলে অবশ্যই studentDetectedName, detectedRoll ও detectedClass-এ স্পষ্টভাবে লিখবে।`;

  const response = await generateWithFallback(
    ai,
    { parts: [...fileParts, { text: userPrompt }] },
    systemInstruction,
    scriptGradingSchema,
    true
  );

  const rawText = response.text;
  if (!rawText) {
    throw new ServiceError(500, 'খাতা মূল্যায়ন করা সম্ভব হয়নি। পরিষ্কার ছবি দিয়ে আবার চেষ্টা করুন।');
  }

  const parsed = parseJsonSafe(rawText);
  const items = (Array.isArray(parsed.items) ? parsed.items : []).map((it: any) => ({
    questionLabel: String(it.questionLabel || 'প্রশ্ন'),
    maxMarks: Math.max(1, Number(it.maxMarks || 1)),
    awardedMarks: Math.max(0, Number(it.awardedMarks || 0)),
    studentSummary: cleanHandNoteText(it.studentSummary),
    feedback: cleanHandNoteText(it.feedback),
    mistakes: Array.isArray(it.mistakes) ? it.mistakes.map(cleanHandNoteText) : [],
    correctedAnswer: formatHandNoteObject(it.correctedAnswer),
  }));

  // Deterministic + fallback MCQ evaluation if MCQ answers or key exist
  const detectedMcqMap = new Map<number, { marked: string; expected: string }>();
  for (const row of Array.isArray(parsed.mcqAnswersDetected) ? parsed.mcqAnswersDetected : []) {
    const num = Math.round(Number(row?.number || 0));
    if (num >= 1) {
      const marked = normalizeOptionLabel(row?.markedLabel);
      const expected = normalizeOptionLabel(row?.expectedCorrectLabel);
      detectedMcqMap.set(num, {
        marked,
        expected: ['ক', 'খ', 'গ', 'ঘ'].includes(expected) ? expected : '',
      });
    }
  }

  let mcqEvaluation:
    | {
        hasMcq: boolean;
        mcqTotal: number;
        mcqCorrect: number;
        mcqWrong: number;
        mcqBlank: number;
        mcqScore: number;
        mcqItems: Array<{
          number: number;
          markedLabel: string;
          correctLabel: string;
          status: 'correct' | 'wrong' | 'blank' | 'multiple' | 'unverified';
        }>;
      }
    | undefined;

  if (detectedMcqMap.size > 0) {
    const keyMap = new Map<number, string>();
    for (const k of providedAnswerKey) {
      keyMap.set(k.number, k.correctLabel);
    }
    const allNums = Array.from(new Set([...keyMap.keys(), ...detectedMcqMap.keys()])).sort(
      (a, b) => a - b
    );
    let mcqCorrect = 0;
    let mcqWrong = 0;
    let mcqBlank = 0;

    const mcqItems = allNums.slice(0, 100).map((num) => {
      const detInfo = detectedMcqMap.get(num);
      const marked = detInfo?.marked || 'BLANK';
      const correctLabel = keyMap.get(num) || detInfo?.expected || '';
      let status: 'correct' | 'wrong' | 'blank' | 'multiple' | 'unverified' = 'unverified';

      if (marked === 'BLANK') {
        mcqBlank++;
        status = 'blank';
      } else if (marked === 'MULTIPLE') {
        mcqWrong++;
        status = 'multiple';
      } else if (correctLabel) {
        if (marked === correctLabel) {
          mcqCorrect++;
          status = 'correct';
        } else {
          mcqWrong++;
          status = 'wrong';
        }
      }

      return {
        number: num,
        markedLabel: marked === 'BLANK' ? 'খালি' : marked === 'MULTIPLE' ? 'একাধিক' : marked,
        correctLabel: correctLabel || '—',
        status,
      };
    });

    mcqEvaluation = {
      hasMcq: true,
      mcqTotal: mcqItems.length,
      mcqCorrect,
      mcqWrong,
      mcqBlank,
      mcqScore: mcqCorrect,
      mcqItems,
    };
  }

  const writtenAwarded = items.reduce((s: number, i: any) => s + i.awardedMarks, 0);
  const writtenPossible = items.reduce((s: number, i: any) => s + i.maxMarks, 0);
  const hasMcqInItems = items.some((i: any) => /mcq|বহুনির্বাচনী/i.test(i.questionLabel));

  const combinedAwarded =
    writtenAwarded + (mcqEvaluation && !hasMcqInItems ? mcqEvaluation.mcqScore : 0);
  const combinedPossible =
    writtenPossible + (mcqEvaluation && !hasMcqInItems ? mcqEvaluation.mcqTotal : 0);

  return {
    studentDetectedName: String(parsed.studentDetectedName || 'শিক্ষার্থী').trim(),
    detectedRoll: String(parsed.detectedRoll || '').trim(),
    detectedClass: String(parsed.detectedClass || '').trim(),
    subject: String(parsed.subject || subject || 'সাধারণ বিষয়').trim(),
    totalAwarded:
      combinedPossible > 0
        ? combinedAwarded
        : Number(parsed.totalAwarded ?? writtenAwarded),
    totalPossible:
      combinedPossible > 0
        ? combinedPossible
        : Number(parsed.totalPossible ?? (totalMarksHint || 10)),
    gradeSummary: cleanHandNoteText(parsed.gradeSummary || 'মূল্যায়ন সম্পন্ন'),
    overallFeedback: cleanHandNoteText(parsed.overallFeedback),
    items,
    ...(mcqEvaluation ? { mcqEvaluation } : {}),
  };
}

export async function extractQuestionPaper(rawBody: unknown) {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, any>;
  const rawFiles = Array.isArray(body.files) ? body.files : [];
  if (rawFiles.length === 0) {
    throw new ServiceError(400, 'অনুগ্রহ করে প্রশ্নপত্রের ছবি বা PDF আপলোড করুন।');
  }
  if (rawFiles.length > 30) {
    throw new ServiceError(400, 'একবারে সর্বোচ্চ ৩০টি পাতা আপলোড বা স্ক্যান করা যাবে।');
  }

  const allowedMimeTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  const fileParts: Array<Record<string, unknown>> = [];

  for (const f of rawFiles) {
    let mime = String(f?.mimeType || '').toLowerCase().trim();
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (!allowedMimeTypes.has(mime)) {
      throw new ServiceError(400, 'শুধুমাত্র PDF, JPG বা PNG ফাইল আপলোড করুন।');
    }
    const base64 = String(f?.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!base64) throw new ServiceError(400, 'ফাইলটি খালি বা ত্রুটিপূর্ণ।');
    fileParts.push({ inlineData: { mimeType: mime, data: base64 } });
  }

  const classLevel = String(body.classLevel || '').trim();
  const subject = String(body.subject || '').trim();

  const ai = getAiClient(rawFiles.length > 8 ? 58000 : 30000);
  const systemInstruction = `তুমি বাংলাদেশের NCTB ও এসএসসি বোর্ড পরীক্ষার প্রশ্নপত্র পাঠক, সংকলক ও উত্তর সমাধানকারী বিশেষজ্ঞ।
আপলোডকৃত প্রশ্নপত্রের ছবি/PDF থেকে প্রতিটি প্রশ্ন, উদ্দীপক, উপ-প্রশ্ন (ক, খ, গ, ঘ), MCQ বিকল্প এবং প্রতিটি প্রশ্নের নির্ধারিত নম্বর হুবহু স্পষ্টভাবে টেক্সট আকারে বের করবে।
প্রশ্নপত্রে যদি কোনো বহুনির্বাচনী (MCQ) প্রশ্ন থাকে, তবে প্রতিটি MCQ প্রশ্ন ভালোভাবে সমাধান করে সঠিক উত্তরটি (ক, খ, গ অথবা ঘ — ইংরেজি A/B/C/D থাকলে A=ক, B=খ, C=গ, D=ঘ) mcqAnswerKey অ্যারেতে সাজিয়ে দেবে।`;

  const userPrompt = `এই প্রশ্নপত্রটি (${rawFiles.length}টি পাতা) পড়ে সব প্রশ্ন, নম্বর বণ্টন ও MCQ উত্তরমালা তৈরি করো:
${classLevel ? `- শ্রেণি: ${classLevel}` : ''}
${subject ? `- বিষয়: ${subject}` : ''}
- title ফিল্ডে প্রশ্নপত্রের সংক্ষিপ্ত নাম লিখবে।
- totalMarks ফিল্ডে প্রশ্নপত্রের মোট পূর্ণমান (পূর্ণসংখ্যা) লিখবে।
- questionText ফিল্ডে ক্রমিক নম্বরসহ পুরো প্রশ্নপত্রটি স্পষ্ট ও গুছিয়ে লিখবে।
- mcqAnswerKey ফিল্ডে প্রশ্নপত্রে থাকা সকল MCQ-এর সঠিক উত্তর (number, question, correctLabel: ক/খ/গ/ঘ) অটো-সমাধান করে দেবে (MCQ না থাকলে [])।`;

  const response = await generateWithFallback(
    ai,
    { parts: [...fileParts, { text: userPrompt }] },
    systemInstruction,
    questionExtractSchema,
    true
  );

  const rawText = response.text;
  if (!rawText) {
    throw new ServiceError(500, 'প্রশ্নপত্র পড়া সম্ভব হয়নি। অনুগ্রহ করে পরিষ্কার ছবি বা PDF দিন।');
  }

  const parsed = parseJsonSafe(rawText);
  const mcqAnswerKey = (Array.isArray(parsed.mcqAnswerKey) ? parsed.mcqAnswerKey : [])
    .slice(0, 100)
    .map((m: any, idx: number) => {
      const lbl = normalizeOptionLabel(m?.correctLabel);
      return {
        number: Math.max(1, Math.round(Number(m?.number || idx + 1))),
        question: m?.question ? cleanHandNoteText(m.question).slice(0, 220) : undefined,
        correctLabel: (['ক', 'খ', 'গ', 'ঘ'].includes(lbl) ? lbl : 'ক') as 'ক' | 'খ' | 'গ' | 'ঘ',
      };
    });

  return {
    title: String(parsed.title || `${subject || 'বিষয়'} - আপলোডকৃত প্রশ্নপত্র`).trim().slice(0, 200),
    totalMarks: Math.max(1, Math.min(500, Number(parsed.totalMarks || 20))),
    questionText: cleanHandNoteText(parsed.questionText).slice(0, 29000),
    mcqAnswerKey,
  };
}

export async function checkOmrSheet(rawBody: unknown) {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, any>;
  const file = body.file;
  const answerKey: Array<{ number: number; correctLabel: string }> = Array.isArray(body.answerKey)
    ? body.answerKey
    : [];

  if (!file || !file.dataBase64) {
    throw new ServiceError(400, 'অনুগ্রহ করে পূরণকৃত OMR শিটের ছবি আপলোড করুন।');
  }
  if (answerKey.length === 0) {
    throw new ServiceError(400, 'উত্তরপত্র যাচাইয়ের জন্য প্রশ্নের MCQ উত্তরমালা প্রয়োজন।');
  }

  let mime = String(file.mimeType || 'image/jpeg').toLowerCase().trim();
  if (mime === 'image/jpg') mime = 'image/jpeg';
  const base64 = String(file.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();

  const ai = getAiClient();
  const systemInstruction = `তুমি একটি নিখুঁত OMR উত্তরপত্র স্ক্যানার। ছবি থেকে ১ থেকে ${answerKey.length} নম্বর পর্যন্ত প্রতিটি প্রশ্নের কোন বৃত্তটি (ক, খ, গ, অথবা ঘ) ভরাট (darkened/filled) করা হয়েছে তা অত্যন্ত সতর্কতার সাথে শনাক্ত করো।
- যদি কোনো বৃত্তই ভরাট না থাকে তবে "BLANK" লিখবে।
- যদি একের বেশি বৃত্ত ভরাট থাকে তবে "MULTIPLE" লিখবে।
- বাংলা অক্ষর (ক, খ, গ, ঘ) বা ইংরেজি (A=ক, B=খ, C=গ, D=ঘ) যাই থাকুক, ফলাফল ক/খ/গ/ঘ/BLANK/MULTIPLE ফরম্যাটে দেবে।`;

  const userPrompt = `এই OMR শিটের ছবিটি পড়ে ১ থেকে ${answerKey.length} নম্বর পর্যন্ত ভরাট করা উত্তরগুলো শনাক্ত করো।`;

  const response = await generateWithFallback(
    ai,
    { parts: [{ inlineData: { mimeType: mime, data: base64 } }, { text: userPrompt }] },
    systemInstruction,
    omrCheckSchema,
    true
  );

  const rawText = response.text;
  if (!rawText) {
    throw new ServiceError(500, 'OMR শিট পড়া সম্ভব হয়নি। পর্যাপ্ত আলোতে তোলা পরিষ্কার ছবি দিন।');
  }

  const parsed = parseJsonSafe(rawText);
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
  return {
    totalMcq,
    correctCount,
    wrongCount,
    blankCount,
    score: correctCount,
    percentage: totalMcq > 0 ? Math.round((correctCount / totalMcq) * 100) : 0,
    results,
    summaryNote: String(parsed.summaryNote || 'OMR উত্তরপত্র যাচাই সম্পন্ন হয়েছে।'),
  };
}

export interface ExtractedLectureSheetColumn {
  colKey: string;
  date: string;
  subject: string;
  note?: string;
}

export interface ExtractedLectureSheetRow {
  roll: string;
  name: string;
  cells: Array<{
    colKey: string;
    price: number;
    paid: number;
  }>;
}

function normalizeExtractedSubject(raw: unknown): string {
  const s = String(raw || '').trim();
  const lower = s.toLowerCase();
  if (!s) return 'অন্যান্য';
  if (lower.includes('ict') || s.includes('আইসিটি') || s.includes('তথ্য')) {
    return 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)';
  }
  if (s.includes('বাংলা ১') || s.includes('বাংলা প্র') || lower.includes('bangla 1')) {
    return 'বাংলা ১ম পত্র';
  }
  if (s.includes('বাংলা ২') || s.includes('বাংলা দ্বি') || lower.includes('bangla 2')) {
    return 'বাংলা ২য় পত্র';
  }
  if (s === 'বাংলা' || s === 'বাং' || s.startsWith('বাংলা')) {
    return 'বাংলা ১ম পত্র';
  }
  if (s.includes('ইংরেজি ২') || s.includes('ইং ২') || lower.includes('english 2')) {
    return 'ইংরেজি ২য় পত্র';
  }
  if (s.includes('ইংরেজি ১') || s.includes('ইং ১') || lower.includes('english 1')) {
    return 'ইংরেজি ১ম পত্র';
  }
  if (s.includes('ইংরেজি') || s.startsWith('ইং') || lower.includes('english')) {
    return 'ইংরেজি ২য় পত্র';
  }
  if (s.includes('উচ্চতর') || lower.includes('higher math')) {
    return 'উচ্চতর গণিত';
  }
  if (s.includes('গণিত') || lower.includes('math')) {
    return 'গণিত';
  }
  if (s.includes('পদার্থ') || lower.includes('physics')) {
    return 'পদার্থবিজ্ঞান';
  }
  if (s.includes('রসায়ন') || lower.includes('chemistry')) {
    return 'রসায়ন';
  }
  if (s.includes('জীব') || lower.includes('biology')) {
    return 'জীববিজ্ঞান';
  }
  if (s.includes('কৃষি') || lower.includes('agri')) {
    return 'কৃষি শিক্ষা';
  }
  if (s.includes('বিজ্ঞান') || lower.includes('science')) {
    return 'বিজ্ঞান';
  }
  if (s.includes('বিশ্বপরিচয়') || s.includes('বাওবি') || lower.includes('bgs')) {
    return 'বাংলাদেশ ও বিশ্বপরিচয়';
  }
  if (s.includes('ইতিহাস') || lower.includes('history')) {
    return 'বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা';
  }
  if (s.includes('ভূগোল') || lower.includes('geography')) {
    return 'ভূগোল ও পরিবেশ';
  }
  if (s.includes('পৌরনীতি') || lower.includes('civics')) {
    return 'পৌরনীতি ও নাগরিকতা';
  }
  if (s.includes('অর্থনীতি') || lower.includes('economics')) {
    return 'অর্থনীতি';
  }
  if (s.includes('পূর্বের') || s.includes('বকেয়া') || s === 'পূর্বের হিসাব') {
    return 'পূর্বের হিসাব';
  }
  if (s.includes('হিসাব') || lower.includes('accounting')) {
    return 'হিসাববিজ্ঞান';
  }
  if (s.includes('ব্যবসায়') || lower.includes('business')) {
    return 'ব্যবসায় উদ্যোগ';
  }
  if (s.includes('ফিন্যান্স') || lower.includes('finance')) {
    return 'ফিন্যান্স ও ব্যাংকিং';
  }
  if (s.includes('ইসলাম')) {
    return 'ইসলাম ও নৈতিক শিক্ষা';
  }
  if (s.includes('হিন্দু')) {
    return 'হিন্দুধর্ম ও নৈতিক শিক্ষা';
  }
  if (s.includes('গার্হস্থ্য')) {
    return 'গার্হস্থ্য বিজ্ঞান';
  }
  return s.slice(0, 120);
}

function normalizeIsoDate(raw: unknown, fallbackDate: string): string {
  const bnToAscii = String(raw || '')
    .trim()
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  if (/^\d{4}-\d{2}-\d{2}$/.test(bnToAscii)) {
    return bnToAscii;
  }
  const dmy = bnToAscii.match(/(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = dmy[3] ? Number(dmy[3]) : new Date().getFullYear();
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return fallbackDate;
}

const compactLedgerSchema = {
  type: 'object',
  properties: {
    columns: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string' },
          subject: { type: 'string' },
        },
        required: ['date', 'subject'],
      },
    },
    rows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          roll: { type: 'string' },
          name: { type: 'string' },
          entries: {
            type: 'array',
            items: {
              type: 'array',
              items: { type: 'number' },
            },
          },
        },
        required: ['roll', 'name', 'entries'],
      },
    },
  },
  required: ['columns', 'rows'],
};

export async function extractLectureSheetFromFiles(rawBody: unknown) {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, any>;
  const rawFiles = Array.isArray(body.files) ? body.files : [];
  if (rawFiles.length === 0) {
    throw new ServiceError(400, 'অনুগ্রহ করে লেকচার সিটের তালিকা বা হিসাবের ছবি আপলোড করুন।');
  }
  if (rawFiles.length > 5) {
    throw new ServiceError(400, 'একবারে সর্বোচ্চ ৫টি ছবি আপলোড করা যাবে।');
  }

  const allowedMimeTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  const inputBlocks: Array<Record<string, unknown>> = [];

  for (const f of rawFiles) {
    let mime = String(f?.mimeType || '').toLowerCase().trim();
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (!allowedMimeTypes.has(mime)) {
      throw new ServiceError(400, 'শুধুমাত্র JPG, PNG, WebP বা PDF ফাইল আপলোড করুন।');
    }
    const base64 = String(f?.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!base64) {
      throw new ServiceError(400, 'আপলোডকৃত ফাইলটি খালি বা ত্রুটিপূর্ণ।');
    }
    inputBlocks.push({
      type: mime === 'application/pdf' ? 'document' : 'image',
      mime_type: mime,
      data: base64,
    });
  }

  const classLevel = String(body.classLevel || '').trim();
  const currentYear = new Date().getFullYear();
  const todayIso = new Date().toISOString().slice(0, 10);

  const systemInstruction = `তুমি বাংলাদেশের স্কুল ও কোচিং সেন্টারের হাতে লেখা "লেকচার সিট বিতরণ ও হিসাব রেজিস্টার" পড়ার একজন নিখুঁত ডাটা-এন্ট্রি বিশেষজ্ঞ।
ছবিতে থাকা টেবিল থেকে প্রতিটি শিক্ষার্থীর রোল, নাম এবং বাম থেকে ডান দিকে প্রতিটি কলাম/বিষয়-ভিত্তিক বিতরণের তারিখ, বিষয়, দাম ("পাবে") ও "জমা" টাকার সংখ্যা ইংরেজি সংখ্যায় JSON আকারে বের করবে।

গুরুত্বপূর্ণ নিয়ম:
১. হাতে লেখা বাংলা অঙ্ক (০=0, ১=1, ২=2, ৩=3, ৪=4, ৫=5, ৬=6, ৭=7, ৮=8, ৯=9) সঠিকভাবে সংখ্যায় রূপান্তর করবে (যেমন: ৫ -> 5, ২০ -> 20, ২৫ -> 25, ৩০ -> 30, ৪০ -> 40, ৫০ -> 50, ৬০ -> 60, ৬৫ -> 65)। প্রতিটি ছোট "৫" বা সংখ্যা সাবধানে পড়বে।
২. কোনো ঘরে "X", "-", "/" বা ফাঁকা থাকলে সেটির মান 0 ধরবে।
৩. বাম থেকে ডান দিকে প্রতিটি বিষয়ের জন্য সাধারণত "পাবে" ও "জমা" দুটি কলাম মিলে ১টি এন্ট্রি ([price, paid]) হয়; তবে কোনো বিষয়ের নিচে শুধু একটি কলাম ("পাবে"/দাম) থাকলে [ওই সংখ্যা, 0] ধরবে। দুটি আলাদা বিষয় একসাথে মিশাবে না।
৪. প্রথম কলামে তারিখ ছাড়া পূর্বের "পাবে" ও "জমা" থাকলে subject = "পূর্বের হিসাব" এবং date = প্রথম তারিখের আগের তারিখ দেবে।
৫. বিষয় ও তারিখ টেবিলের উপরে এবং নিচে উভয় স্থানে লেখা থাকতে পারে (যেমন: উপরে "০৬/১২", "০৮/১২", "০৯/১২", "১০/১২", "১২/১২", "১৫/১২" এবং নিচে "ICT", "ইং ২য়", "পদার্থ", "কৃষি", "বাংলা", "রসায়ন")। বছর উল্লেখ না থাকলে অবশ্যই ${currentYear} সাল ধরে "YYYY-MM-DD" লিখবে (যেমন: "${currentYear}-12-06")।
৬. ডান পাশের একেবারে প্রান্তের বাইরে হাতে লেখা মোট বকেয়া কলামটি আলাদা কলাম হিসেবে নেবে না।
৭. বাংলা নামের বানান ও যুক্তাক্ষর ছবির সাথে মিলিয়ে নির্ভুলভাবে লিখবে।`;

  const userPrompt = `${classLevel ? `শ্রেণি: ${classLevel}\n` : ''}এই টেবিল থেকে প্রতিটি বিতরণ কলাম (columns: [{date, subject}]) এবং প্রতিটি শিক্ষার্থীর রোল, নাম ও প্রতি কলামের [দাম, জমা] (entries: [[price, paid], ...]) JSON আকারে দাও।`;

  inputBlocks.push({ type: 'text', text: userPrompt });

  let rawText = '';
  const attempts: Array<{ model: string; thinkingLevel?: 'low'; timeoutMs: number; delayMs: number }> = [
    { model: 'gemini-3.5-flash-lite', timeoutMs: 28000, delayMs: 0 },
    { model: 'gemini-3.5-flash-lite', timeoutMs: 28000, delayMs: 300 },
    { model: 'gemini-4-hydrogen', thinkingLevel: 'low', timeoutMs: 28000, delayMs: 200 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.delayMs));
    }
    try {
      const ai = getAiClient(attempt.timeoutMs);
      const interaction = await ai.interactions.create({
        model: attempt.model,
        system_instruction: systemInstruction,
        input: inputBlocks as any,
        ...(attempt.thinkingLevel ? { generation_config: { thinking_level: attempt.thinkingLevel } } : {}),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: compactLedgerSchema,
        },
        store: false,
      });
      rawText = interaction.output_text?.trim() || '';
      if (rawText) break;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('400') ||
        msg.includes('403') ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED')
      ) {
        throw err;
      }
      console.warn(`Lecture sheet extract attempt (${attempt.model}) failed:`, msg);
    }
  }

  if (!rawText) {
    if (lastError) throw lastError;
    throw new ServiceError(500, 'ছবি থেকে লেকচার সিটের তথ্য পড়া যায়নি। অনুগ্রহ করে আরও পরিষ্কার ছবি দিন।');
  }

  const parsed = parseJsonSafe(rawText);
  const rawColumns = Array.isArray(parsed.columns) ? parsed.columns : [];
  const rawRows = Array.isArray(parsed.rows) ? parsed.rows : [];

  const columns: ExtractedLectureSheetColumn[] = rawColumns.slice(0, 30).map((c: any, idx: number) => ({
    colKey: `col-${idx + 1}`,
    date: normalizeIsoDate(c?.date, todayIso),
    subject: normalizeExtractedSubject(c?.subject),
  }));

  const rows: ExtractedLectureSheetRow[] = rawRows
    .slice(0, 300)
    .map((r: any, idx: number) => {
      const roll = String(r?.roll ?? idx + 1)
        .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
        .trim()
        .slice(0, 40);
      const name = String(r?.name || 'শিক্ষার্থী').trim().slice(0, 120);
      const rawEntries = Array.isArray(r?.entries) ? r.entries : [];

      return {
        roll: roll || String(idx + 1),
        name: name || 'শিক্ষার্থী',
        cells: columns.map((col, cIdx) => {
          const pair = rawEntries[cIdx];
          let price = 0;
          let paid = 0;
          if (Array.isArray(pair)) {
            price = Math.max(0, Math.min(100000, Number(pair[0] || 0) || 0));
            paid = Math.max(0, Math.min(100000, Number(pair[1] || 0) || 0));
          } else if (pair && typeof pair === 'object') {
            price = Math.max(0, Math.min(100000, Number(pair.price || 0) || 0));
            paid = Math.max(0, Math.min(100000, Number(pair.paid || 0) || 0));
          }
          return {
            colKey: col.colKey,
            price,
            paid,
          };
        }),
      };
    })
    .filter((r: ExtractedLectureSheetRow) => Boolean(r.name));

  return {
    columns,
    rows,
  };
}

export function mapServiceError(
  error: unknown,
  fallbackMessage: string
): { status: number; error: string } {
  if (error instanceof ServiceError) {
    return { status: error.status, error: error.message };
  }
  const message = error instanceof Error ? error.message : String(error || fallbackMessage);
  if (message.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      error:
        'সার্ভারে GEMINI_API_KEY সেট করা নেই। অনুগ্রহ করে হোস্টিং/Vercel-এর Environment Variables-এ GEMINI_API_KEY যোগ করুন।',
    };
  }
  if (
    message.includes('403') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      error:
        'GEMINI_API_KEY সঠিক নয় বা অনুমোদন নেই। অনুগ্রহ করে Environment Variables / Secrets প্যানেলে গিয়ে আপনার API Key যাচাই করুন।',
    };
  }
  if (
    message.includes('503') ||
    message.includes('UNAVAILABLE') ||
    message.includes('high demand')
  ) {
    return {
      status: 503,
      error:
        'এআই সার্ভারে সাময়িকভাবে অতিরিক্ত চাপ রয়েছে। অনুগ্রহ করে কয়েক সেকেন্ড পর আবার চেষ্টা করুন।',
    };
  }
  if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      error: 'API কোটা সাময়িকভাবে পূর্ণ হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
    };
  }
  return { status: 500, error: fallbackMessage };
}
