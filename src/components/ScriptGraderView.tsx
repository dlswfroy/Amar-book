import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  FileText,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { CLASS_LEVELS, SUBJECT_PRESETS } from '../data/curriculum';
import type { ScriptGradingResult, UploadedFilePayload } from '../types/question';
import { toBnDigits } from '../utils/bengali';
import { HandNoteCard } from './HandNoteCard';
import { RichMathText } from './RichMathText';

interface ScriptGraderViewProps {
  accessRestriction?: {
    reason: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null;
}

const MAX_FILES = 5;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error(`${file.name} পড়া যায়নি।`));
    reader.readAsDataURL(file);
  });
}

async function optimizeImageIfLarge(
  file: File,
  mime: string
): Promise<{ dataBase64: string; mimeType: string }> {
  const rawBase64 = await readFileAsBase64(file);
  if (!mime.startsWith('image/') || file.size <= 900 * 1024) {
    return { dataBase64: rawBase64, mimeType: mime };
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1800;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataBase64: rawBase64, mimeType: mime });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve({
          dataBase64: dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl,
          mimeType: 'image/jpeg',
        });
      } catch {
        resolve({ dataBase64: rawBase64, mimeType: mime });
      }
    };
    img.onerror = () => resolve({ dataBase64: rawBase64, mimeType: mime });
    img.src = `data:${mime};base64,${rawBase64}`;
  });
}

