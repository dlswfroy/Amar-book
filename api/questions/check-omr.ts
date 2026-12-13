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

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'সার্ভারে GEMINI_API_KEY সেট করা নেই।' });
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

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const systemInstruction = `তুমি একটি নিখুঁত OMR উত্তরপত্র স্ক্যানার। ছবি থেকে ১ থেকে ${answerKey.length} নম্বর পর্যন্ত প্রতিটি প্রশ্নের কোন বৃত্তটি (ক, খ, গ, অথবা ঘ) ভরাট করা হয়েছে তা শনাক্ত করো। খালি থাকলে "BLANK" এবং একাধিক ভরাট থাকলে "MULTIPLE" লিখবে।`;
    const userPrompt = `এই OMR শিটের ছবি থেকে ১ থেকে ${answerKey.length} পর্যন্ত ভরাট করা উত্তরগুলো বের করো।`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts: [{ inlineData: { mimeType: mime, data: base64 } }, { text: userPrompt }] },
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: omrCheckSchema,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const parsed = parseJsonSafe(response.text || '{}');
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
    return res.status(500).json({ error: 'OMR শিট যাচাই করতে সমস্যা হয়েছে। পর্যাপ্ত আলোতে তোলা পরিষ্কার ছবি দিন।' });
  }
}
