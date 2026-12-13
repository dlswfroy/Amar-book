import React from 'react';
import { Trash2, ArrowUpRight, FileText } from 'lucide-react';
import type { GeneratedQuestionPaper } from '../types/question';
import { formatBnDate, toBnDigits } from '../utils/bengali';

interface SavedPapersViewProps {
  papers: GeneratedQuestionPaper[];
  activePaperId: string;
  onSelectPaper: (paper: GeneratedQuestionPaper) => void;
  onDeletePaper: (id: string) => void;
}

export const SavedPapersView: React.FC<SavedPapersViewProps> = ({
  papers,
  activePaperId,
  onSelectPaper,
  onDeletePaper,
}) => {
  if (papers.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
        <FileText className="w-9 h-9 mx-auto text-slate-400 mb-3" aria-hidden="true" />
        <h3 className="text-base font-bold text-slate-900">সংরক্ষিত কোনো প্রশ্ন সেট নেই</h3>
        <p className="text-sm text-slate-500 mt-1">
          নতুন প্রশ্ন তৈরি করলে তা স্বয়ংক্রিয়ভাবে এখানে সংরক্ষিত হবে।
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-bold text-slate-900">সংরক্ষিত প্রশ্নপত্র ও হ্যান্ড নোটসমূহ</h2>
        <span className="text-xs text-slate-500 font-mono-num">
          মোট {toBnDigits(papers.length)}টি সেট
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {papers.map((paper) => {
          const isActive = paper.id === activePaperId;
          return (
            <div
              key={paper.id}
              className={`rounded-xl border p-4 bg-white transition-colors ${
                isActive ? 'border-emerald-500 ring-1 ring-emerald-500/20' : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-900">
                    {paper.subject} — {paper.chapter}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {paper.classLevel} · {paper.setCode} · {formatBnDate(paper.createdAt)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onDeletePaper(paper.id)}
                  aria-label="প্রশ্ন সেট মুছুন"
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs text-slate-600 font-mono-num">
                <span>
                  প্রশ্ন: {toBnDigits(
                    paper.summary?.totalQuestions ??
                      ((paper.cqQuestions?.length || 0) +
                        (paper.shortQuestions?.length || 0) +
                        (paper.mcqQuestions?.length || 0) +
                        (paper.englishItems?.length || 0))
                  )}টি · পূর্ণমান: {toBnDigits(paper.totalMarks || 0)}
                </span>

                <button
                  type="button"
                  onClick={() => onSelectPaper(paper)}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                >
                  <span>খুলুন ও ডাউনলোড</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
