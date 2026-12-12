import { generateQuestionPaper, mapServiceError } from '../../server/questionService';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const paper = await generateQuestionPaper(body);
    return res.status(200).json(paper);
  } catch (error: unknown) {
    console.error('Vercel generate error:', error);
    const mapped = mapServiceError(
      error,
      'প্রশ্ন তৈরি করতে সাময়িক সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
    );
    return res.status(mapped.status).json({ error: mapped.error });
  }
}
