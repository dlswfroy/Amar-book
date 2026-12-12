import React, { useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="মোবাইল বা ডেস্কটপে অ্যাপ হিসেবে ইনস্টল করুন"
      >
        <Smartphone className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
        <span>অ্যাপ ইনস্টল</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl border border-slate-200 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                অ্যাপ হিসেবে ইনস্টল করুন
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="text-xs sm:text-sm text-slate-700 space-y-2 leading-relaxed">
                <p>১. নিচের Safari টুলবার থেকে <strong>Share</strong> আইকনে ট্যাপ করুন।</p>
                <p>২. নিচে স্ক্রল করে <strong>Add to Home Screen</strong> নির্বাচন করুন।</p>
                <p>৩. উপরের <strong>Add</strong> চাপলেই অ্যাপটি হোম স্ক্রিনে যুক্ত হবে।</p>
              </div>
            ) : (
              <div className="text-xs sm:text-sm text-slate-700 space-y-2 leading-relaxed">
                <p>
                  ১. আপনার ব্রাউজারের উপরের বা নিচের ডান কোণায় থাকা মেনু আইকন (<strong>⋮</strong>) ট্যাপ করুন।
                </p>
                <p>
                  ২. <strong>Add to Home screen</strong> অথবা <strong>Install app</strong> অপশনটি নির্বাচন করুন।
                </p>
                <p>
                  ৩. এরপর <strong>Install</strong> চাপলেই এটি ফোনে সাধারণ অ্যাপের মতো ইনস্টল হয়ে যাবে।
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              বুঝেছি
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      <span>অফলাইন মোড — সংরক্ষিত প্রশ্ন দেখা যাচ্ছে</span>
    </div>
  );
};
