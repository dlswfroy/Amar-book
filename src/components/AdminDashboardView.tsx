import React, { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  FileUp,
  Loader2,
  MailPlus,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  ADMIN_EMAIL,
  approveUserByEmail,
  fetchAccessSettings,
  revokeApprovedEmail,
  subscribeAllUsers,
  subscribeApprovedEmails,
  updateAccessSettings,
  updateUserPermissions,
  type ApprovedEmailRecord,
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
  const [approvedEmails, setApprovedEmails] = useState<ApprovedEmailRecord[]>([]);
  const [autoApprove, setAutoApprove] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [savingPolicy, setSavingPolicy] = useState<boolean>(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState<boolean>(false);
  const [revokingAll, setRevokingAll] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [noticeText, setNoticeText] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Direct email approval form state
  const [emailInput, setEmailInput] = useState<string>('');
  const [allowGenerateInput, setAllowGenerateInput] = useState<boolean>(true);
  const [allowUploadInput, setAllowUploadInput] = useState<boolean>(true);
  const [submittingEmail, setSubmittingEmail] = useState<boolean>(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    setLoading(true);
    setErrorText(null);

    const unsubscribeUsers = subscribeAllUsers((nextUsers) => {
      setUsers(nextUsers);
      setLoading(false);
    });

    const unsubscribeEmails = subscribeApprovedEmails((nextEmails) => {
      setApprovedEmails(nextEmails);
    });

    fetchAccessSettings()
      .then((settings) => {
        setAutoApprove(settings.autoApproveNewUsers);
      })
      .catch((err) => {
        console.error('Failed to load access settings:', err);
      });

    return () => {
      unsubscribeUsers();
      unsubscribeEmails();
    };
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
  const nonAdminPermittedUsers = users.filter(
    (u) => u.email.toLowerCase() !== ADMIN_EMAIL && !u.isBlocked && (u.canGenerate || u.canUploadFile)
  );
  const pendingApprovalUsers = users.filter(
    (u) => u.email.toLowerCase() !== ADMIN_EMAIL && !u.isBlocked && !u.canGenerate && !u.canUploadFile
  );

  const handleToggleAutoApprove = async () => {
    if (!user?.email) return;
    setSavingPolicy(true);
    setErrorText(null);
    setNoticeText(null);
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

  const handleApproveEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    const targetEmail = emailInput.trim().toLowerCase();
    if (!targetEmail) return;

    setSubmittingEmail(true);
    setErrorText(null);
    setNoticeText(null);
    try {
      await approveUserByEmail(user.email, targetEmail, {
        canGenerate: allowGenerateInput,
        canUploadFile: allowUploadInput,
      });

      // Also update existing registered user immediately if already present
      const matchingUser = users.find((u) => u.email.trim().toLowerCase() === targetEmail);
      if (matchingUser && matchingUser.email !== ADMIN_EMAIL) {
        await updateUserPermissions(matchingUser.uid, {
          canGenerate: allowGenerateInput,
          canUploadFile: allowUploadInput,
          isBlocked: false,
        });
      }

      setEmailInput('');
      setNoticeText(`${targetEmail} ইমেইলটিকে অনুমোদন দেওয়া হয়েছে।`);
    } catch (err: unknown) {
      setErrorText(err instanceof Error ? err.message : 'ইমেইল অনুমোদন করা যায়নি।');
    } finally {
      setSubmittingEmail(false);
    }
  };

  const handleRevokeApprovedEmail = async (email: string) => {
    setErrorText(null);
    setNoticeText(null);
    try {
      await revokeApprovedEmail(email);
      const matchingUser = users.find((u) => u.email.trim().toLowerCase() === email.toLowerCase());
      if (matchingUser && matchingUser.email !== ADMIN_EMAIL) {
        await updateUserPermissions(matchingUser.uid, {
          canGenerate: false,
          canUploadFile: false,
        });
      }
      setNoticeText(`${email} ইমেইলের অনুমোদন বাতিল করা হয়েছে।`);
    } catch (err: unknown) {
      setErrorText(err instanceof Error ? err.message : 'ইমেইল অনুমোদন বাতিল করা যায়নি।');
    }
  };

  const handleQuickApproveUser = async (target: UserProfileRecord) => {
    if (target.email.toLowerCase() === ADMIN_EMAIL) return;
    setBusyUid(target.uid);
    setErrorText(null);
    setNoticeText(null);
    try {
      await updateUserPermissions(target.uid, {
        canGenerate: true,
        canUploadFile: true,
        isBlocked: false,
      });
      if (user?.email && target.email) {
        await approveUserByEmail(user.email, target.email, {
          canGenerate: true,
          canUploadFile: true,
        });
      }
      setNoticeText(`${target.email} কে প্রশ্ন তৈরি ও ফাইল আপলোডের অনুমোদন দেওয়া হয়েছে।`);
    } catch (err: unknown) {
      setErrorText(err instanceof Error ? err.message : 'ইউজারের অনুমোদন দেওয়া যায়নি।');
    } finally {
      setBusyUid(null);
    }
  };

  const handleRevokeUserAccess = async (target: UserProfileRecord) => {
    if (target.email.toLowerCase() === ADMIN_EMAIL) return;
    setBusyUid(target.uid);
    setErrorText(null);
    setNoticeText(null);
    try {
      await updateUserPermissions(target.uid, {
        canGenerate: false,
        canUploadFile: false,
      });
      const isListed = approvedEmails.some(
        (item) => item.email.toLowerCase() === target.email.trim().toLowerCase()
      );
      if (isListed && target.email) {
        await revokeApprovedEmail(target.email);
      }
      setNoticeText(`${target.email} এর সাইট প্রবেশ ও ব্যবহারের অনুমোদন বন্ধ করা হয়েছে।`);
    } catch (err: unknown) {
      setErrorText(err instanceof Error ? err.message : 'ইউজারের অ্যাক্সেস বন্ধ করা যায়নি।');
    } finally {
      setBusyUid(null);
    }
  };

  const handleRevokeAllNonAdminUsers = async () => {
    if (nonAdminPermittedUsers.length === 0) {
      setConfirmRevokeAll(false);
      return;
    }
    setRevokingAll(true);
    setErrorText(null);
    setNoticeText(null);
    try {
      for (const target of nonAdminPermittedUsers) {
        await updateUserPermissions(target.uid, {
          canGenerate: false,
          canUploadFile: false,
        });
        const isListed = approvedEmails.some(
          (item) => item.email.toLowerCase() === target.email.trim().toLowerCase()
        );
        if (isListed && target.email) {
          await revokeApprovedEmail(target.email);
        }
      }
      setConfirmRevokeAll(false);
      setNoticeText('সকল সাধারণ ইউজারের অনুমোদন বন্ধ করা হয়েছে। এখন শুধু আপনার অনুমোদিত ইমেইলগুলোই প্রবেশ করতে পারবে।');
    } catch (err: unknown) {
      setErrorText(err instanceof Error ? err.message : 'সবার অ্যাক্সেস বন্ধ করতে সমস্যা হয়েছে।');
    } finally {
      setRevokingAll(false);
    }
  };

  const handleTogglePermission = async (
    target: UserProfileRecord,
    field: 'canGenerate' | 'canUploadFile' | 'isBlocked'
  ) => {
    if (target.email.toLowerCase() === ADMIN_EMAIL) return;
    setBusyUid(target.uid);
    setErrorText(null);
    setNoticeText(null);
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
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">ইউজার ও ইমেইল অনুমোদন প্যানেল</h1>
        <p className="text-xs text-slate-500 mt-1">
          কতজন অনলাইন আছে দেখুন, যেকোনো ইমেইলকে সরাসরি অনুমোদন দিন এবং কারা প্রশ্ন তৈরি ও ফাইল আপলোড করতে পারবে তা নিয়ন্ত্রণ করুন
        </p>
      </div>

      {/* Compact 3-column KPI Row (even on mobile so controls below stay immediately reachable) */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] sm:text-xs font-medium text-slate-500">
            <span>এখন অনলাইন</span>
            <Wifi className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-lg sm:text-2xl font-bold text-emerald-700 font-mono-num">
            {toBnDigits(onlineUsersCount)} জন
          </p>
          <p className="mt-0.5 text-[10px] sm:text-[11px] text-slate-500">সক্রিয় সেশন</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] sm:text-xs font-medium text-slate-500">
            <span>মোট ইউজার</span>
            <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-lg sm:text-2xl font-bold text-slate-900 font-mono-num">
            {toBnDigits(users.length)} জন
          </p>
          <p className="mt-0.5 text-[10px] sm:text-[11px] text-slate-500">নিবন্ধিত</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] sm:text-xs font-medium text-slate-500">
            <span>অনুমোদিত</span>
            <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-lg sm:text-2xl font-bold text-slate-900 font-mono-num">
            {toBnDigits(permittedUsersCount)} জন
          </p>
          <p className="mt-0.5 text-[10px] sm:text-[11px] text-slate-500">অ্যাক্সেস সক্রিয়</p>
        </div>
      </div>

      {/* Direct Email Approval Box */}
      <div className="rounded-xl border border-emerald-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex items-start gap-2.5">
          <MailPlus className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              ইমেইল লিখে সরাসরি অনুমোদন দিন
            </h2>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              যেকোনো ব্যবহারকারীর ইমেইল লিখুন — সে আগে লগইন করে থাকুক বা পরে নতুন অ্যাকাউন্ট খুলুক, অনুমোদিত ইমেইল হিসেবে যুক্ত হয়ে যাবে।
            </p>
          </div>
        </div>

        <form onSubmit={handleApproveEmailSubmit} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="ইমেইল ঠিকানা লিখুন (যেমন: user@gmail.com)"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            <button
              type="submit"
              disabled={submittingEmail}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {submittingEmail ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span>ইমেইল অনুমোদন দিন</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allowGenerateInput}
                onChange={(e) => setAllowGenerateInput(e.target.checked)}
                className="h-4 w-4 accent-emerald-600 rounded cursor-pointer"
              />
              <span>নতুন প্রশ্ন তৈরি করতে পারবে</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allowUploadInput}
                onChange={(e) => setAllowUploadInput(e.target.checked)}
                className="h-4 w-4 accent-emerald-600 rounded cursor-pointer"
              />
              <span>ফাইল (PDF/ছবি) আপলোড করতে পারবে</span>
            </label>
          </div>
        </form>

        {approvedEmails.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              অনুমোদিত ইমেইল তালিকা ({toBnDigits(approvedEmails.length)}টি)
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {approvedEmails.map((item) => (
                <div
                  key={item.email}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-medium text-slate-900 truncate">{item.email}</p>
                    <p className="text-[11px] text-slate-500">
                      {item.canGenerate ? 'প্রশ্ন তৈরি: চালু' : 'প্রশ্ন তৈরি: বন্ধ'} ·{' '}
                      {item.canUploadFile ? 'ফাইল আপলোড: চালু' : 'ফাইল আপলোড: বন্ধ'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevokeApprovedEmail(item.email)}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors shrink-0 cursor-pointer"
                    title="অনুমোদন বাতিল করুন"
                    aria-label="অনুমোদন বাতিল করুন"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Global Auto-Approve Policy */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-slate-900">
            নতুন ইউজারের স্বয়ংক্রিয় অনুমতি নীতি
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {autoApprove
              ? 'চালু আছে: যেকোনো ভেরিফায়েড নতুন ইউজার সাথে সাথেই প্রশ্ন তৈরি ও ফাইল আপলোড করতে পারবে।'
              : 'বন্ধ আছে: উপরে অনুমোদন দেওয়া ইমেইল ছাড়া নতুন ইউজাররা আপনার অনুমতির আগে প্রশ্ন তৈরি বা ফাইল আপলোড করতে পারবে না।'}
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

      {noticeText && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900"
        >
          {noticeText}
        </div>
      )}

      {/* Pending Approval Highlight */}
      {pendingApprovalUsers.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-2.5">
          <p className="text-xs font-bold text-amber-950">
            অনুমোদনের অপেক্ষায় থাকা ইউজার ({toBnDigits(pendingApprovalUsers.length)} জন)
          </p>
          <div className="space-y-2">
            {pendingApprovalUsers.map((u) => (
              <div
                key={u.uid}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{u.displayName}</p>
                  <p className="text-[11px] font-mono text-slate-600 truncate">{u.email}</p>
                </div>
                <button
                  type="button"
                  disabled={busyUid === u.uid}
                  onClick={() => void handleQuickApproveUser(u)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>অনুমোদন দিন</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Registered User Management List */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="border-b border-slate-100 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">নিবন্ধিত সকল ইউজারের তালিকা ও নিয়ন্ত্রণ</h2>
            <p className="text-[11px] text-slate-500">তাৎক্ষণিক লাইভ আপডেট</p>
          </div>

          {nonAdminPermittedUsers.length > 0 && (
            confirmRevokeAll ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-red-700">
                  সকল সাধারণ ইউজারের অ্যাক্সেস বন্ধ করবেন?
                </span>
                <button
                  type="button"
                  disabled={revokingAll}
                  onClick={() => void handleRevokeAllNonAdminUsers()}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 hover:bg-red-700 px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
                >
                  {revokingAll && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
                  <span>হ্যাঁ, বন্ধ করুন</span>
                </button>
                <button
                  type="button"
                  disabled={revokingAll}
                  onClick={() => setConfirmRevokeAll(false)}
                  className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmRevokeAll(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors cursor-pointer"
              >
                <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>সব সাধারণ ইউজার বন্ধ করুন</span>
              </button>
            )
          )}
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
              const isSelfAdmin = u.email.toLowerCase() === ADMIN_EMAIL;
              const isBusy = busyUid === u.uid || revokingAll;
              const isApprovedUser = !isSelfAdmin && !u.isBlocked && (u.canGenerate || u.canUploadFile);
              const isPending = !isSelfAdmin && !u.isBlocked && !u.canGenerate && !u.canUploadFile;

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
                        {isSelfAdmin ? (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            · অ্যাডমিন
                          </span>
                        ) : u.isBlocked ? (
                          <span className="text-[11px] font-semibold text-red-700">
                            · ব্লকড
                          </span>
                        ) : isApprovedUser ? (
                          <span className="text-[11px] font-semibold text-sky-700">
                            · অনুমোদিত
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-amber-700">
                            · অনুমোদনের অপেক্ষায়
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
                    {isPending && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickApproveUser(u)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>অনুমোদন দিন</span>
                      </button>
                    )}

                    {isApprovedUser && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRevokeUserAccess(u)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors cursor-pointer"
                      >
                        <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>অ্যাক্সেস বন্ধ করুন</span>
                      </button>
                    )}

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
