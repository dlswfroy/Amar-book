import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, FileDown, Loader2, ScanLine, X, XCircle } from 'lucide-react';
import type { GeneratedQuestionPaper, OmrCheckResult } from '../types/question';
import { toBnDigits } from '../utils/bengali';
import { downloadOmrSheetPdf } from '../utils/exportPdf';

interface OmrCheckModalProps {
  paper: GeneratedQuestionPaper;
  onClose: () => void;
}

function fileToCompressedBase64(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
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
            reject(new Error('Canvas unavailable'));
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
          resolve({
            dataBase64: dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl,
            mimeType: 'image/jpeg',
          });
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('OMR ছবিটি পড়া যায়নি।'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });
}

export const OmrCheckModal: React.FC<OmrCheckModalProps> = ({ paper, onClose }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [downloadingOmr, setDownloadingOmr] = useState(false);
  const [checking, setChecking] = useState(false);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [result, setResult] = useState<OmrCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasMcq = paper.mcqQuestions.length > 0;

  const handleDownloadOmr = async () => {
    try {
      setDownloadingOmr(true);
      await downloadOmrSheetPdf(paper);
    } finally {
      setDownloadingOmr(false);
    }
  };

  const handleCheckFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError(null);
    setResult(null);

    if (!hasMcq) {
      setError('এই প্রশ্নপত্রে কোনো MCQ নেই। আগে MCQ সহ প্রশ্নপত্র তৈরি করুন।');
      return;
    }

    let previewUrl: string | null = null;
    try {
      setChecking(true);
      previewUrl = URL.createObjectURL(file);
      setPreviewSrc(previewUrl);

      const payload = await fileToCompressedBase64(file);
      const answerKey = paper.mcqQuestions.map((m) => ({
        number: m.number,
        correctLabel: m.correctLabel,
      }));

      const res = await fetch('/api/questions/check-omr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file: {
            dataBase64: payload.dataBase64,
            mimeType: payload.mimeType,
          },
          answerKey,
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
          throw new Error('OMR ছবির সাইজ বেশি বড়। অনুগ্রহ করে ছোট/কম্প্রেসড ছবি দিন।');
        }
        throw new Error('OMR খাতা চেক করতে সমস্যা হয়েছে।');
      }
      if (!data) {
        throw new Error('সার্ভার থেকে সঠিক তথ্য পাওয়া যায়নি।');
      }
      setResult(data as OmrCheckResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OMR খাতা চেক করা যায়নি।');
    } finally {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setChecking(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden my-auto">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ScanLine className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">প্রিন্টেবল OMR শিট ও ছবি থেকে অটো চেকার</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="rounded-lg p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5">
              <p className="text-xs font-bold text-slate-900">১. খালি A4 OMR ফর্ম ডাউনলোড</p>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                এই প্রশ্নপত্রের {toBnDigits(Math.max(20, paper.mcqQuestions.length || 30))}টি MCQ বৃত্তসহ প্রিন্ট-রেডি OMR শিট ডাউনলোড করুন।
              </p>
              <button
                type="button"
                disabled={downloadingOmr}
                onClick={handleDownloadOmr}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-white hover:bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 cursor-pointer"
              >
                {downloadingOmr ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>OMR শিট (PDF) ডাউনলোড</span>
              </button>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5">
              <p className="text-xs font-bold text-slate-900">২. পূরণকৃত OMR ছবি স্ক্যান ও চেক</p>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                শিক্ষার্থীর পূরণ করা OMR শিটের স্পষ্ট ছবি আপলোড করলে AI সেকেন্ডের মধ্যে স্কোর বলে দেবে।
              </p>
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleCheckFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={checking || !hasMcq}
                onClick={() => inputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {checking ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{checking ? 'AI বৃত্ত বিশ্লেষণ করছে...' : 'OMR ছবি আপলোড / ক্যামেরা'}</span>
              </button>
            </div>
          </div>

          {!hasMcq && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              অটো-চেকার ব্যবহার করতে প্রশ্নপত্রে কমপক্ষে ১টি MCQ থাকতে হবে। তবে খালি OMR ফর্ম ডাউনলোড করা যাবে।
            </p>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {previewSrc && checking && (
            <div className="rounded-xl border border-slate-200 p-4 text-center space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600 mx-auto" />
              <p className="text-xs font-medium text-slate-700">
                ভরাট করা বৃত্তগুলো পড়া হচ্ছে এবং উত্তরমালার সাথে মিলিয়ে দেখা হচ্ছে...
              </p>
            </div>
          )}

          {result && (
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-center">
                  <p className="text-[11px] text-emerald-700 font-medium">প্রাপ্ত নম্বর</p>
                  <p className="text-lg font-bold text-emerald-900 font-mono-num">
                    {toBnDigits(result.score)} / {toBnDigits(result.totalMcq)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                  <p className="text-[11px] text-slate-600 font-medium">সঠিক হয়েছে</p>
                  <p className="text-lg font-bold text-emerald-700 font-mono-num">
                    {toBnDigits(result.correctCount)}টি
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                  <p className="text-[11px] text-slate-600 font-medium">ভুল হয়েছে</p>
                  <p className="text-lg font-bold text-red-600 font-mono-num">
                    {toBnDigits(result.wrongCount)}টি
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                  <p className="text-[11px] text-slate-600 font-medium">শতকরা</p>
                  <p className="text-lg font-bold text-slate-900 font-mono-num">
                    {toBnDigits(result.percentage)}%
                  </p>
                </div>
              </div>

              {result.summaryNote && (
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  {result.summaryNote}
                </p>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-1">
                {result.results.map((item) => {
                  const ok = item.status === 'correct';
                  return (
                    <div
                      key={item.number}
                      className={`rounded-lg border px-2.5 py-2 text-xs flex items-center justify-between gap-1 ${
                        ok
                          ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                          : 'border-red-200 bg-red-50/70 text-red-950'
                      }`}
                    >
                      <span className="font-bold font-mono-num">{toBnDigits(item.number)}।</span>
                      <span className="font-mono-num">
                        {item.detectedLabel || '—'} / <strong>{item.correctLabel}</strong>
                      </span>
                      {ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
