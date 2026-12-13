import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  CheckSquare,
  FilePlus2,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  CreativeQuestion,
  DifficultyLevel,
  EnglishSpecializedItem,
  GeneratedQuestionPaper,
  McqQuestion,
  QuestionBankItem,
  RegenerateQuestionKind,
  ShortQuestion,
} from '../types/question';
import { toBnDigits } from '../utils/bengali';
import { RichMathText } from './RichMathText';

interface QuestionBankViewProps {
  items: QuestionBankItem[];
  onDeleteItem: (id: string) => void;
  onAssemblePaper: (paper: GeneratedQuestionPaper) => void;
}

const KIND_LABELS: Record<RegenerateQuestionKind, string> = {
  cq: 'সৃজনশীল (CQ)',
  short: 'সংক্ষিপ্ত',
  mcq: 'বহুনির্বাচনী (MCQ)',
  english: 'বিশেষ / ব্যাকরণ / English',
};

export const QuestionBankView: React.FC<QuestionBankViewProps> = ({
  items,
  onDeleteItem,
  onAssemblePaper,
}) => {
  const [searchText, setSearchText] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | RegenerateQuestionKind>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [diffFilter, setDiffFilter] = useState<'all' | DifficultyLevel>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const subjects = useMemo(() => {
    const s = new Set<string>();
    for (const item of items) {
      if (item.subject) s.add(item.subject);
    }
    return Array.from(s);
  }, [items]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return items.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (subjectFilter !== 'all' && item.subject !== subjectFilter) return false;
      if (diffFilter !== 'all' && item.difficulty !== diffFilter) return false;
      if (!q) return true;
      return (
        item.previewText.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.chapter.toLowerCase().includes(q) ||
        item.topicTag.toLowerCase().includes(q)
      );
    });
  }, [items, searchText, kindFilter, subjectFilter, diffFilter]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectAllFiltered = () => {
    const filteredIds = filtered.map((i) => i.id);
    const allSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const handleAssemble = () => {
    const chosen = items.filter((i) => selectedIds.includes(i.id));
    if (chosen.length === 0) return;

    const cqQuestions: CreativeQuestion[] = [];
    const shortQuestions: ShortQuestion[] = [];
    const mcqQuestions: McqQuestion[] = [];
    const englishItems: EnglishSpecializedItem[] = [];

    for (const item of chosen) {
      if (item.kind === 'cq') {
        const q = item.payload as CreativeQuestion;
        cqQuestions.push({ ...q, number: cqQuestions.length + 1 });
      } else if (item.kind === 'short') {
        const q = item.payload as ShortQuestion;
        shortQuestions.push({ ...q, number: shortQuestions.length + 1 });
      } else if (item.kind === 'mcq') {
        const q = item.payload as McqQuestion;
        mcqQuestions.push({ ...q, number: mcqQuestions.length + 1 });
      } else {
        const q = item.payload as EnglishSpecializedItem;
        englishItems.push({ ...q, number: englishItems.length + 1 });
      }
    }

    const totalQ = cqQuestions.length + shortQuestions.length + mcqQuestions.length + englishItems.length || 1;
    const allItems = [...cqQuestions, ...shortQuestions, ...mcqQuestions, ...englishItems];
    const easyCount = allItems.filter((x) => x.difficulty === 'সহজ').length;
    const mediumCount = allItems.filter((x) => x.difficulty === 'মধ্যমান').length;
    const hardCount = allItems.filter((x) => x.difficulty === 'কঠিন').length;
    const diagramCount = [...cqQuestions, ...shortQuestions, ...mcqQuestions].filter((x) =>
      Boolean(x.svgDiagram)
    ).length;

    const totalMarks =
      cqQuestions.reduce((acc, q) => acc + (q.subQuestions || []).reduce((s, sq) => s + sq.marks, 0), 0) +
      shortQuestions.reduce((acc, q) => acc + q.marks, 0) +
      mcqQuestions.length +
      englishItems.reduce((acc, q) => acc + q.marks, 0);

    const uniqueSubjects = Array.from(new Set(chosen.map((c) => c.subject).filter(Boolean)));
    const uniqueChapters = Array.from(new Set(chosen.map((c) => c.chapter).filter(Boolean)));

    const assembled: GeneratedQuestionPaper = {
      id: `bank-paper-${Date.now()}`,
      createdAt: new Date().toISOString(),
      institutionName: 'টপ গ্রেড টিউটোরিয়াল',
      examTitle: 'কাস্টম প্রশ্নব্যাংক মূল্যায়ন পরীক্ষা',
      classLevel: chosen[0].classLevel || '৯ম-১০ম শ্রেণি (এসএসসি)',
      subject: uniqueSubjects.length === 1 ? uniqueSubjects[0] : uniqueSubjects.join(', ') || 'মিশ্র বিষয়',
      chapter:
        uniqueChapters.length <= 2
          ? uniqueChapters.join(' + ')
          : `${uniqueChapters[0]} ও আরও ${toBnDigits(uniqueChapters.length - 1)}টি অধ্যায়`,
      setCode: 'সেট - ক',
      duration: totalMarks >= 70 ? '৩ ঘণ্টা' : totalMarks >= 40 ? '১ ঘণ্টা ৩০ মিনিট' : '৪৫ মিনিট',
      totalMarks,
      curriculumNote: 'ব্যক্তিগত প্রশ্নব্যাংক থেকে নির্বাচিত ও সমন্বিত প্রশ্নপত্র।',
      isScience: true,
      isMath: false,
      isEnglish: englishItems.length > 0 && cqQuestions.length === 0 && mcqQuestions.length === 0,
      summary: {
        easyCount,
        mediumCount,
        hardCount,
        easyPercent: Math.round((easyCount / totalQ) * 100),
        mediumPercent: Math.round((mediumCount / totalQ) * 100),
        hardPercent: Math.round((hardCount / totalQ) * 100),
        diagramCount,
        totalQuestions: totalQ,
        diagramPercent: Math.round((diagramCount / totalQ) * 100),
      },
      cqQuestions,
      shortQuestions,
      mcqQuestions,
      englishItems,
    };

    onAssemblePaper(assembled);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bookmark className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold text-slate-900">ব্যক্তিগত প্রশ্নব্যাংক ({toBnDigits(items.length)}টি প্রশ্ন)</h2>
              <p className="text-xs text-slate-500">
                প্রশ্নপত্র থেকে পছন্দের প্রশ্ন সেভ করুন এবং পরবর্তীতে মিশ্র নতুন প্রশ্নপত্র তৈরি করুন।
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {filtered.every((i) => selectedIds.includes(i.id)) ? 'সব অনির্বাচিত করুন' : 'ফিল্টারকৃত সব বাছুন'}
              </button>
            )}
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleAssemble}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" aria-hidden="true" />
              <span>নির্বাচিত {toBnDigits(selectedIds.length)}টি দিয়ে প্রশ্নপত্র তৈরি</span>
            </button>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="প্রশ্ন, অধ্যায় বা টপিক খুঁজুন..."
              className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
          >
            <option value="all">সকল বিষয় ({toBnDigits(subjects.length)})</option>
            {subjects.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>

          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | RegenerateQuestionKind)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
          >
            <option value="all">সকল ধরন</option>
            <option value="cq">সৃজনশীল (CQ)</option>
            <option value="short">সংক্ষিপ্ত প্রশ্ন</option>
            <option value="mcq">বহুনির্বাচনী (MCQ)</option>
            <option value="english">বিশেষ / ব্যাকরণ / English</option>
          </select>

          <select
            value={diffFilter}
            onChange={(e) => setDiffFilter(e.target.value as 'all' | DifficultyLevel)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
          >
            <option value="all">সকল কাঠিন্য স্তর</option>
            <option value="সহজ">সহজ</option>
            <option value="মধ্যমান">মধ্যমান</option>
            <option value="কঠিন">কঠিন</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-slate-200 bg-white p-12 text-center space-y-2">
          <Bookmark className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-600">
            {items.length === 0
              ? 'আপনার প্রশ্নব্যাংক এখনো খালি। প্রশ্নপত্রের যেকোনো প্রশ্নের পাশে "ব্যাংকে সেভ" বাটনে ক্লিক করে সংরক্ষণ করুন।'
              : 'ফিল্টারের সাথে কোনো প্রশ্ন মেলেনি।'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((item) => {
            const checked = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-4 bg-white space-y-2.5 transition-colors ${
                  checked ? 'border-emerald-600 ring-1 ring-emerald-600/20' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSelect(item.id)}
                    className="flex items-start gap-2.5 text-left flex-1 cursor-pointer"
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1 min-w-0">
                      <p className="text-[11px] font-semibold text-emerald-800">
                        {item.subject} · {KIND_LABELS[item.kind]} · {item.difficulty}
                      </p>
                      <p className="text-xs sm:text-sm font-medium text-slate-900 line-clamp-3">
                        <RichMathText text={item.previewText} />
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {item.classLevel} · {item.chapter}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
                      onDeleteItem(item.id);
                    }}
                    aria-label="প্রশ্নব্যাংক থেকে মুছুন"
                    className="rounded p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0 cursor-pointer"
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
  );
};
