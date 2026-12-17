import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  initializeFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  GeneratedQuestionPaper,
  GradedScriptRecord,
  GradingQuestionSet,
  LectureSheetRecord,
  PublishedQuiz,
  QuestionBankItem,
  QuizSubmission,
} from './types/question';

export const ADMIN_EMAIL = 'fuvoroy9@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  { experimentalAutoDetectLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: 'admin' | 'user';
  canGenerate: boolean;
  canUploadFile: boolean;
  isBlocked: boolean;
  isOnline: boolean;
  lastSeenMs: number;
}

export interface AppAccessSettings {
  autoApproveNewUsers: boolean;
}

export interface ApprovedEmailRecord {
  email: string;
  canGenerate: boolean;
  canUploadFile: boolean;
  approvedBy: string;
  updatedMs: number;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = String(val ?? fallback);
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function sanitizeDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `paper-${Date.now()}`;
}

function mapAuthError(error: unknown, fallback: string): Error {
  const code = (error as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user') {
    return new Error('লগইন পপআপ বন্ধ করা হয়েছে।');
  }
  if (code === 'auth/cancelled-popup-request') {
    return new Error('লগইন পপআপ ইতিমধ্যেই চালু আছে। অনুগ্রহ করে পপআপ উইন্ডোটি দেখুন।');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('ব্রাউজারে পপআপ ব্লক করা আছে। অনুগ্রহ করে পপআপ অনুমতি দিয়ে আবার চেষ্টা করুন।');
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return new Error(
      `এই ডোমেইনটি (${host}) Firebase Console-এ Authorized Domains তালিকায় যুক্ত নেই। Firebase Console -> Authentication -> Settings -> Authorized domains-এ "${host}" যোগ করুন।`
    );
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      'Firebase Console-এ Email/Password লগইন চালু করা নেই। Firebase Console -> Authentication -> Sign-in method -> Email/Password চালু (Enable) করুন।'
    );
  }
  if (code === 'auth/email-already-in-use') {
    return new Error('এই ইমেইল দিয়ে ইতিমধ্যেই অ্যাকাউন্ট খোলা আছে। অনুগ্রহ করে লগইন করুন।');
  }
  if (code === 'auth/invalid-email') {
    return new Error('ইমেইল ঠিকানাটি সঠিক নয়।');
  }
  if (code === 'auth/weak-password') {
    return new Error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return new Error('ইমেইল বা পাসওয়ার্ড সঠিক নয়।');
  }
  if (code === 'auth/user-disabled') {
    return new Error('এই অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে।');
  }
  if (code === 'auth/network-request-failed') {
    return new Error('ইন্টারনেট সংযোগ বিচ্ছিন্ন বা ধীরগতির। নেটওয়ার্ক চেক করে আবার চেষ্টা করুন।');
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return new Error('এই ইমেইল দিয়ে অন্য একটি লগইন পদ্ধতি (Google অথবা পাসওয়ার্ড) যুক্ত আছে।');
  }
  if (code === 'auth/too-many-requests') {
    return new Error('অনেকবার চেষ্টা করা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।');
  }
  return new Error(fallback);
}

export async function signInWithGoogle(): Promise<User> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (result.user.emailVerified) {
      await ensureUserProfile(result.user);
    }
    return result.user;
  } catch (error: unknown) {
    throw mapAuthError(error, 'Google লগইন করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }
}

export async function signUpWithEmail(name: string, email: string, password: string): Promise<User> {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const trimmedName = name.trim();
    if (trimmedName) {
      await updateProfile(cred.user, { displayName: trimmedName });
    }
    await sendEmailVerification(cred.user);
    return cred.user;
  } catch (error: unknown) {
    throw mapAuthError(error, 'নতুন অ্যাকাউন্ট তৈরি করতে সমস্যা হয়েছে।');
  }
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    if (cred.user.emailVerified) {
      await ensureUserProfile(cred.user);
    }
    return cred.user;
  } catch (error: unknown) {
    throw mapAuthError(error, 'ইমেইল দিয়ে লগইন করতে সমস্যা হয়েছে।');
  }
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('প্রথমে লগইন করুন।');
  }
  try {
    await sendEmailVerification(auth.currentUser);
  } catch (error: unknown) {
    throw mapAuthError(error, 'যাচাই ইমেইল পাঠানো যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।');
  }
}

export async function sendPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (error: unknown) {
    throw mapAuthError(error, 'পাসওয়ার্ড রিসেট ইমেইল পাঠানো যায়নি।');
  }
}

export async function signOutUser(): Promise<void> {
  if (auth.currentUser && auth.currentUser.emailVerified) {
    await setUserOnlineStatus(auth.currentUser.uid, false).catch(() => {});
  }
  await signOut(auth);
}

