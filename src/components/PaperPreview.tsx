import React, { useEffect, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Check,
  Download,
  Edit3,
  FileDown,
  FilePlus2,
  FileText,
  Globe,
  Loader2,
  RefreshCw,
  Save,
  ScanLine,
  Shuffle,
  Stamp,
  X,
} from 'lucide-react';
import { SET_CODES, detectPaperPattern } from '../data/curriculum';
import type {
  CreativeQuestion,
  EnglishSpecializedItem,
  GeneratedQuestionPaper,
  McqQuestion,
  QuestionViewMode,
  RegenerateQuestionKind,
  ShortQuestion,
} from '../types/question';
import { toBnDigits } from '../utils/bengali';
import { downloadHandNoteBookletDocx, downloadQuestionPaperDocx } from '../utils/exportDocx';
import { downloadHandNoteBookletPdf, downloadQuestionPaperPdf } from '../utils/exportPdf';
import { DiagramBox } from './DiagramBox';
import { HandNoteCard } from './HandNoteCard';
import { OmrCheckModal } from './OmrCheckModal';
import { PaperBrandingModal } from './PaperBrandingModal';
import { QuizPublisherModal } from './QuizPublisherModal';
import { RichMathText } from './RichMathText';

interface PaperPreviewProps {
  paper: GeneratedQuestionPaper;
  viewMode: QuestionViewMode;
  onChangeViewMode: (mode: QuestionViewMode) => void;
  isGenerating: boolean;
  onResetPaper?: () => void;
  onUpdatePaper?: (updated: GeneratedQuestionPaper) => Promise<void> | void;
  onRegenerateItem?: (kind: RegenerateQuestionKind, index: number) => Promise<void>;
  onSaveToBank?: (kind: RegenerateQuestionKind, index: number) => Promise<void>;
  regeneratingKey?: string | null;
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const MCQ_LABELS: Array<'ক' | 'খ' | 'গ' | 'ঘ'> = ['ক', 'খ', 'গ', 'ঘ'];

export const PaperPreview: React.FC<PaperPreviewProps> = ({
  paper,
  viewMode,
  onChangeViewMode,
  isGenerating,
  onResetPaper,
  onUpdatePaper,
  onRegenerateItem,
  onSaveToBank,
  regeneratingKey,
}) => {
  const [exportingWord, setExportingWord] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingBookletPdf, setExportingBookletPdf] = useState(false);
  const [exportingBookletDocx, setExportingBookletDocx] = useState(false);

  const [showBrandingModal, setShowBrandingModal] = useState(false);
  const [showOmrModal, setShowOmrModal] = useState(false);
  const [showQuizModal, setShowQuizModal] = useState(false);

  const [savedBankKeys, setSavedBankKeys] = useState<Record<string, boolean>>({});
  const [editingHeader, setEditingHeader] = useState(false);
  const [headerDraft, setHeaderDraft] = useState({
    institutionName: paper.institutionName,
    examTitle: paper.examTitle,
    chapter: paper.chapter,
    duration: paper.duration,
  });

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [cqDraft, setCqDraft] = useState<CreativeQuestion | null>(null);
  const [shortDraft, setShortDraft] = useState<ShortQuestion | null>(null);
  const [mcqDraft, setMcqDraft] = useState<McqQuestion | null>(null);
  const [engDraft, setEngDraft] = useState<EnglishSpecializedItem | null>(null);

  useEffect(() => {
    setEditingHeader(false);
    setEditingKey(null);
    setCqDraft(null);
    setShortDraft(null);
    setMcqDraft(null);
    setEngDraft(null);
    setHeaderDraft({
      institutionName: paper.institutionName || '',
      examTitle: paper.examTitle || '',
      chapter: paper.chapter || '',
      duration: paper.duration || '',
    });
  }, [paper.id, paper.institutionName, paper.examTitle, paper.chapter, paper.duration]);

  const cqQuestions = Array.isArray(paper.cqQuestions) ? paper.cqQuestions : [];
  const shortQuestions = Array.isArray(paper.shortQuestions) ? paper.shortQuestions : [];
  const mcqQuestions = Array.isArray(paper.mcqQuestions) ? paper.mcqQuestions : [];
  const englishItems = Array.isArray(paper.englishItems) ? paper.englishItems : [];

  const showQuestions = viewMode === 'paper' || viewMode === 'combined';
  const showAnswers = viewMode === 'handnote' || viewMode === 'combined';
  const paperPattern = detectPaperPattern(paper.subject || '');
  const isBangla2nd = paperPattern === 'bangla_2nd';
  const isEnglish1st = paperPattern === 'english_1st';
  const isEnglish2nd = paperPattern === 'english_2nd';

