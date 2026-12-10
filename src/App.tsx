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
  limit,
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
  isEmbeddedIframe,
  isIframePopupOrStorageError,
  OperationType,
  signInWithGooglePopup,
} from './lib/firebase';
import {
  getPathForSection,
  isLandingSection,
  isProtectedSection,
  normalizePathname,
  resolveAuthRouteTransition,
  resolveSectionFromPath,
  ROUTE_DEFINITIONS,
} from './lib/routes';
import { Navbar } from './components/Navbar';
import { WorkspaceSubnav } from './components/WorkspaceSubnav';
import { AppShell } from './components/AppShell';
import { ProtectedRouteGate } from './components/ProtectedRouteGate';
import { LandingPage } from './components/LandingPage';
import { Dashboard } from './components/Dashboard';
import { ScanArchiveView } from './components/ScanArchiveView';
import { AIWasteIntelligence } from './components/AIWasteIntelligence';
import { WasteScienceExplorer } from './components/WasteScienceExplorer';
import { ImpactIntelligence } from './components/ImpactIntelligence';
import { WasteTransformationSimulator } from './components/WasteTransformationSimulator';
import { WasteWatchCommunity } from './components/WasteWatchCommunity';
import { ResearchLaboratory } from './components/ResearchLaboratory';
import { GlobalObservatory } from './components/GlobalObservatory';
import { EcoChallengeHub } from './components/EcoChallengeHub';
import { Footer } from './components/Footer';
import { CleanwiseAiAssistant } from './components/cleanwise-ai/CleanwiseAiAssistant';
import type {
  ResearchRecord,
  SavedScanRecord,
  UserProgressProfile,
  WasteReportRecord,
  WasteSection,
} from './types';

