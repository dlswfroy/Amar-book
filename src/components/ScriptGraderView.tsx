import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  Save,
  Search,
  Sparkles,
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
  updateGradingQuestion,
} from '../firebase';
import type {
  GeneratedQuestionPaper,
  GradedScriptRecord,
  GradingQuestionSet,
  ScriptGradingResult,
  UploadedFilePayload,
} from '../types/question';
import { formatBnDate, toBnDigits } from '../utils/bengali';
import { HandNoteCard } from './HandNoteCard';
import { RichMathText } from './RichMathText';

interface ScriptGraderViewProps {
  accessRestriction?: {
    reason: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null;
  savedPapers?: GeneratedQuestionPaper[];
}

type GraderSubTab = 'grade' | 'questions' | 'archive';

const MAX_FILES = 5;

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

async function optimizeImageIfLarge(
  file: File,
  mime: string
): Promise<{ dataBase64: string; mimeType: string }> {
  const rawBase64 = await readFileAsBase64(file);
  if (!mime.startsWith('image/')) {
    return { dataBase64: rawBase64, mimeType: mime };
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1400;
        let { width, height } = img;
        const needsResize = width > maxDim || height > maxDim;
        if (!needsResize && file.size <= 220 * 1024 && mime === 'image/jpeg') {
          resolve({ dataBase64: rawBase64, mimeType: mime });
          return;
        }
        if (needsResize) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataBase64: rawBase64, mimeType: mime });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        const compressed = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        if (needsResize || compressed.length < rawBase64.length) {
          resolve({ dataBase64: compressed, mimeType: 'image/jpeg' });
        } else {
          resolve({ dataBase64: rawBase64, mimeType: mime });
        }
      } catch {
        resolve({ dataBase64: rawBase64, mimeType: mime });
      }
    };
    img.onerror = () => resolve({ dataBase64: rawBase64, mimeType: mime });
    img.src = `data:${mime};base64,${rawBase64}`;
  });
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

  const added = await Promise.all(
    valid.map(async ({ file, mime }) => {
      const opt = await optimizeImageIfLarge(file, mime);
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
  const [savedScriptId, setSavedScriptId] = useState<string | null>(null);
  const [savingScript, setSavingScript] = useState(false);

  // Question Upload & Save state
  const [qFiles, setQFiles] = useState<UploadedFilePayload[]>([]);
  const [qClassLevel, setQClassLevel] = useState('৯ম-১০ম শ্রেণি (এসএসসি)');
  const [qSubject, setQSubject] = useState('সাধারণ বিজ্ঞান');
  const [qTitle, setQTitle] = useState('');
  const [qTotalMarks, setQTotalMarks] = useState<number>(20);
  const [qText, setQText] = useState('');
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
        return {
          id: found.id,
          title: `${found.examTitle} (${found.chapter})`,
          totalMarks: found.totalMarks || 20,
          text: formatGeneratedPaperForGrading(found),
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

  // Question Paper Extraction (from uploaded image/PDF)
  const handleExtractQuestion = async () => {
    if (accessRestriction) {
      setQError(accessRestriction.reason);
      return;
    }
    if (qFiles.length === 0) {
      setQError('প্রথমে প্রশ্নপত্রের ছবি বা PDF নির্বাচন করুন।');
      return;
    }

    setExtractingQ(true);
    setQError(null);
    try {
      const res = await fetch('/api/questions/extract-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: qFiles.map((f) => ({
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
        sourceType: qFiles.length > 0 ? 'uploaded' : 'text',
        fileCount: qFiles.length,
        createdAt: new Date().toISOString(),
      };
      const saved = await saveGradingQuestion(user, newRecord);
      setSavedQuestions((prev) => [saved, ...prev]);
      setQFiles([]);
      setQTitle('');
      setQText('');
      setDataNotice(`"${saved.title}" (${saved.classLevel} · ${saved.subject}) সেভ করা হয়েছে।`);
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
    nameValue: string
  ) => {
    if (!user) return null;
    const finalRoll = rollValue.trim();
    if (!finalRoll) return null;

    setSavingScript(true);
    try {
      const record: GradedScriptRecord = {
        id: `gs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        classLevel,
        subject,
        studentRoll: finalRoll,
        studentName: nameValue.trim() || gradingResult.studentDetectedName || 'শিক্ষার্থী',
        questionId: selectedQuestionInfo?.id || '',
        questionTitle: selectedQuestionInfo?.title || 'স্বতন্ত্র মূল্যায়ন',
        totalAwarded: gradingResult.totalAwarded,
        totalPossible: gradingResult.totalPossible,
        gradeSummary: gradingResult.gradeSummary,
        overallFeedback: gradingResult.overallFeedback,
        items: gradingResult.items,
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (accessRestriction) {
      setError(accessRestriction.reason);
      return;
    }
    if (files.length === 0) {
      setError('প্রথমে শিক্ষার্থীর হাতে লেখা খাতার ছবি বা PDF আপলোড করুন।');
      return;
    }
    if (!studentRoll.trim()) {
      setError('খাতা শ্রেণি ও বিষয় অনুযায়ী সেভ করার জন্য অনুগ্রহ করে শিক্ষার্থীর রোল নম্বর লিখুন।');
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);
    setSavedScriptId(null);

    const combinedContext = [
      selectedQuestionInfo ? selectedQuestionInfo.text : '',
      questionReference.trim() ? `অতিরিক্ত নির্দেশনা: ${questionReference.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const res = await fetch('/api/questions/grade-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: files.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            dataBase64: f.dataBase64,
          })),
          classLevel,
          subject,
          totalMarks,
          selectedQuestionTitle: selectedQuestionInfo?.title || '',
          questionContext: combinedContext,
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
      setResult(graded);
      await persistGradedResult(graded, studentRoll, studentName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'খাতা মূল্যায়নে সমস্যা হয়েছে।');
    } finally {
      setLoading(false);
    }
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

  return (
    <div className="space-y-4">
      {/* Top Workspace Tabs for Grader */}
      <div className="rounded-xl border border-slate-200 bg-white p-1.5 grid grid-cols-1 sm:grid-cols-3 gap-1.5 shadow-xs">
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
                  শিক্ষার্থীর রোল নম্বর <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={studentRoll}
                  onChange={(e) => setStudentRoll(e.target.value)}
                  placeholder="যেমন: ১০১ বা 12"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono-num text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  শিক্ষার্থীর নাম (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="খাতা থেকে শনাক্ত হবে"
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
                        {q.title} ({q.classLevel} · {q.subject} · পূর্ণমান {toBnDigits(q.totalMarks)})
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
                  টিপস: ওপরের <strong>"+ নতুন প্রশ্ন আপলোড করুন"</strong> বাটনে গিয়ে প্রশ্নপত্রের ছবি/PDF আপলোড করে সেভ রাখলে প্রতিবার খাতা স্ক্যানের সময় সেটি সিলেক্ট করে নির্ভুলভাবে খাতা মূল্যায়ন করা যাবে।
                </p>
              )}
            </div>

            {/* Script Upload Dropzone */}
            <div>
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
                className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/30 p-5 text-center cursor-pointer transition-colors"
              >
                <Upload className="w-6 h-6 text-emerald-700 mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-slate-800">শিক্ষার্থীর হাতে লেখা খাতার ছবি বা PDF নির্বাচন করুন</p>
                <p className="text-[11px] text-slate-500 mt-0.5">সর্বোচ্চ ৫টি পৃষ্ঠা (JPG, PNG, PDF)</p>
              </div>
            </div>

            {files.length > 0 && (
              <div className="space-y-1.5">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {f.previewUrl ? (
                        <img src={f.previewUrl} alt="" className="w-7 h-7 rounded object-cover shrink-0" />
                      ) : f.mimeType === 'application/pdf' ? (
                        <FileText className="w-4 h-4 text-red-600 shrink-0" />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      <span className="truncate font-medium text-slate-800">{f.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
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
                  <span>AI নির্বাচিত প্রশ্ন অনুযায়ী খাতা মূল্যায়ন করছে...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>খাতা মূল্যায়ন ও সেভ করুন</span>
                </>
              )}
            </button>
          </form>

          {/* Latest Grading Result */}
          {result && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      রোল: {toBnDigits(studentRoll)} · {studentName.trim() || result.studentDetectedName || 'শিক্ষার্থী'}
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
                    <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      রোল অনুযায়ী সংরক্ষিত
                    </span>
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
                প্রশ্নপত্রের ছবি/PDF আপলোড করলে AI সব প্রশ্ন ও নম্বর পড়ে নেবে; এরপর শ্রেণি ও বিষয় অনুযায়ী একাধিক প্রশ্ন সেভ রাখতে পারবেন।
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

              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch">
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
                  className="flex-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/30 p-3.5 text-center cursor-pointer transition-colors"
                >
                  <Upload className="w-5 h-5 text-emerald-700 mx-auto mb-1" />
                  <p className="text-xs font-semibold text-slate-800">প্রশ্নপত্রের ছবি বা PDF আপলোড করুন</p>
                  <p className="text-[11px] text-slate-500">সর্বোচ্চ ৫টি পাতা (JPG, PNG, PDF)</p>
                </div>

                {qFiles.length > 0 && (
                  <button
                    type="button"
                    disabled={extractingQ}
                    onClick={() => void handleExtractQuestion()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 px-4 py-3 text-xs font-semibold text-white cursor-pointer shrink-0"
                  >
                    {extractingQ ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>AI প্রশ্ন পড়ছে...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>প্রশ্ন পড়ুন ও প্রস্তুত করুন</span>
                      </>
                    )}
                  </button>
                )}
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
                <span>প্রশ্ন সেভ করুন</span>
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
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900">{q.title}</h4>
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
    </div>
  );
};
