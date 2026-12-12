import { useEffect, useState } from 'react';
import { Cloud, FileDown, Loader2, LogIn, LogOut, X } from 'lucide-react';
import { FileSolverForm } from './components/FileSolverForm';
import { GeneratorForm } from './components/GeneratorForm';
import { PaperPreview } from './components/PaperPreview';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SavedPapersView } from './components/SavedPapersView';
import { useAuth } from './contexts/AuthContext';
import { SAMPLE_QUESTION_PAPER } from './data/samplePaper';
import { deleteUserPaper, fetchUserPapers, saveUserPaper } from './firebase';
import { downloadQuestionPaperPdf } from './utils/exportPdf';
import type {
  GeneratePaperRequest,
  GeneratedQuestionPaper,
  QuestionViewMode,
  SolveFileRequest,
} from './types/question';

const STORAGE_KEY = 'prashnapatra_studio_saved_v1';

type ActiveTab = 'studio' | 'handnotes' | 'saved';

function readLocalPapers(): GeneratedQuestionPaper[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return [SAMPLE_QUESTION_PAPER];
}

export default function App() {
  const { user, authReady, isSigningIn, authError, signIn, logout, clearAuthError } = useAuth();

  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [deckMode, setDeckMode] = useState<'generate' | 'upload'>('generate');
  const [viewMode, setViewMode] = useState<QuestionViewMode>('combined');
  const [savedPapers, setSavedPapers] = useState<GeneratedQuestionPaper[]>(readLocalPapers);

  const [activePaper, setActivePaper] = useState<GeneratedQuestionPaper>(
    () => readLocalPapers()[0] || SAMPLE_QUESTION_PAPER
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Local fallback persistence when signed out
  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(savedPapers.slice(0, 15)));
      } catch {
        // Ignore quota errors
      }
    }
  }, [savedPapers, user]);

  // Load user-scoped papers from Firestore on login
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      const local = readLocalPapers();
      setSavedPapers(local);
      setActivePaper((prev) =>
        local.some((p) => p.id === prev.id) ? prev : local[0] || SAMPLE_QUESTION_PAPER
      );
      return;
    }

    let cancelled = false;
    setIsSyncingCloud(true);
    fetchUserPapers(user.uid)
      .then((cloudPapers) => {
        if (cancelled) return;
        const nextList = cloudPapers.length > 0 ? cloudPapers : [SAMPLE_QUESTION_PAPER];
        setSavedPapers(nextList);
        setActivePaper((prev) => {
          if (cloudPapers.length > 0 && prev.id === SAMPLE_QUESTION_PAPER.id) {
            return cloudPapers[0];
          }
          return nextList.some((p) => p.id === prev.id) ? prev : nextList[0];
        });
      })
      .catch((err) => {
        console.error('Cloud load error:', err);
      })
      .finally(() => {
        if (!cancelled) setIsSyncingCloud(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  async function postJsonApi<T>(url: string, body: unknown, fallbackMessage: string): Promise<T> {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const rawText = await res.text();
    let parsed: Record<string, any> | null = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        throw new Error(parsed.error);
      }
      if (res.status === 404) {
        throw new Error(
          'API সার্ভার খুঁজে পাওয়া যায়নি (404)। নতুন কোড GitHub-এ পুশ করে Vercel-এ পুনরায় Deploy করুন এবং GEMINI_API_KEY সেট করা আছে কিনা দেখুন।'
        );
      }
      if (res.status === 413) {
        throw new Error(
          'আপলোড করা ফাইলের সাইজ সার্ভারের সীমার (৪.৫ MB) চেয়ে বেশি। অনুগ্রহ করে ছোট ফাইল বা কম সংখ্যক ছবি দিন।'
        );
      }
      if (res.status === 502 || res.status === 504) {
        throw new Error(
          'সার্ভার থেকে উত্তর আসতে বেশি সময় লাগছে। অনুগ্রহ করে কম সংখ্যক প্রশ্ন বা ছোট ফাইল দিয়ে আবার চেষ্টা করুন।'
        );
      }
      throw new Error(fallbackMessage);
    }

    if (!parsed) {
      throw new Error(fallbackMessage);
    }

    return parsed as T;
  }

  const persistPaper = async (paper: GeneratedQuestionPaper) => {
    setActivePaper(paper);
    setSavedPapers((prev) => [paper, ...prev.filter((p) => p.id !== paper.id)]);

    if (user) {
      try {
        await saveUserPaper(user, paper);
      } catch (err) {
        console.error('Failed to save paper to Firestore:', err);
      }
    }
  };

  const handleGenerate = async (req: GeneratePaperRequest) => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const generated = await postJsonApi<GeneratedQuestionPaper>(
        '/api/questions/generate',
        req,
        'প্রশ্ন তৈরি করতে সমস্যা হয়েছে।'
      );
      await persistPaper(generated);
      setActiveTab('studio');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'সার্ভারের সাথে সংযোগে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSolveFiles = async (req: SolveFileRequest) => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const solved = await postJsonApi<GeneratedQuestionPaper>(
        '/api/questions/solve-file',
        req,
        'ফাইল থেকে হ্যান্ড নোট তৈরি করতে সমস্যা হয়েছে।'
      );
      await persistPaper(solved);
      setViewMode('combined');
      setActiveTab('studio');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ফাইল আপলোড বা বিশ্লেষণে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleTabSwitch = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === 'handnotes') {
      setViewMode('handnote');
    } else if (tab === 'studio' && viewMode === 'handnote') {
      setViewMode('combined');
    }
  };

  const handleDeletePaper = (id: string) => {
    setSavedPapers((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activePaper.id === id) {
        setActivePaper(next[0] || SAMPLE_QUESTION_PAPER);
      }
      return next;
    });

    if (user && id !== SAMPLE_QUESTION_PAPER.id) {
      void deleteUserPaper(user.uid, id).catch((err) => {
        console.error('Failed to delete paper from Firestore:', err);
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract (responsive 2-row on mobile so tabs never clip) */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="max-w-[1400px] mx-auto px-3 sm:px-6 md:h-16 py-2 md:py-0 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5 md:gap-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleTabSwitch('studio');
            }}
            className="order-1 text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            প্রশ্নপত্র স্টুডিও
          </a>

          <nav className="order-3 w-full md:order-2 md:w-auto border-t border-slate-100 md:border-t-0 pt-1.5 md:pt-0 flex items-center justify-around md:justify-center md:gap-6 text-xs sm:text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => handleTabSwitch('studio')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'studio'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              প্রশ্ন তৈরি
            </button>
            <button
              type="button"
              onClick={() => handleTabSwitch('handnotes')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'handnotes'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              হ্যান্ড নোট উত্তর
            </button>
            <button
              type="button"
              onClick={() => handleTabSwitch('saved')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'saved'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              সংরক্ষিত সেট
            </button>
          </nav>

          <div className="order-2 md:order-3 flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />

            {authReady && (
              user ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'User'}
                      className="w-5 h-5 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="hidden sm:inline text-xs font-medium text-slate-700 max-w-[90px] truncate">
                    {user.displayName?.split(' ')[0] || 'অ্যাকাউন্ট'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="p-1 text-slate-500 hover:text-red-600 rounded transition-colors cursor-pointer"
                    title="লগআউট করুন"
                    aria-label="লগআউট করুন"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => void signIn()}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSigningIn ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  )}
                  <span>লগইন</span>
                </button>
              )
            )}

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={async () => {
                try {
                  setIsExportingPdf(true);
                  await downloadQuestionPaperPdf(activePaper, viewMode);
                } finally {
                  setIsExportingPdf(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">PDF ডাউনলোড</span>
              <span className="sm:hidden">PDF</span>
            </button>
          </div>
        </div>
      </header>

      {authError && (
        <div className="no-print max-w-[1400px] w-full mx-auto px-4 sm:px-6 pt-3">
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
          >
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              className="text-red-500 hover:text-red-800 shrink-0 cursor-pointer"
              aria-label="বন্ধ করুন"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main id="top" className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'saved' ? (
          <SavedPapersView
            papers={savedPapers}
            activePaperId={activePaper.id}
            onSelectPaper={(paper) => {
              setActivePaper(paper);
              setActiveTab('studio');
            }}
            onDeletePaper={handleDeletePaper}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Control Deck */}
            <aside className="no-print lg:col-span-4 xl:col-span-4 lg:sticky lg:top-20 space-y-3">
              {authReady && (
                user ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900">
                    <span className="flex items-center gap-1.5 font-medium truncate">
                      <Cloud className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {isSyncingCloud
                          ? 'ক্লাউড থেকে সিঙ্ক হচ্ছে...'
                          : `${user.displayName || user.email} — ক্লাউডে সংরক্ষিত হচ্ছে`}
                      </span>
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700 shadow-xs">
                    <span className="leading-snug">
                      নিজস্ব প্রশ্ন ও সমাধান ক্লাউডে সংরক্ষণ করতে লগইন করুন
                    </span>
                    <button
                      type="button"
                      disabled={isSigningIn}
                      onClick={() => void signIn()}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <LogIn className="w-3 h-3" aria-hidden="true" />
                      <span>Google লগইন</span>
                    </button>
                  </div>
                )
              )}

              <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setDeckMode('generate');
                  }}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    deckMode === 'generate'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  নতুন প্রশ্ন তৈরি
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setDeckMode('upload');
                  }}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    deckMode === 'upload'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ফাইল (PDF/ছবি) সমাধান
                </button>
              </div>

              {deckMode === 'generate' ? (
                <GeneratorForm
                  onGenerate={handleGenerate}
                  isLoading={isLoading}
                  errorMessage={errorMessage}
                />
              ) : (
                <FileSolverForm
                  onSolveFiles={handleSolveFiles}
                  isLoading={isLoading}
                  errorMessage={errorMessage}
                />
              )}
            </aside>

            {/* Right Interactive Document Stage */}
            <section className="lg:col-span-8 xl:col-span-8 min-w-0">
              <PaperPreview
                paper={activePaper}
                viewMode={viewMode}
                onChangeViewMode={setViewMode}
                isGenerating={isLoading}
              />
            </section>
          </div>
        )}
      </main>
      <OfflineIndicator />
    </div>
  );
}
