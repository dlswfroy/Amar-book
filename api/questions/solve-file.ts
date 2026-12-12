import { mapServiceError, solveUploadedFiles } from '../../server/questionService';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const paper = await solveUploadedFiles(body);
    return res.status(200).json(paper);
  } catch (error: unknown) {
    console.error('Vercel solve-file error:', error);
    const mapped = mapServiceError(
      error,
      'আপলোডকৃত ফাইল বিশ্লেষণ করতে সমস্যা হয়েছে। অনুগ্রহ করে পরিষ্কার ছবি বা PDF দিয়ে আবার চেষ্টা করুন।'
    );
    return res.status(mapped.status).json({ error: mapped.error });
  }
}
