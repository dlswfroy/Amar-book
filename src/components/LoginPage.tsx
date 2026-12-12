import React, { useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  FileUp,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

type AuthMode = 'login' | 'signup' | 'reset';

export const LoginPage: React.FC = () => {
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

  const showPendingVerification = Boolean(user && !isEmailVerified);

  const handleModeSwitch = (nextMode: AuthMode) => {
    clearAuthMessages();
    setMode(nextMode);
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
      await refreshVerification();
    } finally {
      setCheckingVerify(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
              ট
            </span>
            <span className="text-lg font-bold tracking-tight text-slate-900">টপগ্রেড টিউটোরিয়াল</span>
          </div>
          <PWAInstallButton />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Studio Introduction */}
          <section className="lg:col-span-6 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                NCTB প্রশ্নপত্র ও হ্যান্ড নোট ওয়ার্কস্পেস
              </p>
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight">
                আপনার নিজস্ব প্রশ্নপত্র ও সহজ সরল হ্যান্ড নোট প্ল্যাটফর্ম
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                মূল সাইটে প্রবেশ করতে অনুগ্রহ করে লগইন করুন। প্রতিটি ব্যবহারকারীর জন্য থাকবে সম্পূর্ণ আলাদা ও সুরক্ষিত ব্যক্তিগত পাতা।
              </p>
            </div>

            <div className="space-y-3.5 pt-2 border-t border-slate-200">
              <div className="flex items-start gap-3">
                <BookOpenCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">পরিষ্কার ফ্রেস ওয়ার্কস্পেস</h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    লগইন করার পর প্রতিটি ইউজার পাবেন সম্পূর্ণ খালি নতুন পাতা — আপনার নিজের তৈরি প্রশ্ন ও সমাধান ছাড়া অন্য কিছুই থাকবে না।
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <FileUp className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">PDF/ছবি সমাধান ও ডায়াগ্রাম</h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    যেকোনো প্রশ্ন বা বইয়ের পাতা আপলোড করে ধাপে ধাপে হ্যান্ড নোট তৈরি এবং PDF/Word ফরম্যাটে ডাউনলোড করুন।
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">ব্যক্তিগত ক্লাউড সংরক্ষণ</h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    ইমেইল যাচাইকৃত নিজস্ব অ্যাকাউন্টের মাধ্যমে আপনার সংরক্ষিত প্রশ্ন সেট যেকোনো ডিভাইস থেকে নিরাপদে ব্যবহার করুন।
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Right Auth Card */}
          <section className="lg:col-span-6">
            <div className="w-full max-w-md mx-auto rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="border-b border-slate-100 px-6 py-4 bg-slate-50/50">
                <h2 className="text-base font-bold text-slate-900">
                  {showPendingVerification
                    ? 'ইমেইল যাচাই সম্পন্ন করুন'
                    : mode === 'signup'
                      ? 'নতুন অ্যাকাউন্ট তৈরি করুন'
                      : mode === 'reset'
                        ? 'পাসওয়ার্ড রিসেট করুন'
                        : 'মূল সাইটে প্রবেশ করতে লগইন করুন'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {showPendingVerification
                    ? 'ইমেইল কনফার্ম করার পরই আপনার ব্যক্তিগত ওয়ার্কস্পেস চালু হবে'
                    : 'Google অথবা যাচাইকৃত ইমেইল ও পাসওয়ার্ড দিয়ে প্রবেশ করুন'}
                </p>
              </div>

              <div className="p-6 space-y-4">
                {authError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed"
                  >
                    {authError}
                  </div>
                )}

                {authNotice && (
                  <div
                    role="status"
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 leading-relaxed"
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
                        ক্লিক করার পর নিচের <strong>"যাচাই সম্পন্ন হয়েছে"</strong> বাটনে চাপ দিন।
                      </p>
                    </div>

                    <div className="space-y-2.5">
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
                      onClick={() => void signInGoogle()}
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
                      <span className="mx-3 text-[11px] font-medium text-slate-400">
                        অথবা ইমেইল দিয়ে
                      </span>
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
                          <label htmlFor="login-name" className="block text-xs font-medium text-slate-700 mb-1">
                            আপনার নাম
                          </label>
                          <div className="relative">
                            <UserIcon
                              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                              aria-hidden="true"
                            />
                            <input
                              id="login-name"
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
                        <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1">
                          ইমেইল ঠিকানা
                        </label>
                        <div className="relative">
                          <Mail
                            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                          <input
                            id="login-email"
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
                            <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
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
                              id="login-password"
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
          </section>
        </div>
      </main>

      <OfflineIndicator />
    </div>
  );
};
