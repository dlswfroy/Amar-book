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

const fileSolveResponseSchema = {
  type: Type.OBJECT,
  properties: {
    detectedClass: { type: Type.STRING },
    detectedSubject: { type: Type.STRING },
    detectedChapter: { type: Type.STRING },
    curriculumNote: { type: Type.STRING },
    cqQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          number: { type: Type.INTEGER },
          difficulty: { type: Type.STRING },
          topicTag: { type: Type.STRING },
          stem: { type: Type.STRING },
          diagramCaption: { type: Type.STRING },
          svgDiagram: { type: Type.STRING },
          subQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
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
          difficulty: { type: Type.STRING },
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
          difficulty: { type: Type.STRING },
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
  contents: { parts: Array<Record<string, unknown>> },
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
        responseSchema: fileSolveResponseSchema,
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
    error: 'আপলোডকৃত ফাইল বিশ্লেষণ করতে সমস্যা হয়েছে। অনুগ্রহ করে পরিষ্কার ছবি বা PDF দিয়ে আবার চেষ্টা করুন।',
  };
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}) as Record<string, any>;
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
   - explanation: একদম সহজ-সরল ভাষায় ধাপে ধাপে নির্ভুল সমাধান। **অবশ্যই লাইনের নিচে লাইন (Line-by-Line) নিয়ম মানবে**: গণিত বা বিজ্ঞানের সমাধানে প্রতিটি সমীকরণ, "দেওয়া আছে,", "আমরা জানি,", "বা,", "সুতরাং,", "বামপক্ষ =", "ডানপক্ষ =" আলাদা নতুন লাইনে লিখবে—কখনোই এক প্যারাগ্রাফে গাদাগাদি করে লিখবে না এবং লেখার ভেতরে দৃশ্যমান "\\n" অক্ষর রাখবে না।
   - bulletPoints: মনে রাখার ৩-৪টি মূল পয়েন্ট
   - memoryTip: সহজ কৌশল বা টিপস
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
      systemInstruction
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

    return res.status(200).json({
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
    });
  } catch (error: unknown) {
    console.error('Vercel solve-file error:', error);
    const mapped = mapError(error);
    return res.status(mapped.status).json({ error: mapped.error });
  }
}
