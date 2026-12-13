import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, Stamp, Trash2, X } from 'lucide-react';
import type { GeneratedQuestionPaper } from '../types/question';

interface PaperBrandingModalProps {
  paper: GeneratedQuestionPaper;
  onClose: () => void;
  onSaveBranding: (updates: {
    logoDataUrl?: string;
    watermarkText?: string;
    footerText?: string;
  }) => Promise<void> | void;
}

function resizeLogoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 220;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = Math.min(maxDim / width, maxDim / height);
            width = Math.max(24, Math.round(width * scale));
            height = Math.max(24, Math.round(height * scale));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas unavailable'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const png = canvas.toDataURL('image/png');
          if (png.length < 180_000) {
            resolve(png);
          } else {
            resolve(canvas.toDataURL('image/jpeg', 0.85));
          }
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('ছবি লোড করা যায়নি।'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });
}

export const PaperBrandingModal: React.FC<PaperBrandingModalProps> = ({
  paper,
  onClose,
  onSaveBranding,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [logoDataUrl, setLogoDataUrl] = useState<string>(paper.logoDataUrl || '');
  const [watermarkText, setWatermarkText] = useState<string>(
    paper.watermarkText ?? paper.institutionName
  );
  const [footerText, setFooterText] = useState<string>(
    paper.footerText ?? `${paper.institutionName} · জাতীয় শিক্ষাক্রম (NCTB) অনুসারী`
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('অনুগ্রহ করে PNG বা JPG লোগো ছবি আপলোড করুন।');
      return;
    }
    try {
      const compressed = await resizeLogoToDataUrl(file);
      setLogoDataUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লোগো প্রসেস করা যায়নি।');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveBranding({
        logoDataUrl: logoDataUrl || undefined,
        watermarkText: watermarkText.trim() || undefined,
        footerText: footerText.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ব্র্যান্ডিং সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Stamp className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">প্রতিষ্ঠানের লোগো, ওয়াটারমার্ক ও ফুটার</h2>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">প্রতিষ্ঠানের লোগো (ঐচ্ছিক)</label>
            <div className="flex items-center gap-3">
              {logoDataUrl ? (
                <div className="relative w-16 h-16 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center p-1">
                  <img src={logoDataUrl} alt="লোগো প্রিভিউ" className="max-w-full max-h-full object-contain" />
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl('')}
                    aria-label="লোগো সরান"
                    className="absolute -top-2 -right-2 rounded-full bg-red-600 text-white p-1 shadow-xs hover:bg-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="w-16 h-16 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400">
                  <ImagePlus className="w-5 h-5" />
                </div>
              )}

              <div className="flex-1 space-y-1">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>{logoDataUrl ? 'লোগো পরিবর্তন করুন' : 'লোগো আপলোড করুন'}</span>
                </button>
                <p className="text-[11px] text-slate-500">
                  PDF, Word ও প্রিন্ট কপির উপরে প্রতিষ্ঠানের নামের সাথে যুক্ত হবে।
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="watermark-input" className="block text-xs font-semibold text-slate-700">
              হালকা কোণাকুণি ওয়াটারমার্ক লেখা (Watermark)
            </label>
            <input
              id="watermark-input"
              type="text"
              maxLength={120}
              value={watermarkText}
              onChange={(e) => setWatermarkText(e.target.value)}
              placeholder="যেমন: টপ গ্রেড টিউটোরিয়াল (ফাঁকা রাখলে দেখাবে না)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="footer-input" className="block text-xs font-semibold text-slate-700">
              পৃষ্ঠার নিচের ফুটার লেখা (Custom Footer)
            </label>
            <input
              id="footer-input"
              type="text"
              maxLength={200}
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              placeholder="যেমন: যোগাযোগ: ০১৭XX-XXXXXX · শুভকামনায়: টপ গ্রেড টিউটোরিয়াল"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>প্রশ্নপত্রে সংরক্ষণ করুন</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
