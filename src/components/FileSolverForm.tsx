import React, { useRef, useState } from 'react';
import { Upload, FileText, Image as ImageIcon, X, Sparkles, Loader2 } from 'lucide-react';
import { CLASS_LEVELS, SUBJECT_PRESETS } from '../data/curriculum';
import type { SolveFileRequest, UploadedFilePayload } from '../types/question';
import { toBnDigits } from '../utils/bengali';

interface FileSolverFormProps {
  onSolveFiles: (req: SolveFileRequest) => Promise<void>;
  isLoading: boolean;
  errorMessage: string | null;
  accessRestriction?: {
    reason: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null;
}

const MAX_FILES = 5;
const MAX_SINGLE_FILE_BYTES = 12 * 1024 * 1024; // 12 MB per file

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${toBnDigits(bytes)} B`;
  if (bytes < 1024 * 1024) return `${toBnDigits(Math.round(bytes / 1024))} KB`;
  return `${toBnDigits((bytes / (1024 * 1024)).toFixed(1))} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error(`${file.name} ফাইলটি পড়া যায়নি।`));
    reader.readAsDataURL(file);
  });
}

async function optimizeImageIfLarge(
  file: File,
  mime: string
): Promise<{ dataBase64: string; mimeType: string }> {
  const rawBase64 = await readFileAsBase64(file);
  if (!mime.startsWith('image/') || file.size <= 1024 * 1024) {
    return { dataBase64: rawBase64, mimeType: mime };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 2000;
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
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        const compressed = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        if (compressed.length < rawBase64.length) {
          resolve({ dataBase64: compressed, mimeType: 'image/jpeg' });
        } else {
          resolve({ dataBase64: rawBase64, mimeType: mime });
        }
      } catch {
        resolve({ dataBase64: rawBase64, mimeType: mime });
      }
    };
    img.onerror = () => resolve({ dataBase64: rawBase64, mimeType: mime });
    img.src = `data:${mime};base64,${rawBase64}`;
  });
}

