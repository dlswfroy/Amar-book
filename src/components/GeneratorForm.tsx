import React, { useMemo, useState } from 'react';
import { Loader2, Sparkles, SlidersHorizontal, BookCheck, Compass } from 'lucide-react';
import {
  CLASS_LEVELS,
  ENGLISH_GRAMMAR_TOPICS,
  ENGLISH_VOCAB_TOPICS,
  SET_CODES,
  SUBJECT_PRESETS,
  detectSubjectCategory,
} from '../data/curriculum';
import type { DiagramQuestionType, EnglishFocusMode, GeneratePaperRequest } from '../types/question';
import { toBnDigits } from '../utils/bengali';

export interface FormAccessRestriction {
  reason: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface GeneratorFormProps {
  onGenerate: (req: GeneratePaperRequest) => Promise<void>;
  isLoading: boolean;
  errorMessage: string | null;
  accessRestriction?: FormAccessRestriction | null;
}

export const GeneratorForm: React.FC<GeneratorFormProps> = ({
  onGenerate,
  isLoading,
  errorMessage,
  accessRestriction,
}) => {
  const [classLevel, setClassLevel] = useState<string>('৯ম-১০ম শ্রেণি (এসএসসি)');
  const [customClass, setCustomClass] = useState<string>('');
  const [useCustomClass, setUseCustomClass] = useState<boolean>(false);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('science');
  const [customSubject, setCustomSubject] = useState<string>('');
  const [chapter, setChapter] = useState<string>('উন্নততর জীবনধারা');

  const [setCode, setSetCode] = useState<string>('সেট - ক');
  const [cqCount, setCqCount] = useState<number>(2);
  const [shortCount, setShortCount] = useState<number>(3);
  const [mcqCount, setMcqCount] = useState<number>(5);

  // English special controls
  const [englishFocus, setEnglishFocus] = useState<EnglishFocusMode>('both');
  const [englishItemCount, setEnglishItemCount] = useState<number>(6);
  const [englishTopics, setEnglishTopics] = useState<string[]>([
    'Tense & Right Form of Verbs',
    'Voice Change (Active/Passive)',
    'Synonyms & Antonyms',
    'Idioms & Phrases',
  ]);

  // Science, Math & Diagram special toggles
  const [enableDiagrams, setEnableDiagrams] = useState<boolean>(true);
  const [diagramQuestionTypes, setDiagramQuestionTypes] = useState<DiagramQuestionType[]>([
    'cq',
    'short',
    'mcq',
  ]);
  const [enableEquations, setEnableEquations] = useState<boolean>(true);

  // Institutional header fields
  const [showHeaderOptions, setShowHeaderOptions] = useState<boolean>(false);
  const [institutionName, setInstitutionName] = useState<string>('জাতীয় শিক্ষাক্রম মডেল মাধ্যমিক বিদ্যালয়');
  const [examTitle, setExamTitle] = useState<string>('অর্ধবার্ষিক মূল্যায়ন পরীক্ষা');
  const [duration, setDuration] = useState<string>('২ ঘণ্টা ৩০ মিনিট');
  const [customInstructions, setCustomInstructions] = useState<string>('');

  const activeSubjectName = useMemo(() => {
    if (selectedSubjectId === 'custom') {
      return customSubject.trim() || 'সাধারণ জ্ঞান';
    }
    return SUBJECT_PRESETS.find((s) => s.id === selectedSubjectId)?.name || 'বিজ্ঞান';
  }, [selectedSubjectId, customSubject]);

  const effectiveClassLevel = useCustomClass ? customClass.trim() || 'যেকোনো শ্রেণি' : classLevel;
  const subjectCategory = detectSubjectCategory(activeSubjectName);
  const isScience = subjectCategory === 'science';
  const isMath = subjectCategory === 'math';
  const isEnglish = subjectCategory === 'english';

  const chapterSuggestions = useMemo(() => {
    if (selectedSubjectId === 'custom') return [];
    const preset = SUBJECT_PRESETS.find((s) => s.id === selectedSubjectId);
    if (!preset) return [];
    return (
      preset.chaptersByClass[classLevel] ||
      Object.values(preset.chaptersByClass).flat().slice(0, 6)
    );
  }, [selectedSubjectId, classLevel]);

  const totalQuestions = cqCount + shortCount + mcqCount + (isEnglish ? englishItemCount : 0);
  const minScienceDiagrams = isScience && totalQuestions > 0 ? Math.ceil(totalQuestions * 0.3) : 0;

  const handleSubjectChange = (newId: string) => {
    setSelectedSubjectId(newId);
    const preset = SUBJECT_PRESETS.find((s) => s.id === newId);
    if (preset) {
      const list = preset.chaptersByClass[classLevel] || Object.values(preset.chaptersByClass).flat();
      if (list && list.length > 0) {
        setChapter(list[0]);
      }
      if (preset.category === 'english') {
        setCqCount(1);
        setShortCount(2);
        setMcqCount(2);
        setEnglishItemCount(6);
      } else if (preset.category === 'science' || preset.category === 'math') {
        setEnableDiagrams(true);
        setEnableEquations(true);
      }
    }
  };

  const toggleEnglishTopic = (topic: string) => {
    setEnglishTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const toggleDiagramQuestionType = (type: DiagramQuestionType) => {
    setDiagramQuestionTypes((prev) => {
      if (prev.includes(type)) {
        if (prev.length === 1) return prev; // keep at least one selected while enabled
        return prev.filter((t) => t !== type);
      }
      return [...prev, type];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onGenerate({
      institutionName,
      examTitle,
      classLevel: effectiveClassLevel,
      subject: activeSubjectName,
      chapter,
      setCode,
      duration,
      cqCount,
      shortCount,
      mcqCount,
      englishItemCount: isEnglish ? englishItemCount : 0,
      englishFocus,
      englishTopics,
      enableDiagrams,
      diagramQuestionTypes: enableDiagrams ? diagramQuestionTypes : [],
      enableEquations: isScience || isMath ? enableEquations : false,
      customInstructions,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 shadow-xs"
    >
      <div className="border-b border-slate-100 pb-3.5">
        <h2 className="text-base font-bold text-slate-900">প্রশ্নপত্র ও হ্যান্ড নোট কনফিগারেশন</h2>
        <p className="text-xs text-slate-500 mt-1">
          জাতীয় শিক্ষাক্রম (NCTB) · সহজ ২০% · মধ্যমান ৩০% · কঠিন ৫০%
        </p>
      </div>

      {/* Class Level */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label htmlFor="class-select" className="block text-sm font-semibold text-slate-800">
            শ্রেণি নির্বাচন
          </label>
          <button
            type="button"
            onClick={() => setUseCustomClass(!useCustomClass)}
            className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap shrink-0"
          >
            {useCustomClass ? 'তালিকা থেকে বাছুন' : 'কাস্টম শ্রেণি লিখুন'}
          </button>
        </div>

        {useCustomClass ? (
          <input
            type="text"
            value={customClass}
            onChange={(e) => setCustomClass(e.target.value)}
            placeholder="যেমন: বিশ্ববিদ্যালয় ভর্তি / ৪র্থ শ্রেণি / বিসিএস"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        ) : (
          <select
            id="class-select"
            value={classLevel}
            onChange={(e) => setClassLevel(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            {CLASS_LEVELS.map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Subject Selection */}
      <div className="space-y-2">
        <label htmlFor="subject-select" className="block text-sm font-semibold text-slate-800">
          বিষয় নির্বাচন
        </label>
        <select
          id="subject-select"
          value={selectedSubjectId}
          onChange={(e) => handleSubjectChange(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
        >
          {SUBJECT_PRESETS.map((sub) => (
            <option key={sub.id} value={sub.id}>
              {sub.name}
            </option>
          ))}
          <option value="custom">অন্যান্য / যেকোনো বিষয় লিখুন...</option>
        </select>

        {selectedSubjectId === 'custom' && (
          <input
            type="text"
            value={customSubject}
            onChange={(e) => setCustomSubject(e.target.value)}
            placeholder="বিষয়ের নাম লিখুন (যেমন: ভূগোল, হিসাববিজ্ঞান, সাধারণ জ্ঞান)"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            required
          />
        )}
      </div>

      {/* Chapter / Topic */}
      <div className="space-y-2">
        <label htmlFor="chapter-input" className="block text-sm font-semibold text-slate-800">
          অধ্যায় বা টপিক
        </label>
        <input
          id="chapter-input"
          type="text"
          value={chapter}
          onChange={(e) => setChapter(e.target.value)}
          placeholder="অধ্যায়ের নাম বা নির্দিষ্ট টপিক লিখুন"
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          required
        />
        {chapterSuggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {chapterSuggestions.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setChapter(item)}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors text-left ${
                  chapter === item
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-800 font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Question Set Configuration */}
      <div className="space-y-3 pt-1 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-800">প্রশ্ন সেট ও সংখ্যা</span>
          <span className="text-xs text-slate-500 font-mono-num">
            মোট প্রশ্ন: {toBnDigits(totalQuestions)}টি
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="set-code" className="block text-xs font-medium text-slate-600 mb-1">
              প্রশ্ন সেট
            </label>
            <select
              id="set-code"
              value={setCode}
              onChange={(e) => setSetCode(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              {SET_CODES.map((sc) => (
                <option key={sc} value={sc}>
                  {sc}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cq-count" className="block text-xs font-medium text-slate-600 mb-1">
              সৃজনশীল (CQ)
            </label>
            <input
              id="cq-count"
              type="number"
              min={0}
              max={8}
              value={cqCount}
              onChange={(e) => setCqCount(Math.max(0, Math.min(8, Number(e.target.value))))}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono-num text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="short-count" className="block text-xs font-medium text-slate-600 mb-1">
              সংক্ষিপ্ত প্রশ্ন
            </label>
            <input
              id="short-count"
              type="number"
              min={0}
              max={15}
              value={shortCount}
              onChange={(e) => setShortCount(Math.max(0, Math.min(15, Number(e.target.value))))}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono-num text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="mcq-count" className="block text-xs font-medium text-slate-600 mb-1">
              বহুনির্বাচনী (MCQ)
            </label>
            <input
              id="mcq-count"
              type="number"
              min={0}
              max={25}
              value={mcqCount}
              onChange={(e) => setMcqCount(Math.max(0, Math.min(25, Number(e.target.value))))}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono-num text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Special English Grammar & Vocabulary Feature */}
      {isEnglish && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
              <BookCheck className="w-4 h-4 text-indigo-700" aria-hidden="true" />
              ইংরেজি Grammar ও Vocabulary বিশেষ মোড
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-lg border border-indigo-100">
            {[
              { id: 'both', label: 'Grammar + Vocab' },
              { id: 'grammar', label: 'শুধু Grammar' },
              { id: 'vocabulary', label: 'শুধু Vocabulary' },
              { id: 'comprehension', label: 'Reading ও CQ' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEnglishFocus(opt.id as EnglishFocusMode)}
                className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  englishFocus === opt.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="eng-count" className="block text-xs font-medium text-slate-700 mb-1">
              Grammar / Vocabulary প্রশ্ন সংখ্যা
            </label>
            <input
              id="eng-count"
              type="number"
              min={0}
              max={20}
              value={englishItemCount}
              onChange={(e) => setEnglishItemCount(Math.max(0, Math.min(20, Number(e.target.value))))}
              className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-mono-num text-slate-900 focus:border-indigo-600 focus:outline-none"
            />
          </div>

          {englishFocus !== 'comprehension' && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700">পছন্দের Grammar ও Vocabulary টপিক:</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ...(englishFocus === 'vocabulary' ? [] : ENGLISH_GRAMMAR_TOPICS),
                  ...(englishFocus === 'grammar' ? [] : ENGLISH_VOCAB_TOPICS),
                ].map((topic) => {
                  const active = englishTopics.includes(topic);
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => toggleEnglishTopic(topic)}
                      className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                        active
                          ? 'bg-indigo-600 border-indigo-600 text-white font-medium'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-300'
                      }`}
                    >
                      {topic}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Diagram & Equation Options */}
      <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-sky-900">
          <Compass className="w-4 h-4 text-sky-700" aria-hidden="true" />
          <span>
            {isScience
              ? 'বিজ্ঞান ডায়াগ্রাম ও সমীকরণ সুবিধা'
              : isMath
                ? 'গণিত সমীকরণ ও জ্যামিতিক ডায়াগ্রাম'
                : 'ডায়াগ্রাম / চিত্র ভিত্তিক প্রশ্ন'}
          </span>
        </div>

        {isScience && enableDiagrams && (
          <p className="text-xs text-sky-800 leading-relaxed">
            বিজ্ঞান বিষয়ে চিত্র সক্রিয় থাকলে ন্যূনতম <strong>৩০% প্রশ্নে</strong> (কমপক্ষে{' '}
            <span className="font-mono-num font-semibold">{toBnDigits(minScienceDiagrams)}টি</span> প্রশ্নে)
            লেবেলযুক্ত চিত্র/ডায়াগ্রাম যুক্ত হবে।
          </p>
        )}

        <div className="space-y-2.5 pt-0.5">
          <label className="flex items-center justify-between gap-2 text-xs font-medium text-slate-800 cursor-pointer select-none">
            <span>ডায়াগ্রাম / চিত্র ভিত্তিক প্রশ্ন তৈরি</span>
            <input
              type="checkbox"
              checked={enableDiagrams}
              onChange={(e) => setEnableDiagrams(e.target.checked)}
              className="h-4 w-4 accent-emerald-600 rounded cursor-pointer"
            />
          </label>

          {enableDiagrams && (
            <div className="rounded-md border border-sky-200 bg-white p-2.5 space-y-2">
              <p className="text-[11px] font-semibold text-slate-700">
                কোন ধরনের প্রশ্নে চিত্র চান?
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'cq' as const, label: 'সৃজনশীল' },
                  { id: 'short' as const, label: 'সংক্ষিপ্ত' },
                  { id: 'mcq' as const, label: 'বহুনির্বাচনী' },
                ].map((opt) => {
                  const checked = diagramQuestionTypes.includes(opt.id);
                  return (
                    <label
                      key={opt.id}
                      className={`flex items-center justify-center gap-1.5 rounded border px-2 py-1.5 text-[11px] font-medium cursor-pointer select-none transition-colors ${
                        checked
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDiagramQuestionType(opt.id)}
                        className="h-3.5 w-3.5 accent-emerald-600 rounded cursor-pointer"
                      />
                      <span className="whitespace-nowrap">{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {(isScience || isMath) && (
            <label className="flex items-center justify-between gap-2 text-xs font-medium text-slate-800 cursor-pointer select-none">
              <span>গাণিতিক ও রাসায়নিক সমীকরণ (KaTeX)</span>
              <input
                type="checkbox"
                checked={enableEquations}
                onChange={(e) => setEnableEquations(e.target.checked)}
                className="h-4 w-4 accent-emerald-600 rounded cursor-pointer"
              />
            </label>
          )}
        </div>
      </div>

      {/* Collapsible Institutional Info */}
      <div className="border-t border-slate-100 pt-2">
        <button
          type="button"
          onClick={() => setShowHeaderOptions(!showHeaderOptions)}
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{showHeaderOptions ? 'প্রতিষ্ঠানের তথ্য লুকান' : 'প্রতিষ্ঠান, পরীক্ষার নাম ও অতিরিক্ত নির্দেশনা'}</span>
        </button>

        {showHeaderOptions && (
          <div className="mt-3 space-y-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">প্রতিষ্ঠানের নাম</label>
              <input
                type="text"
                value={institutionName}
                onChange={(e) => setInstitutionName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">পরীক্ষার নাম</label>
                <input
                  type="text"
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">সময়</label>
                <input
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">অতিরিক্ত নির্দেশনা (ঐচ্ছিক)</label>
              <textarea
                rows={2}
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="যেমন: বোর্ড পরীক্ষার আদলে গাণিতিক সমস্যা বেশি দিন..."
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
        >
          {errorMessage}
        </div>
      )}

      {accessRestriction && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
          <span className="leading-relaxed">{accessRestriction.reason}</span>
          {accessRestriction.actionLabel && accessRestriction.onAction && (
            <button
              type="button"
              onClick={accessRestriction.onAction}
              className="rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              {accessRestriction.actionLabel}
            </button>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={isLoading || totalQuestions === 0 || Boolean(accessRestriction)}
        className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        {isLoading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            <span>প্রশ্ন ও হ্যান্ড নোট তৈরি হচ্ছে...</span>
          </>
        ) : (
          <>
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>প্রশ্ন ও হ্যান্ড নোট তৈরি করুন</span>
          </>
        )}
      </button>
    </form>
  );
};
