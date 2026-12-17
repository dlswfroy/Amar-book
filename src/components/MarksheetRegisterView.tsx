import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CopyCheck,
  Download,
  ExternalLink,
  FileDown,
  ImagePlus,
  Loader2,
  RotateCcw,
  Settings2,
  Trash2,
} from 'lucide-react';
import { CLASS_LEVELS, SUBJECT_PRESETS } from '../data/curriculum';
import type { GradedScriptRecord } from '../types/question';
import { toBnDigits } from '../utils/bengali';
import {
  downloadMarksheetDocx,
  downloadMarksheetPdf,
  formatMarksheetScore,
  type MarksheetFormatSettings,
  type MarksheetRowItem,
} from '../utils/exportMarksheet';

interface MarksheetRegisterViewProps {
  gradedScripts: GradedScriptRecord[];
  classLevel: string;
  subject: string;
  onClassChange: (cls: string) => void;
  onSubjectChange: (sub: string) => void;
  onUpdatePracticalMarks: (scriptId: string, practicalMarks?: number) => Promise<void>;
  onOpenScriptDetail?: (script: GradedScriptRecord) => void;
}

const FORMAT_STORAGE_KEY = 'topgrade_marksheet_formats_v1';

const EMPTY_FORMAT: MarksheetFormatSettings = {
  institutionName: '',
  subtitle: '',
  examTitleYear: '',
  examName: '',
  fullMarksText: '',
  logoDataUrl: undefined,
};

function getFormatStorageKey(classLevel: string, subject: string): string {
  return `${classLevel}__${subject}`;
}

