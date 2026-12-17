import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Award,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  ListChecks,
  Loader2,
  Plus,
  Save,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CLASS_LEVELS, SUBJECT_PRESETS } from '../data/curriculum';
import {
  deleteGradedScript,
  deleteGradingQuestion,
  fetchGradedScripts,
  fetchGradingQuestions,
  saveGradedScript,
  saveGradingQuestion,
  updateGradedScriptMeta,
  updateGradedScriptPractical,
  updateGradingQuestion,
} from '../firebase';
import type {
  GeneratedQuestionPaper,
  GradedScriptRecord,
  GradingQuestionSet,
  McqAnswerKeyItem,
  ScriptGradingResult,
  ScriptMcqEvaluation,
  UploadedFilePayload,
} from '../types/question';
import { formatBnDate, toBnDigits } from '../utils/bengali';
import { HandNoteCard } from './HandNoteCard';
import { MarksheetRegisterView } from './MarksheetRegisterView';
import { MultiPageScannerModal } from './MultiPageScannerModal';
import { RichMathText } from './RichMathText';

interface ScriptGraderViewProps {
  accessRestriction?: {
    reason: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null;
  savedPapers?: GeneratedQuestionPaper[];
}

type GraderSubTab = 'grade' | 'questions' | 'archive' | 'marksheet';

const MAX_FILES = 30;
const TARGET_VERCEL_SAFE_BYTES = 3.7 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error(`${file.name} পড়া যায়নি।`));
    reader.readAsDataURL(file);
  });
}

function compressDataUrl(
  srcDataUrl: string,
  maxDim: number,
  quality: number
): Promise<{ dataBase64: string; mimeType: string } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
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
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const compressed = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        resolve({ dataBase64: compressed, mimeType: 'image/jpeg' });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = srcDataUrl;
  });
}

async function optimizeImageIfLarge(
  file: File,
  mime: string,
  maxDim = 1150,
  quality = 0.72
): Promise<{ dataBase64: string; mimeType: string }> {
  const rawBase64 = await readFileAsBase64(file);
  if (!mime.startsWith('image/')) {
    return { dataBase64: rawBase64, mimeType: mime };
  }
  const compressed = await compressDataUrl(`data:${mime};base64,${rawBase64}`, maxDim, quality);
  if (compressed && (compressed.dataBase64.length < rawBase64.length || file.size > 180 * 1024)) {
    return compressed;
  }
  return { dataBase64: rawBase64, mimeType: mime };
}

async function prepareFilesForUpload(
  items: UploadedFilePayload[]
): Promise<UploadedFilePayload[]> {
  const estimateSize = (arr: UploadedFilePayload[]) =>
    arr.reduce((sum, f) => sum + f.dataBase64.length + 120, 0);

  if (estimateSize(items) <= TARGET_VERCEL_SAFE_BYTES && items.length <= 12) {
    return items;
  }

  const targetMaxDim = items.length > 18 ? 920 : 1020;
  const targetQuality = items.length > 18 ? 0.62 : 0.68;

  const firstPass = await Promise.all(
    items.map(async (f) => {
      if (!f.mimeType.startsWith('image/')) return f;
      const out = await compressDataUrl(
        `data:${f.mimeType};base64,${f.dataBase64}`,
        targetMaxDim,
        targetQuality
      );
      if (!out || out.dataBase64.length >= f.dataBase64.length) return f;
      return {
        ...f,
        mimeType: out.mimeType,
        dataBase64: out.dataBase64,
        previewUrl: `data:${out.mimeType};base64,${out.dataBase64}`,
      };
    })
  );

  if (estimateSize(firstPass) <= TARGET_VERCEL_SAFE_BYTES) {
    return firstPass;
  }

  return Promise.all(
    firstPass.map(async (f) => {
      if (!f.mimeType.startsWith('image/')) return f;
      const out = await compressDataUrl(`data:${f.mimeType};base64,${f.dataBase64}`, 820, 0.56);
      if (!out || out.dataBase64.length >= f.dataBase64.length) return f;
      return {
        ...f,
        mimeType: out.mimeType,
        dataBase64: out.dataBase64,
        previewUrl: `data:${out.mimeType};base64,${out.dataBase64}`,
      };
    })
  );
}

async function parseFilesList(
  list: FileList | null,
  existingCount: number
): Promise<{ added: UploadedFilePayload[]; error: string | null }> {
  if (!list || list.length === 0) return { added: [], error: null };
  const incoming = Array.from(list);
  if (existingCount + incoming.length > MAX_FILES) {
    return {
      added: [],
      error: `সর্বোচ্চ ${toBnDigits(MAX_FILES)}টি ছবি বা PDF দেওয়া যাবে।`,
    };
  }

  let errMsg: string | null = null;
  const valid: Array<{ file: File; mime: string }> = [];
  for (const f of incoming) {
    const lower = f.name.toLowerCase();
    let mime = f.type.toLowerCase();
    if (!mime) {
      if (lower.endsWith('.pdf')) mime = 'application/pdf';
      else if (lower.endsWith('.png')) mime = 'image/png';
      else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
      else if (lower.endsWith('.webp')) mime = 'image/webp';
    }
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
      errMsg = 'শুধু JPG, PNG, WEBP ছবি বা PDF ফাইল আপলোড করুন।';
      continue;
    }
    valid.push({ file: f, mime });
  }

  const totalCount = existingCount + valid.length;
  const maxDim = totalCount > 10 ? 1050 : 1200;
  const quality = totalCount > 10 ? 0.68 : 0.74;

  const added = await Promise.all(
    valid.map(async ({ file, mime }) => {
      const opt = await optimizeImageIfLarge(file, mime, maxDim, quality);
      return {
        name: file.name,
        mimeType: opt.mimeType,
        sizeBytes: file.size,
        dataBase64: opt.dataBase64,
        previewUrl: opt.mimeType.startsWith('image/')
          ? `data:${opt.mimeType};base64,${opt.dataBase64}`
          : undefined,
      };
    })
  );
  return { added, error: errMsg };
}

function matchClassLevel(detected: string | undefined, fallback: string): string {
  const s = String(detected || '').toLowerCase().trim();
  if (!s) return fallback;
  if (s.includes('৬') || s.includes('6') || s.includes('ষষ্ঠ')) return '৬ষ্ঠ শ্রেণি';
  if (s.includes('৭') || s.includes('7') || s.includes('সপ্তম')) return '৭ম শ্রেণি';
  if (s.includes('৮') || s.includes('8') || s.includes('অষ্টম')) return '৮ম শ্রেণি';
  if (
    s.includes('৯') ||
    s.includes('১০') ||
    s.includes('9') ||
    s.includes('10') ||
    s.includes('নবম') ||
    s.includes('দশম') ||
    s.includes('ssc') ||
    s.includes('এসএসসি')
  ) {
    return '৯ম-১০ম শ্রেণি (এসএসসি)';
  }
  const exact = CLASS_LEVELS.find((c) => c === detected);
  return exact || fallback;
}

function matchSubjectPreset(detected: string | undefined, fallback: string): string {
  const s = String(detected || '').toLowerCase().trim();
  if (!s || s === 'সাধারণ বিষয়') return fallback;
  const exact = SUBJECT_PRESETS.find((p) => p.name.toLowerCase() === s);
  if (exact) return exact.name;

  const partial = SUBJECT_PRESETS.find(
    (p) => s.includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(s)
  );
  if (partial) return partial.name;

  if (s.includes('math') || s.includes('গণিত')) {
    return s.includes('উচ্চতর') || s.includes('higher') ? 'উচ্চতর গণিত' : 'সাধারণ গণিত';
  }
  if (s.includes('english') || s.includes('ইংরেজি')) {
    return s.includes('2') || s.includes('২য়') || s.includes('দ্বিতীয়')
      ? 'ইংরেজি ২য় পত্র'
      : 'ইংরেজি ১ম পত্র';
  }
  if (s.includes('bangla') || s.includes('বাংলা')) {
    return s.includes('2') || s.includes('২য়') || s.includes('দ্বিতীয়')
      ? 'বাংলা ২য় পত্র'
      : 'বাংলা ১ম পত্র';
  }
  if (s.includes('physics') || s.includes('পদার্থ')) return 'পদার্থবিজ্ঞান';
  if (s.includes('chemistry') || s.includes('রসায়ন')) return 'রসায়ন';
  if (s.includes('biology') || s.includes('জীব')) return 'জীববিজ্ঞান';
  if (s.includes('ict') || s.includes('তথ্য')) return 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)';
  if (s.includes('science') || s.includes('বিজ্ঞান')) return 'সাধারণ বিজ্ঞান';
  return fallback;
}

