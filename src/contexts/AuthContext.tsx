import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  auth,
  ensureUserProfile,
  refreshUserProfileOnce,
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
  profileReady: boolean;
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
  recheckApproval: () => Promise<boolean>;
  resetPassword: (email: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearAuthMessages: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState<boolean>(false);
  const [userProfile, setUserProfile] = useState<UserProfileRecord | null>(null);
  const [profileReady, setProfileReady] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      const verified = Boolean(nextUser?.emailVerified);
      setIsEmailVerified(verified);
      if (!nextUser || !verified) {
        setUserProfile(null);
        setProfileReady(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Ensure user profile exists/migrates cleanly, then subscribe to live RBAC + presence heartbeat
  useEffect(() => {
    if (!authReady || !user || !isEmailVerified) {
      return;
    }

    let active = true;
    let unsubscribeProfile: (() => void) | null = null;
    setProfileReady(false);

    void ensureUserProfile(user)
      .catch((err) => {
        console.error('Failed to sync profile:', err);
        if (active) {
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (msg.includes('offline') || msg.includes('unavailable')) {
            setAuthError('ইন্টারনেট বা ডাটাবেস সংযোগ পাওয়া যাচ্ছে না। অনুগ্রহ করে সংযোগ পরীক্ষা করে পেজ রিলোড করুন।');
          } else {
            setAuthError('প্রোফাইল তথ্য সিঙ্ক করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার লগইন করুন।');
          }
        }
      })
      .finally(() => {
        if (!active) return;
        unsubscribeProfile = subscribeUserProfile(user.uid, (profile) => {
          if (!active) return;
          setUserProfile(profile);
          setProfileReady(true);
        });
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
      active = false;
      if (unsubscribeProfile) unsubscribeProfile();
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
      setAuthError(err instanceof Error ? err.message : 'Google লগইন ব্যর্থ হয়েছে।');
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
    try {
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
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'যাচাই অবস্থা পরীক্ষা করা যায়নি। আবার চেষ্টা করুন।');
      return false;
    }
  };

  const recheckApproval = async (): Promise<boolean> => {
    if (!user) return false;
    setAuthError(null);
    setAuthNotice(null);
    try {
      const fresh = await refreshUserProfileOnce(user.uid);
      setUserProfile(fresh);
      setProfileReady(true);
      const approved = Boolean(
        fresh && !fresh.isBlocked && (fresh.canGenerate || fresh.canUploadFile)
      );
      if (!approved) {
        setAuthNotice('এখনো অ্যাডমিন আপনার ইমেইলটি অনুমোদন করেননি। অনুমোদনের সাথে সাথে এই পাতা স্বয়ংক্রিয়ভাবে খুলে যাবে।');
      }
      return approved;
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'অনুমোদন যাচাই করা যায়নি। আবার চেষ্টা করুন।');
      return false;
    }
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
    setUserProfile(null);
    setProfileReady(false);
    await signOutUser();
  };

  const clearAuthMessages = () => {
    setAuthError(null);
    setAuthNotice(null);
  };

  const isAdmin = Boolean(isEmailVerified && user?.email?.toLowerCase() === ADMIN_EMAIL);

  return (
    <AuthContext.Provider
      value={{
        user,
        isEmailVerified,
        userProfile,
        profileReady,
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
        recheckApproval,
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