export async function fetchAccessSettings(): Promise<AppAccessSettings> {
  const path = 'appSettings/access';
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'access'));
    if (snap.exists()) {
      return {
        autoApproveNewUsers: Boolean(snap.data().autoApproveNewUsers),
      };
    }
    return { autoApproveNewUsers: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateAccessSettings(
  adminEmail: string,
  autoApproveNewUsers: boolean
): Promise<void> {
  const path = 'appSettings/access';
  try {
    await setDoc(doc(db, 'appSettings', 'access'), {
      autoApproveNewUsers,
      updatedBy: clampStr(adminEmail, 160),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

const inflightProfileSync = new Map<string, Promise<void>>();

async function resolveInitialUserPermissions(
  email: string
): Promise<{ canGenerate: boolean; canUploadFile: boolean }> {
  const normalized = email.trim().toLowerCase();
  if (normalized === ADMIN_EMAIL) {
    return { canGenerate: true, canUploadFile: true };
  }

  if (normalized) {
    try {
      const preSnap = await getDoc(doc(db, 'approvedEmails', normalized));
      if (preSnap.exists()) {
        const preData = preSnap.data() || {};
        return {
          canGenerate: Boolean(preData.canGenerate),
          canUploadFile: Boolean(preData.canUploadFile),
        };
      }
    } catch {
      // Ignore if not pre-approved
    }
  }

  let autoApprove = false;
  try {
    const settings = await fetchAccessSettings();
    autoApprove = settings.autoApproveNewUsers;
  } catch {
    autoApprove = false;
  }

  return { canGenerate: autoApprove, canUploadFile: autoApprove };
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) return;

  const uid = user.uid;
  const existingPromise = inflightProfileSync.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async () => {
    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);

    const displayName = clampStr(user.displayName || user.email?.split('@')[0] || 'ব্যবহারকারী', 120);
    const email = clampStr(user.email || '', 160);
    const photoURL = clampStr(user.photoURL || '', 500);

    const syncOnce = async () => {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = snap.data() || {};
        const hasFullSchema =
          'role' in data &&
          'canGenerate' in data &&
          'canUploadFile' in data &&
          'isBlocked' in data &&
          'isOnline' in data &&
          'lastSeenAt' in data;

        if (hasFullSchema) {
          await updateDoc(userRef, {
            displayName,
            email,
            photoURL,
            isOnline: true,
            lastSeenAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const isBootstrapAdmin = email.toLowerCase() === ADMIN_EMAIL;
          const initialPerms = await resolveInitialUserPermissions(email);

          await setDoc(userRef, {
            uid,
            displayName,
            email,
            photoURL,
            role: isBootstrapAdmin ? 'admin' : 'user',
            canGenerate: initialPerms.canGenerate,
            canUploadFile: initialPerms.canUploadFile,
            isBlocked: false,
            isOnline: true,
            lastSeenAt: serverTimestamp(),
            createdAt: data.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const isBootstrapAdmin = email.toLowerCase() === ADMIN_EMAIL;
        const initialPerms = await resolveInitialUserPermissions(email);

        await setDoc(userRef, {
          uid,
          displayName,
          email,
          photoURL,
          role: isBootstrapAdmin ? 'admin' : 'user',
          canGenerate: initialPerms.canGenerate,
          canUploadFile: initialPerms.canUploadFile,
          isBlocked: false,
          isOnline: true,
          lastSeenAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    };

    try {
      await syncOnce();
    } catch (error) {
      const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
      const code = (error as { code?: string })?.code || '';
      if (code === 'unavailable' || msg.includes('offline') || msg.includes('unavailable')) {
        await new Promise((r) => setTimeout(r, 1200));
        try {
          await syncOnce();
          return;
        } catch (retryError) {
          handleFirestoreError(retryError, OperationType.WRITE, userPath);
        }
      }
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }
  })();

  inflightProfileSync.set(uid, run);
  try {
    await run;
  } finally {
    inflightProfileSync.delete(uid);
  }
}

export async function setUserOnlineStatus(uid: string, isOnline: boolean): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) {
    return;
  }
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      isOnline,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code || '';
    if (code === 'not-found') {
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

function mapUserDoc(data: Record<string, any>, fallbackUid: string): UserProfileRecord {
  const lastSeenRaw = data.lastSeenAt;
  const lastSeenMs =
    lastSeenRaw instanceof Timestamp
      ? lastSeenRaw.toMillis()
      : typeof lastSeenRaw?.toMillis === 'function'
        ? lastSeenRaw.toMillis()
        : 0;

  return {
    uid: String(data.uid || fallbackUid),
    displayName: String(data.displayName || 'ব্যবহারকারী'),
    email: String(data.email || ''),
    photoURL: String(data.photoURL || ''),
    role: data.role === 'admin' ? 'admin' : 'user',
    canGenerate: Boolean(data.canGenerate),
    canUploadFile: Boolean(data.canUploadFile),
    isBlocked: Boolean(data.isBlocked),
    isOnline: Boolean(data.isOnline),
    lastSeenMs,
  };
}

export async function refreshUserProfileOnce(uid: string): Promise<UserProfileRecord | null> {
  const userPath = `users/${uid}`;
  try {
    const snap = await getDocFromServer(doc(db, 'users', uid));
    if (!snap.exists()) {
      return null;
    }
    return mapUserDoc(snap.data(), snap.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

export function subscribeUserProfile(
  uid: string,
  onProfile: (profile: UserProfileRecord | null) => void
): () => void {
  const userPath = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onProfile(null);
        return;
      }
      onProfile(mapUserDoc(snap.data(), snap.id));
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  );
}

export function subscribeAllUsers(onUsers: (users: UserProfileRecord[]) => void): () => void {
  const usersPath = 'users';
  const q = query(collection(db, 'users'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapUserDoc(d.data(), d.id));
      list.sort((a, b) => b.lastSeenMs - a.lastSeenMs);
      onUsers(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, usersPath);
    }
  );
}

export function subscribeApprovedEmails(
  onList: (emails: ApprovedEmailRecord[]) => void
): () => void {
  const path = 'approvedEmails';
  const q = query(collection(db, 'approvedEmails'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ApprovedEmailRecord[] = snapshot.docs.map((d) => {
        const data = d.data() || {};
        const updatedRaw = data.updatedAt;
        const updatedMs =
          updatedRaw instanceof Timestamp
            ? updatedRaw.toMillis()
            : typeof updatedRaw?.toMillis === 'function'
              ? updatedRaw.toMillis()
              : 0;
        return {
          email: String(data.email || d.id),
          canGenerate: Boolean(data.canGenerate),
          canUploadFile: Boolean(data.canUploadFile),
          approvedBy: String(data.approvedBy || ''),
          updatedMs,
        };
      });
      list.sort((a, b) => b.updatedMs - a.updatedMs);
      onList(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function approveUserByEmail(
  adminEmail: string,
  targetEmail: string,
  options: { canGenerate: boolean; canUploadFile: boolean }
): Promise<void> {
  const normalized = targetEmail.trim().toLowerCase();
  if (!/^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/.test(normalized)) {
    throw new Error('সঠিক ইমেইল ঠিকানা লিখুন।');
  }

  const path = `approvedEmails/${normalized}`;
  try {
    await setDoc(doc(db, 'approvedEmails', normalized), {
      email: normalized,
      canGenerate: options.canGenerate,
      canUploadFile: options.canUploadFile,
      approvedBy: clampStr(adminEmail, 160),
      updatedAt: serverTimestamp(),
    });

    if (normalized !== ADMIN_EMAIL) {
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(100)));
      const matches = usersSnap.docs.filter(
        (d) => String(d.data()?.email || '').trim().toLowerCase() === normalized
      );
      for (const matchDoc of matches) {
        await updateUserPermissions(matchDoc.id, {
          canGenerate: options.canGenerate,
          canUploadFile: options.canUploadFile,
          isBlocked: false,
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeApprovedEmail(targetEmail: string): Promise<void> {
  const normalized = targetEmail.trim().toLowerCase();
  const path = `approvedEmails/${normalized}`;
  try {
    await deleteDoc(doc(db, 'approvedEmails', normalized));

    if (normalized !== ADMIN_EMAIL) {
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(100)));
      const matches = usersSnap.docs.filter(
        (d) => String(d.data()?.email || '').trim().toLowerCase() === normalized
      );
      for (const matchDoc of matches) {
        await updateUserPermissions(matchDoc.id, {
          canGenerate: false,
          canUploadFile: false,
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateUserPermissions(
  uid: string,
  patch: Partial<Pick<UserProfileRecord, 'canGenerate' | 'canUploadFile' | 'isBlocked'>>
): Promise<void> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    const data = snap.exists() ? snap.data() || {} : {};
    const hasFullSchema =
      'role' in data &&
      'canGenerate' in data &&
      'canUploadFile' in data &&
      'isBlocked' in data &&
      'isOnline' in data &&
      'lastSeenAt' in data;

    if (hasFullSchema) {
      await updateDoc(userRef, {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } else {
      const email = clampStr(data.email || '', 160);
      await setDoc(userRef, {
        uid,
        displayName: clampStr(data.displayName || email.split('@')[0] || 'ব্যবহারকারী', 120),
        email,
        photoURL: clampStr(data.photoURL || '', 500),
        role: email === ADMIN_EMAIL ? 'admin' : 'user',
        canGenerate: patch.canGenerate ?? Boolean(data.canGenerate),
        canUploadFile: patch.canUploadFile ?? Boolean(data.canUploadFile),
        isBlocked: patch.isBlocked ?? Boolean(data.isBlocked),
        isOnline: Boolean(data.isOnline),
        lastSeenAt: data.lastSeenAt || serverTimestamp(),
        createdAt: data.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function fetchUserPapers(uid: string): Promise<GeneratedQuestionPaper[]> {
  const papersPath = `users/${uid}/papers`;
  try {
    const q = query(
      collection(db, 'users', uid, 'papers'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snapshot = await getDocs(q);
    const list: GeneratedQuestionPaper[] = snapshot.docs.map((d) => {
      const data = d.data();
      const cqs = Array.isArray(data.cqQuestions) ? data.cqQuestions : [];
      const shorts = Array.isArray(data.shortQuestions) ? data.shortQuestions : [];
      const mcqs = Array.isArray(data.mcqQuestions) ? data.mcqQuestions : [];
      const engs = Array.isArray(data.englishItems) ? data.englishItems : [];
      const totalQ = cqs.length + shorts.length + mcqs.length + engs.length;
      return {
        id: String(data.id || d.id),
        createdAt: String(data.clientCreatedAt || new Date().toISOString()),
        institutionName: String(data.institutionName || ''),
        examTitle: String(data.examTitle || ''),
        classLevel: String(data.classLevel || ''),
        subject: String(data.subject || ''),
        chapter: String(data.chapter || ''),
        setCode: String(data.setCode || ''),
        duration: String(data.duration || ''),
        totalMarks: Number(data.totalMarks || 0),
        curriculumNote: String(data.curriculumNote || ''),
        isScience: Boolean(data.isScience),
        isMath: Boolean(data.isMath),
        isEnglish: Boolean(data.isEnglish),
        summary: data.summary || {
          easyCount: 0,
          mediumCount: 0,
          hardCount: 0,
          easyPercent: 0,
          mediumPercent: 0,
          hardPercent: 0,
          diagramCount: 0,
          totalQuestions: totalQ,
          diagramPercent: 0,
        },
        cqQuestions: cqs,
        shortQuestions: shorts,
        mcqQuestions: mcqs,
        englishItems: engs,
        logoDataUrl: typeof data.logoDataUrl === 'string' && data.logoDataUrl ? data.logoDataUrl : undefined,
        watermarkText: typeof data.watermarkText === 'string' && data.watermarkText ? data.watermarkText : undefined,
        footerText: typeof data.footerText === 'string' && data.footerText ? data.footerText : undefined,
        boardStyleMode: typeof data.boardStyleMode === 'boolean' ? data.boardStyleMode : undefined,
      };
    });

    list.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, papersPath);
  }
}

export async function saveUserPaper(
  user: User,
  paper: GeneratedQuestionPaper
): Promise<GeneratedQuestionPaper> {
  const uid = user.uid;
  const safeId = sanitizeDocId(paper.id);
  const docPath = `users/${uid}/papers/${safeId}`;

  await ensureUserProfile(user);

  const normalizedPaper: GeneratedQuestionPaper = {
    ...paper,
    id: safeId,
  };

  let cqList = stripUndefined((paper.cqQuestions || []).slice(0, 100));
  let shortList = stripUndefined((paper.shortQuestions || []).slice(0, 100));
  let mcqList = stripUndefined((paper.mcqQuestions || []).slice(0, 100));
  const engList = stripUndefined((paper.englishItems || []).slice(0, 100));

  const buildFirestoreDoc = () => {
    const docData: Record<string, unknown> = {
      id: safeId,
      ownerId: uid,
      clientCreatedAt: clampStr(paper.createdAt || new Date().toISOString(), 64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      institutionName: clampStr(paper.institutionName, 200),
      examTitle: clampStr(paper.examTitle, 250),
      classLevel: clampStr(paper.classLevel, 120),
      subject: clampStr(paper.subject, 120),
      chapter: clampStr(paper.chapter, 600),
      setCode: clampStr(paper.setCode, 80),
      duration: clampStr(paper.duration, 80),
      totalMarks: Math.max(0, Math.min(5000, Number(paper.totalMarks || 0))),
      curriculumNote: clampStr(paper.curriculumNote, 2000),
      isScience: Boolean(paper.isScience),
      isMath: Boolean(paper.isMath),
      isEnglish: Boolean(paper.isEnglish),
      summary: stripUndefined(paper.summary),
      cqQuestions: cqList,
      shortQuestions: shortList,
      mcqQuestions: mcqList,
      englishItems: engList,
    };
    if (paper.logoDataUrl) {
      docData.logoDataUrl = clampStr(paper.logoDataUrl, 195000);
    }
    if (paper.watermarkText) {
      docData.watermarkText = clampStr(paper.watermarkText, 120);
    }
    if (paper.footerText) {
      docData.footerText = clampStr(paper.footerText, 200);
    }
    if (typeof paper.boardStyleMode === 'boolean') {
      docData.boardStyleMode = paper.boardStyleMode;
    }
    return docData;
  };

  let firestoreDoc = buildFirestoreDoc();
  const estBytes = () => new TextEncoder().encode(JSON.stringify(firestoreDoc)).length;

  // Guard Firestore 1 MiB document size limit for massive 100+ question sets
  if (estBytes() > 860_000) {
    cqList = cqList.map((q) => {
      const copy = { ...q };
      delete copy.svgDiagram;
      return copy;
    });
    shortList = shortList.map((q) => {
      const copy = { ...q };
      delete copy.svgDiagram;
      return copy;
    });
    mcqList = mcqList.map((q) => {
      const copy = { ...q };
      delete copy.svgDiagram;
      return copy;
    });
    firestoreDoc = buildFirestoreDoc();
  }

  try {
    await setDoc(doc(db, 'users', uid, 'papers', safeId), firestoreDoc);
    return normalizedPaper;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateUserPaper(
  user: User,
  paper: GeneratedQuestionPaper
): Promise<GeneratedQuestionPaper> {
  const uid = user.uid;
  const safeId = sanitizeDocId(paper.id);
  const docPath = `users/${uid}/papers/${safeId}`;
  const docRef = doc(db, 'users', uid, 'papers', safeId);

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      return await saveUserPaper(user, paper);
    }

    let cqList = stripUndefined((paper.cqQuestions || []).slice(0, 100));
    let shortList = stripUndefined((paper.shortQuestions || []).slice(0, 100));
    let mcqList = stripUndefined((paper.mcqQuestions || []).slice(0, 100));
    const engList = stripUndefined((paper.englishItems || []).slice(0, 100));

    const buildPatch = () => ({
      institutionName: clampStr(paper.institutionName, 200),
      examTitle: clampStr(paper.examTitle, 250),
      chapter: clampStr(paper.chapter, 600),
      setCode: clampStr(paper.setCode, 80),
      duration: clampStr(paper.duration, 80),
      totalMarks: Math.max(0, Math.min(5000, Number(paper.totalMarks || 0))),
      summary: stripUndefined(paper.summary),
      cqQuestions: cqList,
      shortQuestions: shortList,
      mcqQuestions: mcqList,
      englishItems: engList,
      logoDataUrl: clampStr(paper.logoDataUrl || '', 195000),
      watermarkText: clampStr(paper.watermarkText || '', 120),
      footerText: clampStr(paper.footerText || '', 200),
      boardStyleMode: Boolean(paper.boardStyleMode),
      updatedAt: serverTimestamp(),
    });

    let patch: Record<string, unknown> = buildPatch();
    const estBytes = new TextEncoder().encode(JSON.stringify(patch)).length;
    if (estBytes > 860_000) {
      cqList = cqList.map((q) => {
        const copy = { ...q };
        delete copy.svgDiagram;
        return copy;
      });
      shortList = shortList.map((q) => {
        const copy = { ...q };
        delete copy.svgDiagram;
        return copy;
      });
      mcqList = mcqList.map((q) => {
        const copy = { ...q };
        delete copy.svgDiagram;
        return copy;
      });
      patch = buildPatch();
    }

    await updateDoc(docRef, patch);
    return { ...paper, id: safeId };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteUserPaper(uid: string, paperId: string): Promise<void> {
  const safeId = sanitizeDocId(paperId);
  const docPath = `users/${uid}/papers/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'papers', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function saveToQuestionBank(
  user: User,
  item: QuestionBankItem
): Promise<QuestionBankItem> {
  const uid = user.uid;
  const safeId = sanitizeDocId(item.id);
  const docPath = `users/${uid}/questionBank/${safeId}`;
  await ensureUserProfile(user);

  const normalized: QuestionBankItem = {
    ...item,
    id: safeId,
  };

  try {
    await setDoc(doc(db, 'users', uid, 'questionBank', safeId), {
      id: safeId,
      ownerId: uid,
      kind: item.kind,
      classLevel: clampStr(item.classLevel, 120),
      subject: clampStr(item.subject, 120),
      chapter: clampStr(item.chapter, 600),
      difficulty: item.difficulty,
      topicTag: clampStr(item.topicTag, 200),
      previewText: clampStr(item.previewText, 500),
      payload: stripUndefined(item.payload),
      clientCreatedAt: clampStr(item.createdAt || new Date().toISOString(), 64),
      createdAt: serverTimestamp(),
    });
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function fetchQuestionBank(uid: string): Promise<QuestionBankItem[]> {
  const bankPath = `users/${uid}/questionBank`;
  try {
    const q = query(
      collection(db, 'users', uid, 'questionBank'),
      where('ownerId', '==', uid),
      limit(150)
    );
    const snap = await getDocs(q);
    const list: QuestionBankItem[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        kind: data.kind,
        classLevel: String(data.classLevel || ''),
        subject: String(data.subject || ''),
        chapter: String(data.chapter || ''),
        difficulty: data.difficulty || 'মধ্যমান',
        topicTag: String(data.topicTag || ''),
        previewText: String(data.previewText || ''),
        payload: data.payload,
        createdAt: String(data.clientCreatedAt || new Date().toISOString()),
      };
    });
    list.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, bankPath);
  }
}

export async function deleteQuestionBankItem(uid: string, itemId: string): Promise<void> {
  const safeId = sanitizeDocId(itemId);
  const docPath = `users/${uid}/questionBank/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'questionBank', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function publishQuiz(user: User, quiz: PublishedQuiz): Promise<PublishedQuiz> {
  const safeId = sanitizeDocId(quiz.id);
  const docPath = `quizzes/${safeId}`;
  await ensureUserProfile(user);

  const normalized: PublishedQuiz = {
    ...quiz,
    id: safeId,
    ownerId: user.uid,
  };

  try {
    await setDoc(doc(db, 'quizzes', safeId), {
      id: safeId,
      ownerId: user.uid,
      paperId: clampStr(quiz.paperId, 128),
      title: clampStr(quiz.title, 200),
      institutionName: clampStr(quiz.institutionName, 200),
      classLevel: clampStr(quiz.classLevel, 120),
      subject: clampStr(quiz.subject, 120),
      chapter: clampStr(quiz.chapter, 600),
      durationMinutes: Math.max(1, Math.min(300, Number(quiz.durationMinutes || 20))),
      totalMarks: Math.max(1, Math.min(500, Number(quiz.totalMarks || 1))),
      isPublished: Boolean(quiz.isPublished),
      questions: stripUndefined(quiz.questions.slice(0, 100)),
      clientCreatedAt: clampStr(quiz.createdAt || new Date().toISOString(), 64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function fetchQuizById(quizId: string): Promise<PublishedQuiz | null> {
  const safeId = sanitizeDocId(quizId);
  const docPath = `quizzes/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'quizzes', safeId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: String(data.id || snap.id),
      ownerId: String(data.ownerId || ''),
      paperId: String(data.paperId || ''),
      title: String(data.title || ''),
      institutionName: String(data.institutionName || ''),
      classLevel: String(data.classLevel || ''),
      subject: String(data.subject || ''),
      chapter: String(data.chapter || ''),
      durationMinutes: Number(data.durationMinutes || 20),
      totalMarks: Number(data.totalMarks || 0),
      isPublished: Boolean(data.isPublished),
      questions: Array.isArray(data.questions) ? data.questions : [],
      createdAt: String(data.clientCreatedAt || new Date().toISOString()),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function fetchUserQuizzes(uid: string): Promise<PublishedQuiz[]> {
  const path = 'quizzes';
  try {
    const q = query(collection(db, 'quizzes'), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    const list: PublishedQuiz[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerId: String(data.ownerId || ''),
        paperId: String(data.paperId || ''),
        title: String(data.title || ''),
        institutionName: String(data.institutionName || ''),
        classLevel: String(data.classLevel || ''),
        subject: String(data.subject || ''),
        chapter: String(data.chapter || ''),
        durationMinutes: Number(data.durationMinutes || 20),
        totalMarks: Number(data.totalMarks || 0),
        isPublished: Boolean(data.isPublished),
        questions: Array.isArray(data.questions) ? data.questions : [],
        createdAt: String(data.clientCreatedAt || new Date().toISOString()),
      };
    });
    list.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteQuiz(quizId: string): Promise<void> {
  const safeId = sanitizeDocId(quizId);
  const path = `quizzes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'quizzes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function submitQuizAnswers(
  quizId: string,
  submission: QuizSubmission
): Promise<QuizSubmission> {
  const safeQuizId = sanitizeDocId(quizId);
  const safeSubId = sanitizeDocId(submission.id);
  const path = `quizzes/${safeQuizId}/submissions/${safeSubId}`;

  try {
    await setDoc(doc(db, 'quizzes', safeQuizId, 'submissions', safeSubId), {
      id: safeSubId,
      quizId: safeQuizId,
      studentName: clampStr(submission.studentName, 120),
      studentRoll: clampStr(submission.studentRoll, 60),
      answers: stripUndefined(submission.answers),
      score: Math.max(0, Math.min(500, Number(submission.score || 0))),
      totalMarks: Math.max(1, Math.min(500, Number(submission.totalMarks || 1))),
      wrongQuestionNumbers: submission.wrongQuestionNumbers.slice(0, 100),
      clientSubmittedAt: clampStr(submission.submittedAt || new Date().toISOString(), 64),
      submittedAt: serverTimestamp(),
    });
    return { ...submission, id: safeSubId, quizId: safeQuizId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchQuizSubmissions(quizId: string): Promise<QuizSubmission[]> {
  const safeQuizId = sanitizeDocId(quizId);
  const path = `quizzes/${safeQuizId}/submissions`;
  try {
    const q = query(collection(db, 'quizzes', safeQuizId, 'submissions'), limit(100));
    const snap = await getDocs(q);
    const list: QuizSubmission[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        quizId: String(data.quizId || safeQuizId),
        studentName: String(data.studentName || ''),
        studentRoll: String(data.studentRoll || ''),
        answers: (data.answers && typeof data.answers === 'object' ? data.answers : {}) as Record<string, string>,
        score: Number(data.score || 0),
        totalMarks: Number(data.totalMarks || 0),
        wrongQuestionNumbers: Array.isArray(data.wrongQuestionNumbers) ? data.wrongQuestionNumbers : [],
        submittedAt: String(data.clientSubmittedAt || new Date().toISOString()),
      };
    });
    list.sort((a, b) => (b.submittedAt > a.submittedAt ? 1 : -1));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchGradingQuestions(uid: string): Promise<GradingQuestionSet[]> {
  const path = `users/${uid}/gradingQuestions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'gradingQuestions'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const list: GradingQuestionSet[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        title: String(data.title || 'প্রশ্নপত্র'),
        classLevel: String(data.classLevel || ''),
        subject: String(data.subject || ''),
        totalMarks: Number(data.totalMarks || 20),
        questionText: String(data.questionText || ''),
        mcqAnswerKey: Array.isArray(data.mcqAnswerKey) ? data.mcqAnswerKey : undefined,
        sourceType: data.sourceType === 'uploaded' ? 'uploaded' : 'text',
        fileCount: Number(data.fileCount || 0),
        createdAt: String(data.clientCreatedAt || new Date().toISOString()),
      };
    });
    list.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveGradingQuestion(
  user: User,
  item: GradingQuestionSet
): Promise<GradingQuestionSet> {
  const uid = user.uid;
  const safeId = sanitizeDocId(item.id);
  const path = `users/${uid}/gradingQuestions/${safeId}`;
  await ensureUserProfile(user);

  const cleanMcqKey = Array.isArray(item.mcqAnswerKey)
    ? stripUndefined(
        item.mcqAnswerKey.slice(0, 100).map((m, idx) => ({
          number: Math.max(1, Math.round(Number(m.number || idx + 1))),
          ...(m.question ? { question: clampStr(String(m.question), 300) } : {}),
          correctLabel: (['ক', 'খ', 'গ', 'ঘ'].includes(m.correctLabel)
            ? m.correctLabel
            : 'ক') as 'ক' | 'খ' | 'গ' | 'ঘ',
        }))
      )
    : undefined;

  const normalized: GradingQuestionSet = {
    ...item,
    id: safeId,
    title: clampStr(item.title.trim() || `${item.subject} প্রশ্নপত্র`, 200),
    classLevel: clampStr(item.classLevel.trim() || '৯ম-১০ম শ্রেণি (এসএসসি)', 120),
    subject: clampStr(item.subject.trim() || 'সাধারণ বিষয়', 120),
    totalMarks: Math.max(1, Math.min(500, Math.round(Number(item.totalMarks || 20)))),
    questionText: clampStr(item.questionText.trim() || 'প্রশ্নপত্র', 30000),
    ...(cleanMcqKey && cleanMcqKey.length > 0 ? { mcqAnswerKey: cleanMcqKey } : {}),
    sourceType: item.sourceType === 'uploaded' ? 'uploaded' : 'text',
    fileCount: Math.max(0, Math.min(30, Math.round(Number(item.fileCount || 0)))),
    createdAt: clampStr(item.createdAt || new Date().toISOString(), 64),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'gradingQuestions', safeId), {
      id: safeId,
      ownerId: uid,
      title: normalized.title,
      classLevel: normalized.classLevel,
      subject: normalized.subject,
      totalMarks: normalized.totalMarks,
      questionText: normalized.questionText,
      ...(normalized.mcqAnswerKey ? { mcqAnswerKey: normalized.mcqAnswerKey } : {}),
      sourceType: normalized.sourceType,
      fileCount: normalized.fileCount,
      clientCreatedAt: normalized.createdAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGradingQuestion(
  user: User,
  item: GradingQuestionSet
): Promise<GradingQuestionSet> {
  const uid = user.uid;
  const safeId = sanitizeDocId(item.id);
  const path = `users/${uid}/gradingQuestions/${safeId}`;

  const cleanMcqKey = Array.isArray(item.mcqAnswerKey)
    ? stripUndefined(
        item.mcqAnswerKey.slice(0, 100).map((m, idx) => ({
          number: Math.max(1, Math.round(Number(m.number || idx + 1))),
          ...(m.question ? { question: clampStr(String(m.question), 300) } : {}),
          correctLabel: (['ক', 'খ', 'গ', 'ঘ'].includes(m.correctLabel)
            ? m.correctLabel
            : 'ক') as 'ক' | 'খ' | 'গ' | 'ঘ',
        }))
      )
    : undefined;

  const normalized: GradingQuestionSet = {
    ...item,
    id: safeId,
    title: clampStr(item.title.trim() || `${item.subject} প্রশ্নপত্র`, 200),
    classLevel: clampStr(item.classLevel.trim() || '৯ম-১০ম শ্রেণি (এসএসসি)', 120),
    subject: clampStr(item.subject.trim() || 'সাধারণ বিষয়', 120),
    totalMarks: Math.max(1, Math.min(500, Math.round(Number(item.totalMarks || 20)))),
    questionText: clampStr(item.questionText.trim() || 'প্রশ্নপত্র', 30000),
    ...(cleanMcqKey ? { mcqAnswerKey: cleanMcqKey } : {}),
  };

  try {
    await updateDoc(doc(db, 'users', uid, 'gradingQuestions', safeId), {
      title: normalized.title,
      classLevel: normalized.classLevel,
      subject: normalized.subject,
      totalMarks: normalized.totalMarks,
      questionText: normalized.questionText,
      ...(cleanMcqKey ? { mcqAnswerKey: cleanMcqKey } : {}),
      updatedAt: serverTimestamp(),
    });
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGradingQuestion(uid: string, questionId: string): Promise<void> {
  const safeId = sanitizeDocId(questionId);
  const path = `users/${uid}/gradingQuestions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'gradingQuestions', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchGradedScripts(uid: string): Promise<GradedScriptRecord[]> {
  const path = `users/${uid}/gradedScripts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'gradedScripts'),
      where('ownerId', '==', uid),
      limit(150)
    );
    const snap = await getDocs(q);
    const list: GradedScriptRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        classLevel: String(data.classLevel || ''),
        subject: String(data.subject || ''),
        studentRoll: String(data.studentRoll || ''),
        studentName: String(data.studentName || 'শিক্ষার্থী'),
        questionId: String(data.questionId || ''),
        questionTitle: String(data.questionTitle || ''),
        totalAwarded: Number(data.totalAwarded || 0),
        totalPossible: Number(data.totalPossible || 1),
        practicalMarks:
          typeof data.practicalMarks === 'number' ? Number(data.practicalMarks) : undefined,
        gradeSummary: String(data.gradeSummary || ''),
        overallFeedback: String(data.overallFeedback || ''),
        items: Array.isArray(data.items) ? data.items : [],
        mcqEvaluation:
          data.mcqEvaluation && typeof data.mcqEvaluation === 'object'
            ? (data.mcqEvaluation as GradedScriptRecord['mcqEvaluation'])
            : undefined,
        createdAt: String(data.clientCreatedAt || new Date().toISOString()),
      };
    });
    list.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveGradedScript(
  user: User,
  record: GradedScriptRecord
): Promise<GradedScriptRecord> {
  const uid = user.uid;
  const safeId = sanitizeDocId(record.id);
  const path = `users/${uid}/gradedScripts/${safeId}`;
  await ensureUserProfile(user);

  const cleanMcqEval = record.mcqEvaluation
    ? stripUndefined({
        hasMcq: Boolean(record.mcqEvaluation.hasMcq),
        mcqTotal: Math.max(0, Number(record.mcqEvaluation.mcqTotal || 0)),
        mcqCorrect: Math.max(0, Number(record.mcqEvaluation.mcqCorrect || 0)),
        mcqWrong: Math.max(0, Number(record.mcqEvaluation.mcqWrong || 0)),
        mcqBlank: Math.max(0, Number(record.mcqEvaluation.mcqBlank || 0)),
        mcqScore: Math.max(0, Number(record.mcqEvaluation.mcqScore || 0)),
        mcqItems: (record.mcqEvaluation.mcqItems || []).slice(0, 100),
      })
    : undefined;

  const cleanPracticalMarks =
    typeof record.practicalMarks === 'number' && !Number.isNaN(record.practicalMarks)
      ? Math.max(0, Math.min(500, Number(record.practicalMarks)))
      : undefined;

  const normalized: GradedScriptRecord = {
    ...record,
    id: safeId,
    classLevel: clampStr(record.classLevel.trim() || '৯ম-১০ম শ্রেণি (এসএসসি)', 120),
    subject: clampStr(record.subject.trim() || 'সাধারণ বিষয়', 120),
    studentRoll: clampStr(record.studentRoll.trim() || 'রোল শনাক্ত হয়নি', 60),
    studentName: clampStr(record.studentName.trim() || 'শিক্ষার্থী', 120),
    questionId: clampStr(record.questionId || '', 128),
    questionTitle: clampStr(record.questionTitle || '', 200),
    totalAwarded: Math.max(0, Math.min(500, Number(record.totalAwarded || 0))),
    totalPossible: Math.max(1, Math.min(500, Number(record.totalPossible || 1))),
    ...(cleanPracticalMarks !== undefined ? { practicalMarks: cleanPracticalMarks } : {}),
    gradeSummary: clampStr(record.gradeSummary || '', 300),
    overallFeedback: clampStr(record.overallFeedback || '', 4000),
    items: stripUndefined((record.items || []).slice(0, 100)),
    ...(cleanMcqEval ? { mcqEvaluation: cleanMcqEval } : {}),
    createdAt: clampStr(record.createdAt || new Date().toISOString(), 64),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'gradedScripts', safeId), {
      id: safeId,
      ownerId: uid,
      classLevel: normalized.classLevel,
      subject: normalized.subject,
      studentRoll: normalized.studentRoll,
      studentName: normalized.studentName,
      questionId: normalized.questionId,
      questionTitle: normalized.questionTitle,
      totalAwarded: normalized.totalAwarded,
      totalPossible: normalized.totalPossible,
      ...(normalized.practicalMarks !== undefined
        ? { practicalMarks: normalized.practicalMarks }
        : {}),
      gradeSummary: normalized.gradeSummary,
      overallFeedback: normalized.overallFeedback,
      items: normalized.items,
      ...(normalized.mcqEvaluation ? { mcqEvaluation: normalized.mcqEvaluation } : {}),
      clientCreatedAt: normalized.createdAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGradedScriptMeta(
  user: User,
  scriptId: string,
  meta: { classLevel: string; subject: string; studentRoll: string; studentName: string }
): Promise<void> {
  const uid = user.uid;
  const safeId = sanitizeDocId(scriptId);
  const path = `users/${uid}/gradedScripts/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'gradedScripts', safeId), {
      classLevel: clampStr(meta.classLevel.trim() || '৯ম-১০ম শ্রেণি (এসএসসি)', 120),
      subject: clampStr(meta.subject.trim() || 'সাধারণ বিষয়', 120),
      studentRoll: clampStr(meta.studentRoll.trim() || 'রোল উল্লেখ নেই', 60),
      studentName: clampStr(meta.studentName.trim() || 'শিক্ষার্থী', 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateGradedScriptPractical(
  user: User,
  scriptId: string,
  practicalMarks?: number
): Promise<void> {
  const uid = user.uid;
  const safeId = sanitizeDocId(scriptId);
  const path = `users/${uid}/gradedScripts/${safeId}`;
  const cleanMarks =
    typeof practicalMarks === 'number' && !Number.isNaN(practicalMarks)
      ? Math.max(0, Math.min(500, Number(practicalMarks)))
      : undefined;
  try {
    await updateDoc(doc(db, 'users', uid, 'gradedScripts', safeId), {
      practicalMarks: cleanMarks !== undefined ? cleanMarks : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGradedScript(uid: string, scriptId: string): Promise<void> {
  const safeId = sanitizeDocId(scriptId);
  const path = `users/${uid}/gradedScripts/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'gradedScripts', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchLectureSheets(uid: string): Promise<LectureSheetRecord[]> {
  const path = `users/${uid}/lectureSheets`;
  try {
    const q = query(
      collection(db, 'users', uid, 'lectureSheets'),
      where('ownerId', '==', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const rawDays = Array.isArray(data.days) ? data.days : [];
      const rawStudents = Array.isArray(data.students) ? data.students : [];
      return {
        id: String(data.id || d.id),
        classLevel: String(data.classLevel || ''),
        days: rawDays.map((day: any, idx: number) => ({
          id: clampStr(day?.id || `day-${idx + 1}`, 64),
          date: clampStr(day?.date || '', 32),
        })),
        students: rawStudents.map((st: any, idx: number) => ({
          id: clampStr(st?.id || `st-${idx + 1}`, 64),
          roll: clampStr(st?.roll || '', 40),
          name: clampStr(st?.name || 'শিক্ষার্থী', 120),
          entries:
            st?.entries && typeof st.entries === 'object'
              ? Object.fromEntries(
                  Object.entries(st.entries).map(([dayKey, cell]: [string, any]) => [
                    dayKey,
                    {
                      subject: clampStr(cell?.subject || '', 120),
                      price: Math.max(0, Math.min(100000, Number(cell?.price || 0))),
                      paid: Math.max(0, Math.min(100000, Number(cell?.paid || 0))),
                    },
                  ])
                )
              : {},
        })),
        createdAt: String(data.clientCreatedAt || new Date().toISOString()),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveLectureSheet(
  user: User,
  record: LectureSheetRecord
): Promise<LectureSheetRecord> {
  const uid = user.uid;
  const safeId = sanitizeDocId(record.id);
  const path = `users/${uid}/lectureSheets/${safeId}`;
  await ensureUserProfile(user);

  const normalizedDays = (record.days || []).slice(0, 120).map((day, idx) => ({
    id: clampStr(day.id || `day-${idx + 1}`, 64),
    date: clampStr(day.date || new Date().toISOString().slice(0, 10), 32),
  }));

  const normalizedStudents = (record.students || []).slice(0, 300).map((st, idx) => {
    const cleanEntries: Record<string, { subject: string; price: number; paid: number }> = {};
    if (st.entries && typeof st.entries === 'object') {
      for (const [dayKey, cell] of Object.entries(st.entries)) {
        if (!cell) continue;
        cleanEntries[clampStr(dayKey, 64)] = {
          subject: clampStr(cell.subject || '', 120),
          price: Math.max(0, Math.min(100000, Number(cell.price || 0))),
          paid: Math.max(0, Math.min(100000, Number(cell.paid || 0))),
        };
      }
    }
    return {
      id: clampStr(st.id || `st-${idx + 1}`, 64),
      roll: clampStr(st.roll.trim(), 40),
      name: clampStr(st.name.trim() || 'শিক্ষার্থী', 120),
      entries: cleanEntries,
    };
  });

  const normalized: LectureSheetRecord = {
    id: safeId,
    classLevel: clampStr(record.classLevel.trim() || '৯ম-১০ম শ্রেণি (এসএসসি)', 120),
    days: normalizedDays,
    students: normalizedStudents,
    createdAt: clampStr(record.createdAt || new Date().toISOString(), 64),
  };

  try {
    const ref = doc(db, 'users', uid, 'lectureSheets', safeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        classLevel: normalized.classLevel,
        days: normalized.days,
        students: normalized.students,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: safeId,
        ownerId: uid,
        classLevel: normalized.classLevel,
        days: normalized.days,
        students: normalized.students,
        clientCreatedAt: normalized.createdAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