function formatGeneratedPaperForGrading(paper: GeneratedQuestionPaper): string {
  const lines: string[] = [];
  lines.push(
    `শ্রেণি: ${paper.classLevel} | বিষয়: ${paper.subject} | অধ্যায়: ${paper.chapter} | পূর্ণমান: ${paper.totalMarks}`
  );
  if (Array.isArray(paper.cqQuestions) && paper.cqQuestions.length > 0) {
    lines.push('\n[সৃজনশীল প্রশ্ন]');
    for (const cq of paper.cqQuestions) {
      lines.push(`প্রশ্ন ${cq.number}: ${cq.stem}`);
      for (const sq of cq.subQuestions || []) {
        lines.push(`  (${sq.label}) ${sq.question} [${sq.marks} নম্বর]`);
        if (sq.handNote?.coreIdea) {
          lines.push(`     উত্তর সংকেত: ${sq.handNote.coreIdea}`);
        }
      }
    }
  }
  if (Array.isArray(paper.shortQuestions) && paper.shortQuestions.length > 0) {
    lines.push('\n[সংক্ষিপ্ত প্রশ্ন]');
    for (const sq of paper.shortQuestions) {
      lines.push(`প্রশ্ন ${sq.number}: ${sq.question} [${sq.marks} নম্বর]`);
      if (sq.handNote?.coreIdea) {
        lines.push(`   উত্তর সংকেত: ${sq.handNote.coreIdea}`);
      }
    }
  }
  if (Array.isArray(paper.mcqQuestions) && paper.mcqQuestions.length > 0) {
    lines.push('\n[বহুনির্বাচনী (MCQ) - প্রতিটি ১ নম্বর]');
    for (const m of paper.mcqQuestions) {
      const opts = (m.options || []).map((o) => `(${o.label}) ${o.text}`).join(' ');
      lines.push(`প্রশ্ন ${m.number}: ${m.question} | বিকল্প: ${opts} | সঠিক: (${m.correctLabel})`);
    }
  }
  if (Array.isArray(paper.englishItems) && paper.englishItems.length > 0) {
    lines.push('\n[বিশেষ আইটেম / রচনামূলক]');
    for (const it of paper.englishItems) {
      lines.push(
        `আইটেম ${it.number} (${it.category} - ${it.marks} নম্বর): ${it.instruction}\n${it.promptText}\nউত্তর সংকেত: ${it.correctAnswer}`
      );
    }
  }
  return lines.join('\n').slice(0, 28000);
}

function compareRolls(aRoll: string, bRoll: string): number {
  const toAsciiDigits = (s: string) =>
    s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  const na = Number(toAsciiDigits(aRoll).replace(/[^\d.]/g, ''));
  const nb = Number(toAsciiDigits(bRoll).replace(/[^\d.]/g, ''));
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) {
    return na - nb;
  }
  return aRoll.localeCompare(bRoll, 'bn');
}

