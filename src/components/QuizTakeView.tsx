import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Send,
  Trophy,
  XCircle,
} from 'lucide-react';
import { fetchQuizById, submitQuizAnswers } from '../firebase';
import type { PublishedQuiz, QuizSubmission } from '../types/question';
import { toBnDigits } from '../utils/bengali';
import { RichMathText } from './RichMathText';

interface QuizTakeViewProps {
  quizId: string;
  onExitQuiz: () => void;
}

export const QuizTakeView: React.FC<QuizTakeViewProps> = ({ quizId, onExitQuiz }) => {
  const [quiz, setQuiz] = useState<PublishedQuiz | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [studentName, setStudentName] = useState('');
  const [studentRoll, setStudentRoll] = useState('');
  const [started, setStarted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const answersRef = useRef<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<QuizSubmission | null>(null);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchQuizById(quizId)
      .then((q) => {
        if (cancelled) return;
        if (!q || !q.isPublished) {
          setError('কুইজটি খুঁজে পাওয়া যায়নি বা পরীক্ষাটি বর্তমানে বন্ধ রয়েছে।');
        } else {
          setQuiz(q);
          setSecondsLeft(Math.max(60, q.durationMinutes * 60));
        }
      })
      .catch(() => {
        if (!cancelled) setError('কুইজ লোড করতে সমস্যা হয়েছে।');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [quizId]);

  const handleSubmitExam = async () => {
    if (!quiz || submitting || submittedResult) return;
    setSubmitting(true);
    try {
      const currentAnswers = answersRef.current;
      let score = 0;
      const wrongNumbers: number[] = [];
      for (const q of quiz.questions) {
        const picked = currentAnswers[String(q.number)] || '';
        if (picked === q.correctLabel) {
          score += 1;
        } else {
          wrongNumbers.push(q.number);
        }
      }

      const submission: QuizSubmission = {
        id: `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        quizId: quiz.id,
        studentName: studentName.trim() || 'শিক্ষার্থী',
        studentRoll: studentRoll.trim() || 'N/A',
        answers: currentAnswers,
        score,
        totalMarks: quiz.questions.length,
        wrongQuestionNumbers: wrongNumbers,
        submittedAt: new Date().toISOString(),
      };

      const saved = await submitQuizAnswers(quiz.id, submission);
      setSubmittedResult(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'উত্তরপত্র জমা দেওয়া যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!started || submittedResult) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          void handleSubmitExam();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [started, submittedResult]);

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${toBnDigits(String(mins).padStart(2, '0'))}:${toBnDigits(String(rem).padStart(2, '0'))}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
          <p className="text-sm font-medium">অনলাইন পরীক্ষা লোড হচ্ছে...</p>
        </div>
      </div>
    );
  }

  if (error || !quiz) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-4 shadow-xs">
          <p className="text-sm font-semibold text-red-700">{error || 'কুইজ পাওয়া যায়নি।'}</p>
          <button
            type="button"
            onClick={onExitQuiz}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>টপগ্রেড স্টুডিওতে ফিরুন</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white px-4 py-3">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-emerald-700">{quiz.institutionName}</p>
            <h1 className="text-sm sm:text-base font-bold text-slate-900">{quiz.title}</h1>
          </div>

          <div className="flex items-center gap-2.5">
            {started && !submittedResult && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 font-mono-num">
                <Clock className="w-3.5 h-3.5 text-amber-700" />
                <span>{formatTimer(secondsLeft)}</span>
              </div>
            )}
            <button
              type="button"
              onClick={onExitQuiz}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>স্টুডিও</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6">
        {!started ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setStarted(true);
            }}
            className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs"
          >
            <div className="space-y-1 border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">পরীক্ষা শুরুর আগে তোমার তথ্য দাও</h2>
              <p className="text-xs text-slate-600">
                শ্রেণি: {quiz.classLevel} · বিষয়: {quiz.subject} · মোট প্রশ্ন: {toBnDigits(quiz.questions.length)}টি · সময়: {toBnDigits(quiz.durationMinutes)} মিনিট
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">তোমার পুরো নাম</label>
                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="যেমন: তানভীর আহমেদ"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">রোল / আইডি নম্বর</label>
                <input
                  type="text"
                  required
                  value={studentRoll}
                  onChange={(e) => setStudentRoll(e.target.value)}
                  placeholder="যেমন: ১০৫"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              পরীক্ষা শুরু করো
            </button>
          </form>
        ) : submittedResult ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-emerald-200 bg-white p-6 text-center space-y-3 shadow-xs">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
                <Trophy className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                অভিনন্দন {submittedResult.studentName}! তোমার উত্তরপত্র জমা হয়েছে
              </h2>
              <div className="inline-flex items-center gap-4 rounded-xl border border-emerald-200 bg-emerald-50 px-6 py-3 font-mono-num">
                <div>
                  <p className="text-[11px] text-emerald-700">প্রাপ্ত নম্বর</p>
                  <p className="text-2xl font-bold text-emerald-900">
                    {toBnDigits(submittedResult.score)} / {toBnDigits(submittedResult.totalMarks)}
                  </p>
                </div>
                <div className="h-8 w-px bg-emerald-200" />
                <div>
                  <p className="text-[11px] text-emerald-700">শতকরা হার</p>
                  <p className="text-2xl font-bold text-emerald-900">
                    {toBnDigits(
                      Math.round((submittedResult.score / Math.max(1, submittedResult.totalMarks)) * 100)
                    )}
                    %
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {quiz.questions.map((q) => {
                const picked = answers[String(q.number)] || '';
                const isCorrect = picked === q.correctLabel;
                return (
                  <div
                    key={q.id}
                    className={`rounded-xl border bg-white p-4 space-y-2.5 ${
                      isCorrect ? 'border-emerald-200' : 'border-red-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">
                        {toBnDigits(q.number)}। <RichMathText text={q.question} />
                      </p>
                      {isCorrect ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-red-600 shrink-0" />
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                      {q.options.map((opt) => {
                        const chosen = picked === opt.label;
                        const right = q.correctLabel === opt.label;
                        return (
                          <div
                            key={opt.label}
                            className={`rounded-md border px-2.5 py-1.5 ${
                              right
                                ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-950'
                                : chosen
                                  ? 'border-red-400 bg-red-50 text-red-900'
                                  : 'border-slate-200 text-slate-700'
                            }`}
                          >
                            ({opt.label}) <RichMathText text={opt.text} />
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 leading-relaxed">
                      <strong>ব্যাখ্যা: </strong>
                      <RichMathText text={q.explanation} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {quiz.questions.map((q) => {
              const picked = answers[String(q.number)] || '';
              return (
                <div key={q.id} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 shadow-xs">
                  <p className="text-sm sm:text-[15px] font-bold text-slate-900 leading-relaxed">
                    <span className="font-mono-num mr-1.5">{toBnDigits(q.number)}।</span>
                    <RichMathText text={q.question} />
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt) => {
                      const active = picked === opt.label;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [String(q.number)]: opt.label,
                            }))
                          }
                          className={`rounded-lg border px-3 py-2.5 text-left text-xs sm:text-sm transition-colors cursor-pointer ${
                            active
                              ? 'border-emerald-600 bg-emerald-50 font-semibold text-emerald-950'
                              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <span className="font-bold mr-1.5">({opt.label})</span>
                          <RichMathText text={opt.text} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="sticky bottom-3 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-3 shadow-md">
              <span className="text-xs font-semibold text-slate-700 font-mono-num">
                উত্তর দেওয়া হয়েছে: {toBnDigits(Object.keys(answers).length)} / {toBnDigits(quiz.questions.length)}টি
              </span>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitExam()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>পরীক্ষা জমা দাও</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