function loadAllFormats(): Record<string, MarksheetFormatSettings> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FORMAT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAllFormats(map: Record<string, MarksheetFormatSettings>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FORMAT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function compareRollsAscending(aRoll: string, bRoll: string): number {
  const toAsciiDigits = (s: string) =>
    s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  const aClean = toAsciiDigits(aRoll).replace(/[^\d.]/g, '');
  const bClean = toAsciiDigits(bRoll).replace(/[^\d.]/g, '');
  const aHasNum = aClean.length > 0 && !Number.isNaN(Number(aClean));
  const bHasNum = bClean.length > 0 && !Number.isNaN(Number(bClean));
  if (aHasNum && bHasNum) {
    const diff = Number(aClean) - Number(bClean);
    if (diff !== 0) return diff;
  } else if (aHasNum !== bHasNum) {
    return aHasNum ? -1 : 1;
  }
  return aRoll.localeCompare(bRoll, 'bn');
}

export const MarksheetRegisterView: React.FC<MarksheetRegisterViewProps> = ({
  gradedScripts,
  classLevel,
  subject,
  onClassChange,
  onSubjectChange,
  onUpdatePracticalMarks,
  onOpenScriptDetail,
}) => {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [formatsByKey, setFormatsByKey] = useState<Record<string, MarksheetFormatSettings>>(() =>
    loadAllFormats()
  );
  const [showFormatEditor, setShowFormatEditor] = useState(false);
  const [selectedQuestionTitle, setSelectedQuestionTitle] = useState<string>('ALL');
  const [exportingType, setExportingType] = useState<'pdf' | 'docx' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [savingPracticalId, setSavingPracticalId] = useState<string | null>(null);
  const [practicalDrafts, setPracticalDrafts] = useState<Record<string, string>>({});

  const formatKey = getFormatStorageKey(classLevel, subject);
  const currentFormat: MarksheetFormatSettings = useMemo(
    () => ({
      ...EMPTY_FORMAT,
      ...(formatsByKey[formatKey] || {}),
    }),
    [formatsByKey, formatKey]
  );

  // Reset question filter when switching class or subject
  useEffect(() => {
    setSelectedQuestionTitle('ALL');
  }, [classLevel, subject]);

  const updateCurrentFormat = (patch: Partial<MarksheetFormatSettings>) => {
    setFormatsByKey((prev) => {
      const next: Record<string, MarksheetFormatSettings> = {
        ...prev,
        [formatKey]: {
          ...EMPTY_FORMAT,
          ...(prev[formatKey] || {}),
          ...patch,
        },
      };
      saveAllFormats(next);
      return next;
    });
  };

  const handleApplyBrandingToAll = () => {
    setFormatsByKey((prev) => {
      const next: Record<string, MarksheetFormatSettings> = { ...prev };
      for (const cls of CLASS_LEVELS) {
        for (const sub of SUBJECT_PRESETS) {
          const k = getFormatStorageKey(cls, sub.name);
          next[k] = {
            ...EMPTY_FORMAT,
            ...(next[k] || {}),
            institutionName: currentFormat.institutionName,
            subtitle: currentFormat.subtitle,
            logoDataUrl: currentFormat.logoDataUrl,
          };
        }
      }
      saveAllFormats(next);
      return next;
    });
    setStatusMessage('প্রতিষ্ঠানের নাম, ঠিকানা ও লোগো সকল শ্রেণি ও বিষয়ের ফরমেটে যুক্ত হয়েছে।');
  };

  const handleResetCurrentFormat = () => {
    setFormatsByKey((prev) => {
      const next = { ...prev };
      delete next[formatKey];
      saveAllFormats(next);
      return next;
    });
    setStatusMessage(`${classLevel} · ${subject}-এর নম্বরপত্র ফরমেট রিসেট করা হয়েছে।`);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxDim = 260;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, width, height);
        updateCurrentFormat({ logoDataUrl: canvas.toDataURL('image/png') });
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  // Distinct exam/question titles available for the selected class & subject
  const availableQuestionTitles = useMemo(() => {
    const set = new Set<string>();
    for (const sc of gradedScripts) {
      if (sc.classLevel === classLevel && sc.subject === subject && sc.questionTitle?.trim()) {
        set.add(sc.questionTitle.trim());
      }
    }
    return Array.from(set);
  }, [gradedScripts, classLevel, subject]);

  // Graded scripts filtered to this Class + Subject (+ optional Question filter), sorted ascending by Roll
  const matchingScripts = useMemo(() => {
    return gradedScripts
      .filter((sc) => {
        if (sc.classLevel !== classLevel || sc.subject !== subject) return false;
        if (
          selectedQuestionTitle !== 'ALL' &&
          (sc.questionTitle || '').trim() !== selectedQuestionTitle
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => compareRollsAscending(a.studentRoll || '', b.studentRoll || ''));
  }, [gradedScripts, classLevel, subject, selectedQuestionTitle]);

  // Sync practical drafts whenever matchingScripts updates
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const sc of matchingScripts) {
      next[sc.id] =
        typeof sc.practicalMarks === 'number' && !Number.isNaN(sc.practicalMarks)
          ? String(sc.practicalMarks)
          : '';
    }
    setPracticalDrafts(next);
  }, [matchingScripts]);

  const rows: MarksheetRowItem[] = useMemo(() => {
    return matchingScripts.map((sc) => {
      const mcqMarks = sc.mcqEvaluation?.hasMcq
        ? Number(sc.mcqEvaluation.mcqScore || 0)
        : null;
      const writtenMarks = Math.max(0, Number(sc.totalAwarded || 0) - (mcqMarks ?? 0));
      const practicalMarks =
        typeof sc.practicalMarks === 'number' && !Number.isNaN(sc.practicalMarks)
          ? Number(sc.practicalMarks)
          : null;
      const totalMarks = writtenMarks + (mcqMarks ?? 0) + (practicalMarks ?? 0);

      return {
        id: sc.id,
        roll: sc.studentRoll || '',
        studentName: sc.studentName || 'শিক্ষার্থী',
        writtenMarks,
        mcqMarks,
        practicalMarks,
        totalMarks,
      };
    });
  }, [matchingScripts]);

  const resolvedFullMarks = useMemo(() => {
    if (currentFormat.fullMarksText.trim()) {
      return toBnDigits(currentFormat.fullMarksText.trim());
    }
    if (matchingScripts.length > 0 && matchingScripts[0].totalPossible > 0) {
      return toBnDigits(matchingScripts[0].totalPossible);
    }
    return '';
  }, [currentFormat.fullMarksText, matchingScripts]);

  // Summary count of graded scripts across all classes/subjects for quick jumping
  const existingBuckets = useMemo(() => {
    const map = new Map<string, { classLevel: string; subject: string; count: number }>();
    for (const sc of gradedScripts) {
      const key = `${sc.classLevel}__${sc.subject}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { classLevel: sc.classLevel, subject: sc.subject, count: 1 });
      }
    }
    return Array.from(map.values());
  }, [gradedScripts]);

  const commitPracticalMarks = async (script: GradedScriptRecord) => {
    const raw = (practicalDrafts[script.id] ?? '').trim();
    const ascii = raw.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
    let nextVal: number | undefined = undefined;
    if (ascii !== '') {
      const num = Number(ascii);
      if (Number.isNaN(num) || num < 0 || num > 500) {
        setPracticalDrafts((prev) => ({
          ...prev,
          [script.id]:
            typeof script.practicalMarks === 'number' ? String(script.practicalMarks) : '',
        }));
        return;
      }
      nextVal = Math.round(num * 100) / 100;
    }

    const currentVal =
      typeof script.practicalMarks === 'number' ? script.practicalMarks : undefined;
    if (nextVal === currentVal) return;

    setSavingPracticalId(script.id);
    try {
      await onUpdatePracticalMarks(script.id, nextVal);
    } finally {
      setSavingPracticalId(null);
    }
  };

  const handleDownloadPdf = async () => {
    setExportingType('pdf');
    try {
      await downloadMarksheetPdf({
        classLevel,
        subject,
        format: currentFormat,
        rows,
        resolvedFullMarks,
      });
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadDocx = async () => {
    setExportingType('docx');
    try {
      await downloadMarksheetDocx({
        classLevel,
        subject,
        format: currentFormat,
        rows,
        resolvedFullMarks,
      });
    } finally {
      setExportingType(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Control Toolbar: Class/Subject Filter + Format Settings Toggle + Exports */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3.5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              স্বয়ংক্রিয় নম্বরপত্র রেজিস্টার ({classLevel} · {subject})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              প্রতিটি শ্রেণি ও বিষয়ের জন্য আলাদা ফরমেট সংরক্ষিত হয়। খাতা মূল্যায়নের পর নাম ও রোল ক্রমান্বয়ে (রোল অনুসারে) এখানে যুক্ত হয়ে যাবে।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFormatEditor((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                showFormatEditor
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                  : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>হেডার ও ফরমেট সেটিংস</span>
            </button>

            <button
              type="button"
              disabled={exportingType !== null}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              {exportingType === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>PDF ডাউনলোড</span>
            </button>

            <button
              type="button"
              disabled={exportingType !== null}
              onClick={() => void handleDownloadDocx()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              {exportingType === 'docx' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Word (.docx)</span>
            </button>
          </div>
        </div>

        {/* Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">শ্রেণি নির্বাচন করুন</label>
            <select
              value={classLevel}
              onChange={(e) => onClassChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
            >
              {CLASS_LEVELS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">বিষয় নির্বাচন করুন</label>
            <select
              value={subject}
              onChange={(e) => onSubjectChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
            >
              {SUBJECT_PRESETS.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">পরীক্ষা / প্রশ্নপত্র ফিল্টার</label>
            <select
              value={selectedQuestionTitle}
              onChange={(e) => setSelectedQuestionTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
            >
              <option value="ALL">এই শ্রেণি ও বিষয়ের সব মূল্যায়নকৃত খাতা</option>
              {availableQuestionTitles.map((title) => (
                <option key={title} value={title}>
                  {title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick-Jump Chips for Classes & Subjects That Already Have Graded Scripts */}
        {existingBuckets.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">খাতা রয়েছে:</span>
            {existingBuckets.map((b) => {
              const active = b.classLevel === classLevel && b.subject === subject;
              return (
                <button
                  key={`${b.classLevel}-${b.subject}`}
                  type="button"
                  onClick={() => {
                    onClassChange(b.classLevel);
                    onSubjectChange(b.subject);
                  }}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-slate-50 hover:bg-emerald-50 text-slate-700'
                  }`}
                >
                  {b.classLevel} · {b.subject} ({toBnDigits(b.count)})
                </button>
              );
            })}
          </div>
        )}

        {statusMessage && (
          <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
            <span className="flex items-center gap-1.5 font-medium">
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              {statusMessage}
            </span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-[11px] text-emerald-700 hover:underline cursor-pointer"
            >
              বন্ধ করুন
            </button>
          </div>
        )}

        {/* Per-(Class, Subject) Format Editor (All fields blank by default — zero sample defaults) */}
        {showFormatEditor && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-emerald-950">
                ফরমেট সেটিংস ({classLevel} · {subject})
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleApplyBrandingToAll}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white hover:bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 cursor-pointer"
                >
                  <CopyCheck className="w-3 h-3" />
                  <span>প্রতিষ্ঠানের নাম/ঠিকানা/লোগো সব শ্রেণি ও বিষয়ে দিন</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetCurrentFormat}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white hover:bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-red-700 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>এই ফরমেট রিসেট</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  প্রতিষ্ঠানের নাম
                </label>
                <input
                  type="text"
                  value={currentFormat.institutionName}
                  onChange={(e) => updateCurrentFormat({ institutionName: e.target.value })}
                  placeholder="আপনার প্রতিষ্ঠানের নাম লিখুন..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  ঠিকানা / উপ-শিরোনাম
                </label>
                <input
                  type="text"
                  value={currentFormat.subtitle}
                  onChange={(e) => updateCurrentFormat({ subtitle: e.target.value })}
                  placeholder="উপজেলা, জেলা বা প্রতিষ্ঠানের ঠিকানা..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  শিরোনাম ও শিক্ষাবর্ষ (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={currentFormat.examTitleYear}
                  onChange={(e) => updateCurrentFormat({ examTitleYear: e.target.value })}
                  placeholder="যেমন: অর্ধ-বার্ষিক / বার্ষিক পরীক্ষা ও সাল"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  পরীক্ষার নাম (আন্ডারলাইন অংশ)
                </label>
                <input
                  type="text"
                  value={currentFormat.examName}
                  onChange={(e) => updateCurrentFormat({ examName: e.target.value })}
                  placeholder="পরীক্ষার নাম লিখুন..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  পূর্ণমান (খালি রাখলে খাতা থেকে অটো নেবে)
                </label>
                <input
                  type="text"
                  value={currentFormat.fullMarksText}
                  onChange={(e) => updateCurrentFormat({ fullMarksText: e.target.value })}
                  placeholder={resolvedFullMarks ? `অটো: ${resolvedFullMarks}` : 'পূর্ণমান লিখুন...'}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono-num text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  প্রতিষ্ঠানের লোগো (বাম পাশে)
                </label>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-emerald-700" />
                    <span>{currentFormat.logoDataUrl ? 'লোগো পরিবর্তন' : 'লোগো আপলোড'}</span>
                  </button>
                  {currentFormat.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => updateCurrentFormat({ logoDataUrl: undefined })}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white hover:bg-red-50 px-2 py-1.5 text-xs text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>মুছুন</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Formal Marksheet Sheet (Exact Layout Matching Uploaded Register Format) */}
      <div className="bg-white border border-slate-300 rounded-xl shadow-sm p-5 sm:p-10 md:px-14 md:py-12">
        <div className="max-w-4xl mx-auto">
          {/* Header Block */}
          <div className="relative min-h-[56px] flex flex-col items-center justify-center text-center mb-5">
            {currentFormat.logoDataUrl && (
              <img
                src={currentFormat.logoDataUrl}
                alt="লোগো"
                className="sm:absolute sm:left-0 sm:top-0 w-16 h-16 sm:w-20 sm:h-20 object-contain mb-2 sm:mb-0"
              />
            )}

            {currentFormat.institutionName.trim() ? (
              <h3 className="text-xl sm:text-3xl font-extrabold text-[#0f3d2e] tracking-tight">
                {currentFormat.institutionName.trim()}
              </h3>
            ) : (
              <button
                type="button"
                onClick={() => setShowFormatEditor(true)}
                className="text-xs font-medium text-slate-400 hover:text-emerald-700 border border-dashed border-slate-300 rounded-md px-3 py-1 mb-1 cursor-pointer"
              >
                + প্রতিষ্ঠানের নাম ও পরীক্ষার তথ্য লিখতে "হেডার ও ফরমেট সেটিংস" খুলুন
              </button>
            )}

            {currentFormat.subtitle.trim() && (
              <p className="text-xs sm:text-sm font-semibold text-slate-800 mt-0.5">
                {currentFormat.subtitle.trim()}
              </p>
            )}

            {currentFormat.examTitleYear.trim() && (
              <p className="text-base sm:text-xl font-extrabold text-slate-950 mt-2">
                {currentFormat.examTitleYear.trim()}
              </p>
            )}

            {currentFormat.examName.trim() && (
              <p className="text-sm sm:text-base font-bold text-slate-950 underline underline-offset-4 decoration-2 mt-2">
                পরীক্ষার নামঃ {currentFormat.examName.trim()}
              </p>
            )}
          </div>

          {/* 3-Column Subject / Class / Full Marks Row */}
          <div className="grid grid-cols-3 gap-2 items-end text-xs sm:text-base font-bold text-slate-950 pb-2.5 border-b-4 border-[#065f46]">
            <div className="text-left">বিষয়ঃ {subject}</div>
            <div className="text-center">শ্রেণিঃ {classLevel}</div>
            <div className="text-right font-mono-num">
              পূর্ণমান- {resolvedFullMarks || '—'}
            </div>
          </div>

          {/* 6-Column Black-Bordered Marksheet Table */}
          <div className="overflow-x-auto mt-6">
            <table className="w-full border-collapse border border-slate-900 text-xs sm:text-sm text-slate-950">
              <thead>
                <tr className="bg-slate-50/70">
                  <th className="border border-slate-900 px-2 py-2.5 text-center font-bold w-[10%]">
                    রোল
                  </th>
                  <th className="border border-slate-900 px-3 py-2.5 text-left font-bold w-[40%]">
                    শিক্ষার্থীর নাম
                  </th>
                  <th className="border border-slate-900 px-2 py-2.5 text-center font-bold w-[12%]">
                    লিখিত
                  </th>
                  <th className="border border-slate-900 px-2 py-2.5 text-center font-bold w-[12%]">
                    নৈবেত্তিক
                  </th>
                  <th className="border border-slate-900 px-2 py-2.5 text-center font-bold w-[13%]">
                    ব্যবহারিক
                  </th>
                  <th className="border border-slate-900 px-2 py-2.5 text-center font-bold w-[13%]">
                    মোট
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="border border-slate-900 px-4 py-10 text-center text-xs text-slate-500"
                    >
                      <strong>{classLevel} · {subject}</strong>-এর কোনো খাতা এখনো মূল্যায়ন করা হয়নি। খাতা স্ক্যান ও মূল্যায়ন করার সাথে সাথে শিক্ষার্থীর নাম, রোল এবং প্রাপ্ত নম্বর ক্রমান্বয়ে এখানে যুক্ত হবে।
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => {
                    const sourceScript = matchingScripts[idx];
                    const isSaving = savingPracticalId === row.id;
                    return (
                      <tr key={row.id} className="hover:bg-emerald-50/30 transition-colors">
                        <td className="border border-slate-900 px-2 py-2 text-center font-semibold font-mono-num">
                          {toBnDigits(row.roll)}
                        </td>
                        <td className="border border-slate-900 px-3 py-2 text-left font-medium">
                          <div className="flex items-center justify-between gap-2">
                            <span>{row.studentName}</span>
                            {onOpenScriptDetail && sourceScript && (
                              <button
                                type="button"
                                onClick={() => onOpenScriptDetail(sourceScript)}
                                title="এই খাতার বিস্তারিত মূল্যায়ন দেখুন"
                                className="text-slate-400 hover:text-emerald-700 shrink-0 cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="border border-slate-900 px-2 py-2 text-center font-mono-num">
                          {formatMarksheetScore(row.writtenMarks)}
                        </td>
                        <td className="border border-slate-900 px-2 py-2 text-center font-mono-num">
                          {formatMarksheetScore(row.mcqMarks)}
                        </td>
                        <td className="border border-slate-900 px-1.5 py-1 text-center font-mono-num">
                          <div className="relative flex items-center justify-center">
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`${row.studentName} ব্যবহারিক নম্বর`}
                              value={practicalDrafts[row.id] ?? ''}
                              onChange={(e) =>
                                setPracticalDrafts((prev) => ({
                                  ...prev,
                                  [row.id]: e.target.value,
                                }))
                              }
                              onBlur={() => sourceScript && void commitPracticalMarks(sourceScript)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && sourceScript) {
                                  (e.currentTarget as HTMLInputElement).blur();
                                }
                              }}
                              placeholder="—"
                              className="w-16 rounded border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white bg-transparent px-1 py-0.5 text-center text-xs sm:text-sm font-mono-num text-slate-950 focus:outline-none"
                            />
                            {isSaving && (
                              <Loader2 className="w-3 h-3 animate-spin text-emerald-700 absolute right-0.5" />
                            )}
                          </div>
                        </td>
                        <td className="border border-slate-900 px-2 py-2 text-center font-bold font-mono-num text-slate-950">
                          {formatMarksheetScore(row.totalMarks)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {rows.length > 0 && (
            <p className="mt-2 text-[11px] text-slate-500">
              * ব্যবহারিক ঘরে সরাসরি নম্বর লিখে বাইরে ক্লিক বা Enter চাপলে স্বয়ংক্রিয়ভাবে সেভ ও মোট নম্বর হালনাগাদ হবে।
            </p>
          )}

          {/* Dual Teacher / Headmaster Signatures */}
          <div className="grid grid-cols-2 gap-8 mt-16 pt-4">
            <div className="flex flex-col items-center">
              <div className="w-44 sm:w-52 border-t-2 border-slate-900 pt-2 text-center text-xs sm:text-sm font-bold text-slate-950">
                শ্রেণি শিক্ষকের স্বাক্ষর
              </div>
            </div>
            <div className="flex flex-col items-center">
              <div className="w-44 sm:w-52 border-t-2 border-slate-900 pt-2 text-center text-xs sm:text-sm font-bold text-slate-950">
                প্রধান শিক্ষকের স্বাক্ষর
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
