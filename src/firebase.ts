import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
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
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { GeneratedQuestionPaper } from './types/question';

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

export async function signInWithGoogle(): Promise<User> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    await ensureUserProfile(result.user);
    return result.user;
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('লগইন পপআপ বন্ধ করা হয়েছে।');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('ব্রাউজারে পপআপ ব্লক করা আছে। অনুগ্রহ করে পপআপ অনুমতি দিয়ে আবার চেষ্টা করুন।');
    }
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      throw new Error(
        `এই ডোমেইনটি (${host}) Firebase Console-এ Authorized Domains তালিকায় যুক্ত নেই। Firebase Console -> Authentication -> Settings -> Authorized domains-এ "${host}" যোগ করুন।`
      );
    }
    throw new Error('Google লগইন করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  const payloadBase = {
    uid,
    displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'ব্যবহারকারী', 120),
    email: clampStr(user.email || '', 160),
    photoURL: clampStr(user.photoURL || '', 500),
  };

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      await setDoc(
        userRef,
        {
          ...payloadBase,
          createdAt: snap.data().createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(userRef, {
        ...payloadBase,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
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

  const firestoreDoc = {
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
    totalMarks: Math.max(0, Math.min(1000, Number(paper.totalMarks || 0))),
    curriculumNote: clampStr(paper.curriculumNote, 2000),
    isScience: Boolean(paper.isScience),
    isMath: Boolean(paper.isMath),
    isEnglish: Boolean(paper.isEnglish),
    summary: stripUndefined(paper.summary),
    cqQuestions: stripUndefined((paper.cqQuestions || []).slice(0, 20)),
    shortQuestions: stripUndefined((paper.shortQuestions || []).slice(0, 30)),
    mcqQuestions: stripUndefined((paper.mcqQuestions || []).slice(0, 50)),
    englishItems: stripUndefined((paper.englishItems || []).slice(0, 40)),
  };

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
