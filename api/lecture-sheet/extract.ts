import { GoogleGenAI } from '@google/genai';

class ServiceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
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

function mapError(error: unknown): { status: number; error: string } {
  if (error instanceof ServiceError) {
    return { status: error.status, error: error.message };
  }
  const message = error instanceof Error ? error.message : String(error || '');
  if (message.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      error:
        'সার্ভারে GEMINI_API_KEY সেট করা নেই। অনুগ্রহ করে Vercel-এর Environment Variables-এ GEMINI_API_KEY যোগ করুন।',
    };
  }
  if (
    message.includes('403') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      error: 'GEMINI_API_KEY সঠিক নয় বা অনুমোদন নেই। অনুগ্রহ করে আপনার API Key যাচাই করুন।',
    };
  }
  if (
    message.includes('503') ||
    message.includes('UNAVAILABLE') ||
    message.includes('high demand')
  ) {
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
    error: 'লেকচার সিটের ছবি থেকে তথ্য পড়তে সমস্যা হয়েছে। পরিষ্কার ছবি দিয়ে আবার চেষ্টা করুন।',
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

    const body = (
      typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
    ) as Record<string, any>;
    const rawFiles = Array.isArray(body.files) ? body.files : [];
    if (rawFiles.length === 0) {
      return res.status(400).json({ error: 'অনুগ্রহ করে লেকচার সিটের তালিকা বা হিসাবের ছবি আপলোড করুন।' });
    }
    if (rawFiles.length > 5) {
      return res.status(400).json({ error: 'একবারে সর্বোচ্চ ৫টি ছবি আপলোড করা যাবে।' });
    }

    const allowedMimeTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
    const inputBlocks: Array<Record<string, unknown>> = [];

    for (const f of rawFiles) {
      let mime = String(f?.mimeType || '').toLowerCase().trim();
      if (mime === 'image/jpg') mime = 'image/jpeg';
      if (!allowedMimeTypes.has(mime)) {
        return res.status(400).json({ error: 'শুধুমাত্র JPG, PNG, WebP বা PDF ফাইল আপলোড করুন।' });
      }
      const base64 = String(f?.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
      if (!base64) {
        return res.status(400).json({ error: 'আপলোডকৃত ফাইলটি খালি বা ত্রুটিপূর্ণ।' });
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
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            timeout: attempt.timeoutMs,
            headers: { 'User-Agent': 'aistudio-build' },
          },
        });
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
        console.warn(`Vercel lecture extract attempt (${attempt.model}) failed:`, msg);
      }
    }

    if (!rawText) {
      if (lastError) throw lastError;
      throw new ServiceError(500, 'ছবি থেকে লেকচার সিটের তথ্য পড়া যায়নি। অনুগ্রহ করে আরও পরিষ্কার ছবি দিন।');
    }

    const parsed = parseJsonSafe(rawText);
    const rawColumns = Array.isArray(parsed.columns) ? parsed.columns : [];
    const rawRows = Array.isArray(parsed.rows) ? parsed.rows : [];

    const columns = rawColumns.slice(0, 30).map((c: any, idx: number) => ({
      colKey: `col-${idx + 1}`,
      date: normalizeIsoDate(c?.date, todayIso),
      subject: normalizeExtractedSubject(c?.subject),
    }));

    const rows = rawRows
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
          cells: columns.map((col: { colKey: string }, cIdx: number) => {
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
      .filter((r: { name: string }) => Boolean(r.name));

    return res.status(200).json({ columns, rows });
  } catch (error) {
    console.error('Vercel lecture-sheet extract error:', error);
    const mapped = mapError(error);
    return res.status(mapped.status).json({ error: mapped.error });
  }
}
