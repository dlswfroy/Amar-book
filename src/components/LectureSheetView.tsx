import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Camera,
  Check,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CLASS_LEVELS, SUBJECT_PRESETS } from '../data/curriculum';
import { fetchLectureSheets, saveLectureSheet } from '../firebase';
import type {
  LectureSheetCellEntry,
  LectureSheetDay,
  LectureSheetRecord,
  LectureSheetStudentRow,
} from '../types/question';
import { toBnDigits } from '../utils/bengali';

function getSheetDocIdForClass(classLevel: string): string {
  const idx = CLASS_LEVELS.indexOf(classLevel);
  if (idx >= 0) return `lecture-cls-${idx}`;
  let hash = 0;
  for (let i = 0; i < classLevel.length; i++) {
    hash = (hash * 31 + classLevel.charCodeAt(i)) >>> 0;
  }
  return `lecture-cls-${hash.toString(36)}`;
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toAsciiNumberString(raw: string): string {
  return raw.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
}

function parseNumericAmount(raw: string): number {
  const cleaned = toAsciiNumberString(raw).replace(/[^\d.]/g, '');
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  if (Number.isNaN(parsed) || parsed < 0) return 0;
  return Math.min(100000, Math.round(parsed * 100) / 100);
}

function formatMoneyBn(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return toBnDigits(Number.isInteger(rounded) ? String(rounded) : String(rounded));
}

function compareRolls(aRoll: string, bRoll: string): number {
  const na = Number(toAsciiNumberString(aRoll).replace(/[^\d.]/g, ''));
  const nb = Number(toAsciiNumberString(bRoll).replace(/[^\d.]/g, ''));
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) {
    return na - nb;
  }
  return aRoll.localeCompare(bRoll, 'bn');
}

function normalizeRollKey(roll: string): string {
  const ascii = toAsciiNumberString(roll).trim();
  const stripped = ascii.replace(/^0+(?=\d)/, '');
  return stripped.toLowerCase();
}

function createInitialRecord(classLevel: string): LectureSheetRecord {
  const today = getTodayIso();
  return {
    id: getSheetDocIdForClass(classLevel),
    classLevel,
    days: [{ id: `day-${Date.now().toString(36)}`, date: today }],
    students: [],
    createdAt: new Date().toISOString(),
  };
}

interface ExtractedColumnDraft {
  colKey: string;
  date: string;
  subject: string;
}

interface ExtractedRowDraft {
  id: string;
  roll: string;
  name: string;
  cells: Record<string, { price: number; paid: number }>;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      resolve(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.onerror = () => reject(new Error(`${file.name} পড়া যায়নি।`));
    reader.readAsDataURL(file);
  });
}

async function prepareLedgerImage(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  const lowerName = (file.name || '').toLowerCase();
  const inferredMime = file.type
    ? file.type.toLowerCase()
    : lowerName.endsWith('.pdf')
      ? 'application/pdf'
      : 'image/jpeg';

  if (!inferredMime.startsWith('image/')) {
    const rawBase64 = await readFileAsBase64(file);
    return { dataBase64: rawBase64, mimeType: inferredMime };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const compressed = await new Promise<{ dataBase64: string; mimeType: string } | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1280;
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
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          resolve({ dataBase64: b64, mimeType: 'image/jpeg' });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = objectUrl;
    });

    if (compressed) {
      return compressed;
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const rawBase64 = await readFileAsBase64(file);
  return { dataBase64: rawBase64, mimeType: inferredMime };
}

