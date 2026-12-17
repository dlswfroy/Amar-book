import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FlipHorizontal,
  ImagePlus,
  Sparkles,
  SunMedium,
  Trash2,
  X,
} from 'lucide-react';
import type { UploadedFilePayload } from '../types/question';
import { toBnDigits } from '../utils/bengali';

interface MultiPageScannerModalProps {
  isOpen: boolean;
  maxPages?: number;
  existingCount?: number;
  title?: string;
  primaryActionLabel?: string;
  secondaryActionLabel?: string;
  onClose: () => void;
  onConfirmPages: (pages: UploadedFilePayload[], runImmediately: boolean) => void;
}

function captureCanvasToPayload(
  source: HTMLVideoElement | HTMLImageElement,
  enhanceContrast: boolean,
  pageNumber: number
): UploadedFilePayload | null {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!srcW || !srcH) return null;

  const maxDim = 1100;
  let targetW = srcW;
  let targetH = srcH;
  if (srcW > maxDim || srcH > maxDim) {
    const scale = Math.min(maxDim / srcW, maxDim / srcH);
    targetW = Math.round(srcW * scale);
    targetH = Math.round(srcH * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  if (enhanceContrast) {
    ctx.filter = 'contrast(1.2) brightness(1.05)';
  }
  ctx.drawImage(source, 0, 0, targetW, targetH);
  ctx.filter = 'none';

  const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
  const dataBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const sizeBytes = Math.round((dataBase64.length * 3) / 4);

  return {
    name: `স্ক্যান-পাতা-${pageNumber}.jpg`,
    mimeType: 'image/jpeg',
    sizeBytes,
    dataBase64,
    previewUrl: dataUrl,
  };
}

export const MultiPageScannerModal: React.FC<MultiPageScannerModalProps> = ({
  isOpen,
  maxPages = 30,
  existingCount = 0,
  title = 'ক্যামেরা স্ক্যানার (সর্বোচ্চ ৩০ পাতা)',
  primaryActionLabel = 'স্ক্যান শেষ — সরাসরি মূল্যায়ন করুন',
  secondaryActionLabel = 'খাতায় যুক্ত করুন',
  onClose,
  onConfirmPages,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [pages, setPages] = useState<UploadedFilePayload[]>([]);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [enhanceContrast, setEnhanceContrast] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [flashNotice, setFlashNotice] = useState(false);

  const remainingCapacity = Math.max(0, maxPages - existingCount - pages.length);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'এই ব্রাউজারে সরাসরি ক্যামেরা স্ট্রিম সাপোর্ট নেই। নিচের "ফোনের ক্যামেরা / গ্যালারি থেকে পাতা নিন" বাটন ব্যবহার করুন।'
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1600 },
            height: { ideal: 1200 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          setCameraReady(true);
        }
      } catch {
        setCameraError(
          'ক্যামেরার অনুমতি পাওয়া যায়নি বা ডিভাইসে ক্যামেরা পাওয়া যায়নি। নিচের বাটন দিয়ে সরাসরি ক্যামেরা/গ্যালারি থেকে ছবি তুলতে পারবেন।'
        );
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      return;
    }
    setPages([]);
    void startCamera(facingMode);
    return () => {
      stopStream();
    };
  }, [isOpen, facingMode, startCamera, stopStream]);

  if (!isOpen) return null;

  const handleCaptureFrame = () => {
    if (!videoRef.current || !cameraReady) return;
    if (remainingCapacity <= 0) {
      setCameraError(`সর্বোচ্চ ${toBnDigits(maxPages)}টি পাতার সীমা পূর্ণ হয়েছে।`);
      return;
    }
    const nextNumber = existingCount + pages.length + 1;
    const payload = captureCanvasToPayload(videoRef.current, enhanceContrast, nextNumber);
    if (!payload) return;
    setPages((prev) => [...prev, payload]);
    setFlashNotice(true);
    setTimeout(() => setFlashNotice(false), 180);
  };

  const handleNativeFallbackFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList).slice(0, remainingCapacity);
    if (incoming.length === 0) {
      setCameraError(`সর্বোচ্চ ${toBnDigits(maxPages)}টি পাতার সীমা পূর্ণ হয়েছে।`);
      return;
    }

    const captured: UploadedFilePayload[] = [];
    for (let i = 0; i < incoming.length; i++) {
      const file = incoming[i];
      const nextNum = existingCount + pages.length + captured.length + 1;
      const item = await new Promise<UploadedFilePayload | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            resolve(captureCanvasToPayload(img, enhanceContrast, nextNum));
          };
          img.onerror = () => resolve(null);
          img.src = String(reader.result || '');
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
      if (item) captured.push(item);
    }

    if (captured.length > 0) {
      setPages((prev) => [...prev, ...captured]);
    }
  };

  const handleConfirm = (runImmediately: boolean) => {
    if (pages.length === 0) return;
    const snapshot = [...pages];
    stopStream();
    onConfirmPages(snapshot, runImmediately);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 text-white shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">{title}</h3>
            <p className="text-[11px] text-slate-300">
              স্ক্যান করা পাতা:{' '}
              <span className="font-bold text-emerald-400 font-mono-num">
                {toBnDigits(pages.length)}
              </span>{' '}
              টি (বাকি {toBnDigits(remainingCapacity)}টি পাতা নেওয়া যাবে)
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            title="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Camera Preview */}
        <div className="relative bg-black flex-1 min-h-[250px] sm:min-h-[340px] flex items-center justify-center overflow-hidden">
          {!cameraError ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`w-full h-full max-h-[50vh] object-contain transition-opacity ${
                  flashNotice ? 'opacity-40' : 'opacity-100'
                }`}
              />
              {/* Document alignment corner frame */}
              <div className="pointer-events-none absolute inset-5 sm:inset-8 border border-emerald-400/40 rounded-xl" />
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md bg-slate-950/75 px-2.5 py-1 text-[11px] text-slate-200">
                প্রথমে কভার পেজ ও পরে উত্তর/MCQ পাতাগুলো একে একে তুলুন
              </div>
            </>
          ) : (
            <div className="p-6 text-center space-y-3 max-w-md">
              <Camera className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-200 leading-relaxed">{cameraError}</p>
            </div>
          )}
        </div>

        {/* Controls Bar */}
        <div className="border-t border-slate-800 bg-slate-900 px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 cursor-pointer"
              >
                <FlipHorizontal className="w-3.5 h-3.5" />
                <span>ক্যামেরা ঘোরান</span>
              </button>

              <button
                type="button"
                onClick={() => setEnhanceContrast((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                  enhanceContrast
                    ? 'border-emerald-500 bg-emerald-950/70 text-emerald-300'
                    : 'border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                <SunMedium className="w-3.5 h-3.5" />
                <span>লেখা স্পষ্ট মোড</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fallbackInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                onChange={(e) => {
                  const target = e.target;
                  void handleNativeFallbackFiles(target.files);
                  target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fallbackInputRef.current?.click()}
                disabled={remainingCapacity <= 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>ডিভাইস ক্যামেরা/ফাইল</span>
              </button>

              <button
                type="button"
                onClick={handleCaptureFrame}
                disabled={!cameraReady || remainingCapacity <= 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 px-4 py-2 text-xs font-bold text-slate-950 cursor-pointer shadow-sm"
              >
                <Camera className="w-4 h-4" />
                <span>পাতা তুলুন ({toBnDigits(pages.length)}/{toBnDigits(maxPages - existingCount)})</span>
              </button>
            </div>
          </div>

          {/* Captured Thumbnails Strip */}
          {pages.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {pages.map((p, idx) => (
                <div
                  key={`${p.name}-${idx}`}
                  className="relative shrink-0 w-16 h-20 rounded-lg border border-slate-700 bg-slate-800 overflow-hidden"
                >
                  {p.previewUrl && (
                    <img
                      src={p.previewUrl}
                      alt={`পাতা ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <span className="absolute bottom-0.5 left-0.5 rounded bg-slate-950/80 px-1 text-[10px] font-bold text-white font-mono-num">
                    {toBnDigits(idx + 1)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPages((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-0.5 right-0.5 rounded bg-red-600/90 p-0.5 text-white hover:bg-red-500 cursor-pointer"
                    title="বাদ দিন"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Footer Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              disabled={pages.length === 0}
              onClick={() => handleConfirm(false)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>{secondaryActionLabel} ({toBnDigits(pages.length)} পাতা)</span>
            </button>
            <button
              type="button"
              disabled={pages.length === 0}
              onClick={() => handleConfirm(true)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-400 px-4 py-2 text-xs font-bold text-white cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{primaryActionLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
