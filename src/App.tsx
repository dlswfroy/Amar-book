import { useEffect, useState } from 'react';
import {
  Ban,
  BookOpenCheck,
  Clock3,
  Cloud,
  FileDown,
  FolderOpen,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { FileSolverForm } from './components/FileSolverForm';
import { GeneratorForm, type FormAccessRestriction } from './components/GeneratorForm';
import { LectureSheetView } from './components/LectureSheetView';
import { LoginPage } from './components/LoginPage';
import { PaperPreview } from './components/PaperPreview';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { QuestionBankView } from './components/QuestionBankView';
import { QuizTakeView } from './components/QuizTakeView';
import { SavedPapersView } from './components/SavedPapersView';
import { ScriptGraderView } from './components/ScriptGraderView';
import { useAuth } from './contexts/AuthContext';
import { detectPaperPattern } from './data/curriculum';
import {
  deleteQuestionBankItem,
  deleteUserPaper,
  fetchQuestionBank,
  fetchUserPapers,
  saveToQuestionBank,
  saveUserPaper,
  updateUserPaper,
} from './firebase';
import type {
  CreativeQuestion,
  EnglishSpecializedItem,
  GeneratePaperRequest,
  GeneratedQuestionPaper,
  McqQuestion,
  QuestionBankItem,
  QuestionViewMode,
  RegenerateQuestionKind,
  ShortQuestion,
  SolveFileRequest,
} from './types/question';
import { toBnDigits } from './utils/bengali';
import { downloadQuestionPaperPdf } from './utils/exportPdf';

type ActiveTab = 'studio' | 'handnotes' | 'bank' | 'saved' | 'lectureSheet' | 'admin';

export default function App() {
  const {
    user,
    isEmailVerified,
    userProfile,
    profileReady,
    isAdmin,
    authReady,
    authError,
    authNotice,
    recheckApproval,
    logout,
    clearAuthMessages,
  } = useAuth();

  const [publicQuizId, setPublicQuizId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('quiz');
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [deckMode, setDeckMode] = useState<'generate' | 'upload'>('generate');
  const [uploadSubMode, setUploadSubMode] = useState<'solve' | 'grade'>('solve');
  const [viewMode, setViewMode] = useState<QuestionViewMode>('combined');
  const [savedPapers, setSavedPapers] = useState<GeneratedQuestionPaper[]>([]);
  const [questionBank, setQuestionBank] = useState<QuestionBankItem[]>([]);
  const [activePaper, setActivePaper] = useState<GeneratedQuestionPaper | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [regeneratingKey, setRegeneratingKey] = useState<string | null>(null);
  const [generationProgress, setGenerationProgress] = useState<{ done: number; total: number } | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [checkingApproval, setCheckingApproval] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canUseGenerate = Boolean(
    isAdmin || (userProfile && !userProfile.isBlocked && userProfile.canGenerate)
  );
  const canUseUpload = Boolean(
    isAdmin || (userProfile && !userProfile.isBlocked && userProfile.canUploadFile)
  );
  const isApproved = canUseGenerate || canUseUpload;

  const effectiveDeckMode: 'generate' | 'upload' =
    deckMode === 'upload' && canUseUpload
      ? 'upload'
      : canUseGenerate
        ? 'generate'
        : 'upload';

  // If user logs out or switches away from admin privileges, return cleanly to studio
  useEffect(() => {
    if (activeTab === 'admin' && !isAdmin) {
      setActiveTab('studio');
    }
  }, [activeTab, isAdmin]);

  // Keep deckMode aligned with granted permissions
  useEffect(() => {
    if (deckMode === 'generate' && !canUseGenerate && canUseUpload) {
      setDeckMode('upload');
    } else if (deckMode === 'upload' && !canUseUpload && canUseGenerate) {
      setDeckMode('generate');
    }
  }, [deckMode, canUseGenerate, canUseUpload]);

  // Isolate each user's workspace: reset state on logout/unapproved and load only approved user's saved papers & bank
  useEffect(() => {
    if (!authReady) return;
    if (!user || !isEmailVerified || !isApproved) {
      setSavedPapers([]);
      setQuestionBank([]);
      setActivePaper(null);
      setActiveTab('studio');
      setErrorMessage(null);
      return;
    }

    let cancelled = false;
    setSavedPapers([]);
    setQuestionBank([]);
    setActivePaper(null);
    setErrorMessage(null);
    setIsSyncingCloud(true);

    Promise.all([
      fetchUserPapers(user.uid),
      fetchQuestionBank(user.uid).catch(() => [] as QuestionBankItem[]),
    ])
      .then(([cloudPapers, bankItems]) => {
        if (cancelled) return;
        setSavedPapers(cloudPapers);
        setQuestionBank(bankItems);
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
  }, [authReady, user?.uid, isEmailVerified, isApproved]);

  // 0. Public Student Online Quiz View (?quiz=<quizId>) before auth gate
  if (publicQuizId) {
    return (
      <QuizTakeView
        quizId={publicQuizId}
        onExitQuiz={() => {
          setPublicQuizId(null);
          if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.delete('quiz');
            window.history.replaceState({}, '', url.pathname + url.search);
          }
        }}
      />
    );
  }

  // 1. Initial auth hydration loader
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-600" aria-hidden="true" />
          <p className="text-sm font-medium">টপগ্রেড টিউটোরিয়াল চালু হচ্ছে...</p>
        </div>
      </div>
    );
  }

  // 2. Strict Login / Email Verification Gate Page (hide main site completely until verified login)
  if (!user || !isEmailVerified) {
    return <LoginPage />;
  }

  // 3. Profile permission hydration loader (never flash main workspace before verifying access)
  if (!isAdmin && !profileReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-600" aria-hidden="true" />
          <p className="text-sm font-medium">আপনার অ্যাকাউন্টের অনুমোদন যাচাই হচ্ছে...</p>
        </div>
      </div>
    );
  }

  // 4. Blocked Account Gate
  if (!isAdmin && userProfile?.isBlocked) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-red-200 bg-white p-6 shadow-xs text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
            <Ban className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-slate-900">অ্যাকাউন্ট সাময়িকভাবে স্থগিত</h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              অ্যাডমিন আপনার অ্যাকাউন্টটির ({user.email}) অ্যাক্সেস সাময়িকভাবে বন্ধ করেছেন।
              বিস্তারিত জানতে অ্যাডমিনের সাথে যোগাযোগ করুন।
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>লগআউট করুন</span>
          </button>
        </div>
      </div>
    );
  }

  // 5. Strict Site-Entry Admin Approval Gate (unapproved users stay completely outside the main site)
  if (!isApproved) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-amber-200 bg-white p-6 shadow-xs space-y-4">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
              <Clock3 className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-slate-900">অ্যাডমিন অনুমোদনের অপেক্ষায়</h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                আপনার ইমেইল যাচাই সম্পন্ন হয়েছে, কিন্তু মূল সাইটে প্রবেশের জন্য অ্যাডমিনের অনুমতি প্রয়োজন।
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center">
            <p className="text-[11px] text-slate-500">আপনার লগইনকৃত ইমেইল</p>
            <p className="text-xs font-mono font-semibold text-slate-900 mt-0.5 break-all">
              {user.email}
            </p>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed text-center">
            অ্যাডমিন আপনার ইমেইলটি অনুমোদন করার সাথে সাথেই স্বয়ংক্রিয়ভাবে মূল পাতা খুলে যাবে।
          </p>

          {authNotice && (
            <div
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 text-center"
            >
              {authNotice}
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 text-center"
            >
              {authError}
            </div>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={checkingApproval}
              onClick={async () => {
                setCheckingApproval(true);
                try {
                  await recheckApproval();
                } finally {
                  setCheckingApproval(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {checkingApproval ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
              )}
              <span>অনুমোদন চেক করুন</span>
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>অন্য অ্যাকাউন্ট দিয়ে লগইন (লগআউট)</span>
            </button>
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  const getActionRestriction = (action: 'generate' | 'upload'): FormAccessRestriction | null => {
    if (isAdmin) return null;
    if (!profileReady) {
      return {
        reason: 'আপনার অ্যাকাউন্টের অনুমতি যাচাই করা হচ্ছে...',
      };
    }
    if (!userProfile) {
      return {
        reason: 'অ্যাকাউন্টের অনুমতি পাওয়া যায়নি। পেজ রিলোড করে আবার চেষ্টা করুন।',
        actionLabel: 'রিলোড করুন',
        onAction: () => window.location.reload(),
      };
    }
    if (userProfile.isBlocked) {
      return {
        reason: 'অ্যাডমিন আপনার অ্যাকাউন্টটি সাময়িকভাবে স্থগিত (Block) করেছেন।',
      };
    }
    if (action === 'generate' && !userProfile.canGenerate) {
      return {
        reason: 'নতুন প্রশ্ন তৈরি করার অনুমতি আপনার অ্যাকাউন্টে বর্তমানে বন্ধ আছে। অ্যাডমিনের অনুমোদনের জন্য অপেক্ষা করুন।',
      };
    }
    if (action === 'upload' && !userProfile.canUploadFile) {
      return {
        reason: 'ফাইল আপলোড করে সমাধান করার অনুমতি আপনার অ্যাকাউন্টে বর্তমানে বন্ধ আছে। অ্যাডমিনের অনুমোদনের জন্য অপেক্ষা করুন।',
      };
    }
    return null;
  };

  const generateRestriction = getActionRestriction('generate');
  const uploadRestriction = getActionRestriction('upload');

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

    try {
      await saveUserPaper(user, paper);
    } catch (err) {
      console.error('Failed to save paper to Firestore:', err);
    }
  };

  const splitBatchCounts = (total: number, maxPerBatch: number): number[] => {
    const out: number[] = [];
    let remaining = total;
    while (remaining > 0) {
      const take = Math.min(remaining, maxPerBatch);
      out.push(take);
      remaining -= take;
    }
    return out;
  };

  const handleGenerate = async (req: GeneratePaperRequest) => {
    if (generateRestriction) {
      setErrorMessage(generateRestriction.reason);
      return;
    }

    const paperPattern = detectPaperPattern(req.subject);
    const allowsCq = paperPattern === 'standard' || paperPattern === 'bangla_1st';
    const usesSpecialItems =
      paperPattern === 'bangla_2nd' ||
      paperPattern === 'english_1st' ||
      paperPattern === 'english_2nd';

    const effectiveCq = allowsCq ? req.cqCount : 0;
    const effectiveSpecial = usesSpecialItems ? req.englishItemCount : 0;
    const normalizedReq: GeneratePaperRequest = {
      ...req,
      cqCount: effectiveCq,
      englishItemCount: effectiveSpecial,
    };
    const totalRequested = effectiveCq + req.shortCount + req.mcqCount + effectiveSpecial;

    setIsLoading(true);
    setErrorMessage(null);
    setGenerationProgress(null);

    try {
      const isSingleFastBatch =
        effectiveCq <= 3 &&
        req.shortCount <= 12 &&
        req.mcqCount <= 20 &&
        effectiveSpecial <= 15 &&
        totalRequested <= 20;

      if (isSingleFastBatch) {
        const generated = await postJsonApi<GeneratedQuestionPaper>(
          '/api/questions/generate',
          { ...normalizedReq, compactMode: true },
          'প্রশ্ন তৈরি করতে সমস্যা হয়েছে।'
        );
        await persistPaper(generated);
        setActiveTab('studio');
        return;
      }

      type BatchCounts = {
        cqCount: number;
        shortCount: number;
        mcqCount: number;
        englishItemCount: number;
      };
      const batches: BatchCounts[] = [];
      for (const c of splitBatchCounts(effectiveCq, 3)) {
        batches.push({ cqCount: c, shortCount: 0, mcqCount: 0, englishItemCount: 0 });
      }
      for (const s of splitBatchCounts(req.shortCount, 12)) {
        batches.push({ cqCount: 0, shortCount: s, mcqCount: 0, englishItemCount: 0 });
      }
      for (const m of splitBatchCounts(req.mcqCount, 20)) {
        batches.push({ cqCount: 0, shortCount: 0, mcqCount: m, englishItemCount: 0 });
      }
      for (const e of splitBatchCounts(effectiveSpecial, 15)) {
        batches.push({ cqCount: 0, shortCount: 0, mcqCount: 0, englishItemCount: e });
      }

      const paperId = `paper-${Date.now()}`;
      const createdAt = new Date().toISOString();
      const results: Array<GeneratedQuestionPaper | null> = new Array(batches.length).fill(null);

      setActivePaper(null);
      setActiveTab('studio');
      setGenerationProgress({ done: 0, total: totalRequested });

      const buildMergedPaper = (): GeneratedQuestionPaper | null => {
        const completed = results.filter((r): r is GeneratedQuestionPaper => r !== null);
        if (completed.length === 0) return null;

        const first = completed[0];
        const cqQuestions = completed
          .flatMap((p) => p.cqQuestions)
          .map((q, idx) => ({ ...q, number: idx + 1 }));
        const shortQuestions = completed
          .flatMap((p) => p.shortQuestions)
          .map((q, idx) => ({ ...q, number: idx + 1 }));
        const mcqQuestions = completed
          .flatMap((p) => p.mcqQuestions)
          .map((q, idx) => ({ ...q, number: idx + 1 }));
        const englishItems = completed
          .flatMap((p) => p.englishItems)
          .map((q, idx) => ({ ...q, number: idx + 1 }));

        const allItems = [...cqQuestions, ...shortQuestions, ...mcqQuestions, ...englishItems];
        const actualTotal = allItems.length || 1;
        const easyCount = allItems.filter((i) => i.difficulty === 'সহজ').length;
        const mediumCount = allItems.filter((i) => i.difficulty === 'মধ্যমান').length;
        const hardCount = allItems.filter((i) => i.difficulty === 'কঠিন').length;
        const diagramCount = [...cqQuestions, ...shortQuestions, ...mcqQuestions].filter((i) =>
          Boolean(i.svgDiagram)
        ).length;

        const totalMarks =
          cqQuestions.reduce(
            (acc, q) => acc + q.subQuestions.reduce((s, sq) => s + sq.marks, 0),
            0
          ) +
          shortQuestions.reduce((acc, q) => acc + q.marks, 0) +
          mcqQuestions.length +
          englishItems.reduce((acc, i) => acc + i.marks, 0);

        return {
          ...first,
          id: paperId,
          createdAt,
          totalMarks,
          summary: {
            easyCount,
            mediumCount,
            hardCount,
            easyPercent: Math.round((easyCount / actualTotal) * 100),
            mediumPercent: Math.round((mediumCount / actualTotal) * 100),
            hardPercent: Math.round((hardCount / actualTotal) * 100),
            diagramCount,
            totalQuestions: actualTotal,
            diagramPercent: Math.round((diagramCount / actualTotal) * 100),
          },
          cqQuestions,
          shortQuestions,
          mcqQuestions,
          englishItems,
        };
      };

      let cursor = 0;
      const concurrency = Math.min(4, batches.length);

      const worker = async () => {
        while (cursor < batches.length) {
          const idx = cursor++;
          const batch = batches[idx];
          const batchPaper = await postJsonApi<GeneratedQuestionPaper>(
            '/api/questions/generate',
            {
              ...normalizedReq,
              cqCount: batch.cqCount,
              shortCount: batch.shortCount,
              mcqCount: batch.mcqCount,
              englishItemCount: batch.englishItemCount,
              compactMode: true,
              batchIndex: idx + 1,
              totalBatches: batches.length,
            },
            'প্রশ্ন তৈরি করতে সমস্যা হয়েছে।'
          );
          results[idx] = batchPaper;

          const merged = buildMergedPaper();
          if (merged) {
            const doneCount =
              merged.cqQuestions.length +
              merged.shortQuestions.length +
              merged.mcqQuestions.length +
              merged.englishItems.length;
            setGenerationProgress({
              done: Math.min(totalRequested, doneCount),
              total: totalRequested,
            });
            setActivePaper(merged);
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));

      const finalPaper = buildMergedPaper();
      if (!finalPaper) {
        throw new Error('প্রশ্ন তৈরি করা সম্ভব হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
      }
      await persistPaper(finalPaper);
      setActiveTab('studio');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'সার্ভারের সাথে সংযোগে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
    } finally {
      setIsLoading(false);
      setGenerationProgress(null);
    }
  };

  const handleSolveFiles = async (req: SolveFileRequest) => {
    if (uploadRestriction) {
      setErrorMessage(uploadRestriction.reason);
      return;
    }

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
      if (activePaper?.id === id) {
        setActivePaper(null);
      }
      return next;
    });

    void deleteUserPaper(user.uid, id).catch((err) => {
      console.error('Failed to delete paper from Firestore:', err);
    });
  };

  const handleUpdatePaper = async (updated: GeneratedQuestionPaper) => {
    setActivePaper(updated);
    setSavedPapers((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    try {
      await updateUserPaper(user, updated);
    } catch (err) {
      console.error('Failed to update paper in Firestore:', err);
    }
  };

  const handleRegenerateItem = async (kind: RegenerateQuestionKind, index: number) => {
    if (!activePaper) return;
    const key = `${kind}-${index}`;
    setRegeneratingKey(key);
    setErrorMessage(null);

    try {
      let difficulty = activePaper.cqQuestions[index]?.difficulty;
      let previousPrompt = '';

      if (kind === 'cq') {
        const item = activePaper.cqQuestions[index];
        difficulty = item.difficulty;
        previousPrompt = item.stem;
      } else if (kind === 'short') {
        const item = activePaper.shortQuestions[index];
        difficulty = item.difficulty;
        previousPrompt = item.question;
      } else if (kind === 'mcq') {
        const item = activePaper.mcqQuestions[index];
        difficulty = item.difficulty;
        previousPrompt = item.question;
      } else {
        const item = activePaper.englishItems[index];
        difficulty = item.difficulty;
        previousPrompt = item.promptText;
      }

      const regenerated = await postJsonApi<{
        kind: RegenerateQuestionKind;
        item: CreativeQuestion | ShortQuestion | McqQuestion | EnglishSpecializedItem;
      }>(
        '/api/questions/regenerate-single',
        {
          kind,
          classLevel: activePaper.classLevel,
          subject: activePaper.subject,
          chapter: activePaper.chapter,
          difficulty,
          enableDiagrams: activePaper.isScience || activePaper.isMath,
          enableEquations: activePaper.isScience || activePaper.isMath,
          boardStyleMode: activePaper.boardStyleMode,
          previousPrompt,
        },
        'প্রশ্নটি পুনরায় তৈরি করতে সমস্যা হয়েছে।'
      );

      if (!regenerated?.item) {
        throw new Error('নতুন প্রশ্নের সঠিক ফরম্যাট পাওয়া যায়নি। আবার চেষ্টা করুন।');
      }

      const updated: GeneratedQuestionPaper = { ...activePaper };
      if (kind === 'cq') {
        const next = [...activePaper.cqQuestions];
        next[index] = { ...(regenerated.item as CreativeQuestion), number: index + 1 };
        updated.cqQuestions = next;
      } else if (kind === 'short') {
        const next = [...activePaper.shortQuestions];
        next[index] = { ...(regenerated.item as ShortQuestion), number: index + 1 };
        updated.shortQuestions = next;
      } else if (kind === 'mcq') {
        const next = [...activePaper.mcqQuestions];
        next[index] = { ...(regenerated.item as McqQuestion), number: index + 1 };
        updated.mcqQuestions = next;
      } else {
        const next = [...(activePaper.englishItems || [])];
        next[index] = { ...(regenerated.item as EnglishSpecializedItem), number: index + 1 };
        updated.englishItems = next;
      }

      const allItems = [
        ...updated.cqQuestions,
        ...updated.shortQuestions,
        ...updated.mcqQuestions,
        ...(updated.englishItems || []),
      ];
      const totalQ = allItems.length || 1;
      const easyCount = allItems.filter((i) => i.difficulty === 'সহজ').length;
      const mediumCount = allItems.filter((i) => i.difficulty === 'মধ্যমান').length;
      const hardCount = allItems.filter((i) => i.difficulty === 'কঠিন').length;
      const diagramCount = [
        ...updated.cqQuestions,
        ...updated.shortQuestions,
        ...updated.mcqQuestions,
      ].filter((i) => Boolean(i.svgDiagram)).length;

      updated.totalMarks =
        updated.cqQuestions.reduce(
          (acc, q) => acc + (q.subQuestions || []).reduce((s, sq) => s + sq.marks, 0),
          0
        ) +
        updated.shortQuestions.reduce((acc, q) => acc + q.marks, 0) +
        updated.mcqQuestions.length +
        (updated.englishItems || []).reduce((acc, i) => acc + i.marks, 0);

      updated.summary = {
        easyCount,
        mediumCount,
        hardCount,
        easyPercent: Math.round((easyCount / totalQ) * 100),
        mediumPercent: Math.round((mediumCount / totalQ) * 100),
        hardPercent: Math.round((hardCount / totalQ) * 100),
        diagramCount,
        totalQuestions: totalQ,
        diagramPercent: Math.round((diagramCount / totalQ) * 100),
      };

      await handleUpdatePaper(updated);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'প্রশ্নটি পরিবর্তন করা যায়নি। আবার চেষ্টা করুন।'
      );
    } finally {
      setRegeneratingKey(null);
    }
  };

  const handleSaveToBank = async (kind: RegenerateQuestionKind, index: number) => {
    if (!activePaper) return;

    let payload: CreativeQuestion | ShortQuestion | McqQuestion | EnglishSpecializedItem;
    let previewText = '';
    let difficulty = activePaper.cqQuestions[0]?.difficulty || 'মধ্যমান';
    let topicTag = activePaper.chapter;

    if (kind === 'cq') {
      const q = activePaper.cqQuestions[index];
      payload = q;
      previewText = q.stem;
      difficulty = q.difficulty;
      topicTag = q.topicTag || activePaper.chapter;
    } else if (kind === 'short') {
      const q = activePaper.shortQuestions[index];
      payload = q;
      previewText = q.question;
      difficulty = q.difficulty;
      topicTag = q.topicTag || activePaper.chapter;
    } else if (kind === 'mcq') {
      const q = activePaper.mcqQuestions[index];
      payload = q;
      previewText = q.question;
      difficulty = q.difficulty;
      topicTag = q.topicTag || activePaper.chapter;
    } else {
      const q = activePaper.englishItems[index];
      payload = q;
      previewText = `${q.category}: ${q.promptText}`;
      difficulty = q.difficulty;
      topicTag = q.subType || q.category;
    }

    const bankItem: QuestionBankItem = {
      id: `bank-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      classLevel: activePaper.classLevel,
      subject: activePaper.subject,
      chapter: activePaper.chapter,
      difficulty,
      topicTag,
      previewText,
      payload,
      createdAt: new Date().toISOString(),
    };

    try {
      const saved = await saveToQuestionBank(user, bankItem);
      setQuestionBank((prev) => [saved, ...prev]);
    } catch (err) {
      console.error('Failed to save question bank item:', err);
    }
  };

  const handleDeleteBankItem = (itemId: string) => {
    setQuestionBank((prev) => prev.filter((item) => item.id !== itemId));
    void deleteQuestionBankItem(user.uid, itemId).catch((err) => {
      console.error('Failed to delete bank item:', err);
    });
  };

  const userFirstName = user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'ব্যবহারকারী';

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
            টপগ্রেড টিউটোরিয়াল
          </a>

          <nav className="order-3 w-full md:order-2 md:w-auto border-t border-slate-100 md:border-t-0 pt-1.5 md:pt-0 flex flex-wrap md:flex-nowrap items-center justify-around md:justify-center gap-x-3 gap-y-1 md:gap-6 text-xs sm:text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => handleTabSwitch('studio')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'studio'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              {canUseGenerate ? 'প্রশ্ন তৈরি' : 'ফাইল সমাধান'}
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
              onClick={() => handleTabSwitch('bank')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'bank'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              প্রশ্নব্যাংক ({toBnDigits(questionBank.length)})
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
              সংরক্ষিত সেট ({toBnDigits(savedPapers.length)})
            </button>
            <button
              type="button"
              onClick={() => handleTabSwitch('lectureSheet')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'lectureSheet'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              লেকচার সিট
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleTabSwitch('admin')}
                className={`inline-flex items-center gap-1 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'admin'
                    ? 'border-emerald-600 text-emerald-800 font-semibold'
                    : 'border-transparent text-emerald-700 hover:text-emerald-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ইউজার ও নিয়ন্ত্রণ</span>
              </button>
            )}
          </nav>

          <div className="order-2 md:order-3 flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />

            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  className="w-5 h-5 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                  {userFirstName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="hidden sm:inline text-xs font-medium text-slate-700 max-w-[95px] truncate">
                {userFirstName}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:text-red-600 rounded transition-colors cursor-pointer"
                title="লগআউট করুন"
                aria-label="লগআউট করুন"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">লগআউট</span>
              </button>
            </div>

            {activePaper && (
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
            )}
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
              onClick={clearAuthMessages}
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
        {activeTab === 'admin' && isAdmin ? (
          <AdminDashboardView />
        ) : activeTab === 'bank' ? (
          <QuestionBankView
            items={questionBank}
            onDeleteItem={handleDeleteBankItem}
            onAssemblePaper={(assembledPaper) => {
              void persistPaper(assembledPaper);
              setViewMode('combined');
              setActiveTab('studio');
            }}
          />
        ) : activeTab === 'saved' ? (
          <SavedPapersView
            papers={savedPapers}
            activePaperId={activePaper?.id || ''}
            onSelectPaper={(paper) => {
              setActivePaper(paper);
              setActiveTab('studio');
            }}
            onDeletePaper={handleDeletePaper}
          />
        ) : activeTab === 'lectureSheet' ? (
          <LectureSheetView />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Control Deck */}
            <aside className="no-print lg:col-span-4 xl:col-span-4 lg:sticky lg:top-20 space-y-3">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900">
                <span className="flex items-center gap-1.5 font-medium truncate">
                  <Cloud className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {isSyncingCloud
                      ? 'আপনার সংরক্ষিত ডেটা লোড হচ্ছে...'
                      : `${userFirstName}-এর ব্যক্তিগত ওয়ার্কস্পেস`}
                  </span>
                </span>
              </div>

              {canUseGenerate && canUseUpload && (
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage(null);
                      setDeckMode('generate');
                    }}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      effectiveDeckMode === 'generate'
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
                      effectiveDeckMode === 'upload'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ফাইল ও খাতা মূল্যায়ন
                  </button>
                </div>
              )}

              {effectiveDeckMode === 'upload' && canUseUpload && (
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-emerald-200 bg-emerald-50/60 p-1">
                  <button
                    type="button"
                    onClick={() => setUploadSubMode('solve')}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      uploadSubMode === 'solve'
                        ? 'bg-emerald-600 text-white'
                        : 'text-emerald-900 hover:bg-emerald-100'
                    }`}
                  >
                    ফাইল থেকে সমাধান
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadSubMode('grade')}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      uploadSubMode === 'grade'
                        ? 'bg-emerald-600 text-white'
                        : 'text-emerald-900 hover:bg-emerald-100'
                    }`}
                  >
                    AI খাতা মূল্যায়ন
                  </button>
                </div>
              )}

              {effectiveDeckMode === 'generate' && canUseGenerate ? (
                <GeneratorForm
                  onGenerate={handleGenerate}
                  isLoading={isLoading}
                  errorMessage={errorMessage}
                  accessRestriction={generateRestriction}
                />
              ) : canUseUpload && uploadSubMode === 'solve' ? (
                <FileSolverForm
                  onSolveFiles={handleSolveFiles}
                  isLoading={isLoading}
                  errorMessage={errorMessage}
                  accessRestriction={uploadRestriction}
                />
              ) : canUseUpload && uploadSubMode === 'grade' ? (
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 shadow-xs">
                  <h3 className="text-sm font-bold text-slate-900">AI খাতা মূল্যায়ন নির্দেশিকা</h3>
                  <ul className="text-xs text-slate-600 leading-relaxed space-y-1.5 list-disc list-inside">
                    <li><strong>প্রশ্ন আপলোড ও সেভ:</strong> ডান পাশের "প্রশ্ন আপলোড ও সেভ" ট্যাবে গিয়ে শ্রেণি ও বিষয় অনুযায়ী একাধিক প্রশ্নপত্র সংরক্ষণ করুন।</li>
                    <li><strong>প্রশ্ন সিলেক্ট করে মূল্যায়ন:</strong> খাতা স্ক্যানের সময় শ্রেণি, বিষয়, রোল ও সংরক্ষিত প্রশ্ন নির্বাচন করলে AI হুবহু ওই প্রশ্ন অনুযায়ী খাতা দেখবে।</li>
                    <li><strong>রোল অনুযায়ী সংরক্ষণ:</strong> প্রতিটি মূল্যায়নকৃত খাতা শ্রেণি, বিষয় ও রোল নম্বর অনুযায়ী স্বয়ংক্রিয়ভাবে সেভ থাকে।</li>
                  </ul>
                </div>
              ) : null}
            </aside>

            {/* Right Interactive Document Stage */}
            <section className="lg:col-span-8 xl:col-span-8 min-w-0">
              {effectiveDeckMode === 'upload' && uploadSubMode === 'grade' && canUseUpload ? (
                <ScriptGraderView
                  accessRestriction={uploadRestriction}
                  savedPapers={savedPapers}
                />
              ) : isLoading && !activePaper ? (
                <div className="rounded-xl border border-slate-200 bg-white p-12 text-center shadow-xs space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin text-emerald-600 mx-auto" aria-hidden="true" />
                  <h2 className="text-base font-bold text-slate-900">
                    {effectiveDeckMode === 'upload'
                      ? 'আপলোডকৃত ফাইল বিশ্লেষণ ও হ্যান্ড নোট তৈরি হচ্ছে...'
                      : generationProgress
                        ? `দ্রুত প্যারালাল প্রশ্ন তৈরি হচ্ছে (${toBnDigits(generationProgress.done)} / ${toBnDigits(generationProgress.total)}টি)...`
                        : 'আপনার প্রশ্নপত্র ও হ্যান্ড নোট তৈরি হচ্ছে...'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    দয়া করে কয়েক সেকেন্ড অপেক্ষা করুন।
                  </p>
                </div>
              ) : activePaper ? (
                <div className="space-y-3">
                  {isLoading && generationProgress && (
                    <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 text-xs font-semibold text-emerald-900">
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" aria-hidden="true" />
                        <span>
                          বাকি প্রশ্নগুলো প্যারালালভাবে যুক্ত হচ্ছে: {toBnDigits(generationProgress.done)} / {toBnDigits(generationProgress.total)}টি সম্পন্ন
                        </span>
                      </div>
                      <span className="text-xs font-bold font-mono-num text-emerald-800 shrink-0">
                        {toBnDigits(Math.round((generationProgress.done / Math.max(1, generationProgress.total)) * 100))}%
                      </span>
                    </div>
                  )}
                  <PaperPreview
                    paper={activePaper}
                    viewMode={viewMode}
                    onChangeViewMode={setViewMode}
                    isGenerating={isLoading}
                    onResetPaper={() => setActivePaper(null)}
                    onUpdatePaper={handleUpdatePaper}
                    onRegenerateItem={handleRegenerateItem}
                    onSaveToBank={handleSaveToBank}
                    regeneratingKey={regeneratingKey}
                  />
                </div>
              ) : (
                <div className="rounded-xl border-2 border-dashed border-slate-200 bg-white p-8 sm:p-14 text-center space-y-4">
                  <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
                    <BookOpenCheck className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium text-slate-600">
                    তৈরি করা প্রশ্ন বা সমাধান এখানে দেখা যাবে
                  </p>

                  {savedPapers.length > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleTabSwitch('saved')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>আমার সংরক্ষিত সেট ({toBnDigits(savedPapers.length)}টি)</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <OfflineIndicator />
    </div>
  );
}