export const LectureSheetView: React.FC = () => {
  const { user } = useAuth();
  const [selectedClass, setSelectedClass] = useState<string>(CLASS_LEVELS[3] || CLASS_LEVELS[0]);
  const [sheetsByClass, setSheetsByClass] = useState<Record<string, LectureSheetRecord>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [syncState, setSyncState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Add Student Popup Modal state
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [newRoll, setNewRoll] = useState<string>('');
  const [newName, setNewName] = useState<string>('');
  const [modalError, setModalError] = useState<string | null>(null);

  // Numeric draft values while typing so decimals/clearing feel smooth
  const [inputDrafts, setInputDrafts] = useState<Record<string, string>>({});

  // Photo Import Modal state
  const [showPhotoModal, setShowPhotoModal] = useState<boolean>(false);
  const [extractingPhoto, setExtractingPhoto] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [extractedCols, setExtractedCols] = useState<ExtractedColumnDraft[]>([]);
  const [extractedRows, setExtractedRows] = useState<ExtractedRowDraft[]>([]);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const pendingSheetRef = useRef<LectureSheetRecord | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    setLoading(true);
    fetchLectureSheets(user.uid)
      .then((records) => {
        if (!active) return;
        const map: Record<string, LectureSheetRecord> = {};
        for (const rec of records) {
          if (rec.classLevel) {
            map[rec.classLevel] = rec;
          }
        }
        setSheetsByClass(map);
      })
      .catch((err) => {
        console.error('Failed to load lecture sheets:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [user?.uid]);

  const currentSheet: LectureSheetRecord = useMemo(() => {
    const existing = sheetsByClass[selectedClass];
    if (existing) {
      if (existing.days.length === 0) {
        return {
          ...existing,
          days: [{ id: `day-${Date.now().toString(36)}`, date: getTodayIso() }],
        };
      }
      return existing;
    }
    return createInitialRecord(selectedClass);
  }, [sheetsByClass, selectedClass]);

  const persistSheetNow = async (record: LectureSheetRecord) => {
    if (!user) return;
    setSyncState('saving');
    try {
      await saveLectureSheet(user, record);
      setSyncState('saved');
    } catch (err) {
      console.error('Failed saving lecture sheet:', err);
      setSyncState('error');
    }
  };

  const commitSheetChange = (nextRecord: LectureSheetRecord, immediate = false) => {
    setSheetsByClass((prev) => ({
      ...prev,
      [nextRecord.classLevel]: nextRecord,
    }));
    pendingSheetRef.current = nextRecord;

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (immediate) {
      pendingSheetRef.current = null;
      void persistSheetNow(nextRecord);
      return;
    }

    setSyncState('saving');
    saveTimerRef.current = window.setTimeout(() => {
      const latest = pendingSheetRef.current;
      pendingSheetRef.current = null;
      if (latest) {
        void persistSheetNow(latest);
      }
    }, 650);
  };

  const handleAddStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRoll = newRoll.trim();
    const cleanName = newName.trim();
    if (!cleanRoll) {
      setModalError('শিক্ষার্থীর রোল নম্বর লিখুন।');
      return;
    }
    if (!cleanName) {
      setModalError('শিক্ষার্থীর নাম লিখুন।');
      return;
    }

    const newStudent: LectureSheetStudentRow = {
      id: `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      roll: cleanRoll,
      name: cleanName,
      entries: {},
    };

    const nextStudents = [...currentSheet.students, newStudent].sort((a, b) =>
      compareRolls(a.roll, b.roll)
    );

    const updated: LectureSheetRecord = {
      ...currentSheet,
      students: nextStudents,
    };

    commitSheetChange(updated, true);
    setNewRoll('');
    setNewName('');
    setModalError(null);
    setShowAddModal(false);
  };

  const handleDeleteStudent = (studentId: string) => {
    const updated: LectureSheetRecord = {
      ...currentSheet,
      students: currentSheet.students.filter((s) => s.id !== studentId),
    };
    commitSheetChange(updated, true);
  };

  const handleAddNewDay = () => {
    const newDay: LectureSheetDay = {
      id: `day-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      date: getTodayIso(),
    };
    const updated: LectureSheetRecord = {
      ...currentSheet,
      days: [...currentSheet.days, newDay],
    };
    commitSheetChange(updated, true);
  };

  const handleUpdateDayDate = (dayId: string, nextDate: string) => {
    const updated: LectureSheetRecord = {
      ...currentSheet,
      days: currentSheet.days.map((d) => (d.id === dayId ? { ...d, date: nextDate } : d)),
    };
    commitSheetChange(updated, false);
  };

  const handleDeleteDay = (dayId: string) => {
    if (currentSheet.days.length <= 1) return;
    const updated: LectureSheetRecord = {
      ...currentSheet,
      days: currentSheet.days.filter((d) => d.id !== dayId),
      students: currentSheet.students.map((st) => {
        const nextEntries = { ...st.entries };
        delete nextEntries[dayId];
        return { ...st, entries: nextEntries };
      }),
    };
    commitSheetChange(updated, true);
  };

  const updateCell = (
    studentId: string,
    dayId: string,
    patch: Partial<LectureSheetCellEntry>,
    immediate = false
  ) => {
    const updated: LectureSheetRecord = {
      ...currentSheet,
      students: currentSheet.students.map((st) => {
        if (st.id !== studentId) return st;
        const prevCell: LectureSheetCellEntry = st.entries[dayId] || {
          subject: '',
          price: 0,
          paid: 0,
        };
        return {
          ...st,
          entries: {
            ...st.entries,
            [dayId]: {
              ...prevCell,
              ...patch,
            },
          },
        };
      }),
    };
    commitSheetChange(updated, immediate);
  };

  const handlePhotoFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, 5);
    setPhotoError(null);
    setExtractingPhoto(true);

    try {
      const prepared = await Promise.all(files.map((f) => prepareLedgerImage(f)));
      const res = await fetch('/api/lecture-sheet/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classLevel: selectedClass,
          files: prepared,
        }),
      });
      const rawBody = await res.text();
      let data: any = {};
      try {
        data = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        const msg =
          data?.error ||
          (res.status === 504
            ? 'সার্ভারের সময় শেষ হয়েছে (Timeout)। একটু ছোট বা ১টি করে ছবি দিয়ে চেষ্টা করুন।'
            : `সার্ভার থেকে ত্রুটি পাওয়া গেছে (HTTP ${res.status})।`);
        throw new Error(msg);
      }

      const cols: ExtractedColumnDraft[] = (Array.isArray(data.columns) ? data.columns : []).map(
        (c: any, idx: number) => ({
          colKey: String(c?.colKey || `col-${idx + 1}`),
          date: String(c?.date || getTodayIso()),
          subject: String(c?.subject || 'অন্যান্য'),
        })
      );

      const rows: ExtractedRowDraft[] = (Array.isArray(data.rows) ? data.rows : []).map(
        (r: any, rIdx: number) => {
          const cellMap: Record<string, { price: number; paid: number }> = {};
          for (const c of Array.isArray(r?.cells) ? r.cells : []) {
            if (!c?.colKey) continue;
            cellMap[String(c.colKey)] = {
              price: Math.max(0, Number(c.price || 0) || 0),
              paid: Math.max(0, Number(c.paid || 0) || 0),
            };
          }
          return {
            id: `imp-${Date.now().toString(36)}-${rIdx}`,
            roll: String(r?.roll || rIdx + 1).trim(),
            name: String(r?.name || 'শিক্ষার্থী').trim(),
            cells: cellMap,
          };
        }
      );

      if (cols.length === 0 || rows.length === 0) {
        throw new Error('ছবিতে স্পষ্ট তালিকা পাওয়া যায়নি। আলোতে তোলা পরিষ্কার ছবি দিয়ে আবার চেষ্টা করুন।');
      }

      setExtractedCols(cols);
      setExtractedRows(rows);
    } catch (err: unknown) {
      setPhotoError(err instanceof Error ? err.message : 'ছবি থেকে তথ্য পড়তে সমস্যা হয়েছে।');
    } finally {
      setExtractingPhoto(false);
      if (photoInputRef.current) {
        photoInputRef.current.value = '';
      }
    }
  };

  const handleApplyExtractedToSheet = () => {
    if (extractedCols.length === 0 || extractedRows.length === 0) return;

    const nowBase = Date.now().toString(36);
    const colToDayId = new Map<string, string>();
    const newDays: LectureSheetDay[] = extractedCols.map((col, idx) => {
      const dayId = `day-${nowBase}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      colToDayId.set(col.colKey, dayId);
      return {
        id: dayId,
        date: col.date || getTodayIso(),
      };
    });

    // Replace empty initial placeholder day if no student has any entries yet
    const hasExistingEntries = currentSheet.students.some((st) =>
      Object.values(st.entries || {}).some(
        (cell) => Boolean(cell?.subject) || Number(cell?.price || 0) > 0 || Number(cell?.paid || 0) > 0
      )
    );
    const baseDays =
      !hasExistingEntries && currentSheet.days.length <= 1 ? [] : currentSheet.days;

    const mergedDays = [...baseDays, ...newDays];

    // Merge rows into currentSheet.students by normalized roll key so existing Roll 1 isn't duplicated
    const studentByRoll = new Map<string, LectureSheetStudentRow>();
    const clonedStudents: LectureSheetStudentRow[] = currentSheet.students.map((st) => {
      const copy: LectureSheetStudentRow = {
        ...st,
        entries: { ...(st.entries || {}) },
      };
      const key = normalizeRollKey(copy.roll);
      if (key) studentByRoll.set(key, copy);
      return copy;
    });

    for (const row of extractedRows) {
      const cleanRoll = row.roll.trim();
      const cleanName = row.name.trim() || 'শিক্ষার্থী';
      const rollKey = normalizeRollKey(cleanRoll);

      let target = rollKey ? studentByRoll.get(rollKey) : undefined;
      if (!target) {
        target = {
          id: `st-${nowBase}-${Math.random().toString(36).slice(2, 6)}`,
          roll: cleanRoll || String(clonedStudents.length + 1),
          name: cleanName,
          entries: {},
        };
        clonedStudents.push(target);
        if (rollKey) studentByRoll.set(rollKey, target);
      } else if (!target.name && cleanName) {
        target.name = cleanName;
      }

      for (const col of extractedCols) {
        const dayId = colToDayId.get(col.colKey);
        if (!dayId) continue;
        const cell = row.cells[col.colKey] || { price: 0, paid: 0 };
        const hasValue = cell.price > 0 || cell.paid > 0;
        target.entries[dayId] = {
          subject: hasValue ? col.subject || 'অন্যান্য' : '',
          price: Math.max(0, Number(cell.price || 0)),
          paid: Math.max(0, Number(cell.paid || 0)),
        };
      }
    }

    clonedStudents.sort((a, b) => compareRolls(a.roll, b.roll));

    const updated: LectureSheetRecord = {
      ...currentSheet,
      days: mergedDays,
      students: clonedStudents,
    };

    commitSheetChange(updated, true);
    setShowPhotoModal(false);
    setExtractedCols([]);
    setExtractedRows([]);
    setPhotoError(null);
  };

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = [...currentSheet.students].sort((a, b) => compareRolls(a.roll, b.roll));
    if (!q) return list;
    return list.filter(
      (st) =>
        st.roll.toLowerCase().includes(q) ||
        toBnDigits(st.roll).toLowerCase().includes(q) ||
        st.name.toLowerCase().includes(q)
    );
  }, [currentSheet.students, searchQuery]);

  // Precompute per-student totals, per-day totals, and grand totals across all students of the selected class
  const totalsSummary = useMemo(() => {
    const perStudent: Record<string, { totalPrice: number; totalPaid: number; totalDue: number }> = {};
    const perDay: Record<string, { count: number; totalPrice: number; totalPaid: number }> = {};

    for (const day of currentSheet.days) {
      perDay[day.id] = { count: 0, totalPrice: 0, totalPaid: 0 };
    }

    let grandTotalPrice = 0;
    let grandTotalPaid = 0;

    for (const st of currentSheet.students) {
      let sPrice = 0;
      let sPaid = 0;
      for (const day of currentSheet.days) {
        const cell = st.entries[day.id];
        if (!cell) continue;
        const p = Number(cell.price || 0);
        const pd = Number(cell.paid || 0);
        sPrice += p;
        sPaid += pd;
        if (perDay[day.id]) {
          if (cell.subject || p > 0 || pd > 0) {
            perDay[day.id].count += 1;
          }
          perDay[day.id].totalPrice += p;
          perDay[day.id].totalPaid += pd;
        }
      }
      const sDue = Math.max(0, sPrice - sPaid);
      perStudent[st.id] = { totalPrice: sPrice, totalPaid: sPaid, totalDue: sDue };
      grandTotalPrice += sPrice;
      grandTotalPaid += sPaid;
    }

    return {
      perStudent,
      perDay,
      grandTotalPrice,
      grandTotalPaid,
      grandTotalDue: Math.max(0, grandTotalPrice - grandTotalPaid),
    };
  }, [currentSheet]);

  const subjectOptions = useMemo(() => {
    const list = SUBJECT_PRESETS.map((s) => s.name);
    return [...list, 'পূর্বের হিসাব', 'সব বিষয় (প্যাকেজ)', 'অন্যান্য'];
  }, []);

  return (
    <div className="space-y-4">
      {/* Top Toolbar Above Table: Class Dropdown + (+) Add Student Button + Add Day Button */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900">
              লেকচার সিট বিতরণ ও হিসাব রেজিস্টার
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              শ্রেণি অনুযায়ী শিক্ষার্থীদের নাম ও রোল যোগ করুন এবং প্রতিটি বিতরণের তারিখে বিষয়, দাম ও জমা হিসাব রাখুন।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
            <span className="text-slate-600 whitespace-nowrap">
              শিক্ষার্থী: <strong className="text-slate-900">{toBnDigits(currentSheet.students.length)}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300 hidden sm:inline">·</span>
            <span className="text-emerald-700 whitespace-nowrap">
              মোট আদায়: <strong>{formatMoneyBn(totalsSummary.grandTotalPaid)} ৳</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300 hidden sm:inline">·</span>
            <span className={`whitespace-nowrap ${totalsSummary.grandTotalDue > 0 ? 'text-red-600' : 'text-slate-600'}`}>
              মোট বাকি: <strong>{formatMoneyBn(totalsSummary.grandTotalDue)} ৳</strong>
            </span>
            {syncState === 'saving' && (
              <span className="inline-flex items-center gap-1 text-slate-500 whitespace-nowrap">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>সেভ হচ্ছে...</span>
              </span>
            )}
            {syncState === 'saved' && (
              <span className="inline-flex items-center gap-1 text-emerald-700 whitespace-nowrap">
                <Check className="w-3.5 h-3.5" />
                <span>সংরক্ষিত</span>
              </span>
            )}
            {syncState === 'error' && (
              <span className="inline-flex items-center gap-1 text-red-600 whitespace-nowrap">
                <span>সেভ হয়নি (ইন্টারনেট চেক করুন)</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-end gap-2">
            {/* Class Dropdown */}
            <div className="min-w-[200px]">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                শ্রেণি নির্বাচন করুন
              </label>
              <select
                value={selectedClass}
                onChange={(e) => {
                  setSelectedClass(e.target.value);
                  setSearchQuery('');
                  setInputDrafts({});
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
              >
                {CLASS_LEVELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* (+) Button to Open Add Student Modal */}
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setNewRoll('');
                setNewName('');
                setShowAddModal(true);
              }}
              title="নতুন শিক্ষার্থী (রোল ও নাম) যোগ করুন"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>নতুন শিক্ষার্থী</span>
            </button>

            {/* Add New Distribution Day Column */}
            <button
              type="button"
              onClick={handleAddNewDay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4 text-emerald-700" />
              <span>+ নতুন দিনের হিসাব</span>
            </button>

            {/* Photo-to-Ledger AI Scan Button */}
            <button
              type="button"
              onClick={() => {
                setPhotoError(null);
                setShowPhotoModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2 text-xs font-semibold text-emerald-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-emerald-700" />
              <span>ছবি থেকে ইনপুট</span>
            </button>
          </div>

          {/* Live Search */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="রোল বা নাম দিয়ে খুঁজুন..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Expandable Bidirectional Scrollable Spreadsheet Table */}
      <div className="bg-white border border-slate-300 rounded-xl shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
            <p className="text-xs font-medium">লেকচার সিটের হিসাব লোড হচ্ছে...</p>
          </div>
        ) : (
          <div className="overflow-auto max-h-[66vh] relative">
            <table className="w-max min-w-full border-collapse text-xs text-slate-900">
              <thead className="sticky top-0 z-20 bg-slate-100">
                {/* Row 1: রোল | নাম | বিতরণের তারিখ (colSpan=3 per day) | মোট জমা | মোট বাকি */}
                <tr>
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-30 bg-slate-100 border-b border-r border-slate-300 px-1.5 sm:px-2.5 py-2 text-center font-bold w-[44px] min-w-[44px] max-w-[44px] sm:w-[56px] sm:min-w-[56px] sm:max-w-[56px]"
                  >
                    রোল
                  </th>
                  <th
                    rowSpan={2}
                    className="sm:sticky sm:left-[56px] sm:z-30 bg-slate-100 border-b border-r-2 border-slate-400 px-2 sm:px-3 py-2 text-left font-bold w-[118px] min-w-[118px] max-w-[128px] sm:w-[168px] sm:min-w-[168px] sm:max-w-[168px]"
                  >
                    নাম
                  </th>

                  {currentSheet.days.map((day, dIdx) => (
                    <th
                      key={day.id}
                      colSpan={3}
                      className="border-b border-r-2 border-slate-400 bg-emerald-50/90 px-2 py-1.5 text-center font-bold text-emerald-950"
                    >
                      <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
                        <span className="text-[11px] font-bold">
                          বিতরণের তারিখ ({toBnDigits(dIdx + 1)}):
                        </span>
                        <input
                          type="date"
                          value={day.date}
                          onChange={(e) => handleUpdateDayDate(day.id, e.target.value)}
                          className="rounded border border-emerald-300 bg-white px-1.5 py-0.5 text-[11px] font-mono text-slate-800 focus:border-emerald-600 focus:outline-none"
                        />
                        {currentSheet.days.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteDay(day.id)}
                            title="এই দিনের কলাম মুছুন"
                            className="p-0.5 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </th>
                  ))}

                  <th
                    rowSpan={2}
                    className="border-b border-r border-slate-300 bg-emerald-100/80 px-2.5 py-2 text-center font-bold text-emerald-950 min-w-[88px] sm:min-w-[100px]"
                  >
                    মোট জমা
                  </th>
                  <th
                    rowSpan={2}
                    className="border-b border-slate-300 bg-red-50/90 px-2.5 py-2 text-center font-bold text-red-900 min-w-[88px] sm:min-w-[100px]"
                  >
                    মোট বাকি
                  </th>
                </tr>

                {/* Row 2: (বিষয়, দাম, জমা) per day */}
                <tr>
                  {currentSheet.days.map((day) => (
                    <React.Fragment key={`${day.id}-sub`}>
                      <th className="border-b border-r border-slate-300 bg-slate-50 px-1.5 py-1.5 text-center font-semibold text-slate-700 min-w-[116px] sm:min-w-[140px]">
                        বিষয়
                      </th>
                      <th className="border-b border-r border-slate-300 bg-slate-50 px-1.5 py-1.5 text-center font-semibold text-slate-700 min-w-[70px] sm:min-w-[82px]">
                        দাম
                      </th>
                      <th className="border-b border-r-2 border-slate-400 bg-slate-50 px-1.5 py-1.5 text-center font-semibold text-slate-700 min-w-[70px] sm:min-w-[82px]">
                        জমা
                      </th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>

              <tbody>
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4 + currentSheet.days.length * 3}
                      className="px-6 py-14 text-center text-slate-500"
                    >
                      <div className="max-w-md mx-auto space-y-3">
                        <p className="text-xs leading-relaxed">
                          {currentSheet.students.length === 0
                            ? `${selectedClass}-এ এখনো কোনো শিক্ষার্থী যোগ করা হয়নি। (+) বাটনে ক্লিক করে রোল ও নাম দিয়ে শিক্ষার্থী যোগ করুন।`
                            : 'অনুসন্ধানের সাথে মিলে এমন কোনো শিক্ষার্থী পাওয়া যায়নি।'}
                        </p>
                        {currentSheet.students.length === 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setNewRoll('');
                              setNewName('');
                              setShowAddModal(true);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                          >
                            <UserPlus className="w-4 h-4" />
                            <span>+ প্রথম শিক্ষার্থী যোগ করুন</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((st, rowIdx) => {
                    const rowBg = rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70';
                    const sum = totalsSummary.perStudent[st.id] || {
                      totalPrice: 0,
                      totalPaid: 0,
                      totalDue: 0,
                    };

                    return (
                      <tr key={st.id} className={`${rowBg} hover:bg-emerald-50/30 group`}>
                        <td
                          className={`sticky left-0 z-10 ${rowBg} group-hover:bg-emerald-50 border-b border-r border-slate-200 px-1 sm:px-2 py-2 text-center font-semibold font-mono tabular-nums text-slate-800 w-[44px] min-w-[44px] max-w-[44px] sm:w-[56px] sm:min-w-[56px] sm:max-w-[56px]`}
                        >
                          {toBnDigits(st.roll)}
                        </td>

                        <td
                          className={`sm:sticky sm:left-[56px] sm:z-10 ${rowBg} group-hover:bg-emerald-50 border-b border-r-2 border-slate-300 px-2 py-2 text-left font-medium text-slate-900 w-[118px] min-w-[118px] max-w-[128px] sm:w-[168px] sm:min-w-[168px] sm:max-w-[168px]`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate" title={st.name}>
                              {st.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(st.id)}
                              title="তালিকা থেকে সরান"
                              className="sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-400 hover:text-red-600 transition-opacity shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>

                        {currentSheet.days.map((day) => {
                          const cell = st.entries[day.id] || {
                            subject: '',
                            price: 0,
                            paid: 0,
                          };
                          const priceKey = `${st.id}:${day.id}:price`;
                          const paidKey = `${st.id}:${day.id}:paid`;

                          const priceDisplay =
                            priceKey in inputDrafts
                              ? inputDrafts[priceKey]
                              : cell.price > 0
                                ? String(cell.price)
                                : '';
                          const paidDisplay =
                            paidKey in inputDrafts
                              ? inputDrafts[paidKey]
                              : cell.paid > 0
                                ? String(cell.paid)
                                : '';

                          return (
                            <React.Fragment key={`${st.id}-${day.id}`}>
                              <td className="border-b border-r border-slate-200 px-1.5 py-1.5">
                                <select
                                  aria-label={`${st.name} বিষয়`}
                                  value={cell.subject}
                                  onChange={(e) =>
                                    updateCell(st.id, day.id, { subject: e.target.value }, true)
                                  }
                                  className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-800 focus:border-emerald-600 focus:outline-none"
                                >
                                  <option value="">-- বিষয় --</option>
                                  {cell.subject && !subjectOptions.includes(cell.subject) && (
                                    <option value={cell.subject}>{cell.subject}</option>
                                  )}
                                  {subjectOptions.map((sub) => (
                                    <option key={sub} value={sub}>
                                      {sub}
                                    </option>
                                  ))}
                                </select>
                              </td>

                              <td className="border-b border-r border-slate-200 px-1.5 py-1.5">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label={`${st.name} দাম`}
                                  value={priceDisplay}
                                  placeholder="০"
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    setInputDrafts((prev) => ({ ...prev, [priceKey]: raw }));
                                    const num = parseNumericAmount(raw);
                                    updateCell(st.id, day.id, { price: num }, false);
                                  }}
                                  onBlur={() => {
                                    setInputDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[priceKey];
                                      return next;
                                    });
                                  }}
                                  className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-right text-xs font-mono tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                                />
                              </td>

                              <td className="border-b border-r-2 border-slate-300 px-1.5 py-1.5">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label={`${st.name} জমা`}
                                  value={paidDisplay}
                                  placeholder="০"
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    setInputDrafts((prev) => ({ ...prev, [paidKey]: raw }));
                                    const num = parseNumericAmount(raw);
                                    updateCell(st.id, day.id, { paid: num }, false);
                                  }}
                                  onBlur={() => {
                                    setInputDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[paidKey];
                                      return next;
                                    });
                                  }}
                                  className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-right text-xs font-mono tabular-nums text-emerald-800 focus:border-emerald-600 focus:outline-none"
                                />
                              </td>
                            </React.Fragment>
                          );
                        })}

                        <td className="border-b border-r border-slate-200 bg-emerald-50/40 px-3 py-2 text-right font-bold font-mono tabular-nums text-emerald-800">
                          {formatMoneyBn(sum.totalPaid)}
                        </td>

                        <td
                          className={`border-b border-slate-200 px-3 py-2 text-right font-bold font-mono tabular-nums ${
                            sum.totalDue > 0 ? 'bg-red-50/50 text-red-700' : 'text-slate-600'
                          }`}
                        >
                          {formatMoneyBn(sum.totalDue)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

              {/* Bottom Summary Row: সর্বমোট আদায় ও বাকি */}
              <tfoot className="sticky bottom-0 z-20 bg-slate-100 font-bold text-slate-900">
                <tr>
                  <td
                    className="sticky left-0 z-30 bg-slate-100 border-t-2 border-r border-slate-300 px-1 sm:px-2 py-2.5 text-center text-[11px]"
                  >
                    মোট
                  </td>
                  <td
                    className="sm:sticky sm:left-[56px] sm:z-30 bg-slate-100 border-t-2 border-r-2 border-slate-400 px-2 py-2.5 text-left text-[11px]"
                  >
                    আদায় ও বাকি
                  </td>

                  {currentSheet.days.map((day) => {
                    const dSum = totalsSummary.perDay[day.id] || {
                      count: 0,
                      totalPrice: 0,
                      totalPaid: 0,
                    };
                    return (
                      <React.Fragment key={`foot-${day.id}`}>
                        <td className="border-t-2 border-r border-slate-300 bg-slate-100 px-2 py-2.5 text-center text-[11px] font-semibold text-slate-600 tabular-nums">
                          {dSum.count > 0 ? `${toBnDigits(dSum.count)} জন` : '—'}
                        </td>
                        <td className="border-t-2 border-r border-slate-300 bg-slate-100 px-2 py-2.5 text-right font-mono tabular-nums text-slate-900">
                          {formatMoneyBn(dSum.totalPrice)}
                        </td>
                        <td className="border-t-2 border-r-2 border-slate-400 bg-slate-100 px-2 py-2.5 text-right font-mono tabular-nums text-emerald-800">
                          {formatMoneyBn(dSum.totalPaid)}
                        </td>
                      </React.Fragment>
                    );
                  })}

                  <td className="border-t-2 border-r border-slate-300 bg-emerald-100 px-3 py-2.5 text-right font-mono tabular-nums text-emerald-950">
                    {formatMoneyBn(totalsSummary.grandTotalPaid)} ৳
                  </td>
                  <td className="border-t-2 border-slate-300 bg-red-100 px-3 py-2.5 text-right font-mono tabular-nums text-red-900">
                    {formatMoneyBn(totalsSummary.grandTotalDue)} ৳
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Add Student Popup Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-student-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 id="add-student-modal-title" className="text-sm font-bold text-slate-900">
                  তালিকায় নতুন শিক্ষার্থী যোগ করুন
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">শ্রেণি: {selectedClass}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddStudentSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  রোল নম্বর
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newRoll}
                  onChange={(e) => {
                    setNewRoll(e.target.value);
                    setModalError(null);
                  }}
                  placeholder="যেমন: ১ বা 101"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  শিক্ষার্থীর নাম
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setModalError(null);
                  }}
                  placeholder="শিক্ষার্থীর পূর্ণ নাম লিখুন"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {modalError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {modalError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>তালিকায় যোগ করুন</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Photo-to-Ledger AI Import Modal */}
      {showPhotoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="photo-import-modal-title"
        >
          <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 sm:px-5 py-3.5 bg-slate-50">
              <div>
                <h2 id="photo-import-modal-title" className="text-sm font-bold text-slate-900">
                  খাতা বা তালিকার ছবি থেকে অটো-ইনপুট
                </h2>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  শ্রেণি: <strong>{selectedClass}</strong> — হাতে লেখা বা প্রিন্ট করা লেকচার সিটের ছবি দিলে রোল, নাম, তারিখ, বিষয়, দাম ও জমা স্বয়ংক্রিয়ভাবে যুক্ত হবে।
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!extractingPhoto) {
                    setShowPhotoModal(false);
                  }
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 p-4">
                <div className="text-xs text-slate-700 space-y-1">
                  <p className="font-semibold text-slate-900">
                    লেকচার সিট হিসাবের খাতার স্পষ্ট ছবি নির্বাচন করুন
                  </p>
                  <p className="text-[11px] text-slate-500">
                    একসাথে ১–৫টি ছবি বা PDF দেওয়া যাবে। স্ক্যানের পর নিচে যাচাই ও সংশোধন করে তারপর সেভ করতে পারবেন।
                  </p>
                </div>
                <label
                  htmlFor="lecture-sheet-photo-input"
                  className={`inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap ${
                    extractingPhoto ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  <input
                    id="lecture-sheet-photo-input"
                    ref={photoInputRef}
                    type="file"
                    accept="image/*,application/pdf"
                    multiple
                    disabled={extractingPhoto}
                    onChange={(e) => void handlePhotoFilesSelected(e.target.files)}
                    className="sr-only"
                  />
                  {extractingPhoto ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>ছবি পড়া হচ্ছে...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>{extractedRows.length > 0 ? 'অন্য ছবি নির্বাচন' : 'ছবি / PDF আপলোড করুন'}</span>
                    </>
                  )}
                </label>
              </div>

              {photoError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {photoError}
                </div>
              )}

              {extractingPhoto && (
                <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-slate-600">
                  <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
                  <p className="text-xs font-medium">
                    ছবি বিশ্লেষণ করে রোল, নাম, বিষয়, দাম ও জমা পড়া হচ্ছে... (প্রায় ১০–২০ সেকেন্ড সময় লাগতে পারে)
                  </p>
                </div>
              )}

              {!extractingPhoto && extractedRows.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-emerald-800">
                      শনাক্ত হয়েছে: {toBnDigits(extractedRows.length)} জন শিক্ষার্থী, {toBnDigits(extractedCols.length)}টি বিতরণের হিসাব কলাম
                    </span>
                    <span className="text-[11px] text-slate-500">
                      প্রয়োজনে নিচে যেকোনো তথ্য পরিবর্তন করে তারপর যুক্ত করুন
                    </span>
                  </div>

                  <div className="overflow-auto max-h-[45vh] border border-slate-300 rounded-lg">
                    <table className="w-max min-w-full border-collapse text-xs text-slate-900">
                      <thead className="sticky top-0 z-10 bg-slate-100">
                        <tr>
                          <th rowSpan={2} className="border-b border-r border-slate-300 px-2 py-1.5 text-center w-14">
                            রোল
                          </th>
                          <th rowSpan={2} className="border-b border-r border-slate-300 px-2 py-1.5 text-left min-w-[150px]">
                            নাম
                          </th>
                          {extractedCols.map((col, cIdx) => (
                            <th
                              key={col.colKey}
                              colSpan={2}
                              className="border-b border-r border-slate-300 bg-emerald-50 px-2 py-1.5 text-center"
                            >
                              <div className="flex flex-col gap-1 min-w-[140px]">
                                <input
                                  type="date"
                                  value={col.date}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setExtractedCols((prev) =>
                                      prev.map((c, i) => (i === cIdx ? { ...c, date: val } : c))
                                    );
                                  }}
                                  className="rounded border border-emerald-300 bg-white px-1.5 py-0.5 text-[11px] font-mono"
                                />
                                <select
                                  value={col.subject}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setExtractedCols((prev) =>
                                      prev.map((c, i) => (i === cIdx ? { ...c, subject: val } : c))
                                    );
                                  }}
                                  className="rounded border border-emerald-300 bg-white px-1.5 py-0.5 text-[11px]"
                                >
                                  {!subjectOptions.includes(col.subject) && (
                                    <option value={col.subject}>{col.subject}</option>
                                  )}
                                  {subjectOptions.map((sub) => (
                                    <option key={sub} value={sub}>
                                      {sub}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </th>
                          ))}
                        </tr>
                        <tr>
                          {extractedCols.map((col) => (
                            <React.Fragment key={`${col.colKey}-sub`}>
                              <th className="border-b border-r border-slate-300 bg-slate-50 px-1.5 py-1 text-center text-[11px] w-16">
                                দাম
                              </th>
                              <th className="border-b border-r border-slate-300 bg-slate-50 px-1.5 py-1 text-center text-[11px] w-16">
                                জমা
                              </th>
                            </React.Fragment>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {extractedRows.map((row, rIdx) => (
                          <tr key={row.id} className={rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                            <td className="border-b border-r border-slate-200 px-1.5 py-1">
                              <input
                                type="text"
                                value={row.roll}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setExtractedRows((prev) =>
                                    prev.map((r) => (r.id === row.id ? { ...r, roll: val } : r))
                                  );
                                }}
                                className="w-12 rounded border border-slate-200 px-1 py-0.5 text-center font-mono text-xs"
                              />
                            </td>
                            <td className="border-b border-r border-slate-200 px-1.5 py-1">
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={row.name}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setExtractedRows((prev) =>
                                      prev.map((r) => (r.id === row.id ? { ...r, name: val } : r))
                                    );
                                  }}
                                  className="w-full min-w-[130px] rounded border border-slate-200 px-1.5 py-0.5 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExtractedRows((prev) => prev.filter((r) => r.id !== row.id))
                                  }
                                  title="সারি বাদ দিন"
                                  className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                            {extractedCols.map((col) => {
                              const cell = row.cells[col.colKey] || { price: 0, paid: 0 };
                              return (
                                <React.Fragment key={`${row.id}-${col.colKey}`}>
                                  <td className="border-b border-r border-slate-200 px-1 py-1">
                                    <input
                                      type="number"
                                      min={0}
                                      value={cell.price || ''}
                                      placeholder="0"
                                      onChange={(e) => {
                                        const num = Math.max(0, Number(e.target.value || 0) || 0);
                                        setExtractedRows((prev) =>
                                          prev.map((r) =>
                                            r.id === row.id
                                              ? {
                                                  ...r,
                                                  cells: {
                                                    ...r.cells,
                                                    [col.colKey]: { ...cell, price: num },
                                                  },
                                                }
                                              : r
                                          )
                                        );
                                      }}
                                      className="w-16 rounded border border-slate-200 px-1 py-0.5 text-right font-mono text-xs"
                                    />
                                  </td>
                                  <td className="border-b border-r border-slate-200 px-1 py-1">
                                    <input
                                      type="number"
                                      min={0}
                                      value={cell.paid || ''}
                                      placeholder="0"
                                      onChange={(e) => {
                                        const num = Math.max(0, Number(e.target.value || 0) || 0);
                                        setExtractedRows((prev) =>
                                          prev.map((r) =>
                                            r.id === row.id
                                              ? {
                                                  ...r,
                                                  cells: {
                                                    ...r.cells,
                                                    [col.colKey]: { ...cell, paid: num },
                                                  },
                                                }
                                              : r
                                          )
                                        );
                                      }}
                                      className="w-16 rounded border border-slate-200 px-1 py-0.5 text-right font-mono text-xs text-emerald-800"
                                    />
                                  </td>
                                </React.Fragment>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 sm:px-5 py-3">
              <button
                type="button"
                disabled={extractingPhoto}
                onClick={() => setShowPhotoModal(false)}
                className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={extractingPhoto || extractedRows.length === 0}
                onClick={handleApplyExtractedToSheet}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{selectedClass}-এ যুক্ত করুন</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