export const FileSolverForm: React.FC<FileSolverFormProps> = ({
  onSolveFiles,
  isLoading,
  errorMessage,
  accessRestriction,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<UploadedFilePayload[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [classLevel, setClassLevel] = useState<string>('');
  const [subject, setSubject] = useState<string>('');
  const [chapter, setChapter] = useState<string>('');
  const [institutionName, setInstitutionName] = useState<string>('আপলোডকৃত ফাইলের এআই হ্যান্ড নোট');
  const [customInstructions, setCustomInstructions] = useState<string>('');

  const handleFilesSelected = async (incomingList: FileList | null) => {
    if (!incomingList || incomingList.length === 0) return;
    setLocalError(null);

    const incoming = Array.from(incomingList);
    if (files.length + incoming.length > MAX_FILES) {
      setLocalError(`একসাথে সর্বোচ্চ ${toBnDigits(MAX_FILES)}টি ফাইল আপলোড করা যাবে।`);
      return;
    }

    const added: UploadedFilePayload[] = [];
    for (const file of incoming) {
      const lower = file.name.toLowerCase();
      let mime = file.type.toLowerCase();
      if (!mime) {
        if (lower.endsWith('.pdf')) mime = 'application/pdf';
        else if (lower.endsWith('.png')) mime = 'image/png';
        else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
        else if (lower.endsWith('.webp')) mime = 'image/webp';
      }
      if (mime === 'image/jpg') mime = 'image/jpeg';

      const supported = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(mime);
      if (!supported) {
        setLocalError(`"${file.name}" সমর্থিত নয়। অনুগ্রহ করে PDF, JPG বা PNG ফাইল দিন।`);
        continue;
      }

      if (file.size > MAX_SINGLE_FILE_BYTES) {
        setLocalError(`"${file.name}" ফাইলের সাইজ ১২ মেগাবাইটের বেশি। অনুগ্রহ করে ছোট ফাইল দিন।`);
        continue;
      }

      const processed = await optimizeImageIfLarge(file, mime);
      const previewUrl = processed.mimeType.startsWith('image/')
        ? `data:${processed.mimeType};base64,${processed.dataBase64}`
        : undefined;

      added.push({
        name: file.name,
        mimeType: processed.mimeType,
        sizeBytes: file.size,
        dataBase64: processed.dataBase64,
        previewUrl,
      });
    }

    if (added.length > 0) {
      setFiles((prev) => [...prev, ...added]);
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (files.length === 0) {
      setLocalError('অনুগ্রহ করে প্রথমে একটি PDF, JPG বা PNG ফাইল আপলোড করুন।');
      return;
    }

    await onSolveFiles({
      files: files.map((f) => ({
        name: f.name,
        mimeType: f.mimeType,
        dataBase64: f.dataBase64,
      })),
      classLevel,
      subject,
      chapter,
      institutionName,
      customInstructions,
    });
  };

  const combinedError = localError || errorMessage;

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs"
    >
      <div className="border-b border-slate-100 pb-3.5">
        <h2 className="text-base font-bold text-slate-900">
          ফাইল থেকে এআই হ্যান্ড নোট ও সমাধান
        </h2>
        <p className="text-xs text-slate-500 mt-1 leading-relaxed">
          যেকোনো PDF, JPG বা PNG প্রশ্নপত্র, বইয়ের পাতা বা অঙ্কের ছবি আপলোড করুন — এআই সহজ সরল হ্যান্ড নোট আকারে সমাধান তৈরি করে দেবে।
        </p>
      </div>

      {/* Dropzone */}
      <div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,application/pdf,.jpg,.jpeg,image/jpeg,.png,image/png,.webp,image/webp"
          onChange={(e) => {
            void handleFilesSelected(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />

        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleFilesSelected(e.dataTransfer.files);
          }}
          className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-emerald-500 bg-emerald-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-emerald-500 hover:bg-emerald-50/30'
          }`}
        >
          <Upload className="w-7 h-7 mx-auto text-emerald-600 mb-2" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-800">
            ফাইল বেছে নিন অথবা এখানে টেনে ছেড়ে দিন
          </p>
          <p className="text-xs text-slate-500 mt-1">
            সমর্থিত ফরম্যাট: PDF, JPG, PNG · সর্বোচ্চ ৫টি ফাইল (প্রতি ফাইল ১২ MB পর্যন্ত)
          </p>
        </div>
      </div>

      {/* Uploaded Files Preview List */}
      {files.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="font-semibold">নির্বাচিত ফাইল ({toBnDigits(files.length)}টি)</span>
            <button
              type="button"
              onClick={() => setFiles([])}
              className="text-red-600 hover:underline font-medium cursor-pointer"
            >
              সব সরান
            </button>
          </div>

          <div className="space-y-2">
            {files.map((f, idx) => (
              <div
                key={`${f.name}-${idx}`}
                className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {f.previewUrl ? (
                    <img
                      src={f.previewUrl}
                      alt={f.name}
                      className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                    />
                  ) : f.mimeType === 'application/pdf' ? (
                    <div className="w-10 h-10 rounded bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5 text-red-600" aria-hidden="true" />
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-5 h-5 text-sky-600" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">{f.name}</p>
                    <p className="text-[11px] text-slate-500 font-mono-num">
                      {f.mimeType === 'application/pdf' ? 'PDF ডকুমেন্ট' : 'ছবি'} · {formatBytes(f.sizeBytes)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => removeFile(idx)}
                  aria-label="ফাইল সরান"
                  className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Optional Metadata Hints */}
      <div className="space-y-3 pt-1 border-t border-slate-100">
        <p className="text-xs font-semibold text-slate-700">
          ঐচ্ছিক তথ্য (খালি রাখলে এআই ফাইল থেকে নিজেই শনাক্ত করবে)
        </p>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="solve-class" className="block text-xs font-medium text-slate-600 mb-1">
              শ্রেণি (ঐচ্ছিক)
            </label>
            <select
              id="solve-class"
              value={classLevel}
              onChange={(e) => setClassLevel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="">স্বয়ংক্রিয় শনাক্ত</option>
              {CLASS_LEVELS.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="solve-subject" className="block text-xs font-medium text-slate-600 mb-1">
              বিষয় (ঐচ্ছিক)
            </label>
            <select
              id="solve-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="">স্বয়ংক্রিয় শনাক্ত</option>
              {SUBJECT_PRESETS.map((sub) => (
                <option key={sub.id} value={sub.name}>
                  {sub.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="solve-chapter" className="block text-xs font-medium text-slate-600 mb-1">
            অধ্যায় বা টপিকের নাম (ঐচ্ছিক)
          </label>
          <input
            id="solve-chapter"
            type="text"
            value={chapter}
            onChange={(e) => setChapter(e.target.value)}
            placeholder="যেমন: ত্রিকোণমিতি / আলো / Tense"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="solve-inst" className="block text-xs font-medium text-slate-600 mb-1">
            শিরোনাম / প্রতিষ্ঠানের নাম
          </label>
          <input
            id="solve-inst"
            type="text"
            value={institutionName}
            onChange={(e) => setInstitutionName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="solve-notes" className="block text-xs font-medium text-slate-600 mb-1">
            সমাধান সংক্রান্ত বিশেষ নির্দেশনা (ঐচ্ছিক)
          </label>
          <textarea
            id="solve-notes"
            rows={2}
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            placeholder="যেমন: প্রতিটি গাণিতিক অঙ্ক ধাপে ধাপে সহজ বাংলায় সমাধান করে দিন..."
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>
      </div>

      {combinedError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
        >
          {combinedError}
        </div>
      )}

      {accessRestriction && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
          <span className="leading-relaxed">{accessRestriction.reason}</span>
          {accessRestriction.actionLabel && accessRestriction.onAction && (
            <button
              type="button"
              onClick={accessRestriction.onAction}
              className="rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              {accessRestriction.actionLabel}
            </button>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={isLoading || files.length === 0 || Boolean(accessRestriction)}
        className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        {isLoading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            <span>ফাইল পড়ে হ্যান্ড নোট তৈরি হচ্ছে...</span>
          </>
        ) : (
          <>
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>ফাইলের হ্যান্ড নোট ও সমাধান তৈরি করুন</span>
          </>
        )}
      </button>
    </form>
  );
};