  const shortHeading = isBangla2nd
    ? 'ব্যাকরণ সংক্ষিপ্ত ও প্রয়োগমূলক প্রশ্ন'
    : isEnglish1st
      ? 'Reading Test: Open-Ended Questions (Q&A)'
      : isEnglish2nd
        ? 'Grammar Short Practice'
        : cqQuestions.length > 0
          ? 'খ বিভাগ: সংক্ষিপ্ত উত্তর প্রশ্ন'
          : 'সংক্ষিপ্ত উত্তর প্রশ্ন';

  const mcqHeading = isBangla2nd
    ? 'ব্যাকরণ বহুনির্বাচনী প্রশ্ন (MCQ)'
    : isEnglish1st
      ? 'Reading Test: Multiple Choice Questions (MCQ)'
      : isEnglish2nd
        ? 'Grammar MCQ'
        : cqQuestions.length > 0
          ? 'গ বিভাগ: বহুনির্বাচনী প্রশ্ন (MCQ)'
          : 'বহুনির্বাচনী প্রশ্ন (MCQ)';

  const specialHeading = isBangla2nd
    ? 'নির্মিতি ও রচনামূলক অংশ'
    : isEnglish1st
      ? 'English 1st Paper: Reading & Writing Test'
      : isEnglish2nd
        ? 'English 2nd Paper: Grammar & Composition'
        : 'English Special: Grammar & Vocabulary';

