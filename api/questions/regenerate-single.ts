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
      'সার্ভারে GEMINI_API_KEY সেট করা নেই। অনুগ্রহ করে Vercel Environment Variables-এ GEMINI_API_KEY যোগ করুন।'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 24000, headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function cleanHandNoteText(raw: unknown): string {
  let s = String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r(?=[a-zA-Z])/g, '\\r')
    .replace(/\r/g, '\n')
    .replace(/\u000c(?=[a-zA-Z])/g, '\\f')
    .replace(/\u0008(?=[a-zA-Z])/g, '\\b')
    .replace(/\t(?=(?:ext|imes|heta|an|frac|dfrac|riangle|herefore|o\b|op|au|ilde|iny|hick))/g, '\\t')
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
  if (!/viewBox\s*=/i.test(svg)) svg = svg.replace('<svg', '<svg viewBox="0 0 420 230"');
  return svg;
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

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    cqQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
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
        required: ['difficulty', 'topicTag', 'stem', 'subQuestions'],
      },
    },
    shortQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          difficulty: { type: Type.STRING },
          topicTag: { type: Type.STRING },
          marks: { type: Type.INTEGER },
          question: { type: Type.STRING },
          diagramCaption: { type: Type.STRING },
          svgDiagram: { type: Type.STRING },
          handNote: handNoteSchema,
        },
        required: ['difficulty', 'topicTag', 'marks', 'question', 'handNote'],
      },
    },
    mcqQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          difficulty: { type: Type.STRING },
          topicTag: { type: Type.STRING },
          question: { type: Type.STRING },
          diagramCaption: { type: Type.STRING },
          svgDiagram: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: { label: { type: Type.STRING }, text: { type: Type.STRING } },
              required: ['label', 'text'],
            },
          },
          correctLabel: { type: Type.STRING },
          handNote: handNoteSchema,
        },
        required: ['difficulty', 'topicTag', 'question', 'options', 'correctLabel', 'handNote'],
      },
    },
    englishItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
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
        required: ['category', 'subType', 'difficulty', 'marks', 'instruction', 'promptText', 'correctAnswer', 'handNote'],
      },
    },
  },
  required: ['cqQuestions', 'shortQuestions', 'mcqQuestions', 'englishItems'],
};

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}) as Record<string, any>;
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

    if (!chapter) throw new ServiceError(400, 'অধ্যায়ের তথ্য পাওয়া যায়নি।');

    const s = subject.toLowerCase();
    const isMath = s.includes('গণিত') || s.includes('math') || s.includes('জ্যামিতি') || s.includes('বীজগণিত');
    const isEnglish = s.includes('ইংরেজি') || s.includes('english');

    const ai = getAiClient();
    const cqRule = isMath
      ? 'গণিত সৃজনশীল: অবশ্যই ঠিক ৩টি উপ-প্রশ্ন (ক: ২ নম্বর, খ: ৪ নম্বর, গ: ৪ নম্বর) রাখবে — ঘ দেবে না।'
      : 'সৃজনশীল প্রশ্ন: অবশ্যই ঠিক ৪টি উপ-প্রশ্ন (ক: ১, খ: ২, গ: ৩, ঘ: ৪) রাখবে।';

    const systemInstruction = `তুমি বাংলাদেশের NCTB পাঠ্যক্রম বিশেষজ্ঞ। শুধুমাত্র ১টি নতুন, মৌলিক ও মানসম্মত প্রশ্ন ও তার সহজ সরল হ্যান্ড-নোট সমাধান তৈরি করো।
- গণিত ও বিজ্ঞানের সমাধানে প্রতিটি ধাপ আলাদা নতুন লাইনে লিখবে এবং LaTeX ব্যাকস্ল্যাশ JSON-এ ডাবল (\\\\frac, \\\\rho) করবে।
- ${enableDiagrams ? 'প্রয়োজন হলে পরিষ্কার <svg viewBox="0 0 420 230" xmlns="http://www.w3.org/2000/svg">...</svg> দেবে।' : 'svgDiagram খালি "" রাখো।'}
- ${enableEquations ? 'সমীকরণ $...$ LaTeX ফরম্যাটে লিখবে।' : ''}
- ${isEnglish ? 'প্রশ্ন ইংরেজিতে এবং হ্যান্ড নোট বাংলা+ইংরেজিতে লিখবে।' : 'সম্পূর্ণ শুদ্ধ বাংলায় লিখবে।'}`;

    const userPrompt = `নিচের বিবরণ অনুযায়ী ঠিক ১টি সম্পূর্ণ নতুন প্রশ্ন তৈরি করো:
- শ্রেণি: ${classLevel}
- বিষয়: ${subject}
- অধ্যায়: ${chapter}
- প্রশ্নের ধরন: ${kind === 'cq' ? cqRule : kind === 'short' ? '১টি সংক্ষিপ্ত উত্তর প্রশ্ন' : kind === 'mcq' ? '১টি বহুনির্বাচনী (MCQ) প্রশ্ন' : '১টি সিলেবাসভিত্তিক বিশেষ আইটেম'}
- কাঠিন্য স্তর: ${difficulty}
- ঠিক যতগুলো দেবে: cqQuestions=${kind === 'cq' ? 1 : 0}, shortQuestions=${kind === 'short' ? 1 : 0}, mcqQuestions=${kind === 'mcq' ? 1 : 0}, englishItems=${kind === 'english' ? 1 : 0}
${boardStyleMode ? '- এসএসসি বোর্ড ও টেস্ট পেপার মানের মৌলিক প্রশ্ন তৈরি করো।' : ''}
${previousPrompt ? `- আগের প্রশ্নটি পরিবর্তন করে সম্পূর্ণ নতুন প্রশ্ন বানাও (${previousPrompt.slice(0, 220)})` : ''}
${customInstructions ? `- নির্দেশনা: ${customInstructions}` : ''}`;

    let response;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: userPrompt,
        config: { systemInstruction, responseMimeType: 'application/json', responseSchema },
      });
    } catch {
      response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
    }

    const parsed = parseJsonSafe(response.text || '{}');
    const ts = Date.now();
    const normDiff = (val: string) => (['সহজ', 'মধ্যমান', 'কঠিন'].includes(val) ? val : difficulty);

    if (kind === 'cq') {
      const q = parsed?.cqQuestions?.[0];
      if (!q?.stem) throw new ServiceError(500, 'সৃজনশীল প্রশ্ন পুনরায় তৈরি করতে ব্যর্থ হয়েছে।');
      const svgDiagram = enableDiagrams ? sanitizeSvg(q.svgDiagram) : undefined;
      return res.status(200).json({
        kind: 'cq',
        item: {
          id: `cq-regen-${ts}-${Math.random().toString(36).slice(2, 6)}`,
          number: 1,
          difficulty: normDiff(q.difficulty),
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
      });
    }

    if (kind === 'short') {
      const q = parsed?.shortQuestions?.[0];
      if (!q?.question) throw new ServiceError(500, 'সংক্ষিপ্ত প্রশ্ন তৈরি করতে ব্যর্থ হয়েছে।');
      const svgDiagram = enableDiagrams ? sanitizeSvg(q.svgDiagram) : undefined;
      return res.status(200).json({
        kind: 'short',
        item: {
          id: `short-regen-${ts}-${Math.random().toString(36).slice(2, 6)}`,
          number: 1,
          difficulty: normDiff(q.difficulty),
          topicTag: String(q.topicTag || chapter),
          marks: Number(q.marks || 2),
          question: cleanHandNoteText(q.question),
          diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${chapter}`) : undefined,
          svgDiagram,
          handNote: formatHandNoteObject(q.handNote),
        },
      });
    }

    if (kind === 'mcq') {
      const q = parsed?.mcqQuestions?.[0];
      if (!q?.question) throw new ServiceError(500, 'MCQ তৈরি করতে ব্যর্থ হয়েছে।');
      const svgDiagram = enableDiagrams ? sanitizeSvg(q.svgDiagram) : undefined;
      return res.status(200).json({
        kind: 'mcq',
        item: {
          id: `mcq-regen-${ts}-${Math.random().toString(36).slice(2, 6)}`,
          number: 1,
          difficulty: normDiff(q.difficulty),
          topicTag: String(q.topicTag || chapter),
          question: cleanHandNoteText(q.question),
          diagramCaption: svgDiagram ? String(q.diagramCaption || `চিত্র: ${chapter}`) : undefined,
          svgDiagram,
          options: (Array.isArray(q.options) ? q.options : []).slice(0, 4).map((opt: any, oIdx: number) => ({
            label: (['ক', 'খ', 'গ', 'ঘ'] as const)[oIdx] || opt.label || 'ক',
            text: cleanHandNoteText(opt.text),
          })),
          correctLabel: ['ক', 'খ', 'গ', 'ঘ'].includes(q.correctLabel) ? q.correctLabel : 'ক',
          handNote: formatHandNoteObject(q.handNote),
        },
      });
    }

    const item = parsed?.englishItems?.[0];
    if (!item?.promptText) throw new ServiceError(500, 'আইটেম তৈরি করতে ব্যর্থ হয়েছে।');
    return res.status(200).json({
      kind: 'english',
      item: {
        id: `eng-regen-${ts}-${Math.random().toString(36).slice(2, 6)}`,
        number: 1,
        category: String(item.category || 'Practice'),
        subType: String(item.subType || 'Board Style'),
        difficulty: normDiff(item.difficulty),
        marks: Number(item.marks || 5),
        instruction: cleanHandNoteText(item.instruction),
        promptText: cleanHandNoteText(item.promptText),
        options: Array.isArray(item.options) ? item.options.map(cleanHandNoteText) : undefined,
        correctAnswer: cleanHandNoteText(item.correctAnswer),
        handNote: formatHandNoteObject(item.handNote),
      },
    });
  } catch (error: unknown) {
    console.error('Vercel regenerate-single error:', error);
    if (error instanceof ServiceError) return res.status(error.status).json({ error: error.message });
    return res.status(500).json({ error: 'প্রশ্নটি পুনরায় তৈরি করতে সমস্যা হয়েছে।' });
  }
}
