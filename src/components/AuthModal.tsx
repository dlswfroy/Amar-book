import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Lock, LogOut, Mail, RefreshCw, User as UserIcon, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type AuthMode = 'login' | 'signup' | 'reset';

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  const {
    user,
    isEmailVerified,
    isSigningIn,
    authError,
    authNotice,
    signInGoogle,
    signInEmail,
    signUpEmail,
    resendVerification,
    refreshVerification,
    resetPassword,
    logout,
    clearAuthMessages,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [checkingVerify, setCheckingVerify] = useState<boolean>(false);

  // Auto-close modal once user is fully signed in and verified
  useEffect(() => {
    if (isOpen && user && isEmailVerified) {
      onClose();
    }
  }, [isOpen, user, isEmailVerified, onClose]);

  if (!isOpen) return null;

  const handleModeSwitch = (nextMode: AuthMode) => {
    clearAuthMessages();
    setMode(nextMode);
  };

  const handleGoogleLogin = async () => {
    const ok = await signInGoogle();
    if (ok) {
      onClose();
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'login') {
      await signInEmail(email, password);
    } else if (mode === 'signup') {
      await signUpEmail(name, email, password);
    } else {
      const ok = await resetPassword(email);
      if (ok) {
        setMode('login');
      }
    }
  };

  const handleCheckVerification = async () => {
    setCheckingVerify(true);
    try {
      const verified = await refreshVerification();
      if (verified) {
        onClose();
      }
    } finally {
      setCheckingVerify(false);
    }
  };

  const showPendingVerification = Boolean(user && !isEmailVerified);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 id="auth-modal-title" className="text-base font-bold text-slate-900">
              {showPendingVerification
                ? 'ইমেইল যাচাই সম্পন্ন করুন'
                : mode === 'signup'
                  ? 'নতুন অ্যাকাউন্ট তৈরি করুন'
                  : mode === 'reset'
                    ? 'পাসওয়ার্ড রিসেট করুন'
                    : 'অ্যাকাউন্টে লগইন করুন'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {showPendingVerification
                ? 'নিরাপত্তার জন্য আপনার ইমেইলে একটি যাচাই লিংক পাঠানো হয়েছে'
                : 'প্রশ্ন তৈরি, ফাইল সমাধান ও ক্লাউড সংরক্ষণের জন্য লগইন করুন'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {authError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 leading-relaxed"
            >
              {authError}
            </div>
          )}

          {authNotice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900 leading-relaxed"
            >
              {authNotice}
            </div>
          )}

          {showPendingVerification && user ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-1.5 leading-relaxed">
                <p className="font-semibold">
                  যাচাইয়ের অপেক্ষায়: <span className="font-mono">{user.email}</span>
                </p>
                <p>
                  আপনার ইমেইলের ইনবক্স অথবা স্প্যাম (Spam) ফোল্ডারে পাঠানো যাচাই লিংকে ক্লিক করুন।
                  লিংকে ক্লিক করার পর নিচের <strong>"যাচাই সম্পন্ন হয়েছে"</strong> বাটনে চাপ দিন।
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={checkingVerify}
                  onClick={() => void handleCheckVerification()}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
                >
                  {checkingVerify ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>যাচাই সম্পন্ন হয়েছে (চেক করুন)</span>
                </button>

                <button
                  type="button"
                  onClick={() => void resendVerification()}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>পুনরায় যাচাই ইমেইল পাঠান</span>
                </button>

                <button
                  type="button"
                  onClick={() => void logout()}
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>অন্য অ্যাকাউন্ট দিয়ে লগইন করুন (লগআউট)</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void handleGoogleLogin()}
                className="w-full flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                {isSigningIn ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" aria-hidden="true" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                )}
                <span>Google দিয়ে সরাসরি লগইন করুন</span>
              </button>

              <div className="relative flex items-center py-1">
                <div className="grow border-t border-slate-200" />
                <span className="mx-3 text-[11px] font-medium text-slate-400">অথবা ইমেইল দিয়ে</span>
                <div className="grow border-t border-slate-200" />
              </div>

              {mode !== 'reset' && (
                <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('login')}
                    className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      mode === 'login'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ইমেইল লগইন
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('signup')}
                    className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      mode === 'signup'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    নতুন অ্যাকাউন্ট (যাচাইসহ)
                  </button>
                </div>
              )}

              <form onSubmit={handleFormSubmit} className="space-y-3">
                {mode === 'signup' && (
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1">
                      আপনার নাম
                    </label>
                    <div className="relative">
                      <UserIcon
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="যেমন: রাশেদুল ইসলাম"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
                    ইমেইল ঠিকানা
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
                </div>

                {mode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
                        পাসওয়ার্ড
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => handleModeSwitch('reset')}
                          className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
                        >
                          পাসওয়ার্ড ভুলে গেছেন?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-password"
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="কমপক্ষে ৬ অক্ষর"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSigningIn}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
                >
                  {isSigningIn && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {mode === 'signup'
                      ? 'অ্যাকাউন্ট খুলুন ও যাচাই লিংক পাঠান'
                      : mode === 'reset'
                        ? 'পাসওয়ার্ড রিসেট লিংক পাঠান'
                        : 'ইমেইল দিয়ে লগইন করুন'}
                  </span>
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('login')}
                    className="w-full text-center text-xs font-medium text-slate-600 hover:text-slate-900 py-1 cursor-pointer"
                  >
                    লগইন পেজে ফিরে যান
                  </button>
                )}
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface EmailVerificationBannerProps {
  email: string;
  onOpenModal: () => void;
}

export const EmailVerificationBanner: React.FC<EmailVerificationBannerProps> = ({
  email,
  onOpenModal,
}) => {
  const { resendVerification, refreshVerification, logout, authError, authNotice } = useAuth();
  const [checking, setChecking] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      await refreshVerification();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5 text-xs text-amber-950">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold text-sm text-amber-950">
          ইমেইল যাচাই (Verification) সম্পন্ন হয়নি
        </p>
        <button
          type="button"
          onClick={onOpenModal}
          className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
        >
          বিস্তারিত দেখুন
        </button>
      </div>
      <p className="leading-relaxed">
        <strong>{email}</strong> ঠিকানায় যাচাই লিংক পাঠানো হয়েছে। লিংকটি কনফার্ম না করা পর্যন্ত প্রশ্ন তৈরি বা ফাইল আপলোড করা যাবে না।
      </p>
      {authError && <p className="text-red-700 font-medium">{authError}</p>}
      {authNotice && <p className="text-emerald-800 font-medium">{authNotice}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={checking}
          onClick={() => void handleCheck()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
        >
          {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
          <span>যাচাই চেক করুন</span>
        </button>
        <button
          type="button"
          onClick={() => void resendVerification()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/60 px-3 py-1.5 text-xs font-semibold text-amber-950 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>আবার কোড/লিংক পাঠান</span>
        </button>
        <button
          type="button"
          onClick={() => void logout()}
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>লগআউট</span>
        </button>
      </div>
    </div>
  );
};
