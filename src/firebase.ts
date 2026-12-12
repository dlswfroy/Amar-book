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
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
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
import type { GeneratedQuestionPaper } from './types/question';

export const ADMIN_EMAIL = 'fuvoroy9@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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

    try {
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
    } catch (error) {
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
      limit(25)
    );
    const snapshot = await getDocs(q);
    const list: GeneratedQuestionPaper[] = snapshot.docs.map((d) => {
      const data = d.data();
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
        summary: data.summary,
        cqQuestions: Array.isArray(data.cqQuestions) ? data.cqQuestions : [],
        shortQuestions: Array.isArray(data.shortQuestions) ? data.shortQuestions : [],
        mcqQuestions: Array.isArray(data.mcqQuestions) ? data.mcqQuestions : [],
        englishItems: Array.isArray(data.englishItems) ? data.englishItems : [],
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
  let engList = stripUndefined((paper.englishItems || []).slice(0, 100));

  const buildFirestoreDoc = () => ({
    id: safeId,
    ownerId: uid,
    clientCreatedAt: clampStr(paper.createdAt || new Date().toISOString(), 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    institutionName: clampStr(paper.institutionName, 200),
    examTitle: clampStr(paper.examTitle, 250),
    classLevel: clampStr(paper.classLevel, 120),
    subject: clampStr(paper.subject, 120),
    chapter: clampStr(paper.chapter, 200),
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
  });

  let firestoreDoc = buildFirestoreDoc();
  const estBytes = () => new TextEncoder().encode(JSON.stringify(firestoreDoc)).length;

  // Guard Firestore 1 MiB document size limit for massive 100+ question sets
  if (estBytes() > 880_000) {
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

export async function deleteUserPaper(uid: string, paperId: string): Promise<void> {
  const safeId = sanitizeDocId(paperId);
  const docPath = `users/${uid}/papers/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'papers', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
