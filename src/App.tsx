import { useState, useEffect, useCallback, useRef } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatFirebaseAuthError,
  googleProvider,
  handleFirestoreError,
  OperationType,
  signInWithGooglePopup,
} from './lib/firebase';
import { Navbar } from './components/Navbar';
import { WorkspaceSubnav } from './components/WorkspaceSubnav';
import { LandingPage } from './components/LandingPage';
import { AIWasteIntelligence } from './components/AIWasteIntelligence';
import { WasteScienceExplorer } from './components/WasteScienceExplorer';
import { ImpactIntelligence } from './components/ImpactIntelligence';
import { WasteTransformationSimulator } from './components/WasteTransformationSimulator';
import { WasteWatchCommunity } from './components/WasteWatchCommunity';
import { ResearchLaboratory } from './components/ResearchLaboratory';
import { GlobalObservatory } from './components/GlobalObservatory';
import { EcoChallengeHub } from './components/EcoChallengeHub';
import { Footer } from './components/Footer';
import { WiseAiAssistant } from './components/WiseAiAssistant';
import type {
  UserProgressProfile,
  WasteReportRecord,
  WasteSection,
} from './types';

export default function App() {
  const [activeSection, setActiveSection] = useState<WasteSection>('landing');
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const signInPromiseRef = useRef<Promise<void> | null>(null);
  const [userProfile, setUserProfile] = useState<UserProgressProfile | null>(null);
  const [communityReports, setCommunityReports] = useState<WasteReportRecord[]>([]);
  const [pendingSpecimen, setPendingSpecimen] = useState<{
    imageUrl: string;
    label: string;
  } | null>(null);

  // Auth listener, admin marker lookup & user profile bootstrap
  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      setAuthError(formatFirebaseAuthError(err));
    });

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        try {
          const userRef = doc(db, 'users', nextUser.uid);
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: nextUser.uid,
              displayName: (nextUser.displayName || 'WasteWise Member').slice(0, 80),
              ecoPoints: 0,
              completedChallenges: [],
              badges: [],
              loggedActionsCount: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.WRITE, `users/${nextUser.uid}`);
          } catch {
            setAuthError(
              'Signed in, but could not access your Firestore profile yet. Verify Cloud Firestore and rules in Firebase Console (wastewise-9d842).'
            );
          }
        }

        try {
          const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
          setIsAdmin(adminSnap.exists());
        } catch {
          setIsAdmin(false);
        }
      } else {
        setUserProfile(null);
        setIsAdmin(false);
      }
    });
    return () => unsub();
  }, []);

  // User EcoChallenge profile listener
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProgressProfile);
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        } catch {
          setAuthError(
            'Unable to sync user profile with Firestore. Ensure Firestore Database and security rules are enabled for wastewise-9d842.'
          );
        }
      }
    );
    return () => unsub();
  }, [user]);

  // Public WasteWatch Community reports listener
  useEffect(() => {
    const q = query(
      collection(db, 'wasteReports'),
      where('visibility', '==', 'public')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: WasteReportRecord[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WasteReportRecord, 'id'>),
          }))
          .sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return tb - ta;
          });
        setCommunityReports(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'wasteReports');
        } catch {
          // Logged by handleFirestoreError; avoid unhandled async throw in snapshot listener
        }
      }
    );
    return () => unsub();
  }, []);

  const handleSignIn = useCallback(async () => {
    if (signInPromiseRef.current) {
      return signInPromiseRef.current;
    }

    setAuthError(null);
    setIsSigningIn(true);

    const runSignIn = (async () => {
      try {
        await signInWithGooglePopup();
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : '';
        const isInIframe =
          typeof window !== 'undefined' && window.self !== window.top;

        if (
          !isInIframe &&
          (code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment')
        ) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch (redirectErr) {
            setAuthError(formatFirebaseAuthError(redirectErr));
            return;
          }
        }
        setAuthError(formatFirebaseAuthError(err));
      } finally {
        signInPromiseRef.current = null;
        setIsSigningIn(false);
      }
    })();

    signInPromiseRef.current = runSignIn;
    return runSignIn;
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    }
  }, []);

  const handleNavigate = useCallback((section: WasteSection) => {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleQuickAnalyzeSpecimen = useCallback(
    (imageUrl: string, label: string) => {
      setPendingSpecimen({ imageUrl, label });
      setActiveSection('intelligence');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#07111F] text-[#0B192C] dark:text-slate-100 transition-colors duration-200">

      {authError && (
        <div className="bg-rose-50 dark:bg-rose-950/60 border-b border-rose-200 dark:border-rose-500/35 text-rose-900 dark:text-rose-200 px-4 py-2 text-xs text-center flex items-center justify-center gap-3">
          <span>{authError}</span>
          <button
            type="button"
            onClick={() => setAuthError(null)}
            className="underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <Navbar
        activeSection={activeSection}
        onNavigate={handleNavigate}
        user={user}
        authReady={authReady}
        isSigningIn={isSigningIn}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      {activeSection !== 'landing' && (
        <WorkspaceSubnav
          activeSection={activeSection}
          onNavigate={handleNavigate}
        />
      )}

      <main className="flex-1">
        {activeSection === 'landing' && (
          <LandingPage
            onNavigate={handleNavigate}
            onQuickAnalyzeSpecimen={handleQuickAnalyzeSpecimen}
          />
        )}

        {activeSection === 'intelligence' && (
          <AIWasteIntelligence
            user={user}
            onSignIn={() => void handleSignIn()}
            pendingSpecimen={pendingSpecimen}
            onClearPendingSpecimen={() => setPendingSpecimen(null)}
          />
        )}

        {activeSection === 'explorer' && <WasteScienceExplorer />}

        {activeSection === 'impact' && <ImpactIntelligence />}

        {activeSection === 'simulator' && <WasteTransformationSimulator />}

        {activeSection === 'wastewatch' && (
          <WasteWatchCommunity
            user={user}
            isAdmin={isAdmin}
            onSignIn={() => void handleSignIn()}
            reports={communityReports}
          />
        )}

        {activeSection === 'research' && (
          <ResearchLaboratory
            user={user}
            onSignIn={() => void handleSignIn()}
          />
        )}

        {activeSection === 'observatory' && (
          <GlobalObservatory communityReports={communityReports} />
        )}

        {activeSection === 'ecochallenge' && (
          <EcoChallengeHub
            user={user}
            onSignIn={() => void handleSignIn()}
            profile={userProfile}
          />
        )}
      </main>

      <Footer onNavigate={handleNavigate} />

      <WiseAiAssistant user={user} onSignIn={() => void handleSignIn()} />
    </div>
  );
}
