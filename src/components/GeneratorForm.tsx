import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Loader2,
  Sparkles,
  SlidersHorizontal,
  BookCheck,
  Compass,
  ChevronDown,
  Check,
  Search,
  X,
} from 'lucide-react';
import {
  BANGLA_2ND_GRAMMAR_TOPICS,
  BANGLA_2ND_NIRMITI_TOPICS,
  CLASS_LEVELS,
  ENGLISH_1ST_READING_TOPICS,
  ENGLISH_1ST_WRITING_TOPICS,
  ENGLISH_GRAMMAR_TOPICS,
  ENGLISH_VOCAB_TOPICS,
  SET_CODES,
  SUBJECT_PRESETS,
  detectPaperPattern,
  detectSubjectCategory,
  getSscBoardPresetsForSubject,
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
  const [selectedChapters, setSelectedChapters] = useState<string[]>(['১ম অধ্যায়: উন্নততর জীবনধারা']);
  const [chapter, setChapter] = useState<string>('১ম অধ্যায়: উন্নততর জীবনধারা');
  const [useCustomChapter, setUseCustomChapter] = useState<boolean>(false);
  const [chapterDropdownOpen, setChapterDropdownOpen] = useState<boolean>(false);
  const [chapterSearch, setChapterSearch] = useState<string>('');
  const chapterDropdownRef = useRef<HTMLDivElement>(null);
  const [boardStyleMode, setBoardStyleMode] = useState<boolean>(false);

  const [setCode, setSetCode] = useState<string>('সেট - ক');
  const [cqCount, setCqCount] = useState<number>(2);
  const [shortCount, setShortCount] = useState<number>(3);
  const [mcqCount, setMcqCount] = useState<number>(5);

  // Specialized syllabus controls (English 1st/2nd & Bangla 2nd Paper)
  const [englishFocus, setEnglishFocus] = useState<EnglishFocusMode>('both');
  const [englishItemCount, setEnglishItemCount] = useState<number>(6);
  const [englishTopics, setEnglishTopics] = useState<string[]>([
    'Gap Filling (With/Without Clues)',
    'Right Form of Verbs',
    'Narrative Style (Direct & Indirect)',
    'Changing Sentences (Voice/Degree/Transformation)',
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
  const [institutionName, setInstitutionName] = useState<string>('টপ গ্রেড টিউটোরিয়াল');
  const [examTitle, setExamTitle] = useState<string>('অর্ধবার্ষিক মূল্যায়ন পরীক্ষা');
  const [duration, setDuration] = useState<string>('২ ঘণ্টা ৩০ মিনিট');
  const [customInstructions, setCustomInstructions] = useState<string>('');

  const availableSubjects = useMemo(() => {
    if (useCustomClass) return SUBJECT_PRESETS;
    const filtered = SUBJECT_PRESETS.filter((sub) => Boolean(sub.chaptersByClass[classLevel]?.length));
    return filtered.length > 0 ? filtered : SUBJECT_PRESETS;
  }, [classLevel, useCustomClass]);

  const activeSubjectName = useMemo(() => {
    if (selectedSubjectId === 'custom') {
      return customSubject.trim() || 'সাধারণ জ্ঞান';
    }
    return SUBJECT_PRESETS.find((s) => s.id === selectedSubjectId)?.name || 'বিজ্ঞান';
  }, [selectedSubjectId, customSubject]);

  const effectiveClassLevel = useCustomClass ? customClass.trim() || 'যেকোনো শ্রেণি' : classLevel;
  const subjectCategory = detectSubjectCategory(activeSubjectName);
  const paperPattern = detectPaperPattern(activeSubjectName);
  const allowsCq = paperPattern === 'standard' || paperPattern === 'bangla_1st';
  const isBangla2nd = paperPattern === 'bangla_2nd';
  const isEnglish1st = paperPattern === 'english_1st';
  const isEnglish2nd = paperPattern === 'english_2nd';
  const isScience = subjectCategory === 'science';
  const isMath = subjectCategory === 'math';
  const isEnglish = isEnglish1st || isEnglish2nd;
  const usesSpecialPanel = isBangla2nd || isEnglish1st || isEnglish2nd;

  const chapterSuggestions = useMemo(() => {
    if (selectedSubjectId === 'custom') return [];
    const preset = SUBJECT_PRESETS.find((s) => s.id === selectedSubjectId);
    if (!preset) return [];
    if (!useCustomClass && preset.chaptersByClass[classLevel]) {
      return preset.chaptersByClass[classLevel];
    }
    const seen = new Set<string>();
    const allChapters: string[] = [];
    for (const list of Object.values(preset.chaptersByClass)) {
      for (const ch of list) {
        if (!seen.has(ch)) {
          seen.add(ch);
          allChapters.push(ch);
        }
      }
    }
    return allChapters;
  }, [selectedSubjectId, classLevel, useCustomClass]);

  const filteredChapters = useMemo(() => {
    const q = chapterSearch.trim().toLowerCase();
    if (!q) return chapterSuggestions;
    return chapterSuggestions.filter((item) => item.toLowerCase().includes(q));
  }, [chapterSuggestions, chapterSearch]);

  // Close chapter dropdown on outside click or Escape key
  useEffect(() => {
    if (!chapterDropdownOpen) return;

    const handleOutside = (e: MouseEvent) => {
      if (chapterDropdownRef.current && !chapterDropdownRef.current.contains(e.target as Node)) {
        setChapterDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setChapterDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [chapterDropdownOpen]);

  const sscPresets = useMemo(
    () => getSscBoardPresetsForSubject(selectedSubjectId, activeSubjectName),
    [selectedSubjectId, activeSubjectName]
  );

  const effectiveCqCount = allowsCq ? cqCount : 0;
  const effectiveSpecialCount = usesSpecialPanel ? englishItemCount : 0;
  const totalQuestions = effectiveCqCount + shortCount + mcqCount + effectiveSpecialCount;

  const syncChaptersDisplay = (list: string[]) => {
    setSelectedChapters(list);
    if (list.length === 0) {
      setChapter('');
    } else if (list.length === 1) {
      setChapter(list[0]);
    } else {
      setChapter(list.join(' + '));
    }
  };

  const applySubjectDefaults = (subjectId: string, targetClass: string, isCustomCls: boolean) => {
    const preset = SUBJECT_PRESETS.find((s) => s.id === subjectId);
    if (!preset) return;
    const list =
      (!isCustomCls ? preset.chaptersByClass[targetClass] : undefined) ||
      Object.values(preset.chaptersByClass).flat();
    if (list && list.length > 0 && !useCustomChapter) {
      syncChaptersDisplay([list[0]]);
    }
    if (preset.category === 'bangla_2nd') {
      setCqCount(0);
      setShortCount(5);
      setMcqCount(15);
      setEnglishItemCount(4);
      setEnglishFocus('both');
      setEnglishTopics([
        'সন্ধি বিচ্ছেদ ও ধ্বনি পরিবর্তন',
        'ব্যাসবাক্যসহ সমাস নির্ণয়',
        'কারক ও বিভক্তি',
        'ভাবসম্প্রসারণ',
        'পত্র ও আবেদনপত্র',
      ]);
      setEnableDiagrams(false);
    } else if (preset.category === 'english_1st') {
      setCqCount(0);
      setShortCount(4);
      setMcqCount(5);
      setEnglishItemCount(4);
      setEnglishFocus('both');
      setEnglishTopics([
        'Seen Passage + MCQ',
        'Open-Ended Short Questions (Q&A)',
        'Gap Filling (Without Clues)',
        'Paragraph Writing',
        'Completing a Story',
      ]);
      setEnableDiagrams(false);
    } else if (preset.category === 'english_2nd' || preset.category === 'english') {
      setCqCount(0);
      setShortCount(0);
      setMcqCount(0);
      setEnglishItemCount(8);
      setEnglishFocus('both');
      setEnglishTopics([
        'Gap Filling (With/Without Clues)',
        'Right Form of Verbs',
        'Narrative Style (Direct & Indirect)',
        'Changing Sentences (Voice/Degree/Transformation)',
        'Tag Questions',
        'Formal Letter / CV / Email',
      ]);
      setEnableDiagrams(false);
    } else if (preset.category === 'bangla_1st') {
      setCqCount(2);
      setShortCount(3);
      setMcqCount(5);
      setEnglishItemCount(0);
      setEnableDiagrams(false);
    } else if (preset.category === 'science' || preset.category === 'math') {
      if (cqCount === 0) setCqCount(2);
      if (shortCount === 0) setShortCount(3);
      if (mcqCount === 0) setMcqCount(5);
      setEnableDiagrams(true);
      setEnableEquations(true);
    } else {
      if (cqCount === 0) setCqCount(2);
      if (shortCount === 0) setShortCount(3);
      if (mcqCount === 0) setMcqCount(5);
    }
  };

  const handleClassChange = (newClass: string) => {
    setClassLevel(newClass);
    setChapterDropdownOpen(false);
    setChapterSearch('');

    if (selectedSubjectId === 'custom') return;

    const nextAvailable = SUBJECT_PRESETS.filter((sub) =>
      Boolean(sub.chaptersByClass[newClass]?.length)
    );
    const currentStillValid = nextAvailable.some((sub) => sub.id === selectedSubjectId);
    const targetSubjectId = currentStillValid
      ? selectedSubjectId
      : nextAvailable[0]?.id || selectedSubjectId;

    if (targetSubjectId !== selectedSubjectId) {
      setSelectedSubjectId(targetSubjectId);
      applySubjectDefaults(targetSubjectId, newClass, false);
    } else {
      const preset = SUBJECT_PRESETS.find((s) => s.id === targetSubjectId);
      const list = preset?.chaptersByClass[newClass];
      if (list && list.length > 0 && !useCustomChapter) {
        syncChaptersDisplay([list[0]]);
      }
    }
  };

  const handleSubjectChange = (newId: string) => {
    setSelectedSubjectId(newId);
    setChapterDropdownOpen(false);
    setChapterSearch('');
    if (newId === 'custom') {
      syncChaptersDisplay([]);
      return;
    }
    setUseCustomChapter(false);
    applySubjectDefaults(newId, classLevel, useCustomClass);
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
    const filteredDiagramTypes = diagramQuestionTypes.filter((t) => allowsCq || t !== 'cq');
    await onGenerate({
      institutionName,
      examTitle,
      classLevel: effectiveClassLevel,
      subject: activeSubjectName,
      chapter,
      setCode,
      duration,
      cqCount: allowsCq ? cqCount : 0,
      shortCount,
      mcqCount,
      englishItemCount: usesSpecialPanel ? englishItemCount : 0,
      englishFocus,
      englishTopics,
      enableDiagrams,
      diagramQuestionTypes: enableDiagrams
        ? filteredDiagramTypes.length > 0
          ? filteredDiagramTypes
          : ['short', 'mcq']
        : [],
      enableEquations: isScience || isMath ? enableEquations : false,
      customInstructions,
      boardStyleMode,
    });
  };

  const fullBookOptionLabel = 'সম্পূর্ণ বই (সকল অধ্যায় সমন্বিত)';

  const toggleMultiChapter = (item: string) => {
    if (selectedChapters.includes(item)) {
      const next = selectedChapters.filter((c) => c !== item);
      syncChaptersDisplay(next.length > 0 ? next : [item]);
    } else {
      const cleaned = selectedChapters.filter((c) => c !== fullBookOptionLabel);
      syncChaptersDisplay([...cleaned, item]);
    }
  };

  const applySscPreset = (presetId: string) => {
    const found = sscPresets.find((p) => p.id === presetId);
    if (!found) return;
    setCqCount(found.cqCount);
    setShortCount(found.shortCount);
    setMcqCount(found.mcqCount);
    setEnglishItemCount(found.englishItemCount);
    if (found.englishFocus) setEnglishFocus(found.englishFocus);
    setDuration(found.duration);
    setBoardStyleMode(true);
    if (presetId === 'ssc_board_full' && chapterSuggestions.length > 0 && !useCustomChapter) {
      syncChaptersDisplay([fullBookOptionLabel]);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 shadow-xs"
    >
      {/* Class Level */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="class-select" className="block text-sm font-semibold text-slate-800">
            শ্রেণি নির্বাচন
          </label>
          <button
            type="button"
            onClick={() => {
              const nextCustom = !useCustomClass;
              setUseCustomClass(nextCustom);
              setChapterDropdownOpen(false);
              if (!nextCustom) {
                handleClassChange(classLevel);
              }
            }}
            className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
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
            onChange={(e) => handleClassChange(e.target.value)}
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
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="subject-select" className="block text-sm font-semibold text-slate-800">
            বিষয় নির্বাচন
          </label>
          <span className="text-xs text-slate-500 font-mono-num whitespace-nowrap">
            {toBnDigits(availableSubjects.length)}টি পাঠ্যবই
          </span>
        </div>
        <select
          id="subject-select"
          value={selectedSubjectId}
          onChange={(e) => handleSubjectChange(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
        >
          {availableSubjects.map((sub) => (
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

      {/* Chapter Dropdown Button & Optional Custom Input */}
      <div className="space-y-2" ref={chapterDropdownRef}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <label htmlFor="chapter-control" className="block text-sm font-semibold text-slate-800 whitespace-nowrap">
              অধ্যায় নির্বাচন
            </label>
            {chapterSuggestions.length > 0 && !useCustomChapter && (
              <span className="text-xs text-slate-500 font-mono-num whitespace-nowrap">
                ({toBnDigits(chapterSuggestions.length)}টি অধ্যায়)
              </span>
            )}
          </div>
          {chapterSuggestions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const nextCustom = !useCustomChapter;
                setUseCustomChapter(nextCustom);
                setChapterDropdownOpen(false);
                if (!nextCustom && selectedChapters.length === 0) {
                  syncChaptersDisplay([chapterSuggestions[0]]);
                }
              }}
              className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {useCustomChapter ? 'ড্রপডাউন তালিকা' : 'নিজে লিখুন'}
            </button>
          )}
        </div>

        {chapterSuggestions.length > 0 && !useCustomChapter ? (
          <div className="relative">
            <button
              id="chapter-control"
              type="button"
              aria-haspopup="listbox"
              aria-expanded={chapterDropdownOpen}
              onClick={() => setChapterDropdownOpen((prev) => !prev)}
              className={`w-full min-h-[42px] flex items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-sm text-left transition-colors cursor-pointer ${
                chapterDropdownOpen
                  ? 'border-emerald-600 ring-2 ring-emerald-600/20 text-slate-900'
                  : 'border-slate-300 hover:border-slate-400 text-slate-900'
              }`}
            >
              <span className="truncate font-medium">
                {selectedChapters.length > 1
                  ? `${toBnDigits(selectedChapters.length)}টি অধ্যায় নির্বাচিত (${selectedChapters[0]}...)`
                  : chapter || 'অধ্যায়ের তালিকা থেকে নির্বাচন করুন'}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                  chapterDropdownOpen ? 'rotate-180 text-emerald-700' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {chapterDropdownOpen && (
              <div
                role="listbox"
                aria-label="অধ্যায়ের তালিকা"
                className="absolute z-20 left-0 right-0 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden"
              >
                <div className="px-3 py-1.5 bg-emerald-50/70 border-b border-emerald-100 flex items-center justify-between gap-2 text-[11px] text-emerald-900">
                  <span className="font-medium">একাধিক অধ্যায় টিক দিতে পারেন</span>
                  <button
                    type="button"
                    onClick={() => {
                      syncChaptersDisplay([fullBookOptionLabel]);
                      setChapterDropdownOpen(false);
                    }}
                    className="font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    সম্পূর্ণ বই
                  </button>
                </div>

                {chapterSuggestions.length > 6 && (
                  <div className="p-2 border-b border-slate-100 bg-slate-50/70">
                    <div className="relative flex items-center">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" aria-hidden="true" />
                      <input
                        type="text"
                        value={chapterSearch}
                        onChange={(e) => setChapterSearch(e.target.value)}
                        placeholder="অধ্যায় বা পাঠের নাম খুঁজুন..."
                        className="w-full rounded-md border border-slate-200 bg-white pl-8 pr-7 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                        autoFocus
                      />
                      {chapterSearch && (
                        <button
                          type="button"
                          onClick={() => setChapterSearch('')}
                          aria-label="খোঁজা মুছুন"
                          className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {filteredChapters.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-slate-500">
                      কোনো অধ্যায় খুঁজে পাওয়া যায়নি।
                    </div>
                  ) : (
                    filteredChapters.map((item) => {
                      const active = selectedChapters.includes(item);
                      return (
                        <div
                          key={item}
                          className={`w-full min-h-[40px] px-3 py-2 text-xs sm:text-[13px] flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-emerald-50 text-emerald-900 font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              syncChaptersDisplay([item]);
                              setChapterDropdownOpen(false);
                              setChapterSearch('');
                            }}
                            className="flex-1 text-left leading-snug cursor-pointer"
                          >
                            {item}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleMultiChapter(item)}
                            title="মাল্টি-অধ্যায় হিসেবে যোগ/বাদ দিন"
                            className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                              active
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 bg-white hover:border-emerald-500'
                            }`}
                          >
                            {active && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                          </button>
                        </div>
                      );
                    })
                  )}

                  {!chapterSearch.trim() && (
                    <button
                      type="button"
                      role="option"
                      aria-selected={chapter === fullBookOptionLabel}
                      onClick={() => {
                        syncChaptersDisplay([fullBookOptionLabel]);
                        setChapterDropdownOpen(false);
                      }}
                      className={`w-full min-h-[40px] px-3 py-2 text-xs sm:text-[13px] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-slate-50/50 ${
                        chapter === fullBookOptionLabel
                          ? 'bg-emerald-50 text-emerald-900 font-semibold'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span>{fullBookOptionLabel}</span>
                      {chapter === fullBookOptionLabel && (
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <input
            id="chapter-control"
            type="text"
            value={chapter}
            onChange={(e) => setChapter(e.target.value)}
            placeholder="অধ্যায়ের নাম বা নির্দিষ্ট টপিক লিখুন"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            required
          />
        )}
      </div>

      {/* SSC Board & Model Test Quick Presets */}
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-emerald-950">এসএসসি বোর্ড ও মডেল টেস্ট শর্টকাট</span>
          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-900 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={boardStyleMode}
              onChange={(e) => setBoardStyleMode(e.target.checked)}
              className="h-3.5 w-3.5 accent-emerald-600 rounded cursor-pointer"
            />
            <span>বোর্ড / টেস্ট পেপার স্টাইল</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {sscPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applySscPreset(preset.id)}
              className="w-full text-left rounded-lg border border-emerald-200 bg-white hover:bg-emerald-50 px-2.5 py-2 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">{preset.label}</span>
                <span className="text-[11px] font-semibold text-emerald-700 font-mono-num shrink-0">
                  {preset.totalMarksNote}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{preset.description}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Question Set Configuration */}
      <div className="space-y-3 pt-1 border-t border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-slate-800">প্রশ্ন সেট ও সংখ্যা</span>
          <span className="text-xs text-slate-500 font-mono-num">
            মোট প্রশ্ন: {toBnDigits(totalQuestions)}টি
          </span>
        </div>

        {!allowsCq && (
          <p className="text-[11px] font-medium text-emerald-800 leading-snug">
            {isBangla2nd
              ? 'সিলেবাস কাঠামো: বাংলা ২য় পত্রে সৃজনশীল হয় না — ব্যাকরণ (MCQ ও সংক্ষিপ্ত) ও নির্মিতি অংশ।'
              : isEnglish1st
                ? 'সিলেবাস কাঠামো: ইংরেজি ১ম পত্রে সৃজনশীল হয় না — Reading Test (Passage/Q&A/MCQ) ও Writing Test।'
                : 'সিলেবাস কাঠামো: ইংরেজি ২য় পত্রে সৃজনশীল হয় না — Grammar ও Composition অংশ।'}
          </p>
        )}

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

          {allowsCq && (
            <div>
              <label htmlFor="cq-count" className="block text-xs font-medium text-slate-600 mb-1">
                সৃজনশীল (CQ)
              </label>
              <input
                id="cq-count"
                type="number"
                min={0}
                max={100}
                value={cqCount}
                onChange={(e) => setCqCount(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono-num text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="short-count" className="block text-xs font-medium text-slate-600 mb-1">
              {isBangla2nd
                ? 'ব্যাকরণ সংক্ষিপ্ত প্রশ্ন'
                : isEnglish1st
                  ? 'Reading Q&A (সংক্ষিপ্ত)'
                  : isEnglish2nd
                    ? 'অতিরিক্ত সংক্ষিপ্ত প্রশ্ন'
                    : 'সংক্ষিপ্ত প্রশ্ন'}
            </label>
            <input
              id="short-count"
              type="number"
              min={0}
              max={100}
              value={shortCount}
              onChange={(e) => setShortCount(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono-num text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="mcq-count" className="block text-xs font-medium text-slate-600 mb-1">
              {isBangla2nd
                ? 'ব্যাকরণ MCQ'
                : isEnglish1st
                  ? 'Passage MCQ'
                  : isEnglish2nd
                    ? 'Grammar MCQ'
                    : 'বহুনির্বাচনী (MCQ)'}
            </label>
            <input
              id="mcq-count"
              type="number"
              min={0}
              max={100}
              value={mcqCount}
              onChange={(e) => setMcqCount(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono-num text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Specialized Syllabus Mode for Bangla 2nd, English 1st & English 2nd */}
      {usesSpecialPanel && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
              <BookCheck className="w-4 h-4 text-indigo-700 shrink-0" aria-hidden="true" />
              <span>
                {isBangla2nd
                  ? 'বাংলা ২য় পত্র: ব্যাকরণ ও নির্মিতি কাঠামো'
                  : isEnglish1st
                    ? 'ইংরেজি ১ম পত্র: Reading ও Writing কাঠামো'
                    : 'ইংরেজি ২য় পত্র: Grammar ও Composition কাঠামো'}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-lg border border-indigo-100">
            {(isBangla2nd
              ? [
                  { id: 'both', label: 'ব্যাকরণ + নির্মিতি' },
                  { id: 'grammar', label: 'শুধু ব্যাকরণ' },
                  { id: 'nirmiti', label: 'নির্মিতি (সারাংশ/পত্র)' },
                  { id: 'writing', label: 'প্রতিবেদন ও রচনা' },
                ]
              : isEnglish1st
                ? [
                    { id: 'both', label: 'Reading + Writing' },
                    { id: 'reading', label: 'শুধু Reading Test' },
                    { id: 'writing', label: 'শুধু Writing Test' },
                    { id: 'comprehension', label: 'Passage + Summary' },
                  ]
                : [
                    { id: 'both', label: 'Grammar + Composition' },
                    { id: 'grammar', label: 'শুধু Grammar (Part A)' },
                    { id: 'writing', label: 'Composition (Part B)' },
                    { id: 'vocabulary', label: 'Cloze Test ও Vocab' },
                  ]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEnglishFocus(opt.id as EnglishFocusMode)}
                className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
              {isBangla2nd
                ? 'নির্মিতি ও প্রয়োগমূলক প্রশ্ন সংখ্যা'
                : isEnglish1st
                  ? 'Reading ও Writing আইটেম সংখ্যা'
                  : 'Grammar ও Composition আইটেম সংখ্যা'}
            </label>
            <input
              id="eng-count"
              type="number"
              min={0}
              max={100}
              value={englishItemCount}
              onChange={(e) => setEnglishItemCount(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-mono-num text-slate-900 focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-700">
              {isBangla2nd
                ? 'সিলেবাস অনুযায়ী পছন্দের ব্যাকরণ ও নির্মিতি টপিক:'
                : isEnglish1st
                  ? 'Reading ও Writing Test টপিক নির্বাচন:'
                  : 'Grammar ও Composition টপিক নির্বাচন:'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(isBangla2nd
                ? [
                    ...(englishFocus === 'nirmiti' || englishFocus === 'writing'
                      ? []
                      : BANGLA_2ND_GRAMMAR_TOPICS),
                    ...(englishFocus === 'grammar' ? [] : BANGLA_2ND_NIRMITI_TOPICS),
                  ]
                : isEnglish1st
                  ? [
                      ...(englishFocus === 'writing' ? [] : ENGLISH_1ST_READING_TOPICS),
                      ...(englishFocus === 'reading' || englishFocus === 'comprehension'
                        ? []
                        : ENGLISH_1ST_WRITING_TOPICS),
                    ]
                  : [
                      ...(englishFocus === 'writing' || englishFocus === 'vocabulary'
                        ? []
                        : ENGLISH_GRAMMAR_TOPICS),
                      ...(englishFocus === 'grammar'
                        ? []
                        : englishFocus === 'writing'
                          ? ['Formal Letter / CV / Email', 'Paragraph & Composition']
                          : ENGLISH_VOCAB_TOPICS),
                    ]
              ).map((topic) => {
                const active = englishTopics.includes(topic);
                return (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => toggleEnglishTopic(topic)}
                    className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer ${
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
              <div className={`grid gap-1.5 ${allowsCq ? 'grid-cols-3' : 'grid-cols-2'}`}>
                {[
                  ...(allowsCq ? [{ id: 'cq' as const, label: 'সৃজনশীল' }] : []),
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
