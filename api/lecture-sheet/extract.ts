import { extractLectureSheetFromFiles, mapServiceError } from '../../server/questionService.ts';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const body =
      typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const result = await extractLectureSheetFromFiles(body);
    return res.status(200).json(result);
  } catch (error: unknown) {
    console.error('Vercel lecture-sheet extract error:', error);
    const mapped = mapServiceError(
      error,
      'লেকচার সিটের ছবি থেকে তথ্য পড়তে সমস্যা হয়েছে। অনুগ্রহ করে পরিষ্কার ছবি দিয়ে চেষ্টা করুন।'
    );
    return res.status(mapped.status).json({ error: mapped.error });
  }
}