  const handleDownloadPdf = async () => {
    try {
      setExportingPdf(true);
      await downloadQuestionPaperPdf(paper, viewMode);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadWord = async () => {
    try {
      setExportingWord(true);
      await downloadQuestionPaperDocx(paper, viewMode);
    } finally {
      setExportingWord(false);
    }
  };

  const handleBookletPdf = async () => {
    try {
      setExportingBookletPdf(true);
      await downloadHandNoteBookletPdf(paper);
    } finally {
      setExportingBookletPdf(false);
    }
  };

  const handleBookletWord = async () => {
    try {
      setExportingBookletDocx(true);
      await downloadHandNoteBookletDocx(paper);
    } finally {
      setExportingBookletDocx(false);
    }
  };

  const handleShuffleSet = async (targetSetCode: string) => {
    if (!onUpdatePaper) return;

    const shuffledCq = shuffleArray(cqQuestions).map((q, idx) => ({ ...q, number: idx + 1 }));
    const shuffledShort = shuffleArray(shortQuestions).map((q, idx) => ({ ...q, number: idx + 1 }));
    const shuffledEng = shuffleArray(englishItems).map((q, idx) => ({ ...q, number: idx + 1 }));

    const shuffledMcq = shuffleArray(mcqQuestions).map((mcq, idx) => {
      const safeOpts = Array.isArray(mcq.options) ? mcq.options : [];
      const originalCorrectObj = safeOpts.find((o) => o.label === mcq.correctLabel);
      const correctText = originalCorrectObj?.text || '';
      const shuffledOptsRaw = shuffleArray(safeOpts);
      const remappedOptions = shuffledOptsRaw.map((opt, oIdx) => ({
        label: MCQ_LABELS[oIdx] || opt.label,
        text: opt.text,
      }));
      const newCorrect =
        remappedOptions.find((o) => o.text === correctText)?.label || mcq.correctLabel;

      return {
        ...mcq,
        number: idx + 1,
        options: remappedOptions,
        correctLabel: newCorrect,
      };
    });

    await onUpdatePaper({
      ...paper,
      setCode: targetSetCode,
      cqQuestions: shuffledCq,
      shortQuestions: shuffledShort,
      mcqQuestions: shuffledMcq,
      englishItems: shuffledEng,
    });
  };

  const handleBankSave = async (kind: RegenerateQuestionKind, index: number) => {
    if (!onSaveToBank) return;
    const key = `${kind}-${index}`;
    await onSaveToBank(kind, index);
    setSavedBankKeys((prev) => ({ ...prev, [key]: true }));
  };

  const saveHeaderEdit = async () => {
    if (!onUpdatePaper) return;
    await onUpdatePaper({
      ...paper,
      institutionName: headerDraft.institutionName.trim() || paper.institutionName,
      examTitle: headerDraft.examTitle.trim() || paper.examTitle,
      chapter: headerDraft.chapter.trim() || paper.chapter,
      duration: headerDraft.duration.trim() || paper.duration,
    });
    setEditingHeader(false);
  };

  const saveCqDraft = async (idx: number) => {
    if (!onUpdatePaper || !cqDraft) return;
    const next = [...cqQuestions];
    next[idx] = cqDraft;
    await onUpdatePaper({ ...paper, cqQuestions: next });
    setEditingKey(null);
    setCqDraft(null);
  };

  const saveShortDraft = async (idx: number) => {
    if (!onUpdatePaper || !shortDraft) return;
    const next = [...shortQuestions];
    next[idx] = shortDraft;
    await onUpdatePaper({ ...paper, shortQuestions: next });
    setEditingKey(null);
    setShortDraft(null);
  };

  const saveMcqDraft = async (idx: number) => {
    if (!onUpdatePaper || !mcqDraft) return;
    const next = [...mcqQuestions];
    next[idx] = mcqDraft;
    await onUpdatePaper({ ...paper, mcqQuestions: next });
    setEditingKey(null);
    setMcqDraft(null);
  };

  const saveEngDraft = async (idx: number) => {
    if (!onUpdatePaper || !engDraft) return;
    const next = [...englishItems];
    next[idx] = engDraft;
    await onUpdatePaper({ ...paper, englishItems: next });
    setEditingKey(null);
    setEngDraft(null);
  };

  return (
    <div className="space-y-3">
      {/* Primary Stage Toolbar */}
      <div className="no-print space-y-2.5 rounded-xl border border-slate-200 bg-white px-3 sm:px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="w-full lg:w-auto flex flex-wrap sm:flex-nowrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {[
              { id: 'combined' as const, label: 'প্রশ্ন ও হ্যান্ড নোট' },
              { id: 'paper' as const, label: 'শুধু প্রশ্নপত্র' },
              { id: 'handnote' as const, label: 'শুধু হ্যান্ড নোট উত্তর' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeViewMode(tab.id)}
                className={`flex-1 sm:flex-initial text-center px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="w-full lg:w-auto flex flex-wrap items-center gap-2">
            {onResetPaper && (
              <button
                type="button"
                onClick={onResetPaper}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
                <span>নতুন পাতা</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={exportingPdf}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-60 px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-emerald-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700 shrink-0" aria-hidden="true" />
              ) : (
                <FileDown className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              )}
              <span>PDF ডাউনলোড</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadWord}
              disabled={exportingWord}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              {exportingWord ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">Word (.docx) ডাউনলোড</span>
              <span className="sm:hidden">Word ডাউনলোড</span>
            </button>
          </div>
        </div>

        {/* Pro Tools Row: 4-Set Shuffle, Branding, Booklet, OMR, Live Quiz */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
          {onUpdatePaper && (
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700">
              <Shuffle className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">৪-সেট শাফল:</span>
              {SET_CODES.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => void handleShuffleSet(code)}
                  className={`px-1.5 py-0.5 rounded text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
                    paper.setCode === code
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  {code.replace('সেট - ', '')}
                </button>
              ))}
            </div>
          )}

          {onUpdatePaper && (
            <button
              type="button"
              onClick={() => setShowBrandingModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
            >
              <Stamp className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>লোগো / ওয়াটারমার্ক</span>
            </button>
          )}

          <button
            type="button"
            disabled={exportingBookletPdf}
            onClick={handleBookletPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
          >
            {exportingBookletPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700 shrink-0" />
            ) : (
              <BookOpen className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            )}
            <span>নোট বুকলেট (PDF)</span>
          </button>

          <button
            type="button"
            disabled={exportingBookletDocx}
            onClick={handleBookletWord}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
          >
            {exportingBookletDocx ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700 shrink-0" />
            ) : (
              <BookOpen className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
            )}
            <span>নোট বুকলেট (Word)</span>
          </button>

          <button
            type="button"
            onClick={() => setShowOmrModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
          >
            <ScanLine className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>OMR ও খাতা চেকার</span>
          </button>

          <button
            type="button"
            onClick={() => setShowQuizModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 whitespace-nowrap cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>অনলাইন কুইজ ও ফলাফল</span>
          </button>
        </div>
      </div>

      {/* A4 Printable Sheet */}
      <article
        className={`print-sheet relative overflow-hidden rounded-xl border border-slate-200 bg-white p-6 sm:p-10 shadow-xs transition-opacity ${
          isGenerating ? 'opacity-60 pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* Subtle Diagonal Watermark */}
        {paper.watermarkText?.trim() && (
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <span className="-rotate-30 text-3xl sm:text-5xl font-extrabold tracking-widest text-slate-900/[0.045] whitespace-nowrap">
              {paper.watermarkText.trim()}
            </span>
          </div>
        )}

        {/* Exam Header */}
        <header className="relative border-b-2 border-slate-800 pb-4 text-center">
          {onUpdatePaper && !editingHeader && (
            <button
              type="button"
              onClick={() => {
                setHeaderDraft({
                  institutionName: paper.institutionName,
                  examTitle: paper.examTitle,
                  chapter: paper.chapter,
                  duration: paper.duration,
                });
                setEditingHeader(true);
              }}
              className="no-print absolute right-0 top-0 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600 cursor-pointer"
            >
              <Edit3 className="w-3 h-3" />
              <span>শিরোনাম সম্পাদনা</span>
            </button>
          )}

          {paper.logoDataUrl && (
            <img
              src={paper.logoDataUrl}
              alt="প্রতিষ্ঠানের লোগো"
              className="h-14 w-auto mx-auto mb-2 object-contain"
            />
          )}

          {editingHeader ? (
            <div className="no-print max-w-xl mx-auto space-y-2 text-left bg-slate-50 border border-slate-200 rounded-xl p-3 my-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={headerDraft.institutionName}
                  onChange={(e) => setHeaderDraft((d) => ({ ...d, institutionName: e.target.value }))}
                  placeholder="প্রতিষ্ঠানের নাম"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                />
                <input
                  type="text"
                  value={headerDraft.examTitle}
                  onChange={(e) => setHeaderDraft((d) => ({ ...d, examTitle: e.target.value }))}
                  placeholder="পরীক্ষার নাম"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={headerDraft.chapter}
                  onChange={(e) => setHeaderDraft((d) => ({ ...d, chapter: e.target.value }))}
                  placeholder="অধ্যায়"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={headerDraft.duration}
                  onChange={(e) => setHeaderDraft((d) => ({ ...d, duration: e.target.value }))}
                  placeholder="সময়"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingHeader(false)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  onClick={() => void saveHeaderEdit()}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                >
                  <Save className="w-3 h-3" />
                  <span>সেভ</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {paper.institutionName}
              </h1>
              <p className="mt-1 text-sm sm:text-base font-semibold text-slate-800">
                {paper.examTitle} — {paper.setCode}
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-700">
                <span>শ্রেণি: {paper.classLevel}</span>
                <span aria-hidden="true">·</span>
                <span>বিষয়: {paper.subject}</span>
                <span aria-hidden="true">·</span>
                <span>অধ্যায়: {paper.chapter}</span>
              </div>
            </>
          )}

          <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2.5 text-xs sm:text-sm font-semibold text-slate-800 font-mono-num">
            <span>সময়: {paper.duration}</span>
            <span>
              {viewMode === 'handnote'
                ? 'সহজ সরল হ্যান্ড নোট উত্তরপত্র'
                : viewMode === 'paper'
                  ? 'প্রশ্নপত্র (NCTB)'
                  : 'প্রশ্ন ও হ্যান্ড নোট গাইড'}
            </span>
            <span>পূর্ণমান: {toBnDigits(paper.totalMarks)}</span>
          </div>
        </header>

        {/* Section A: Creative Questions (CQ) */}
        {cqQuestions.length > 0 && (
          <section className="relative mt-7 space-y-6">
            <div className="border-b border-slate-300 pb-1.5 flex items-baseline justify-between">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                ক বিভাগ: সৃজনশীল প্রশ্ন
              </h2>
              <span className="text-xs text-slate-500 font-mono-num">
                ({toBnDigits(cqQuestions.length)} × ১০ = {toBnDigits(cqQuestions.length * 10)} নম্বর)
              </span>
            </div>

            {cqQuestions.map((cq, cqIdx) => {
              const itemKey = `cq-${cqIdx}`;
              const isRegen = regeneratingKey === itemKey;
              const isEditingThis = editingKey === itemKey && cqDraft;
              const isSaved = savedBankKeys[itemKey];

              return (
                <div key={cq.id} className="print-avoid-break space-y-3 pb-5 border-b border-slate-100 last:border-b-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 font-mono-num">
                        প্রশ্ন {toBnDigits(cq.number)}।
                      </span>
                      <span className="text-xs text-slate-500">
                        {cq.topicTag} · {cq.difficulty} স্তর
                      </span>
                    </div>

                    <div className="no-print flex items-center gap-1">
                      {onRegenerateItem && (
                        <button
                          type="button"
                          disabled={isRegen}
                          onClick={() => void onRegenerateItem('cq', cqIdx)}
                          title="এই প্রশ্নটি AI দিয়ে নতুন করে তৈরি করুন"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white hover:bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${isRegen ? 'animate-spin text-emerald-600' : ''}`} />
                          <span>বদলান</span>
                        </button>
                      )}
                      {onSaveToBank && (
                        <button
                          type="button"
                          onClick={() => void handleBankSave('cq', cqIdx)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white hover:bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 cursor-pointer"
                        >
                          {isSaved ? (
                            <BookmarkCheck className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <BookmarkPlus className="w-3 h-3 text-emerald-700" />
                          )}
                          <span>{isSaved ? 'সেভ হয়েছে' : 'ব্যাংক'}</span>
                        </button>
                      )}
                      {onUpdatePaper && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKey(itemKey);
                            setCqDraft(JSON.parse(JSON.stringify(cq)));
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white hover:bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>এডিট</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditingThis ? (
                    <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
                      <label className="block text-[11px] font-bold text-slate-700">উদ্দীপক সম্পাদনা</label>
                      <textarea
                        rows={3}
                        value={cqDraft.stem}
                        onChange={(e) => setCqDraft({ ...cqDraft, stem: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      {(cqDraft.subQuestions || []).map((sub, sIdx) => (
                        <div key={`${sub.label}-${sIdx}`} className="space-y-1 border-t border-emerald-200/60 pt-2">
                          <label className="block text-[11px] font-bold text-slate-700">({sub.label}) প্রশ্ন</label>
                          <input
                            type="text"
                            value={sub.question}
                            onChange={(e) => {
                              const subs = [...(cqDraft.subQuestions || [])];
                              subs[sIdx] = { ...subs[sIdx], question: e.target.value };
                              setCqDraft({ ...cqDraft, subQuestions: subs });
                            }}
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                          />
                          <input
                            type="text"
                            value={sub.handNote?.coreIdea || ''}
                            onChange={(e) => {
                              const subs = [...(cqDraft.subQuestions || [])];
                              const prevHn = subs[sIdx].handNote || { coreIdea: '', explanation: '', bulletPoints: [] };
                              subs[sIdx] = {
                                ...subs[sIdx],
                                handNote: { ...prevHn, coreIdea: e.target.value },
                              };
                              setCqDraft({ ...cqDraft, subQuestions: subs });
                            }}
                            placeholder="মূল উত্তর"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                          />
                        </div>
                      ))}
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKey(null);
                            setCqDraft(null);
                          }}
                          className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 cursor-pointer"
                        >
                          বাতিল
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveCqDraft(cqIdx)}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                        >
                          <Save className="w-3 h-3" />
                          <span>সংরক্ষণ</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {showQuestions && (
                        <p className="text-sm sm:text-[15px] text-slate-800 leading-relaxed">
                          <RichMathText text={cq.stem} />
                        </p>
                      )}

                      {showQuestions && cq.svgDiagram && (
                        <DiagramBox svgCode={cq.svgDiagram} caption={cq.diagramCaption} />
                      )}

                      <div className="space-y-3.5 pl-1 sm:pl-3">
                        {(cq.subQuestions || []).map((sq, sIdx) => (
                          <div key={`${sq.label}-${sIdx}`} className="space-y-1.5">
                            <div className="flex items-start justify-between gap-3 text-sm sm:text-[15px] text-slate-900">
                              <div className="flex-1 leading-relaxed">
                                <span className="font-bold mr-1.5">({sq.label})</span>
                                <RichMathText text={sq.question} />
                                <span className="ml-2 text-xs text-slate-500 no-print">
                                  ({sq.cognitiveLevel})
                                </span>
                              </div>
                              <span className="text-xs font-semibold text-slate-700 font-mono-num shrink-0 pt-0.5">
                                [{toBnDigits(sq.marks)}]
                              </span>
                            </div>

                            {showAnswers && sq.handNote && (
                              <HandNoteCard
                                handNote={sq.handNote}
                                label={`(${sq.label}) হ্যান্ড নোট উত্তর`}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {/* Section B: Short Questions */}
        {shortQuestions.length > 0 && (
          <section className="relative mt-8 space-y-5">
            <div className="border-b border-slate-300 pb-1.5 flex items-baseline justify-between">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {shortHeading}
              </h2>
              <span className="text-xs text-slate-500 font-mono-num">
                ({toBnDigits(shortQuestions.length)}টি প্রশ্ন)
              </span>
            </div>

            {shortQuestions.map((sq, sqIdx) => {
              const itemKey = `short-${sqIdx}`;
              const isRegen = regeneratingKey === itemKey;
              const isEditingThis = editingKey === itemKey && shortDraft;
              const isSaved = savedBankKeys[itemKey];

              return (
                <div key={sq.id} className="print-avoid-break space-y-2 pb-4 border-b border-slate-100 last:border-b-0">
                  <div className="flex items-start justify-between gap-3 text-sm sm:text-[15px] text-slate-900">
                    <div className="flex-1 leading-relaxed">
                      <span className="font-bold mr-1.5 font-mono-num">
                        {toBnDigits(sq.number)}।
                      </span>
                      <RichMathText text={sq.question} />
                      <span className="ml-2 text-xs text-slate-500 no-print">
                        · {sq.difficulty} স্তর
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="no-print flex items-center gap-1">
                        {onRegenerateItem && (
                          <button
                            type="button"
                            disabled={isRegen}
                            onClick={() => void onRegenerateItem('short', sqIdx)}
                            className="rounded border border-slate-200 bg-white hover:bg-slate-50 p-1 text-slate-500 cursor-pointer"
                            title="প্রশ্ন বদলান"
                          >
                            <RefreshCw className={`w-3 h-3 ${isRegen ? 'animate-spin text-emerald-600' : ''}`} />
                          </button>
                        )}
                        {onSaveToBank && (
                          <button
                            type="button"
                            onClick={() => void handleBankSave('short', sqIdx)}
                            className="rounded border border-slate-200 bg-white hover:bg-emerald-50 p-1 text-slate-600 cursor-pointer"
                            title="প্রশ্নব্যাংকে সেভ"
                          >
                            {isSaved ? (
                              <BookmarkCheck className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <BookmarkPlus className="w-3 h-3 text-emerald-700" />
                            )}
                          </button>
                        )}
                        {onUpdatePaper && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingKey(itemKey);
                              setShortDraft(JSON.parse(JSON.stringify(sq)));
                            }}
                            className="rounded border border-slate-200 bg-white hover:bg-slate-50 p-1 text-slate-600 cursor-pointer"
                            title="সম্পাদনা"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <span className="text-xs font-semibold text-slate-700 font-mono-num pt-0.5">
                        [{toBnDigits(sq.marks)}]
                      </span>
                    </div>
                  </div>

                  {isEditingThis ? (
                    <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2">
                      <input
                        type="text"
                        value={shortDraft.question}
                        onChange={(e) => setShortDraft({ ...shortDraft, question: e.target.value })}
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={shortDraft.handNote?.coreIdea || ''}
                        onChange={(e) =>
                          setShortDraft({
                            ...shortDraft,
                            handNote: {
                              ...(shortDraft.handNote || { coreIdea: '', explanation: '', bulletPoints: [] }),
                              coreIdea: e.target.value,
                            },
                          })
                        }
                        placeholder="মূল উত্তর"
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <textarea
                        rows={2}
                        value={shortDraft.handNote?.explanation || ''}
                        onChange={(e) =>
                          setShortDraft({
                            ...shortDraft,
                            handNote: {
                              ...(shortDraft.handNote || { coreIdea: '', explanation: '', bulletPoints: [] }),
                              explanation: e.target.value,
                            },
                          })
                        }
                        placeholder="ব্যাখ্যা"
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKey(null);
                            setShortDraft(null);
                          }}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs cursor-pointer"
                        >
                          বাতিল
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveShortDraft(sqIdx)}
                          className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                        >
                          সংরক্ষণ
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {showQuestions && sq.svgDiagram && (
                        <DiagramBox svgCode={sq.svgDiagram} caption={sq.diagramCaption} />
                      )}

                      {showAnswers && sq.handNote && (
                        <HandNoteCard handNote={sq.handNote} label="সহজ হ্যান্ড নোট উত্তর" />
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {/* Section C: MCQ Questions */}
        {mcqQuestions.length > 0 && (
          <section className="relative mt-8 space-y-5">
            <div className="border-b border-slate-300 pb-1.5 flex items-baseline justify-between">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {mcqHeading}
              </h2>
              <span className="text-xs text-slate-500 font-mono-num">
                ({toBnDigits(mcqQuestions.length)} × ১ = {toBnDigits(mcqQuestions.length)} নম্বর)
              </span>
            </div>

            <div className="space-y-5">
              {mcqQuestions.map((mcq, mcqIdx) => {
                const itemKey = `mcq-${mcqIdx}`;
                const isRegen = regeneratingKey === itemKey;
                const isEditingThis = editingKey === itemKey && mcqDraft;
                const isSaved = savedBankKeys[itemKey];

                return (
                  <div key={mcq.id} className="print-avoid-break space-y-2 pb-4 border-b border-slate-100 last:border-b-0">
                    <div className="flex items-start justify-between gap-3 text-sm sm:text-[15px] text-slate-900">
                      <div className="flex-1 leading-relaxed">
                        <span className="font-bold mr-1.5 font-mono-num">
                          {toBnDigits(mcq.number)}।
                        </span>
                        <RichMathText text={mcq.question} />
                      </div>
                      <div className="no-print flex items-center gap-1 shrink-0">
                        <span className="text-xs text-slate-500 mr-1">{mcq.difficulty}</span>
                        {onRegenerateItem && (
                          <button
                            type="button"
                            disabled={isRegen}
                            onClick={() => void onRegenerateItem('mcq', mcqIdx)}
                            className="rounded border border-slate-200 bg-white hover:bg-slate-50 p-1 text-slate-500 cursor-pointer"
                            title="প্রশ্ন বদলান"
                          >
                            <RefreshCw className={`w-3 h-3 ${isRegen ? 'animate-spin text-emerald-600' : ''}`} />
                          </button>
                        )}
                        {onSaveToBank && (
                          <button
                            type="button"
                            onClick={() => void handleBankSave('mcq', mcqIdx)}
                            className="rounded border border-slate-200 bg-white hover:bg-emerald-50 p-1 text-slate-600 cursor-pointer"
                            title="প্রশ্নব্যাংকে সেভ"
                          >
                            {isSaved ? (
                              <BookmarkCheck className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <BookmarkPlus className="w-3 h-3 text-emerald-700" />
                            )}
                          </button>
                        )}
                        {onUpdatePaper && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingKey(itemKey);
                              setMcqDraft(JSON.parse(JSON.stringify(mcq)));
                            }}
                            className="rounded border border-slate-200 bg-white hover:bg-slate-50 p-1 text-slate-600 cursor-pointer"
                            title="সম্পাদনা"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditingThis ? (
                      <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2">
                        <input
                          type="text"
                          value={mcqDraft.question}
                          onChange={(e) => setMcqDraft({ ...mcqDraft, question: e.target.value })}
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {(mcqDraft.options || []).map((opt, oIdx) => (
                            <div key={`${opt.label}-${oIdx}`} className="flex items-center gap-1.5">
                              <span className="text-xs font-bold">({opt.label})</span>
                              <input
                                type="text"
                                value={opt.text}
                                onChange={(e) => {
                                  const nextOpts = [...(mcqDraft.options || [])];
                                  nextOpts[oIdx] = { ...nextOpts[oIdx], text: e.target.value };
                                  setMcqDraft({ ...mcqDraft, options: nextOpts });
                                }}
                                className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                              />
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-1.5 text-xs">
                            <span className="font-semibold">সঠিক উত্তর:</span>
                            <select
                              value={mcqDraft.correctLabel}
                              onChange={(e) =>
                                setMcqDraft({
                                  ...mcqDraft,
                                  correctLabel: e.target.value as 'ক' | 'খ' | 'গ' | 'ঘ',
                                })
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              {MCQ_LABELS.map((l) => (
                                <option key={l} value={l}>
                                  {l}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingKey(null);
                                setMcqDraft(null);
                              }}
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs cursor-pointer"
                            >
                              বাতিল
                            </button>
                            <button
                              type="button"
                              onClick={() => void saveMcqDraft(mcqIdx)}
                              className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                            >
                              সংরক্ষণ
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        {showQuestions && mcq.svgDiagram && (
                          <DiagramBox svgCode={mcq.svgDiagram} caption={mcq.diagramCaption} />
                        )}

                        {showQuestions && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-4 text-sm text-slate-800">
                            {(mcq.options || []).map((opt, oIdx) => {
                              const isCorrect = showAnswers && opt.label === mcq.correctLabel;
                              return (
                                <div
                                  key={`${opt.label}-${oIdx}`}
                                  className={`rounded-md px-2.5 py-1.5 border ${
                                    isCorrect
                                      ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-900'
                                      : 'border-slate-200 bg-white'
                                  }`}
                                >
                                  <span className="font-semibold mr-1.5">({opt.label})</span>
                                  <RichMathText text={opt.text} />
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {showAnswers && mcq.handNote && (
                          <HandNoteCard
                            handNote={mcq.handNote}
                            label={`সঠিক উত্তর: (${mcq.correctLabel}) · হ্যান্ড নোট ব্যাখ্যা`}
                          />
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Section D: Specialized Syllabus Items (Bangla 2nd Nirmiti / English 1st & 2nd) */}
        {englishItems.length > 0 && (
          <section className="relative mt-8 space-y-5">
            <div className="border-b border-slate-300 pb-1.5 flex items-baseline justify-between">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {specialHeading}
              </h2>
              <span className="text-xs text-slate-500 font-mono-num">
                {isBangla2nd
                  ? `(${toBnDigits(englishItems.length)}টি প্রশ্ন)`
                  : `(${toBnDigits(englishItems.length)} items)`}
              </span>
            </div>

            {englishItems.map((item, engIdx) => {
              const itemKey = `english-${engIdx}`;
              const isRegen = regeneratingKey === itemKey;
              const isEditingThis = editingKey === itemKey && engDraft;
              const isSaved = savedBankKeys[itemKey];

              return (
                <div key={item.id} className="print-avoid-break space-y-2 pb-4 border-b border-slate-100 last:border-b-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-500">
                    <span>
                      <strong className="text-slate-900 text-sm mr-1.5 font-mono-num">
                        {isBangla2nd ? `${toBnDigits(item.number)}।` : `${item.number}.`}
                      </strong>
                      {item.category} · {item.subType} · {item.difficulty}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <div className="no-print flex items-center gap-1">
                        {onRegenerateItem && (
                          <button
                            type="button"
                            disabled={isRegen}
                            onClick={() => void onRegenerateItem('english', engIdx)}
                            className="rounded border border-slate-200 bg-white hover:bg-slate-50 p-1 text-slate-500 cursor-pointer"
                            title="আইটেম বদলান"
                          >
                            <RefreshCw className={`w-3 h-3 ${isRegen ? 'animate-spin text-emerald-600' : ''}`} />
                          </button>
                        )}
                        {onSaveToBank && (
                          <button
                            type="button"
                            onClick={() => void handleBankSave('english', engIdx)}
                            className="rounded border border-slate-200 bg-white hover:bg-emerald-50 p-1 text-slate-600 cursor-pointer"
                            title="প্রশ্নব্যাংকে সেভ"
                          >
                            {isSaved ? (
                              <BookmarkCheck className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <BookmarkPlus className="w-3 h-3 text-emerald-700" />
                            )}
                          </button>
                        )}
                        {onUpdatePaper && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingKey(itemKey);
                              setEngDraft(JSON.parse(JSON.stringify(item)));
                            }}
                            className="rounded border border-slate-200 bg-white hover:bg-slate-50 p-1 text-slate-600 cursor-pointer"
                            title="সম্পাদনা"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <span className="font-mono-num font-semibold text-slate-700">
                        [{isBangla2nd ? toBnDigits(item.marks) : item.marks}]
                      </span>
                    </div>
                  </div>

                  {isEditingThis ? (
                    <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2">
                      <input
                        type="text"
                        value={engDraft.instruction}
                        onChange={(e) => setEngDraft({ ...engDraft, instruction: e.target.value })}
                        placeholder="Instruction"
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                      <textarea
                        rows={3}
                        value={engDraft.promptText}
                        onChange={(e) => setEngDraft({ ...engDraft, promptText: e.target.value })}
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={engDraft.correctAnswer}
                        onChange={(e) => setEngDraft({ ...engDraft, correctAnswer: e.target.value })}
                        placeholder="Correct Answer"
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKey(null);
                            setEngDraft(null);
                          }}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs cursor-pointer"
                        >
                          বাতিল
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveEngDraft(engIdx)}
                          className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                        >
                          সংরক্ষণ
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {showQuestions && (
                        <div className="space-y-1.5 pl-1">
                          <p className="text-xs font-medium italic text-slate-600">{item.instruction}</p>
                          <p className="text-sm sm:text-[15px] text-slate-900 leading-relaxed whitespace-pre-line">
                            <RichMathText text={item.promptText} />
                          </p>
                          {item.options && item.options.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-700">
                              {item.options.map((opt, oIdx) => (
                                <span
                                  key={oIdx}
                                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1"
                                >
                                  {opt}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {showAnswers && item.handNote && (
                        <HandNoteCard
                          handNote={item.handNote}
                          label={
                            isBangla2nd
                              ? `উত্তর / মূল বিষয়: ${item.correctAnswer} · হ্যান্ড নোট সমাধান`
                              : `Answer: ${item.correctAnswer} · বাংলা হ্যান্ড নোট`
                          }
                        />
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {/* Empty safety state */}
        {cqQuestions.length === 0 &&
          shortQuestions.length === 0 &&
          mcqQuestions.length === 0 &&
          englishItems.length === 0 && (
            <div className="py-12 text-center text-slate-500">
              <FileText className="w-8 h-8 mx-auto mb-2 text-slate-400" aria-hidden="true" />
              <p className="text-sm">এই সেটে কোনো প্রশ্ন পাওয়া যায়নি। নতুন প্রশ্ন তৈরি করুন।</p>
            </div>
          )}

        {/* Custom Footer */}
        {paper.footerText?.trim() && (
          <footer className="mt-8 border-t border-slate-200 pt-3 text-center text-xs text-slate-500">
            {paper.footerText.trim()}
          </footer>
        )}
      </article>

      {/* Modals */}
      {showBrandingModal && onUpdatePaper && (
        <PaperBrandingModal
          paper={paper}
          onClose={() => setShowBrandingModal(false)}
          onSaveBranding={async (updates) => {
            await onUpdatePaper({
              ...paper,
              ...updates,
            });
          }}
        />
      )}

      {showOmrModal && (
        <OmrCheckModal paper={paper} onClose={() => setShowOmrModal(false)} />
      )}

      {showQuizModal && (
        <QuizPublisherModal paper={paper} onClose={() => setShowQuizModal(false)} />
      )}
    </div>
  );
};