export default function App() {
  const [activeSection, setActiveSection] = useState<WasteSection>(() =>
    typeof window !== 'undefined'
      ? resolveSectionFromPath(window.location.pathname)
      : 'landing'
  );
  const activeSectionRef = useRef<WasteSection>(activeSection);

  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNeedsNewTab, setAuthNeedsNewTab] = useState(false);
  const signInPromiseRef = useRef<Promise<void> | null>(null);
  const wasAuthenticatedRef = useRef<boolean | null>(null);
  const inIframe = typeof window !== 'undefined' ? isEmbeddedIframe(window) : false;

  const [userProfile, setUserProfile] = useState<UserProgressProfile | null>(null);
  const [communityReports, setCommunityReports] = useState<WasteReportRecord[]>([]);
  const [userScans, setUserScans] = useState<SavedScanRecord[]>([]);
  const [scansLoading, setScansLoading] = useState(false);
  const [researchRecords, setResearchRecords] = useState<ResearchRecord[]>([]);

  const [pendingSpecimen, setPendingSpecimen] = useState<{
    imageUrl: string;
    label: string;
  } | null>(null);
  const [pendingScanRecord, setPendingScanRecord] =
    useState<SavedScanRecord | null>(null);
  const [wiseAiOpen, setWiseAiOpen] = useState(false);

  const syncSectionAndUrl = useCallback(
    (section: WasteSection, options?: { replace?: boolean; scrollTop?: boolean }) => {
      activeSectionRef.current = section;
      setActiveSection(section);

      if (typeof window !== 'undefined') {
        const targetPath = getPathForSection(section);
        const currentPath = normalizePathname(window.location.pathname);
        if (currentPath !== targetPath) {
          if (options?.replace) {
            window.history.replaceState({ section }, '', targetPath);
          } else {
            window.history.pushState({ section }, '', targetPath);
          }
        }
        if (options?.scrollTop !== false) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    },
    []
  );

  // Sync browser Back/Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const next = resolveSectionFromPath(window.location.pathname);
      activeSectionRef.current = next;
      setActiveSection(next);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Update document title per active route
  useEffect(() => {
    const def = ROUTE_DEFINITIONS[activeSection];
    if (!def) return;
    document.title =
      activeSection === 'landing' || activeSection === 'home'
        ? def.title
        : `${def.title} — CLEANWISE`;
  }, [activeSection]);

  // Auth listener, admin marker lookup & user profile bootstrap
  useEffect(() => {
    void getRedirectResult(auth)
      .then((result) => {
        if (result?.user && isLandingSection(activeSectionRef.current)) {
          syncSectionAndUrl('dashboard', { replace: true, scrollTop: true });
        }
      })
      .catch((err) => {
        const runningInIframe = isEmbeddedIframe();
        setAuthError(formatFirebaseAuthError(err, { inIframe: runningInIframe }));
        if (runningInIframe || isIframePopupOrStorageError(err)) {
          setAuthNeedsNewTab(true);
        }
      });

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      const isNowAuthed = Boolean(nextUser);
      const transitionTarget = resolveAuthRouteTransition({
        authReady: true,
        currentSection: activeSectionRef.current,
        wasAuthenticated: wasAuthenticatedRef.current,
        isAuthenticated: isNowAuthed,
      });
      wasAuthenticatedRef.current = isNowAuthed;

      if (nextUser) {
        setAuthError(null);
        setAuthNeedsNewTab(false);
      }

      setUser(nextUser);
      setAuthReady(true);

      if (transitionTarget && transitionTarget !== activeSectionRef.current) {
        syncSectionAndUrl(transitionTarget, {
          replace: true,
          scrollTop: true,
        });
      }

      if (nextUser) {
        try {
          const userRef = doc(db, 'users', nextUser.uid);
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: nextUser.uid,
              displayName: (nextUser.displayName || 'CLEANWISE Member').slice(0, 80),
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
              'Signed in, but could not access your CLEANWISE Firestore profile yet. Verify Cloud Firestore and rules in Firebase Console (wastewise-9d842).'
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
        setUserScans([]);
        setResearchRecords([]);
      }
    });
    return () => unsub();
  }, [syncSectionAndUrl]);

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
            'Unable to sync your CLEANWISE profile with Firestore. Ensure Firestore Database and security rules are enabled for wastewise-9d842.'
          );
        }
      }
    );
    return () => unsub();
  }, [user]);

  // Shared authenticated Saved Scans listener (shared across Dashboard, Archive, and Scanner)
  useEffect(() => {
    if (!user) {
      setUserScans([]);
      setScansLoading(false);
      return;
    }
    setScansLoading(true);
    const q = query(
      collection(db, 'scans'),
      where('uid', '==', user.uid),
      limit(250)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: SavedScanRecord[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SavedScanRecord, 'id'>),
          }))
          .sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return tb - ta;
          });
        setUserScans(items);
        setScansLoading(false);
      },
      (err) => {
        setScansLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'scans');
        } catch {
          // Logged by handleFirestoreError; avoid unhandled async exception in listener
        }
      }
    );
    return () => unsub();
  }, [user]);

  // Shared authenticated Research Records listener (shared across Dashboard and Research Lab)
  useEffect(() => {
    if (!user) {
      setResearchRecords([]);
      return;
    }
    const q = query(
      collection(db, 'researchRecords'),
      where('uid', '==', user.uid),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ResearchRecord[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ResearchRecord, 'id'>),
          }))
          .sort((a, b) => {
            const ta = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const tb = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return tb - ta;
          });
        setResearchRecords(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'researchRecords');
        } catch {
          // Logged by handleFirestoreError; avoid unhandled async exception in listener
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
    setAuthNeedsNewTab(false);
    setIsSigningIn(true);

    const runSignIn = (async () => {
      try {
        await signInWithGooglePopup();
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : '';
        const runningInIframe = isEmbeddedIframe();

        if (
          !runningInIframe &&
          (code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment')
        ) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch (redirectErr) {
            setAuthError(
              formatFirebaseAuthError(redirectErr, { inIframe: runningInIframe })
            );
            return;
          }
        }

        setAuthError(formatFirebaseAuthError(err, { inIframe: runningInIframe }));
        if (runningInIframe || isIframePopupOrStorageError(err)) {
          setAuthNeedsNewTab(true);
        }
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
    setAuthNeedsNewTab(false);
    try {
      await signOut(auth);
      syncSectionAndUrl('landing', { replace: true });
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    }
  }, [syncSectionAndUrl]);

  const handleNavigate = useCallback(
    (section: WasteSection) => {
      // Authenticated users clicking 'landing' go to 'dashboard'; explicit '/home' shows Public Landing
      if (section === 'landing' && user) {
        syncSectionAndUrl('dashboard');
        return;
      }
      syncSectionAndUrl(section);
    },
    [user, syncSectionAndUrl]
  );

  const handleQuickAnalyzeSpecimen = useCallback(
    (imageUrl: string, label: string) => {
      setPendingSpecimen({ imageUrl, label });
      syncSectionAndUrl('intelligence');
    },
    [syncSectionAndUrl]
  );

  const handleOpenScanInScanner = useCallback(
    (scan: SavedScanRecord) => {
      setPendingScanRecord(scan);
      syncSectionAndUrl('intelligence');
    },
    [syncSectionAndUrl]
  );

  const showAuthLoadingSplash =
    !authReady && (activeSection === 'landing' || isProtectedSection(activeSection));

  const standaloneUrl =
    typeof window !== 'undefined'
      ? window.location.href
      : getPathForSection(activeSection);

  const renderAuthBanner = () =>
    authError ? (
      <div
        role="alert"
        className="bg-rose-50 dark:bg-rose-950/60 border-b border-rose-200 dark:border-rose-500/35 text-rose-900 dark:text-rose-200 px-4 py-2.5 text-xs text-center flex flex-wrap items-center justify-center gap-3"
      >
        <span>{authError}</span>
        {(authNeedsNewTab || inIframe) && (
          <a
            href={standaloneUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center px-2.5 py-1 rounded-md bg-rose-900 text-white dark:bg-emerald-600 dark:hover:bg-emerald-500 font-semibold whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
          >
            Open CLEANWISE in New Tab
          </a>
        )}
        <button
          type="button"
          onClick={() => {
            setAuthError(null);
            setAuthNeedsNewTab(false);
          }}
          className="underline font-semibold cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    ) : null;

  const renderSectionBody = () => {
    if (showAuthLoadingSplash) {
      return (
        <div className="min-h-[65vh] flex flex-col items-center justify-center px-4 text-center">
          <div className="w-8 h-8 rounded-full border-2 border-emerald-600 dark:border-emerald-400 border-t-transparent animate-spin mb-4" />
          <p className="font-display text-base font-semibold text-[#0B192C] dark:text-white">
            Verifying CLEANWISE session...
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Restoring your environmental workspace
          </p>
        </div>
      );
    }

    if (activeSection === 'landing' || activeSection === 'home') {
      return (
        <LandingPage
          user={user}
          isSigningIn={isSigningIn}
          onSignIn={() => void handleSignIn()}
          onNavigate={handleNavigate}
          onQuickAnalyzeSpecimen={handleQuickAnalyzeSpecimen}
          onOpenWiseAi={() => setWiseAiOpen(true)}
        />
      );
    }

    // Strict access gate for protected application routes
    if (!user && isProtectedSection(activeSection)) {
      return (
        <ProtectedRouteGate
          section={activeSection}
          isSigningIn={isSigningIn}
          authError={authError}
          isInIframe={inIframe}
          showNewTabOption={authNeedsNewTab}
          standaloneUrl={standaloneUrl}
          onSignIn={() => void handleSignIn()}
          onBackToLanding={() => syncSectionAndUrl('landing')}
        />
      );
    }

    if (activeSection === 'dashboard' && user) {
      return (
        <Dashboard
          user={user}
          userProfile={userProfile}
          scans={userScans}
          scansLoading={scansLoading}
          communityReports={communityReports}
          researchRecords={researchRecords}
          onNavigate={handleNavigate}
          onOpenScanInScanner={handleOpenScanInScanner}
          onOpenWiseAi={() => setWiseAiOpen(true)}
        />
      );
    }

    if (activeSection === 'archive' && user) {
      return (
        <ScanArchiveView
          scans={userScans}
          loading={scansLoading}
          onOpenInScanner={handleOpenScanInScanner}
          onStartNewScan={() => handleNavigate('intelligence')}
        />
      );
    }

    if (activeSection === 'intelligence') {
      return (
        <AIWasteIntelligence
          user={user}
          onSignIn={() => void handleSignIn()}
          pendingSpecimen={pendingSpecimen}
          onClearPendingSpecimen={() => setPendingSpecimen(null)}
          externalScans={userScans}
          pendingScanRecord={pendingScanRecord}
          onClearPendingScanRecord={() => setPendingScanRecord(null)}
        />
      );
    }

    if (activeSection === 'explorer') {
      return <WasteScienceExplorer communityReports={communityReports} />;
    }

    if (activeSection === 'impact') {
      return <ImpactIntelligence />;
    }

    if (activeSection === 'simulator') {
      return <WasteTransformationSimulator />;
    }

    if (activeSection === 'wastewatch') {
      return (
        <WasteWatchCommunity
          user={user}
          isAdmin={isAdmin}
          onSignIn={() => void handleSignIn()}
          reports={communityReports}
        />
      );
    }

    if (activeSection === 'research') {
      return (
        <ResearchLaboratory
          user={user}
          onSignIn={() => void handleSignIn()}
          externalRecords={researchRecords}
        />
      );
    }

    if (activeSection === 'observatory') {
      return <GlobalObservatory communityReports={communityReports} />;
    }

    if (activeSection === 'ecochallenge') {
      return (
        <EcoChallengeHub
          user={user}
          onSignIn={() => void handleSignIn()}
          profile={userProfile}
        />
      );
    }

    return null;
  };

  const useAuthenticatedWorkspaceShell =
    authReady && Boolean(user) && !isLandingSection(activeSection);

  return (
    <>
      {useAuthenticatedWorkspaceShell && user ? (
        <AppShell
          activeSection={activeSection}
          onNavigate={handleNavigate}
          user={user}
          userProfile={userProfile}
          onSignOut={() => void handleSignOut()}
          onOpenWiseAi={() => setWiseAiOpen(true)}
        >
          {renderAuthBanner()}
          {renderSectionBody()}
          <Footer onNavigate={handleNavigate} isAuthenticated={true} />
        </AppShell>
      ) : (
        <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#07111F] text-[#0B192C] dark:text-slate-100 transition-colors duration-200">
          {renderAuthBanner()}

          <Navbar
            activeSection={activeSection}
            onNavigate={handleNavigate}
            user={user}
            authReady={authReady}
            isSigningIn={isSigningIn}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
          />

          {!isLandingSection(activeSection) &&
            !isProtectedSection(activeSection) &&
            !showAuthLoadingSplash && (
              <WorkspaceSubnav
                activeSection={activeSection}
                onNavigate={handleNavigate}
              />
            )}

          <main className="flex-1">{renderSectionBody()}</main>

          <Footer
            onNavigate={handleNavigate}
            isAuthenticated={Boolean(user)}
          />
        </div>
      )}

      <CleanwiseAiAssistant
        user={user}
        onSignIn={() => void handleSignIn()}
        open={wiseAiOpen}
        onOpenChange={setWiseAiOpen}
      />
    </>
  );
}
