import React, { useState } from 'react';
import { Download, FileDown, FilePlus2, FileText, Loader2 } from 'lucide-react';
import { detectPaperPattern } from '../data/curriculum';
import type { GeneratedQuestionPaper, QuestionViewMode } from '../types/question';
import { toBnDigits } from '../utils/bengali';
import { downloadQuestionPaperDocx } from '../utils/exportDocx';
import { downloadQuestionPaperPdf } from '../utils/exportPdf';
import { DiagramBox } from './DiagramBox';
import { HandNoteCard } from './HandNoteCard';
import { RichMathText } from './RichMathText';

interface PaperPreviewProps {
  paper: GeneratedQuestionPaper;
  viewMode: QuestionViewMode;
  onChangeViewMode: (mode: QuestionViewMode) => void;
  isGenerating: boolean;
  onResetPaper?: () => void;
}

export const PaperPreview: React.FC<PaperPreviewProps> = ({
  paper,
  viewMode,
  onChangeViewMode,
  isGenerating,
  onResetPaper,
}) => {
  const [exportingWord, setExportingWord] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const showQuestions = viewMode === 'paper' || viewMode === 'combined';
  const showAnswers = viewMode === 'handnote' || viewMode === 'combined';
  const paperPattern = detectPaperPattern(paper.subject);
  const isBangla2nd = paperPattern === 'bangla_2nd';
  const isEnglish1st = paperPattern === 'english_1st';
  const isEnglish2nd = paperPattern === 'english_2nd';

  const shortHeading = isBangla2nd
    ? 'ব্যাকরণ সংক্ষিপ্ত ও প্রয়োগমূলক প্রশ্ন'
    : isEnglish1st
      ? 'Reading Test: Open-Ended Questions (Q&A)'
      : isEnglish2nd
        ? 'Grammar Short Practice'
        : paper.cqQuestions.length > 0
          ? 'খ বিভাগ: সংক্ষিপ্ত উত্তর প্রশ্ন'
          : 'সংক্ষিপ্ত উত্তর প্রশ্ন';

  const mcqHeading = isBangla2nd
    ? 'ব্যাকরণ বহুনির্বাচনী প্রশ্ন (MCQ)'
    : isEnglish1st
      ? 'Reading Test: Multiple Choice Questions (MCQ)'
      : isEnglish2nd
        ? 'Grammar MCQ'
        : paper.cqQuestions.length > 0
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

  return (
    <div className="space-y-4">
      {/* Interactive Stage Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3 sm:px-4 py-3 shadow-xs">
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

      {/* A4 Printable Sheet */}
      <article
        className={`print-sheet relative rounded-xl border border-slate-200 bg-white p-6 sm:p-10 shadow-xs transition-opacity ${
          isGenerating ? 'opacity-60 pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* Exam Header */}
        <header className="border-b-2 border-slate-800 pb-4 text-center">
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
        {paper.cqQuestions.length > 0 && (
          <section className="mt-7 space-y-6">
            <div className="border-b border-slate-300 pb-1.5 flex items-baseline justify-between">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                ক বিভাগ: সৃজনশীল প্রশ্ন
              </h2>
              <span className="text-xs text-slate-500 font-mono-num">
                ({toBnDigits(paper.cqQuestions.length)} × ১০ = {toBnDigits(paper.cqQuestions.length * 10)} নম্বর)
              </span>
            </div>

            {paper.cqQuestions.map((cq) => (
              <div key={cq.id} className="print-avoid-break space-y-3 pb-5 border-b border-slate-100 last:border-b-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 font-mono-num">
                    প্রশ্ন {toBnDigits(cq.number)}।
                  </span>
                  <span className="text-xs text-slate-500">
                    {cq.topicTag} · {cq.difficulty} স্তর
                  </span>
                </div>

                {showQuestions && (
                  <p className="text-sm sm:text-[15px] text-slate-800 leading-relaxed">
                    <RichMathText text={cq.stem} />
                  </p>
                )}

                {showQuestions && cq.svgDiagram && (
                  <DiagramBox svgCode={cq.svgDiagram} caption={cq.diagramCaption} />
                )}

                <div className="space-y-3.5 pl-1 sm:pl-3">
                  {cq.subQuestions.map((sq) => (
                    <div key={sq.label} className="space-y-1.5">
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

                      {showAnswers && (
                        <HandNoteCard
                          handNote={sq.handNote}
                          label={`(${sq.label}) হ্যান্ড নোট উত্তর`}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Section B: Short Questions */}
        {paper.shortQuestions.length > 0 && (
          <section className="mt-8 space-y-5">
            <div className="border-b border-slate-300 pb-1.5 flex items-baseline justify-between">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {shortHeading}
              </h2>
              <span className="text-xs text-slate-500 font-mono-num">
                ({toBnDigits(paper.shortQuestions.length)}টি প্রশ্ন)
              </span>
            </div>

            {paper.shortQuestions.map((sq) => (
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
                  <span className="text-xs font-semibold text-slate-700 font-mono-num shrink-0 pt-0.5">
                    [{toBnDigits(sq.marks)}]
                  </span>
                </div>

                {showQuestions && sq.svgDiagram && (
                  <DiagramBox svgCode={sq.svgDiagram} caption={sq.diagramCaption} />
                )}

                {showAnswers && (
                  <HandNoteCard handNote={sq.handNote} label="সহজ হ্যান্ড নোট উত্তর" />
                )}
              </div>
            ))}
          </section>
        )}

        {/* Section C: MCQ Questions */}
        {paper.mcqQuestions.length > 0 && (
          <section className="mt-8 space-y-5">
            <div className="border-b border-slate-300 pb-1.5 flex items-baseline justify-between">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {mcqHeading}
              </h2>
              <span className="text-xs text-slate-500 font-mono-num">
                ({toBnDigits(paper.mcqQuestions.length)} × ১ = {toBnDigits(paper.mcqQuestions.length)} নম্বর)
              </span>
            </div>

            <div className="space-y-5">
              {paper.mcqQuestions.map((mcq) => (
                <div key={mcq.id} className="print-avoid-break space-y-2 pb-4 border-b border-slate-100 last:border-b-0">
                  <div className="flex items-start justify-between gap-3 text-sm sm:text-[15px] text-slate-900">
                    <div className="flex-1 leading-relaxed">
                      <span className="font-bold mr-1.5 font-mono-num">
                        {toBnDigits(mcq.number)}।
                      </span>
                      <RichMathText text={mcq.question} />
                    </div>
                    <span className="text-xs text-slate-500 shrink-0 no-print">
                      {mcq.difficulty}
                    </span>
                  </div>

                  {showQuestions && mcq.svgDiagram && (
                    <DiagramBox svgCode={mcq.svgDiagram} caption={mcq.diagramCaption} />
                  )}

                  {showQuestions && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-4 text-sm text-slate-800">
                      {mcq.options.map((opt) => {
                        const isCorrect = showAnswers && opt.label === mcq.correctLabel;
                        return (
                          <div
                            key={opt.label}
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

                  {showAnswers && (
                    <HandNoteCard
                      handNote={mcq.handNote}
                      label={`সঠিক উত্তর: (${mcq.correctLabel}) · হ্যান্ড নোট ব্যাখ্যা`}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Section D: Specialized Syllabus Items (Bangla 2nd Nirmiti / English 1st & 2nd) */}
        {paper.englishItems.length > 0 && (
          <section className="mt-8 space-y-5">
            <div className="border-b border-slate-300 pb-1.5 flex items-baseline justify-between">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {specialHeading}
              </h2>
              <span className="text-xs text-slate-500 font-mono-num">
                {isBangla2nd
                  ? `(${toBnDigits(paper.englishItems.length)}টি প্রশ্ন)`
                  : `(${toBnDigits(paper.englishItems.length)} items)`}
              </span>
            </div>

            {paper.englishItems.map((item) => (
              <div key={item.id} className="print-avoid-break space-y-2 pb-4 border-b border-slate-100 last:border-b-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-500">
                  <span>
                    <strong className="text-slate-900 text-sm mr-1.5 font-mono-num">
                      {isBangla2nd ? `${toBnDigits(item.number)}।` : `${item.number}.`}
                    </strong>
                    {item.category} · {item.subType} · {item.difficulty}
                  </span>
                  <span className="font-mono-num font-semibold text-slate-700">
                    [{isBangla2nd ? toBnDigits(item.marks) : item.marks}]
                  </span>
                </div>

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

                {showAnswers && (
                  <HandNoteCard
                    handNote={item.handNote}
                    label={
                      isBangla2nd
                        ? `উত্তর / মূল বিষয়: ${item.correctAnswer} · হ্যান্ড নোট সমাধান`
                        : `Answer: ${item.correctAnswer} · বাংলা হ্যান্ড নোট`
                    }
                  />
                )}
              </div>
            ))}
          </section>
        )}

        {/* Empty safety state */}
        {paper.cqQuestions.length === 0 &&
          paper.shortQuestions.length === 0 &&
          paper.mcqQuestions.length === 0 &&
          paper.englishItems.length === 0 && (
            <div className="py-12 text-center text-slate-500">
              <FileText className="w-8 h-8 mx-auto mb-2 text-slate-400" aria-hidden="true" />
              <p className="text-sm">এই সেটে কোনো প্রশ্ন পাওয়া যায়নি। নতুন প্রশ্ন তৈরি করুন।</p>
            </div>
          )}
      </article>
    </div>
  );
};
