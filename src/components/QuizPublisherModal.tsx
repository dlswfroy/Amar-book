import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  Copy,
  Globe,
  Loader2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  deleteQuiz,
  fetchQuizSubmissions,
  fetchUserQuizzes,
  publishQuiz,
} from '../firebase';
import type {
  GeneratedQuestionPaper,
  PublishedQuiz,
  QuizSubmission,
} from '../types/question';
import { toBnDigits } from '../utils/bengali';

interface QuizPublisherModalProps {
  paper: GeneratedQuestionPaper;
  onClose: () => void;
}

export const QuizPublisherModal: React.FC<QuizPublisherModalProps> = ({ paper, onClose }) => {
  const { user } = useAuth();
  const [title, setTitle] = useState(`${paper.examTitle} — ${paper.subject}`);
  const [durationMinutes, setDurationMinutes] = useState<number>(
    Math.max(5, Math.min(180, paper.mcqQuestions.length || 20))
  );
  const [publishing, setPublishing] = useState(false);
  const [quizzes, setQuizzes] = useState<PublishedQuiz[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);
  const [selectedQuiz, setSelectedQuiz] = useState<PublishedQuiz | null>(null);
  const [submissions, setSubmissions] = useState<QuizSubmission[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadQuizzes = async () => {
    if (!user) return;
    setLoadingQuizzes(true);
    try {
      const list = await fetchUserQuizzes(user.uid);
      setQuizzes(list);
      if (list.length > 0 && !selectedQuiz) {
        setSelectedQuiz(list[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'কুইজ তালিকা লোড করা যায়নি।');
    } finally {
      setLoadingQuizzes(false);
    }
  };

  useEffect(() => {
    void loadQuizzes();
  }, [user?.uid]);

  useEffect(() => {
    if (!selectedQuiz) {
      setSubmissions([]);
      return;
    }
    let cancelled = false;
    setLoadingSubs(true);
    fetchQuizSubmissions(selectedQuiz.id)
      .then((subs) => {
        if (!cancelled) setSubmissions(subs);
      })
      .catch(() => {
        if (!cancelled) setSubmissions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSubs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedQuiz?.id]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (paper.mcqQuestions.length === 0) {
      setError('অনলাইন কুইজ প্রকাশ করতে প্রশ্নপত্রে কমপক্ষে ১টি MCQ থাকতে হবে।');
      return;
    }

    setPublishing(true);
    setError(null);
    try {
      const quizId = `quiz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const quizObj: PublishedQuiz = {
        id: quizId,
        ownerId: user.uid,
        paperId: paper.id,
        title: title.trim() || `${paper.examTitle} — ${paper.subject}`,
        institutionName: paper.institutionName,
        classLevel: paper.classLevel,
        subject: paper.subject,
        chapter: paper.chapter,
        durationMinutes,
        totalMarks: paper.mcqQuestions.length,
        isPublished: true,
        questions: paper.mcqQuestions.map((m) => ({
          id: m.id,
          number: m.number,
          topicTag: m.topicTag || '',
          question: m.question,
          options: m.options,
          correctLabel: m.correctLabel,
          explanation: `${m.handNote.coreIdea} ${m.handNote.explanation || ''}`.trim(),
          memoryTip: m.handNote.memoryTip,
        })),
        createdAt: new Date().toISOString(),
      };
      const saved = await publishQuiz(user, quizObj);
      setQuizzes((prev) => [saved, ...prev]);
      setSelectedQuiz(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'কুইজ প্রকাশ করা যায়নি।');
    } finally {
      setPublishing(false);
    }
  };

  const buildShareLink = (quizId: string) => {
    if (typeof window === 'undefined') return `?quiz=${quizId}`;
    return `${window.location.origin}${window.location.pathname}?quiz=${quizId}`;
  };

  const handleCopy = async (quizId: string) => {
    const url = buildShareLink(quizId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(quizId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError(`লিংক কপি করুন: ${url}`);
    }
  };

  const handleDelete = async (quizId: string) => {
    try {
      await deleteQuiz(quizId);
      setQuizzes((prev) => prev.filter((q) => q.id !== quizId));
      if (selectedQuiz?.id === quizId) {
        setSelectedQuiz(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'কুইজ মুছতে সমস্যা হয়েছে।');
    }
  };

  // Compute weakest questions across submissions
  const wrongCounts = new Map<number, number>();
  for (const sub of submissions) {
    for (const qNum of sub.wrongQuestionNumbers || []) {
      wrongCounts.set(qNum, (wrongCounts.get(qNum) || 0) + 1);
    }
  }
  const hardestQuestions = Array.from(wrongCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const avgScore =
    submissions.length > 0
      ? Math.round(
          (submissions.reduce((sum, s) => sum + s.score / Math.max(1, s.totalMarks), 0) /
            submissions.length) *
            100
        )
      : 0;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden my-auto">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">অনলাইন লাইভ MCQ পরীক্ষা ও ফলাফল অ্যানালিটিক্স</h2>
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

        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Publish Form */}
          <form onSubmit={handlePublish} className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-emerald-950">
                বর্তমান সেটের {toBnDigits(paper.mcqQuestions.length)}টি MCQ দিয়ে লাইভ লিংক তৈরি করুন
              </p>
              <span className="text-[11px] text-emerald-800">শিক্ষার্থীরা লগইন ছাড়াই লিংকে পরীক্ষা দিতে পারবে</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">অনলাইন পরীক্ষার শিরোনাম</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">সময় (মিনিট)</label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Math.max(1, Math.min(180, Number(e.target.value) || 10)))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono-num text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={publishing || paper.mcqQuestions.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              {publishing && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>কুইজ লিংক প্রকাশ করুন</span>
            </button>
          </form>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Published Quizzes + Student Submissions */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5 space-y-2">
              <h3 className="text-xs font-bold text-slate-800">প্রকাশিত কুইজ তালিকা</h3>
              {loadingQuizzes ? (
                <div className="py-6 text-center text-xs text-slate-500">লোড হচ্ছে...</div>
              ) : quizzes.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                  এখনো কোনো অনলাইন কুইজ প্রকাশিত হয়নি।
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {quizzes.map((q) => {
                    const active = selectedQuiz?.id === q.id;
                    return (
                      <div
                        key={q.id}
                        className={`rounded-lg border p-2.5 space-y-2 transition-colors ${
                          active ? 'border-emerald-600 bg-emerald-50/40' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedQuiz(q)}
                          className="w-full text-left cursor-pointer"
                        >
                          <p className="text-xs font-bold text-slate-900 line-clamp-1">{q.title}</p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {q.subject} · {toBnDigits(q.questions.length)} MCQ · {toBnDigits(q.durationMinutes)} মিনিট
                          </p>
                        </button>
                        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => void handleCopy(q.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 cursor-pointer"
                          >
                            {copiedId === q.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span className="text-emerald-700">কপি হয়েছে</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>লিংক কপি</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(q.id)}
                            aria-label="মুছুন"
                            className="rounded p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="md:col-span-7 space-y-3">
              {selectedQuiz ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <div className="flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-emerald-700" />
                      <span className="text-xs font-bold text-slate-900">
                        অংশগ্রহণকারী ({toBnDigits(submissions.length)} জন)
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 font-mono-num">
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>গড় স্কোর: {toBnDigits(avgScore)}%</span>
                    </div>
                  </div>

                  {hardestQuestions.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-950 space-y-1">
                      <p className="font-bold">সবচেয়ে বেশি ভুল হওয়া প্রশ্নসমূহ:</p>
                      <div className="flex flex-wrap gap-2">
                        {hardestQuestions.map(([qNum, cnt]) => (
                          <span key={qNum} className="rounded bg-white border border-amber-200 px-2 py-0.5 font-mono-num">
                            প্রশ্ন {toBnDigits(qNum)} ({toBnDigits(cnt)} জন ভুল)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {loadingSubs ? (
                    <div className="py-6 text-center text-xs text-slate-500">ফলাফল লোড হচ্ছে...</div>
                  ) : submissions.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      এখনো কোনো শিক্ষার্থী পরীক্ষা জমা দেয়নি। উপরের লিংক শিক্ষার্থীদের শেয়ার করুন।
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {submissions.map((sub) => (
                        <div
                          key={sub.id}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{sub.studentName}</p>
                            <p className="text-[11px] text-slate-500 font-mono-num">
                              রোল: {sub.studentRoll}
                            </p>
                          </div>
                          <div className="text-right shrink-0 font-mono-num">
                            <p className="font-bold text-emerald-700">
                              {toBnDigits(sub.score)} / {toBnDigits(sub.totalMarks)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {toBnDigits(Math.round((sub.score / Math.max(1, sub.totalMarks)) * 100))}%
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                  ফলাফল দেখতে বাম পাশের তালিকা থেকে একটি কুইজ নির্বাচন করুন।
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