export const ScriptGraderView: React.FC<ScriptGraderViewProps> = ({ accessRestriction }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<UploadedFilePayload[]>([]);
  const [classLevel, setClassLevel] = useState('৯ম-১০ম শ্রেণি (এসএসসি)');
  const [subject, setSubject] = useState('সাধারণ বিজ্ঞান');
  const [totalMarks, setTotalMarks] = useState<number>(20);
  const [questionReference, setQuestionReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScriptGradingResult | null>(null);

  const handleFilesSelected = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setError(null);
    const incoming = Array.from(list);
    if (files.length + incoming.length > MAX_FILES) {
      setError(`সর্বোচ্চ ${toBnDigits(MAX_FILES)}টি ছবি বা PDF দেওয়া যাবে।`);
      return;
    }

    const added: UploadedFilePayload[] = [];
    for (const f of incoming) {
      const lower = f.name.toLowerCase();
      let mime = f.type.toLowerCase();
      if (!mime) {
        if (lower.endsWith('.pdf')) mime = 'application/pdf';
        else if (lower.endsWith('.png')) mime = 'image/png';
        else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
        else if (lower.endsWith('.webp')) mime = 'image/webp';
      }
      if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
        setError('শুধু JPG, PNG, WEBP ছবি বা PDF খাতা আপলোড করুন।');
        continue;
      }
      const opt = await optimizeImageIfLarge(f, mime);
      added.push({
        name: f.name,
        mimeType: opt.mimeType,
        sizeBytes: f.size,
        dataBase64: opt.dataBase64,
        previewUrl: opt.mimeType.startsWith('image/')
          ? `data:${opt.mimeType};base64,${opt.dataBase64}`
          : undefined,
      });
    }
    setFiles((prev) => [...prev, ...added]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (accessRestriction) {
      setError(accessRestriction.reason);
      return;
    }
    if (files.length === 0) {
      setError('প্রথমে শিক্ষার্থীর হাতে লেখা খাতার ছবি বা PDF আপলোড করুন।');
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch('/api/questions/grade-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: files.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            dataBase64: f.dataBase64,
          })),
          classLevel,
          subject,
          totalMarks,
          questionContext: questionReference.trim(),
        }),
      });
      const rawText = await res.text();
      let data: Record<string, any> | null = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }
      if (!res.ok) {
        if (data?.error) throw new Error(data.error);
        if (res.status === 413) {
          throw new Error('আপলোডকৃত খাতার সাইজ সার্ভারের সীমার (৪.৫ MB) চেয়ে বেশি। কম পৃষ্ঠা বা ছোট ছবি দিন।');
        }
        throw new Error('খাতা মূল্যায়ন করতে সমস্যা হয়েছে।');
      }
      if (!data) {
        throw new Error('সার্ভার থেকে সঠিক মূল্যায়ন পাওয়া যায়নি।');
      }
      setResult(data as ScriptGradingResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'খাতা মূল্যায়নে সমস্যা হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs"
      >
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-slate-900">AI খাতা মূল্যায়ন ও নম্বর প্রদান</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            শিক্ষার্থীর হাতে লেখা উত্তরপত্রের ছবি বা PDF আপলোড করুন — AI ভুল চিহ্নিত করে নম্বর ও সঠিক হ্যান্ড-নোট সমাধান দেবে।
          </p>
        </div>

        <div>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            multiple
            onChange={(e) => {
              void handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          <div
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/30 p-5 text-center cursor-pointer transition-colors"
          >
            <Upload className="w-6 h-6 text-emerald-700 mx-auto mb-1.5" />
            <p className="text-xs font-semibold text-slate-800">হাতে লেখা খাতার ছবি বা PDF নির্বাচন করুন</p>
            <p className="text-[11px] text-slate-500 mt-0.5">সর্বোচ্চ ৫টি পৃষ্ঠা (JPG, PNG, PDF)</p>
          </div>
        </div>

        {files.length > 0 && (
          <div className="space-y-1.5">
            {files.map((f, idx) => (
              <div
                key={`${f.name}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {f.previewUrl ? (
                    <img src={f.previewUrl} alt="" className="w-7 h-7 rounded object-cover shrink-0" />
                  ) : f.mimeType === 'application/pdf' ? (
                    <FileText className="w-4 h-4 text-red-600 shrink-0" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span className="truncate font-medium text-slate-800">{f.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">শ্রেণি</label>
            <select
              value={classLevel}
              onChange={(e) => setClassLevel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              {CLASS_LEVELS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">বিষয়</label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              {SUBJECT_PRESETS.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">পূর্ণমান (নম্বর)</label>
            <input
              type="number"
              min={1}
              max={200}
              value={totalMarks}
              onChange={(e) => setTotalMarks(Math.max(1, Math.min(200, Number(e.target.value) || 10)))}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono-num text-slate-900"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            প্রশ্ন বা উত্তর নির্দেশিকা (ঐচ্ছিক)
          </label>
          <textarea
            rows={2}
            value={questionReference}
            onChange={(e) => setQuestionReference(e.target.value)}
            placeholder="প্রশ্নের মূল বিষয় বা নম্বর বণ্টন লিখে দিলে মূল্যায়ন আরও নিখুঁত হবে..."
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || files.length === 0 || Boolean(accessRestriction)}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>AI খাতা যাচাই ও নম্বর প্রদান করছে...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>খাতা মূল্যায়ন করুন</span>
            </>
          )}
        </button>
      </form>

      {/* Grading Result */}
      {result && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  শিক্ষার্থী: {result.studentDetectedName || 'অজ্ঞাত'}
                </h3>
                <p className="text-xs text-slate-500">
                  {result.subject} · {result.gradeSummary}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-center">
              <p className="text-[11px] text-emerald-700 font-semibold">মোট প্রাপ্ত নম্বর</p>
              <p className="text-xl font-bold text-emerald-900 font-mono-num">
                {toBnDigits(result.totalAwarded)} / {toBnDigits(result.totalPossible)}
              </p>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50 rounded-lg p-3 border border-slate-200">
            {result.overallFeedback}
          </p>

          <div className="space-y-4">
            {result.items.map((item, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">{item.questionLabel}</span>
                  <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-800 font-mono-num">
                    {toBnDigits(item.awardedMarks)} / {toBnDigits(item.maxMarks)}
                  </span>
                </div>

                {item.studentSummary && (
                  <p className="text-xs text-slate-700">
                    <strong>খাতায় যা লেখা হয়েছে: </strong>
                    <RichMathText text={item.studentSummary} />
                  </p>
                )}

                <p className="text-xs text-slate-800">
                  <strong>মূল্যায়ন মন্তব্য: </strong>
                  {item.feedback}
                </p>

                {item.mistakes && item.mistakes.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-1 text-xs text-amber-950">
                    <p className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                      <span>সংশোধনী পয়েন্টসমূহ:</span>
                    </p>
                    <ul className="list-disc list-inside space-y-0.5">
                      {item.mistakes.map((m, mIdx) => (
                        <li key={mIdx}>
                          <RichMathText text={m} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <HandNoteCard handNote={item.correctedAnswer} label="আদর্শ সঠিক উত্তর (হ্যান্ড নোট)" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
