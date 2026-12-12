import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  auth,
  ensureUserProfile,
  resendVerificationEmail,
  sendPasswordReset,
  setUserOnlineStatus,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  subscribeUserProfile,
  type UserProfileRecord,
} from '../firebase';

interface AuthContextValue {
  user: User | null;
  isEmailVerified: boolean;
  userProfile: UserProfileRecord | null;
  isAdmin: boolean;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  authNotice: string | null;
  signInGoogle: () => Promise<boolean>;
  signInEmail: (email: string, password: string) => Promise<boolean>;
  signUpEmail: (name: string, email: string, password: string) => Promise<boolean>;
  resendVerification: () => Promise<void>;
  refreshVerification: () => Promise<boolean>;
  resetPassword: (email: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearAuthMessages: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState<boolean>(false);
  const [userProfile, setUserProfile] = useState<UserProfileRecord | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      const verified = Boolean(nextUser?.emailVerified);
      setIsEmailVerified(verified);
      setAuthReady(true);
      if (nextUser && verified) {
        void ensureUserProfile(nextUser).catch((err) => {
          console.error('Failed to sync profile:', err);
        });
      } else {
        setUserProfile(null);
      }
    });
    return unsubscribe;
  }, []);

  // Subscribe to live user permissions & maintain 90s online presence heartbeat
  useEffect(() => {
    if (!authReady || !user || !isEmailVerified) {
      return;
    }

    const unsubscribe = subscribeUserProfile(user.uid, (profile) => {
      setUserProfile(profile);
    });

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void setUserOnlineStatus(user.uid, true).catch(() => {});
      }
    }, 90_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void setUserOnlineStatus(user.uid, true).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubscribe();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authReady, user, isEmailVerified]);

  const signInGoogle = async (): Promise<boolean> => {
    setIsSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const signedUser = await signInWithGoogle();
      setIsEmailVerified(Boolean(signedUser.emailVerified));
      return true;
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'লগইন ব্যর্থ হয়েছে।');
      return false;
    } finally {
      setIsSigningIn(false);
    }
  };

  const signInEmail = async (email: string, password: string): Promise<boolean> => {
    setIsSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const loggedUser = await signInWithEmail(email, password);
      const verified = Boolean(loggedUser.emailVerified);
      setIsEmailVerified(verified);
      if (!verified) {
        setAuthNotice('আপনার ইমেইল এখনো যাচাই করা হয়নি। ইনবক্সে পাঠানো যাচাই লিংকে ক্লিক করুন।');
      }
      return true;
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'ইমেইল দিয়ে লগইন ব্যর্থ হয়েছে।');
      return false;
    } finally {
      setIsSigningIn(false);
    }
  };

  const signUpEmail = async (name: string, email: string, password: string): Promise<boolean> => {
    setIsSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signUpWithEmail(name, email, password);
      setIsEmailVerified(false);
      setAuthNotice(
        'আপনার ইমেইলে একটি যাচাই লিংক পাঠানো হয়েছে। ইনবক্স বা স্প্যাম ফোল্ডার চেক করে লিংকটি কনফার্ম করুন।'
      );
      return true;
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'অ্যাকাউন্ট তৈরি করতে সমস্যা হয়েছে।');
      return false;
    } finally {
      setIsSigningIn(false);
    }
  };

  const resendVerification = async () => {
    setAuthError(null);
    setAuthNotice(null);
    try {
      await resendVerificationEmail();
      setAuthNotice('নতুন করে যাচাই ইমেইল পাঠানো হয়েছে। অনুগ্রহ করে ইনবক্স/স্প্যাম ফোল্ডার দেখুন।');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'যাচাই ইমেইল পাঠানো যায়নি।');
    }
  };

  const refreshVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    setAuthError(null);
    setAuthNotice(null);
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    if (refreshed.emailVerified) {
      await refreshed.getIdToken(true);
      setUser(refreshed);
      setIsEmailVerified(true);
      await ensureUserProfile(refreshed);
      setAuthNotice('ইমেইল যাচাই সফল হয়েছে!');
      return true;
    }
    setAuthError('এখনও ইমেইল যাচাই সম্পন্ন হয়নি। অনুগ্রহ করে ইনবক্সের লিংকটিতে ক্লিক করে আবার চেক করুন।');
    return false;
  };

  const resetPassword = async (email: string): Promise<boolean> => {
    setIsSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordReset(email);
      setAuthNotice('পাসওয়ার্ড রিসেট করার লিংক আপনার ইমেইলে পাঠানো হয়েছে।');
      return true;
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'পাসওয়ার্ড রিসেট ইমেইল পাঠানো যায়নি।');
      return false;
    } finally {
      setIsSigningIn(false);
    }
  };

  const logout = async () => {
    setAuthError(null);
    setAuthNotice(null);
    setIsEmailVerified(false);
    await signOutUser();
  };

  const clearAuthMessages = () => {
    setAuthError(null);
    setAuthNotice(null);
  };

  const isAdmin = Boolean(isEmailVerified && user?.email === ADMIN_EMAIL);

  return (
    <AuthContext.Provider
      value={{
        user,
        isEmailVerified,
        userProfile,
        isAdmin,
        authReady,
        isSigningIn,
        authError,
        authNotice,
        signInGoogle,
        signInEmail,
        signUpEmail,
        resendVerification,
        refreshVerification,
        resetPassword,
        logout,
        clearAuthMessages,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