export const ScriptGraderView: React.FC<ScriptGraderViewProps> = ({
  accessRestriction,
  savedPapers = [],
}) => {
  const { user } = useAuth();
  const scriptInputRef = useRef<HTMLInputElement | null>(null);
  const questionInputRef = useRef<HTMLInputElement | null>(null);

  const [subTab, setSubTab] = useState<GraderSubTab>('grade');
  const [scannerTarget, setScannerTarget] = useState<'script' | 'question' | null>(null);

  // Cloud-synced grading question sets & graded scripts
  const [savedQuestions, setSavedQuestions] = useState<GradingQuestionSet[]>([]);
  const [gradedScripts, setGradedScripts] = useState<GradedScriptRecord[]>([]);
  const [syncingData, setSyncingData] = useState(false);
  const [dataNotice, setDataNotice] = useState<string | null>(null);

  // Script grading form state
  const [files, setFiles] = useState<UploadedFilePayload[]>([]);
  const [classLevel, setClassLevel] = useState('৯ম-১০ম শ্রেণি (এসএসসি)');
  const [subject, setSubject] = useState('সাধারণ বিজ্ঞান');
  const [studentRoll, setStudentRoll] = useState('');
  const [studentName, setStudentName] = useState('');
  const [totalMarks, setTotalMarks] = useState<number>(20);
  const [selectedQuestionKey, setSelectedQuestionKey] = useState<string>(''); // "gq:<id>" | "sp:<id>" | ""
  const [showAllQuestionsInPicker, setShowAllQuestionsInPicker] = useState(false);
  const [showSelectedQuestionText, setShowSelectedQuestionText] = useState(false);
  const [questionReference, setQuestionReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScriptGradingResult | null>(null);
  const [autoDetectedInfo, setAutoDetectedInfo] = useState<string | null>(null);
  const [savedScriptId, setSavedScriptId] = useState<string | null>(null);
  const [savingScript, setSavingScript] = useState(false);
  const [editingLiveMeta, setEditingLiveMeta] = useState(false);

  // Question Upload & Save state
  const [qFiles, setQFiles] = useState<UploadedFilePayload[]>([]);
  const [qClassLevel, setQClassLevel] = useState('৯ম-১০ম শ্রেণি (এসএসসি)');
  const [qSubject, setQSubject] = useState('সাধারণ বিজ্ঞান');
  const [qTitle, setQTitle] = useState('');
  const [qTotalMarks, setQTotalMarks] = useState<number>(20);
  const [qText, setQText] = useState('');
  const [qMcqKey, setQMcqKey] = useState<McqAnswerKeyItem[]>([]);
  const [extractingQ, setExtractingQ] = useState(false);
  const [savingQ, setSavingQ] = useState(false);
  const [qError, setQError] = useState<string | null>(null);
  const [qFilterClass, setQFilterClass] = useState<string>('ALL');
  const [qFilterSubject, setQFilterSubject] = useState<string>('ALL');
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [editingQDraft, setEditingQDraft] = useState<GradingQuestionSet | null>(null);

  // Saved graded scripts archive filter & view state
  const [archiveClass, setArchiveClass] = useState<string>('ALL');
  const [archiveSubject, setArchiveSubject] = useState<string>('ALL');
  const [archiveRollSearch, setArchiveRollSearch] = useState<string>('');
  const [activeArchivedScript, setActiveArchivedScript] = useState<GradedScriptRecord | null>(null);
  const [editingScriptMeta, setEditingScriptMeta] = useState(false);
  const [scriptMetaDraft, setScriptMetaDraft] = useState({
    classLevel: '',
    subject: '',
    studentRoll: '',
    studentName: '',
  });

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    setSyncingData(true);
    Promise.all([fetchGradingQuestions(user.uid), fetchGradedScripts(user.uid)])
      .then(([qs, scripts]) => {
        if (!active) return;
        setSavedQuestions(qs);
        setGradedScripts(scripts);
      })
      .catch((err) => {
        console.error('Failed loading grading data:', err);
      })
      .finally(() => {
        if (active) setSyncingData(false);
      });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  // Unified question options available for grading
  const matchingUploadedQuestions = useMemo(() => {
    if (showAllQuestionsInPicker) return savedQuestions;
    return savedQuestions.filter(
      (q) => q.classLevel === classLevel && q.subject === subject
    );
  }, [savedQuestions, showAllQuestionsInPicker, classLevel, subject]);

  const matchingGeneratedPapers = useMemo(() => {
    if (showAllQuestionsInPicker) return savedPapers;
    return savedPapers.filter(
      (p) => p.classLevel === classLevel && p.subject === subject
    );
  }, [savedPapers, showAllQuestionsInPicker, classLevel, subject]);

  const selectedQuestionInfo = useMemo(() => {
    if (selectedQuestionKey.startsWith('gq:')) {
      const id = selectedQuestionKey.slice(3);
      const found = savedQuestions.find((q) => q.id === id);
      if (found) {
        return {
          id: found.id,
          title: found.title,
          totalMarks: found.totalMarks,
          text: found.questionText,
          mcqAnswerKey: found.mcqAnswerKey || [],
          classLevel: found.classLevel,
          subject: found.subject,
          sourceLabel: 'আপলোডকৃত প্রশ্ন',
        };
      }
    }
    if (selectedQuestionKey.startsWith('sp:')) {
      const id = selectedQuestionKey.slice(3);
      const found = savedPapers.find((p) => p.id === id);
      if (found) {
        const paperMcqKey: McqAnswerKeyItem[] = (found.mcqQuestions || []).map((m) => ({
          number: m.number,
          question: m.question,
          correctLabel: m.correctLabel,
        }));
        return {
          id: found.id,
          title: `${found.examTitle} (${found.chapter})`,
          totalMarks: found.totalMarks || 20,
          text: formatGeneratedPaperForGrading(found),
          mcqAnswerKey: paperMcqKey,
          classLevel: found.classLevel,
          subject: found.subject,
          sourceLabel: 'তৈরি করা প্রশ্ন সেট',
        };
      }
    }
    return null;
  }, [selectedQuestionKey, savedQuestions, savedPapers]);

  // Keep totalMarks synchronized when a saved question is selected
  const handleSelectQuestion = (key: string) => {
    setSelectedQuestionKey(key);
    setShowSelectedQuestionText(false);
    if (key.startsWith('gq:')) {
      const found = savedQuestions.find((q) => q.id === key.slice(3));
      if (found) {
        setTotalMarks(found.totalMarks || 20);
      }
    } else if (key.startsWith('sp:')) {
      const found = savedPapers.find((p) => p.id === key.slice(3));
      if (found && found.totalMarks > 0) {
        setTotalMarks(found.totalMarks);
      }
    }
  };

  // Question Paper Extraction (from uploaded or scanned images/PDF)
  const handleExtractQuestion = async (overrideFiles?: UploadedFilePayload[]) => {
    if (accessRestriction) {
      setQError(accessRestriction.reason);
      return;
    }
    const targetFiles = overrideFiles || qFiles;
    if (targetFiles.length === 0) {
      setQError('প্রথমে প্রশ্নপত্রের ছবি বা PDF নির্বাচন করুন।');
      return;
    }

    setExtractingQ(true);
    setQError(null);
    try {
      const prepared = await prepareFilesForUpload(targetFiles);
      const res = await fetch('/api/questions/extract-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: prepared.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            dataBase64: f.dataBase64,
          })),
          classLevel: qClassLevel,
          subject: qSubject,
        }),
      });
      const rawText = await res.text();
      let data: Record<string, any> | null = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }
      if (!res.ok) {
        if (data?.error) throw new Error(data.error);
        if (res.status === 413) {
          throw new Error('আপলোডকৃত ফাইলের সাইজ ৪.৫ MB-এর বেশি। কম পৃষ্ঠা বা ছোট ছবি দিন।');
        }
        throw new Error('প্রশ্নপত্র পড়া যায়নি।');
      }
      if (!data?.questionText) {
        throw new Error('প্রশ্নপত্র থেকে লেখা পড়া সম্ভব হয়নি।');
      }
      setQTitle((prev) => prev.trim() || String(data?.title || `${qSubject} প্রশ্নপত্র`));
      if (data.totalMarks) {
        setQTotalMarks(Math.max(1, Math.min(500, Number(data.totalMarks))));
      }
      setQText(String(data.questionText));

      if (Array.isArray(data.mcqAnswerKey) && data.mcqAnswerKey.length > 0) {
        setQMcqKey(
          data.mcqAnswerKey.map((m: any, idx: number) => ({
            number: Number(m?.number || idx + 1),
            question: m?.question ? String(m.question) : '',
            correctLabel: (['ক', 'খ', 'গ', 'ঘ'].includes(m?.correctLabel)
              ? m.correctLabel
              : 'ক') as 'ক' | 'খ' | 'গ' | 'ঘ',
          }))
        );
        setDataNotice(
          `প্রশ্নপত্র থেকে ${toBnDigits(data.mcqAnswerKey.length)}টি MCQ উত্তর স্বয়ংক্রিয়ভাবে শনাক্ত ও সমাধান করা হয়েছে। সেভ করলে অটো সংরক্ষিত হবে।`
        );
      } else {
        setQMcqKey([]);
      }
    } catch (err) {
      setQError(err instanceof Error ? err.message : 'প্রশ্নপত্র পড়তে সমস্যা হয়েছে।');
    } finally {
      setExtractingQ(false);
    }
  };

  const handleSaveQuestionSet = async (e: React.FormEvent, useRightAway = false) => {
    e.preventDefault();
    if (!user) return;
    setQError(null);

    const trimmedText = qText.trim();
    if (!trimmedText) {
      setQError('প্রশ্নপত্র আপলোড করে "প্রশ্ন পড়ুন" ক্লিক করুন অথবা নিচে প্রশ্নের বিবরণ লিখুন।');
      return;
    }
    const trimmedTitle =
      qTitle.trim() || `${qSubject} — ${new Date().toLocaleDateString('bn-BD')}`;

    setSavingQ(true);
    try {
      const newRecord: GradingQuestionSet = {
        id: `gq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: trimmedTitle,
        classLevel: qClassLevel,
        subject: qSubject,
        totalMarks: Math.max(1, Math.min(500, Number(qTotalMarks || 20))),
        questionText: trimmedText,
        ...(qMcqKey.length > 0 ? { mcqAnswerKey: qMcqKey } : {}),
        sourceType: qFiles.length > 0 ? 'uploaded' : 'text',
        fileCount: qFiles.length,
        createdAt: new Date().toISOString(),
      };
      const saved = await saveGradingQuestion(user, newRecord);
      setSavedQuestions((prev) => [saved, ...prev]);
      setQFiles([]);
      setQTitle('');
      setQText('');
      setQMcqKey([]);
      setDataNotice(
        `"${saved.title}" (${saved.classLevel} · ${saved.subject}${
          saved.mcqAnswerKey && saved.mcqAnswerKey.length > 0
            ? ` · ${toBnDigits(saved.mcqAnswerKey.length)}টি MCQ উত্তরসহ`
            : ''
        }) সেভ করা হয়েছে।`
      );
      if (useRightAway) {
        setClassLevel(saved.classLevel);
        setSubject(saved.subject);
        setTotalMarks(saved.totalMarks);
        setSelectedQuestionKey(`gq:${saved.id}`);
        setSubTab('grade');
      }
    } catch (err) {
      console.error('Failed saving question set:', err);
      setQError('প্রশ্নপত্র সেভ করতে সমস্যা হয়েছে।');
    } finally {
      setSavingQ(false);
    }
  };

  const handleSaveEditedQuestion = async () => {
    if (!user || !editingQDraft) return;
    try {
      const updated = await updateGradingQuestion(user, editingQDraft);
      setSavedQuestions((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
      setEditingQId(null);
      setEditingQDraft(null);
    } catch (err) {
      console.error('Failed updating question set:', err);
      setQError('প্রশ্ন আপডেট করতে সমস্যা হয়েছে।');
    }
  };

  const handleDeleteQuestionSet = async (id: string) => {
    if (!user) return;
    setSavedQuestions((prev) => prev.filter((q) => q.id !== id));
    if (selectedQuestionKey === `gq:${id}`) {
      setSelectedQuestionKey('');
    }
    await deleteGradingQuestion(user.uid, id).catch((err) => {
      console.error('Failed deleting question set:', err);
    });
  };

  // Persist graded script to Firestore by Class + Subject + Student Roll
  const persistGradedResult = async (
    gradingResult: ScriptGradingResult,
    rollValue: string,
    nameValue: string,
    targetClass: string,
    targetSubject: string
  ) => {
    if (!user) return null;
    const finalRoll = rollValue.trim() || 'রোল শনাক্ত হয়নি';

    setSavingScript(true);
    try {
      const record: GradedScriptRecord = {
        id: `gs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        classLevel: targetClass,
        subject: targetSubject,
        studentRoll: finalRoll,
        studentName: nameValue.trim() || gradingResult.studentDetectedName || 'শিক্ষার্থী',
        questionId: selectedQuestionInfo?.id || '',
        questionTitle: selectedQuestionInfo?.title || 'স্বতন্ত্র মূল্যায়ন',
        totalAwarded: gradingResult.totalAwarded,
        totalPossible: gradingResult.totalPossible,
        gradeSummary: gradingResult.gradeSummary,
        overallFeedback: gradingResult.overallFeedback,
        items: gradingResult.items,
        ...(gradingResult.mcqEvaluation ? { mcqEvaluation: gradingResult.mcqEvaluation } : {}),
        createdAt: new Date().toISOString(),
      };
      const saved = await saveGradedScript(user, record);
      setGradedScripts((prev) => [saved, ...prev]);
      setSavedScriptId(saved.id);
      return saved;
    } catch (err) {
      console.error('Failed saving graded script:', err);
      setError('মূল্যায়ন সম্পন্ন হয়েছে কিন্তু খাতা সেভ করতে সমস্যা হয়েছে।');
      return null;
    } finally {
      setSavingScript(false);
    }
  };

  const runScriptGrading = async (overrideFiles?: UploadedFilePayload[]) => {
    if (accessRestriction) {
      setError(accessRestriction.reason);
      return;
    }
    const targetFiles = overrideFiles || files;
    if (targetFiles.length === 0) {
      setError('প্রথমে শিক্ষার্থীর খাতার ছবি, PDF আপলোড করুন অথবা ক্যামেরায় স্ক্যান করুন।');
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);
    setAutoDetectedInfo(null);
    setSavedScriptId(null);
    setEditingLiveMeta(false);

    const combinedContext = [
      selectedQuestionInfo ? selectedQuestionInfo.text : '',
      questionReference.trim() ? `অতিরিক্ত নির্দেশনা: ${questionReference.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const preparedFiles = await prepareFilesForUpload(targetFiles);

      const res = await fetch('/api/questions/grade-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: preparedFiles.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            dataBase64: f.dataBase64,
          })),
          classLevel,
          subject,
          totalMarks,
          selectedQuestionTitle: selectedQuestionInfo?.title || '',
          questionContext: combinedContext,
          mcqAnswerKey: selectedQuestionInfo?.mcqAnswerKey || [],
        }),
      });
      const rawText = await res.text();
      let data: Record<string, any> | null = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }
      if (!res.ok) {
        if (data?.error) throw new Error(data.error);
        if (res.status === 413) {
          throw new Error('আপলোডকৃত খাতার সাইজ সার্ভারের সীমার (৪.৫ MB) চেয়ে বেশি। কম পৃষ্ঠা বা ছোট ছবি দিন।');
        }
        throw new Error('খাতা মূল্যায়ন করতে সমস্যা হয়েছে।');
      }
      if (!data) {
        throw new Error('সার্ভার থেকে সঠিক মূল্যায়ন পাওয়া যায়নি।');
      }

      const graded = data as ScriptGradingResult;

      const detectedClassMatched = matchClassLevel(graded.detectedClass, classLevel);
      const detectedSubjectMatched = matchSubjectPreset(graded.subject, subject);
      const resolvedRoll = studentRoll.trim() || String(graded.detectedRoll || '').trim();
      const resolvedName =
        studentName.trim() ||
        (graded.studentDetectedName && graded.studentDetectedName !== 'শিক্ষার্থী'
          ? graded.studentDetectedName
          : '');

      if (resolvedRoll) setStudentRoll(resolvedRoll);
      if (resolvedName) setStudentName(resolvedName);
      if (graded.detectedClass) setClassLevel(detectedClassMatched);
      if (graded.subject && graded.subject !== 'সাধারণ বিষয়') setSubject(detectedSubjectMatched);

      const detectedParts: string[] = [];
      if (resolvedName) detectedParts.push(`নাম: ${resolvedName}`);
      if (resolvedRoll) detectedParts.push(`রোল: ${toBnDigits(resolvedRoll)}`);
      if (graded.detectedClass) detectedParts.push(`শ্রেণি: ${detectedClassMatched}`);
      if (graded.subject) detectedParts.push(`বিষয়: ${detectedSubjectMatched}`);
      if (detectedParts.length > 0) {
        setAutoDetectedInfo(`কভার পেজ থেকে অটো-শনাক্ত — ${detectedParts.join(' · ')}`);
      }

      setResult(graded);
      await persistGradedResult(
        graded,
        resolvedRoll || 'রোল শনাক্ত হয়নি',
        resolvedName || graded.studentDetectedName || 'শিক্ষার্থী',
        detectedClassMatched,
        detectedSubjectMatched
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'খাতা মূল্যায়নে সমস্যা হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runScriptGrading();
  };

  const handleUpdateLiveMeta = async () => {
    if (!user || !savedScriptId) return;
    const finalRoll = studentRoll.trim() || 'রোল শনাক্ত হয়নি';
    const finalName = studentName.trim() || result?.studentDetectedName || 'শিক্ষার্থী';
    await updateGradedScriptMeta(user, savedScriptId, {
      classLevel,
      subject,
      studentRoll: finalRoll,
      studentName: finalName,
    });
    setGradedScripts((prev) =>
      prev.map((s) =>
        s.id === savedScriptId
          ? { ...s, classLevel, subject, studentRoll: finalRoll, studentName: finalName }
          : s
      )
    );
    setEditingLiveMeta(false);
    setDataNotice(`রোল ${toBnDigits(finalRoll)} (${finalName}) তথ্য আপডেট করা হয়েছে।`);
  };

  const filteredSavedQuestions = useMemo(() => {
    return savedQuestions.filter((q) => {
      if (qFilterClass !== 'ALL' && q.classLevel !== qFilterClass) return false;
      if (qFilterSubject !== 'ALL' && q.subject !== qFilterSubject) return false;
      return true;
    });
  }, [savedQuestions, qFilterClass, qFilterSubject]);

  const filteredArchivedScripts = useMemo(() => {
    const q = archiveRollSearch.trim().toLowerCase();
    return gradedScripts
      .filter((sc) => {
        if (archiveClass !== 'ALL' && sc.classLevel !== archiveClass) return false;
        if (archiveSubject !== 'ALL' && sc.subject !== archiveSubject) return false;
        if (q) {
          const hay = `${sc.studentRoll} ${sc.studentName} ${sc.questionTitle}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.classLevel !== b.classLevel) return a.classLevel.localeCompare(b.classLevel, 'bn');
        if (a.subject !== b.subject) return a.subject.localeCompare(b.subject, 'bn');
        return compareRolls(a.studentRoll, b.studentRoll);
      });
  }, [gradedScripts, archiveClass, archiveSubject, archiveRollSearch]);

  const handleSaveArchiveMeta = async () => {
    if (!user || !activeArchivedScript) return;
    if (!scriptMetaDraft.studentRoll.trim()) return;
    await updateGradedScriptMeta(user, activeArchivedScript.id, scriptMetaDraft);
    const updated: GradedScriptRecord = {
      ...activeArchivedScript,
      classLevel: scriptMetaDraft.classLevel,
      subject: scriptMetaDraft.subject,
      studentRoll: scriptMetaDraft.studentRoll.trim(),
      studentName: scriptMetaDraft.studentName.trim() || activeArchivedScript.studentName,
    };
    setActiveArchivedScript(updated);
    setGradedScripts((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setEditingScriptMeta(false);
  };

  const handleDeleteArchivedScript = async (id: string) => {
    if (!user) return;
    setGradedScripts((prev) => prev.filter((s) => s.id !== id));
    if (activeArchivedScript?.id === id) {
      setActiveArchivedScript(null);
    }
    await deleteGradedScript(user.uid, id).catch((err) => {
      console.error('Failed deleting graded script:', err);
    });
  };

  const handleUpdatePracticalMarks = async (scriptId: string, practicalMarks?: number) => {
    if (!user) return;
    await updateGradedScriptPractical(user, scriptId, practicalMarks);
    setGradedScripts((prev) =>
      prev.map((s) => (s.id === scriptId ? { ...s, practicalMarks } : s))
    );
    setActiveArchivedScript((prev) =>
      prev && prev.id === scriptId ? { ...prev, practicalMarks } : prev
    );
  };

  const marksheetCountForSelected = useMemo(
    () =>
      gradedScripts.filter((sc) => sc.classLevel === classLevel && sc.subject === subject).length,
    [gradedScripts, classLevel, subject]
  );

  return (
    <div className="space-y-4">
      {/* Top Workspace Tabs for Grader */}
      <div className="rounded-xl border border-slate-200 bg-white p-1.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => setSubTab('grade')}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            subTab === 'grade'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>খাতা স্ক্যান ও মূল্যায়ন</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('questions')}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            subTab === 'questions'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <FolderPlus className="w-3.5 h-3.5 shrink-0" />
          <span>প্রশ্ন আপলোড ও সেভ ({toBnDigits(savedQuestions.length)})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('archive')}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            subTab === 'archive'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Archive className="w-3.5 h-3.5 shrink-0" />
          <span>মূল্যায়নকৃত খাতা ({toBnDigits(gradedScripts.length)})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('marksheet')}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            subTab === 'marksheet'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Table2 className="w-3.5 h-3.5 shrink-0" />
          <span>নম্বরপত্র ({toBnDigits(marksheetCountForSelected)})</span>
        </button>
      </div>

      {dataNotice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900">
          <span className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            {dataNotice}
          </span>
          <button
            type="button"
            onClick={() => setDataNotice(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: SCRIPT GRADING */}
      {subTab === 'grade' && (
        <>
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-slate-900">AI খাতা মূল্যায়ন ও নম্বর প্রদান</h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  শ্রেণি, বিষয় ও শিক্ষার্থীর রোল দিয়ে নির্দিষ্ট প্রশ্ন নির্বাচন করুন — নির্বাচিত প্রশ্ন অনুযায়ী AI খাতা মূল্যায়ন করে রোল অনুসারে সেভ করবে।
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQClassLevel(classLevel);
                  setQSubject(subject);
                  setSubTab('questions');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 cursor-pointer shrink-0"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>+ নতুন প্রশ্ন আপলোড করুন</span>
              </button>
            </div>

            {/* Class, Subject, Roll, Name, Total Marks */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">শ্রেণি</label>
                <select
                  value={classLevel}
                  onChange={(e) => {
                    setClassLevel(e.target.value);
                    setSelectedQuestionKey('');
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  {CLASS_LEVELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">বিষয়</label>
                <select
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setSelectedQuestionKey('');
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  {SUBJECT_PRESETS.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  শিক্ষার্থীর রোল <span className="text-[10px] font-normal text-slate-500">(অটো আসবে)</span>
                </label>
                <input
                  type="text"
                  value={studentRoll}
                  onChange={(e) => setStudentRoll(e.target.value)}
                  placeholder="খালি রাখলে কভার পেজ থেকে নেবে"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono-num text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  শিক্ষার্থীর নাম <span className="text-[10px] font-normal text-slate-500">(অটো আসবে)</span>
                </label>
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="কভার পেজ থেকে শনাক্ত হবে"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">পূর্ণমান (নম্বর)</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={totalMarks}
                  onChange={(e) => setTotalMarks(Math.max(1, Math.min(500, Number(e.target.value) || 20)))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono-num text-slate-900"
                />
              </div>
            </div>

            {/* Question Paper Selector */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                  <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
                  <span>কোন প্রশ্নের ভিত্তিতে খাতা মূল্যায়ন হবে?</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showAllQuestionsInPicker}
                    onChange={(e) => setShowAllQuestionsInPicker(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>সব শ্রেণি ও বিষয়ের প্রশ্ন দেখাও</span>
                </label>
              </div>

              <select
                value={selectedQuestionKey}
                onChange={(e) => handleSelectQuestion(e.target.value)}
                className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
              >
                <option value="">
                  {syncingData
                    ? 'সংরক্ষিত প্রশ্ন লোড হচ্ছে...'
                    : matchingUploadedQuestions.length + matchingGeneratedPapers.length > 0
                      ? '-- সংরক্ষিত প্রশ্নপত্র নির্বাচন করুন --'
                      : '-- এই শ্রেণি ও বিষয়ে কোনো সংরক্ষিত প্রশ্ন নেই (নিচে আপলোড/লিখুন) --'}
                </option>
                {matchingUploadedQuestions.length > 0 && (
                  <optgroup label="আপলোডকৃত ও সেভ করা প্রশ্নসমূহ">
                    {matchingUploadedQuestions.map((q) => (
                      <option key={q.id} value={`gq:${q.id}`}>
                        {q.title} ({q.classLevel} · {q.subject} · পূর্ণমান {toBnDigits(q.totalMarks)}
                        {q.mcqAnswerKey && q.mcqAnswerKey.length > 0
                          ? ` · ${toBnDigits(q.mcqAnswerKey.length)}টি MCQ`
                          : ''}
                        )
                      </option>
                    ))}
                  </optgroup>
                )}
                {matchingGeneratedPapers.length > 0 && (
                  <optgroup label="অ্যাপে তৈরি সংরক্ষিত প্রশ্নপত্র">
                    {matchingGeneratedPapers.map((p) => (
                      <option key={p.id} value={`sp:${p.id}`}>
                        {p.examTitle} — {p.chapter} ({p.subject} · পূর্ণমান {toBnDigits(p.totalMarks)})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              {selectedQuestionInfo ? (
                <div className="rounded-lg border border-emerald-200 bg-white p-2.5 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-900">
                      নির্বাচিত: {selectedQuestionInfo.title} ({selectedQuestionInfo.sourceLabel})
                      {selectedQuestionInfo.mcqAnswerKey.length > 0 && (
                        <span className="ml-2 inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          MCQ উত্তর: {toBnDigits(selectedQuestionInfo.mcqAnswerKey.length)}টি সংযুক্ত
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSelectedQuestionText((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                    >
                      {showSelectedQuestionText ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>প্রশ্ন লুকান</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>সম্পূর্ণ প্রশ্ন দেখুন</span>
                        </>
                      )}
                    </button>
                  </div>
                  {showSelectedQuestionText && (
                    <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md bg-slate-50 border border-slate-200 p-2 text-[11px] text-slate-700 font-sans leading-relaxed">
                      {selectedQuestionInfo.text}
                    </pre>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-slate-600">
                  টিপস: ওপরের <strong>"+ নতুন প্রশ্ন আপলোড করুন"</strong> বাটনে গিয়ে প্রশ্নপত্র আপলোড করলে লিখিত ও MCQ উত্তর অটো সেভ হয়ে যাবে। এরপর খাতা স্ক্যান করলে কভার পেজ থেকে নাম, রোল ও শ্রেণি অটো চলে আসবে।
                </p>
              )}
            </div>

            {/* Script Upload + 30-page Live Camera Scanner */}
            <div className="space-y-2.5">
              <input
                ref={scriptInputRef}
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                multiple
                onChange={async (e) => {
                  const target = e.target;
                  const { added, error: parseErr } = await parseFilesList(target.files, files.length);
                  target.value = '';
                  if (parseErr) setError(parseErr);
                  else setError(null);
                  if (added.length > 0) setFiles((prev) => [...prev, ...added]);
                }}
                className="hidden"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div
                  onClick={() => scriptInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      scriptInputRef.current?.click();
                    }
                  }}
                  className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/30 p-4 text-center cursor-pointer transition-colors"
                >
                  <Upload className="w-6 h-6 text-emerald-700 mx-auto mb-1.5" />
                  <p className="text-xs font-semibold text-slate-800">
                    খাতার ছবি বা PDF আপলোড করুন
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    একসাথে সর্বোচ্চ {toBnDigits(MAX_FILES)}টি পাতা (কভার পেজ ও MCQ সহ)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setScannerTarget('script')}
                  disabled={files.length >= MAX_FILES}
                  className="rounded-xl border-2 border-emerald-500 bg-emerald-50/70 hover:bg-emerald-100/70 disabled:opacity-50 p-4 text-center cursor-pointer transition-colors flex flex-col items-center justify-center"
                >
                  <Camera className="w-6 h-6 text-emerald-700 mb-1.5" />
                  <p className="text-xs font-bold text-emerald-950">
                    ক্যামেরায় সরাসরি স্ক্যান করে মূল্যায়ন করুন
                  </p>
                  <p className="text-[11px] text-emerald-800 mt-0.5">
                    একসাথে {toBnDigits(MAX_FILES)} পাতা পর্যন্ত স্ক্যান · কভার পেজ অটো পড়বে
                  </p>
                </button>
              </div>
            </div>

            {files.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    যুক্ত করা পাতা ({toBnDigits(files.length)} / {toBnDigits(MAX_FILES)})
                  </span>
                  <button
                    type="button"
                    onClick={() => setFiles([])}
                    className="text-[11px] font-medium text-red-600 hover:underline cursor-pointer"
                  >
                    সবগুলো মুছুন
                  </button>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-48 overflow-y-auto pr-1">
                  {files.map((f, idx) => (
                    <div
                      key={`${f.name}-${idx}`}
                      className="relative rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-[11px]"
                    >
                      {f.previewUrl ? (
                        <img src={f.previewUrl} alt="" className="w-full h-14 rounded object-cover" />
                      ) : (
                        <div className="w-full h-14 rounded bg-red-50 flex items-center justify-center">
                          <FileText className="w-5 h-5 text-red-600" />
                        </div>
                      )}
                      <p className="truncate font-medium text-slate-700 mt-1">
                        পাতা {toBnDigits(idx + 1)}
                      </p>
                      <button
                        type="button"
                        onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute -top-1.5 -right-1.5 rounded-full bg-white border border-slate-300 p-0.5 text-slate-500 hover:text-red-600 cursor-pointer shadow-xs"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                অতিরিক্ত উত্তর নির্দেশনা (ঐচ্ছিক)
              </label>
              <textarea
                rows={2}
                value={questionReference}
                onChange={(e) => setQuestionReference(e.target.value)}
                placeholder="প্রয়োজন হলে বাড়তি কোনো নম্বর বণ্টন বা নির্দেশনা এখানে লিখুন..."
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || files.length === 0 || Boolean(accessRestriction)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>AI কভার পেজ, লিখিত উত্তর ও MCQ একসাথে মূল্যায়ন করছে...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>খাতা মূল্যায়ন ও অটো সেভ করুন ({toBnDigits(files.length)} পাতা)</span>
                </>
              )}
            </button>
          </form>

          {/* Latest Grading Result */}
          {result && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              {autoDetectedInfo && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 flex items-center justify-between gap-2 flex-wrap">
                  <span>{autoDetectedInfo}</span>
                  <button
                    type="button"
                    onClick={() => setEditingLiveMeta((v) => !v)}
                    className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-800 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{editingLiveMeta ? 'বন্ধ করুন' : 'রোল/তথ্য সংশোধন'}</span>
                  </button>
                </div>
              )}

              {editingLiveMeta && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    <select
                      value={classLevel}
                      onChange={(e) => setClassLevel(e.target.value)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    >
                      {CLASS_LEVELS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    >
                      {SUBJECT_PRESETS.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={studentRoll}
                      onChange={(e) => setStudentRoll(e.target.value)}
                      placeholder="রোল নম্বর"
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    />
                    <input
                      type="text"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="শিক্ষার্থীর নাম"
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleUpdateLiveMeta()}
                      className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                    >
                      তথ্য আপডেট করুন
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      রোল: {toBnDigits(studentRoll || 'শনাক্ত হয়নি')} ·{' '}
                      {studentName.trim() || result.studentDetectedName || 'শিক্ষার্থী'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {classLevel} · {subject} · {result.gradeSummary}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {savingScript ? (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      সেভ হচ্ছে...
                    </span>
                  ) : savedScriptId ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        রোল অনুযায়ী সংরক্ষিত
                      </span>
                      <button
                        type="button"
                        onClick={() => setSubTab('marksheet')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        <Table2 className="w-3.5 h-3.5" />
                        <span>নম্বরপত্র দেখুন</span>
                      </button>
                    </div>
                  ) : null}

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-center">
                    <p className="text-[11px] text-emerald-700 font-semibold">মোট প্রাপ্ত নম্বর</p>
                    <p className="text-xl font-bold text-emerald-900 font-mono-num">
                      {toBnDigits(result.totalAwarded)} / {toBnDigits(result.totalPossible)}
                    </p>
                  </div>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50 rounded-lg p-3 border border-slate-200">
                {result.overallFeedback}
              </p>

              {/* Unified MCQ Evaluation Breakdown */}
              {result.mcqEvaluation?.hasMcq && (
                <McqEvaluationSection mcqEval={result.mcqEvaluation} />
              )}

              <div className="space-y-4">
                {result.items.map((item, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{item.questionLabel}</span>
                      <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-800 font-mono-num">
                        {toBnDigits(item.awardedMarks)} / {toBnDigits(item.maxMarks)}
                      </span>
                    </div>

                    {item.studentSummary && (
                      <p className="text-xs text-slate-700">
                        <strong>খাতায় যা লেখা হয়েছে: </strong>
                        <RichMathText text={item.studentSummary} />
                      </p>
                    )}

                    <p className="text-xs text-slate-800">
                      <strong>মূল্যায়ন মন্তব্য: </strong>
                      {item.feedback}
                    </p>

                    {item.mistakes && item.mistakes.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-1 text-xs text-amber-950">
                        <p className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                          <span>সংশোধনী পয়েন্টসমূহ:</span>
                        </p>
                        <ul className="list-disc list-inside space-y-0.5">
                          {item.mistakes.map((m, mIdx) => (
                            <li key={mIdx}>
                              <RichMathText text={m} />
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <HandNoteCard handNote={item.correctedAnswer} label="আদর্শ সঠিক উত্তর (হ্যান্ড নোট)" />
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: UPLOAD & SAVE MULTIPLE GRADING QUESTIONS BY CLASS & SUBJECT */}
      {subTab === 'questions' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleSaveQuestionSet(e, false)}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs"
          >
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-slate-900">নতুন প্রশ্নপত্র আপলোড ও সংরক্ষণ</h2>
              <p className="text-xs text-slate-500">
                প্রশ্নপত্রের সর্বোচ্চ ৩০ পাতার ছবি/PDF আপলোড বা স্ক্যান করলে AI সব প্রশ্ন ও নম্বর পড়বে এবং বহুনির্বাচনী (MCQ) থাকলে তার সঠিক উত্তরমালাও অটো সেভ করবে।
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">শ্রেণি</label>
                <select
                  value={qClassLevel}
                  onChange={(e) => setQClassLevel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  {CLASS_LEVELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">বিষয়</label>
                <select
                  value={qSubject}
                  onChange={(e) => setQSubject(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  {SUBJECT_PRESETS.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">প্রশ্নের শিরোনাম</label>
                <input
                  type="text"
                  value={qTitle}
                  onChange={(e) => setQTitle(e.target.value)}
                  placeholder="যেমন: মডেল টেস্ট - অধ্যায় ২"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">পূর্ণমান</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={qTotalMarks}
                  onChange={(e) => setQTotalMarks(Math.max(1, Math.min(500, Number(e.target.value) || 20)))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono-num text-slate-900"
                />
              </div>
            </div>

            <div className="space-y-2">
              <input
                ref={questionInputRef}
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                multiple
                onChange={async (e) => {
                  const target = e.target;
                  const { added, error: parseErr } = await parseFilesList(target.files, qFiles.length);
                  target.value = '';
                  if (parseErr) setQError(parseErr);
                  else setQError(null);
                  if (added.length > 0) setQFiles((prev) => [...prev, ...added]);
                }}
                className="hidden"
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-stretch">
                <div
                  onClick={() => questionInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      questionInputRef.current?.click();
                    }
                  }}
                  className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/30 p-3.5 text-center cursor-pointer transition-colors"
                >
                  <Upload className="w-5 h-5 text-emerald-700 mx-auto mb-1" />
                  <p className="text-xs font-semibold text-slate-800">প্রশ্নপত্রের ছবি / PDF নিন</p>
                  <p className="text-[11px] text-slate-500">সর্বোচ্চ {toBnDigits(MAX_FILES)}টি পাতা</p>
                </div>

                <button
                  type="button"
                  onClick={() => setScannerTarget('question')}
                  disabled={qFiles.length >= MAX_FILES}
                  className="rounded-xl border-2 border-emerald-400 bg-emerald-50/60 hover:bg-emerald-100/70 disabled:opacity-50 p-3.5 text-center cursor-pointer transition-colors flex flex-col items-center justify-center"
                >
                  <Camera className="w-5 h-5 text-emerald-700 mb-1" />
                  <p className="text-xs font-bold text-emerald-950">ক্যামেরায় প্রশ্ন স্ক্যান</p>
                  <p className="text-[11px] text-emerald-800">MCQ উত্তর অটো সেভ হবে</p>
                </button>

                <button
                  type="button"
                  disabled={extractingQ || qFiles.length === 0}
                  onClick={() => void handleExtractQuestion()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 px-4 py-3 text-xs font-semibold text-white cursor-pointer"
                >
                  {extractingQ ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>AI প্রশ্ন ও MCQ পড়ছে...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>প্রশ্ন পড়ুন ও প্রস্তুত করুন ({toBnDigits(qFiles.length)})</span>
                    </>
                  )}
                </button>
              </div>

              {qFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {qFiles.map((f, idx) => (
                    <span
                      key={`${f.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700"
                    >
                      <span className="max-w-[160px] truncate">{f.name}</span>
                      <button
                        type="button"
                        onClick={() => setQFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                প্রশ্নপত্রের সম্পূর্ণ টেক্সট ও নম্বর বণ্টন
              </label>
              <textarea
                rows={6}
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                placeholder="প্রশ্নপত্র আপলোড করে 'প্রশ্ন পড়ুন ও প্রস্তুত করুন' ক্লিক করলে এখানে স্বয়ংক্রিয়ভাবে চলে আসবে, অথবা আপনি নিজেও এখানে প্রশ্ন ও নম্বর বণ্টন লিখতে/পেস্ট করতে পারেন..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 leading-relaxed focus:border-emerald-600 focus:outline-none"
              />
            </div>

            {/* Auto-Solved MCQ Answer Key Section */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                  <ListChecks className="w-4 h-4 text-emerald-700" />
                  <span>বহুনির্বাচনী (MCQ) উত্তরমালা ({toBnDigits(qMcqKey.length)}টি)</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setQMcqKey((prev) => [
                      ...prev,
                      { number: prev.length + 1, question: '', correctLabel: 'ক' },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white hover:bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>MCQ উত্তর যোগ করুন</span>
                </button>
              </div>

              {qMcqKey.length === 0 ? (
                <p className="text-[11px] text-slate-600">
                  প্রশ্নপত্রে MCQ থাকলে AI প্রশ্ন পড়ার সাথে সাথে সঠিক উত্তরগুলো এখানে অটো তৈরি করে সেভ করবে। চাইলে হাতেও যোগ করতে পারবেন।
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
                  {qMcqKey.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-bold text-slate-900 font-mono-num">
                          #{toBnDigits(item.number)}
                        </span>
                        {item.question && (
                          <p className="text-[10px] text-slate-500 truncate">{item.question}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {(['ক', 'খ', 'গ', 'ঘ'] as const).map((lbl) => (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() =>
                              setQMcqKey((prev) =>
                                prev.map((row, rIdx) =>
                                  rIdx === idx ? { ...row, correctLabel: lbl } : row
                                )
                              )
                            }
                            className={`w-6 h-6 rounded text-[11px] font-bold cursor-pointer ${
                              item.correctLabel === lbl
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            setQMcqKey((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                          }
                          className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="মুছুন"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {qError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {qError}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={savingQ || !qText.trim()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-emerald-900 cursor-pointer"
              >
                {savingQ ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>প্রশ্ন ও উত্তর সেভ করুন</span>
              </button>
              <button
                type="button"
                disabled={savingQ || !qText.trim()}
                onClick={(e) => void handleSaveQuestionSet(e, true)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>সেভ করে খাতা মূল্যায়ন করুন</span>
              </button>
            </div>
          </form>

          {/* Saved Questions List (Filtered by Class & Subject) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                সংরক্ষিত প্রশ্নসমূহ ({toBnDigits(filteredSavedQuestions.length)})
              </h3>
              <div className="flex flex-wrap gap-2">
                <select
                  value={qFilterClass}
                  onChange={(e) => setQFilterClass(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                >
                  <option value="ALL">সব শ্রেণি</option>
                  {CLASS_LEVELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={qFilterSubject}
                  onChange={(e) => setQFilterSubject(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                >
                  <option value="ALL">সব বিষয়</option>
                  {SUBJECT_PRESETS.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredSavedQuestions.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                এই শ্রেণি ও বিষয়ে কোনো সংরক্ষিত প্রশ্নপত্র নেই। ওপরের ফর্ম থেকে প্রশ্ন আপলোড করে সেভ করুন।
              </p>
            ) : (
              <div className="space-y-2.5">
                {filteredSavedQuestions.map((q) => {
                  const isEditing = editingQId === q.id && editingQDraft;
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
                    >
                      {isEditing ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={editingQDraft.title}
                              onChange={(e) =>
                                setEditingQDraft({ ...editingQDraft, title: e.target.value })
                              }
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
                            />
                            <select
                              value={editingQDraft.classLevel}
                              onChange={(e) =>
                                setEditingQDraft({ ...editingQDraft, classLevel: e.target.value })
                              }
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                            >
                              {CLASS_LEVELS.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                            <select
                              value={editingQDraft.subject}
                              onChange={(e) =>
                                setEditingQDraft({ ...editingQDraft, subject: e.target.value })
                              }
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                            >
                              {SUBJECT_PRESETS.map((s) => (
                                <option key={s.id} value={s.name}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <textarea
                            rows={4}
                            value={editingQDraft.questionText}
                            onChange={(e) =>
                              setEditingQDraft({ ...editingQDraft, questionText: e.target.value })
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingQId(null);
                                setEditingQDraft(null);
                              }}
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs cursor-pointer"
                            >
                              বাতিল
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveEditedQuestion()}
                              className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                            >
                              সংরক্ষণ
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                                <span>{q.title}</span>
                                {q.mcqAnswerKey && q.mcqAnswerKey.length > 0 && (
                                  <span className="rounded bg-emerald-100 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                    MCQ উত্তর সংরক্ষিত ({toBnDigits(q.mcqAnswerKey.length)}টি)
                                  </span>
                                )}
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                {q.classLevel} · {q.subject} · পূর্ণমান {toBnDigits(q.totalMarks)} ·{' '}
                                {formatBnDate(q.createdAt)}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setClassLevel(q.classLevel);
                                  setSubject(q.subject);
                                  setTotalMarks(q.totalMarks);
                                  setSelectedQuestionKey(`gq:${q.id}`);
                                  setSubTab('grade');
                                }}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>খাতা মূল্যায়ন করুন</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingQId(q.id);
                                  setEditingQDraft({ ...q });
                                }}
                                className="rounded-md border border-slate-200 bg-white hover:bg-slate-100 p-1.5 text-slate-600 cursor-pointer"
                                title="সম্পাদনা"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteQuestionSet(q.id)}
                                className="rounded-md border border-slate-200 bg-white hover:bg-red-50 p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                                title="মুছুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-xs text-slate-600 line-clamp-3 whitespace-pre-line">
                            {q.questionText}
                          </p>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SAVED GRADED SCRIPTS ARCHIVE (FILTERED BY CLASS, SUBJECT, ROLL) */}
      {subTab === 'archive' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  সংরক্ষিত মূল্যায়নকৃত খাতা ({toBnDigits(filteredArchivedScripts.length)})
                </h2>
                <p className="text-xs text-slate-500">
                  শ্রেণি, বিষয় ও শিক্ষার্থীর রোল নম্বর অনুযায়ী সকল মূল্যায়নকৃত খাতা এখানে সাজানো থাকে।
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={archiveClass}
                onChange={(e) => setArchiveClass(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="ALL">সব শ্রেণি</option>
                {CLASS_LEVELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={archiveSubject}
                onChange={(e) => setArchiveSubject(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="ALL">সব বিষয়</option>
                {SUBJECT_PRESETS.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={archiveRollSearch}
                  onChange={(e) => setArchiveRollSearch(e.target.value)}
                  placeholder="রোল বা শিক্ষার্থীর নাম দিয়ে খুঁজুন..."
                  className="w-full rounded-lg border border-slate-300 pl-8 pr-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            {filteredArchivedScripts.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                এই শ্রেণি, বিষয় বা রোলের কোনো মূল্যায়নকৃত খাতা এখনো সংরক্ষিত নেই।
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredArchivedScripts.map((sc) => {
                  const pct =
                    sc.totalPossible > 0
                      ? Math.round((sc.totalAwarded / sc.totalPossible) * 100)
                      : 0;
                  const isActive = activeArchivedScript?.id === sc.id;
                  return (
                    <div
                      key={sc.id}
                      className={`rounded-xl border p-3.5 space-y-2 transition-colors ${
                        isActive
                          ? 'border-emerald-500 bg-emerald-50/40'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white font-mono-num">
                              রোল: {toBnDigits(sc.studentRoll)}
                            </span>
                            <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                              {sc.studentName}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            {sc.classLevel} · {sc.subject}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            প্রশ্ন: {sc.questionTitle || 'স্বতন্ত্র মূল্যায়ন'} · {formatBnDate(sc.createdAt)}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-emerald-800 font-mono-num">
                            {toBnDigits(sc.totalAwarded)} / {toBnDigits(sc.totalPossible)}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            ({toBnDigits(pct)}%)
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveArchivedScript(sc);
                            setEditingScriptMeta(false);
                            setScriptMetaDraft({
                              classLevel: sc.classLevel,
                              subject: sc.subject,
                              studentRoll: sc.studentRoll,
                              studentName: sc.studentName,
                            });
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>মূল্যায়ন বিস্তারিত দেখুন</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteArchivedScript(sc.id)}
                          className="rounded p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="মুছুন"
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

          {/* Selected Archived Script Detail */}
          {activeArchivedScript && (
            <div className="rounded-xl border border-emerald-200 bg-white p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    রোল: {toBnDigits(activeArchivedScript.studentRoll)} · {activeArchivedScript.studentName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {activeArchivedScript.classLevel} · {activeArchivedScript.subject} · প্রশ্ন:{' '}
                    {activeArchivedScript.questionTitle || 'স্বতন্ত্র মূল্যায়ন'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingScriptMeta((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>রোল/তথ্য এডিট</span>
                  </button>
                  <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900 font-mono-num">
                    {toBnDigits(activeArchivedScript.totalAwarded)} / {toBnDigits(activeArchivedScript.totalPossible)}
                  </span>
                </div>
              </div>

              {editingScriptMeta && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    <select
                      value={scriptMetaDraft.classLevel}
                      onChange={(e) =>
                        setScriptMetaDraft({ ...scriptMetaDraft, classLevel: e.target.value })
                      }
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    >
                      {CLASS_LEVELS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={scriptMetaDraft.subject}
                      onChange={(e) =>
                        setScriptMetaDraft({ ...scriptMetaDraft, subject: e.target.value })
                      }
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    >
                      {SUBJECT_PRESETS.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={scriptMetaDraft.studentRoll}
                      onChange={(e) =>
                        setScriptMetaDraft({ ...scriptMetaDraft, studentRoll: e.target.value })
                      }
                      placeholder="রোল নম্বর"
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    />
                    <input
                      type="text"
                      value={scriptMetaDraft.studentName}
                      onChange={(e) =>
                        setScriptMetaDraft({ ...scriptMetaDraft, studentName: e.target.value })
                      }
                      placeholder="শিক্ষার্থীর নাম"
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingScriptMeta(false)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs cursor-pointer"
                    >
                      বাতিল
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveArchiveMeta()}
                      className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                    >
                      সংরক্ষণ
                    </button>
                  </div>
                </div>
              )}

              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50 rounded-lg p-3 border border-slate-200">
                {activeArchivedScript.overallFeedback}
              </p>

              {activeArchivedScript.mcqEvaluation?.hasMcq && (
                <McqEvaluationSection mcqEval={activeArchivedScript.mcqEvaluation} />
              )}

              <div className="space-y-3.5">
                {(activeArchivedScript.items || []).map((item, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{item.questionLabel}</span>
                      <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-800 font-mono-num">
                        {toBnDigits(item.awardedMarks)} / {toBnDigits(item.maxMarks)}
                      </span>
                    </div>
                    {item.studentSummary && (
                      <p className="text-xs text-slate-700">
                        <strong>খাতায় যা লেখা হয়েছে: </strong>
                        <RichMathText text={item.studentSummary} />
                      </p>
                    )}
                    <p className="text-xs text-slate-800">
                      <strong>মূল্যায়ন মন্তব্য: </strong>
                      {item.feedback}
                    </p>
                    {item.mistakes && item.mistakes.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-1 text-xs text-amber-950">
                        <p className="font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                          <span>সংশোধনী পয়েন্টসমূহ:</span>
                        </p>
                        <ul className="list-disc list-inside space-y-0.5">
                          {item.mistakes.map((m, mIdx) => (
                            <li key={mIdx}>
                              <RichMathText text={m} />
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {item.correctedAnswer && (
                      <HandNoteCard handNote={item.correctedAnswer} label="আদর্শ সঠিক উত্তর (হ্যান্ড নোট)" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: DYNAMIC MARKSHEET / MARKS REGISTER PER CLASS & SUBJECT */}
      {subTab === 'marksheet' && (
        <MarksheetRegisterView
          gradedScripts={gradedScripts}
          classLevel={classLevel}
          subject={subject}
          onClassChange={setClassLevel}
          onSubjectChange={setSubject}
          onUpdatePracticalMarks={handleUpdatePracticalMarks}
          onOpenScriptDetail={(sc) => {
            setArchiveClass(sc.classLevel);
            setArchiveSubject(sc.subject);
            setActiveArchivedScript(sc);
            setEditingScriptMeta(false);
            setScriptMetaDraft({
              classLevel: sc.classLevel,
              subject: sc.subject,
              studentRoll: sc.studentRoll,
              studentName: sc.studentName,
            });
            setSubTab('archive');
          }}
        />
      )}

      {/* Multi-Page Live Camera Scanner Modal */}
      <MultiPageScannerModal
        isOpen={scannerTarget !== null}
        maxPages={MAX_FILES}
        existingCount={scannerTarget === 'question' ? qFiles.length : files.length}
        title={
          scannerTarget === 'question'
            ? 'প্রশ্নপত্র স্ক্যানার (সর্বোচ্চ ৩০ পাতা)'
            : 'খাতা স্ক্যানার — কভার পেজ ও MCQ সহ (সর্বোচ্চ ৩০ পাতা)'
        }
        primaryActionLabel={
          scannerTarget === 'question'
            ? 'স্ক্যান শেষ — প্রশ্ন পড়ুন ও MCQ উত্তর সেভ করুন'
            : 'স্ক্যান শেষ — সরাসরি মূল্যায়ন করুন'
        }
        secondaryActionLabel={
          scannerTarget === 'question' ? 'প্রশ্নপত্রে যুক্ত করুন' : 'খাতায় যুক্ত করুন'
        }
        onClose={() => setScannerTarget(null)}
        onConfirmPages={(scannedPages, runImmediately) => {
          const mode = scannerTarget;
          setScannerTarget(null);
          if (mode === 'script') {
            const combined = [...files, ...scannedPages].slice(0, MAX_FILES);
            setFiles(combined);
            setError(null);
            if (runImmediately) {
              void runScriptGrading(combined);
            }
          } else if (mode === 'question') {
            const combined = [...qFiles, ...scannedPages].slice(0, MAX_FILES);
            setQFiles(combined);
            setQError(null);
            if (runImmediately) {
              void handleExtractQuestion(combined);
            }
          }
        }}
      />
    </div>
  );
};

const McqEvaluationSection: React.FC<{ mcqEval: ScriptMcqEvaluation }> = ({ mcqEval }) => (
  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-xs sm:text-sm font-bold text-emerald-950 flex items-center gap-1.5">
        <ListChecks className="w-4 h-4 text-emerald-700" />
        <span>বহুনির্বাচনী (MCQ / OMR) মূল্যায়ন ফলাফল</span>
      </h4>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold font-mono-num">
        <span className="rounded bg-white border border-slate-200 px-2 py-0.5 text-slate-700">
          মোট: {toBnDigits(mcqEval.mcqTotal)}
        </span>
        <span className="rounded bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-emerald-800">
          সঠিক: {toBnDigits(mcqEval.mcqCorrect)}
        </span>
        <span className="rounded bg-red-100 border border-red-200 px-2 py-0.5 text-red-800">
          ভুল: {toBnDigits(mcqEval.mcqWrong)}
        </span>
        <span className="rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-slate-700">
          খালি: {toBnDigits(mcqEval.mcqBlank)}
        </span>
        <span className="rounded bg-slate-900 px-2.5 py-0.5 text-white">
          নম্বর: {toBnDigits(mcqEval.mcqScore)} / {toBnDigits(mcqEval.mcqTotal)}
        </span>
      </div>
    </div>

    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-1.5">
      {(mcqEval.mcqItems || []).map((m, i) => {
        const style =
          m.status === 'correct'
            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
            : m.status === 'wrong' || m.status === 'multiple'
              ? 'border-red-300 bg-red-50 text-red-900'
              : 'border-slate-200 bg-white text-slate-700';
        return (
          <div
            key={`${m.number}-${i}`}
            className={`rounded-lg border px-2 py-1.5 text-[11px] flex items-center justify-between gap-1 ${style}`}
          >
            <span className="font-bold font-mono-num">#{toBnDigits(m.number)}</span>
            <span className="font-semibold">
              {m.markedLabel}
              {m.status === 'wrong' && m.correctLabel && m.correctLabel !== '—'
                ? ` → ${m.correctLabel}`
                : ''}
            </span>
          </div>
        );
      })}
    </div>
  </div>
);
