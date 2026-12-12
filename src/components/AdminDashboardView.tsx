import React, { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  FileUp,
  Loader2,
  ShieldCheck,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  ADMIN_EMAIL,
  fetchAccessSettings,
  subscribeAllUsers,
  updateAccessSettings,
  updateUserPermissions,
  type UserProfileRecord,
} from '../firebase';
import { toBnDigits } from '../utils/bengali';

const ONLINE_WINDOW_MS = 3 * 60 * 1000; // 3 minutes (heartbeat runs every 90s)

function isUserCurrentlyOnline(user: UserProfileRecord, nowMs: number): boolean {
  if (!user.isOnline) return false;
  if (!user.lastSeenMs) return false;
  return nowMs - user.lastSeenMs <= ONLINE_WINDOW_MS;
}

function formatLastSeen(lastSeenMs: number): string {
  if (!lastSeenMs) return 'তথ্য নেই';
  try {
    return new Date(lastSeenMs).toLocaleString('bn-BD', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: 'short',
    });
  } catch {
    return 'সাম্প্রতিক';
  }
}

export const AdminDashboardView: React.FC = () => {
  const { user, isAdmin } = useAuth();
  const [users, setUsers] = useState<UserProfileRecord[]>([]);
  const [autoApprove, setAutoApprove] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [savingPolicy, setSavingPolicy] = useState<boolean>(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    setLoading(true);
    setErrorText(null);

    const unsubscribe = subscribeAllUsers((nextUsers) => {
      setUsers(nextUsers);
      setLoading(false);
    });

    fetchAccessSettings()
      .then((settings) => {
        setAutoApprove(settings.autoApproveNewUsers);
      })
      .catch((err) => {
        console.error('Failed to load access settings:', err);
      });

    return () => unsubscribe();
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-800">
        এই পেজটি শুধুমাত্র অ্যাডমিনের জন্য সংরক্ষিত।
      </div>
    );
  }

  const onlineUsersCount = users.filter((u) => isUserCurrentlyOnline(u, nowMs)).length;
  const permittedUsersCount = users.filter(
    (u) => !u.isBlocked && (u.canGenerate || u.canUploadFile)
  ).length;

  const handleToggleAutoApprove = async () => {
    if (!user?.email) return;
    setSavingPolicy(true);
    setErrorText(null);
    const nextVal = !autoApprove;
    try {
      await updateAccessSettings(user.email, nextVal);
      setAutoApprove(nextVal);
    } catch (err: unknown) {
      setErrorText(err instanceof Error ? err.message : 'সেটিংস আপডেট করা যায়নি।');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleTogglePermission = async (
    target: UserProfileRecord,
    field: 'canGenerate' | 'canUploadFile' | 'isBlocked'
  ) => {
    if (target.email === ADMIN_EMAIL && field === 'isBlocked') return;
    setBusyUid(target.uid);
    setErrorText(null);
    try {
      await updateUserPermissions(target.uid, {
        [field]: !target[field],
      });
    } catch (err: unknown) {
      setErrorText(err instanceof Error ? err.message : 'ইউজারের অনুমতি পরিবর্তন করা যায়নি।');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">ইউজার ও অ্যাক্সেস নিয়ন্ত্রণ প্যানেল</h1>
          <p className="text-xs text-slate-500 mt-1">
            মোট কতজন ইউজার লগইন অবস্থায় (অনলাইন) আছে তা দেখুন এবং কারা প্রশ্ন তৈরি ও ফাইল আপলোড করতে পারবে তা নিয়ন্ত্রণ করুন
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>এখন লগইন (অনলাইন)</span>
            <Wifi className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700 font-mono-num">
            {toBnDigits(onlineUsersCount)} জন
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            সক্রিয় সেশন (গত ৩ মিনিটের মধ্যে)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>মোট নিবন্ধিত ইউজার</span>
            <Users className="w-4 h-4 text-slate-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono-num">
            {toBnDigits(users.length)} জন
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            ইমেইল যাচাইকৃত মোট ব্যবহারকারী
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>অনুমোদিত ইউজার</span>
            <ShieldCheck className="w-4 h-4 text-sky-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono-num">
            {toBnDigits(permittedUsersCount)} জন
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            প্রশ্ন তৈরি বা ফাইল আপলোড সক্রিয়
          </p>
        </div>
      </div>

      {/* Global Auto-Approve Policy */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-slate-900">
            নতুন ইউজারের স্বয়ংক্রিয় অনুমতি নীতি
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {autoApprove
              ? 'চালু আছে: নতুন কেউ ভেরিফায়েড অ্যাকাউন্ট খুললে সাথে সাথেই প্রশ্ন তৈরি ও ফাইল আপলোড করতে পারবে। আপনি চাইলে নিচ থেকে যেকোনো সময় বন্ধ করতে পারবেন।'
              : 'বন্ধ আছে (অনুমোদন প্রয়োজন): নতুন ইউজার লগইন করলেও আপনি নিচ থেকে অনুমতি না দেওয়া পর্যন্ত সে প্রশ্ন তৈরি বা ফাইল আপলোড করতে পারবে না।'}
          </p>
        </div>
        <button
          type="button"
          disabled={savingPolicy}
          onClick={() => void handleToggleAutoApprove()}
          className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            autoApprove
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
              : 'bg-slate-900 hover:bg-slate-800 text-white'
          }`}
        >
          {savingPolicy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
          <span>{autoApprove ? 'স্বয়ংক্রিয় অনুমতি: চালু' : 'স্বয়ংক্রিয় অনুমতি: বন্ধ'}</span>
        </button>
      </div>

      {errorText && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
        >
          {errorText}
        </div>
      )}

      {/* User Management List */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="border-b border-slate-100 px-4 sm:px-5 py-3.5 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">সকল ব্যবহারকারীর তালিকা ও নিয়ন্ত্রণ</h2>
          <span className="text-xs text-slate-500">তাৎক্ষণিক লাইভ আপডেট</span>
        </div>

        {loading ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            <span>ইউজার তালিকা লোড হচ্ছে...</span>
          </div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            এখনো কোনো নিবন্ধিত ইউজার পাওয়া যায়নি।
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {users.map((u) => {
              const online = isUserCurrentlyOnline(u, nowMs);
              const isSelfAdmin = u.email === ADMIN_EMAIL;
              const isBusy = busyUid === u.uid;

              return (
                <div
                  key={u.uid}
                  className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    {u.photoURL ? (
                      <img
                        src={u.photoURL}
                        alt={u.displayName}
                        className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                        {(u.displayName || u.email || 'U').slice(0, 1).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {u.displayName}
                        </span>
                        {isSelfAdmin && (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            · অ্যাডমিন
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            online ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {online ? (
                            <>
                              <Wifi className="w-3 h-3" aria-hidden="true" />
                              <span>অনলাইন</span>
                            </>
                          ) : (
                            <>
                              <WifiOff className="w-3 h-3" aria-hidden="true" />
                              <span>অফলাইন</span>
                            </>
                          )}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 truncate font-mono">{u.email}</p>
                      <p className="text-[11px] text-slate-400">
                        সর্বশেষ সক্রিয়: {formatLastSeen(u.lastSeenMs)}
                      </p>
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy || isSelfAdmin}
                      onClick={() => void handleTogglePermission(u, 'canGenerate')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-70 ${
                        u.canGenerate
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                      title="নতুন প্রশ্ন তৈরি করার অনুমতি"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>প্রশ্ন তৈরি: {u.canGenerate ? 'চালু' : 'বন্ধ'}</span>
                      {u.canGenerate && <Check className="w-3 h-3 text-emerald-700" />}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || isSelfAdmin}
                      onClick={() => void handleTogglePermission(u, 'canUploadFile')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-70 ${
                        u.canUploadFile
                          ? 'border-sky-600 bg-sky-50 text-sky-900 hover:bg-sky-100'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                      title="PDF/ছবি আপলোড করে সমাধান করার অনুমতি"
                    >
                      <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ফাইল আপলোড: {u.canUploadFile ? 'চালু' : 'বন্ধ'}</span>
                      {u.canUploadFile && <Check className="w-3 h-3 text-sky-700" />}
                    </button>

                    {!isSelfAdmin && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTogglePermission(u, 'isBlocked')}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          u.isBlocked
                            ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
                            : 'border-slate-300 bg-white text-slate-700 hover:border-red-300 hover:text-red-700'
                        }`}
                      >
                        <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{u.isBlocked ? 'ব্লকড (আনব্লক করুন)' : 'ব্লক করুন'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
