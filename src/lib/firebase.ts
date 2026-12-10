import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  type UserCredential,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import rawFirebaseConfig from '../../firebase-applet-config.json';

const firebaseConfig = {
  apiKey: rawFirebaseConfig.apiKey,
  authDomain: rawFirebaseConfig.authDomain,
  projectId: rawFirebaseConfig.projectId,
  storageBucket: rawFirebaseConfig.storageBucket,
  messagingSenderId: rawFirebaseConfig.messagingSenderId,
  appId: rawFirebaseConfig.appId,
  measurementId: rawFirebaseConfig.measurementId,
};

export const app =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

const databaseId = rawFirebaseConfig.firestoreDatabaseId?.trim();
export const db =
  databaseId && databaseId !== '(default)'
    ? getFirestore(app, databaseId)
    : getFirestore(app);

export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  auth.useDeviceLanguage();
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let activePopupSignIn: Promise<UserCredential> | null = null;

export function signInWithGooglePopup(): Promise<UserCredential> {
  if (activePopupSignIn) {
    return activePopupSignIn;
  }
  activePopupSignIn = signInWithPopup(auth, googleProvider).finally(() => {
    activePopupSignIn = null;
  });
  return activePopupSignIn;
}

export let analytics: Analytics | null = null;
if (typeof window !== 'undefined') {
  void isSupported()
    .then((supported) => {
      if (supported && firebaseConfig.measurementId) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {
      // Analytics is optional and gracefully skipped if blocked or unsupported
    });
}

export function isEmbeddedIframe(
  win?: Pick<Window, 'self' | 'top'> | null
): boolean {
  const target =
    win !== undefined ? win : typeof window !== 'undefined' ? window : null;
  if (!target) return false;
  try {
    return target.self !== target.top;
  } catch {
    return true;
  }
}

export function isIframePopupOrStorageError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  const rawMessage = (
    error instanceof Error ? error.message : String(error ?? '')
  ).toLowerCase();

  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/web-storage-unsupported' ||
    code === 'auth/unauthorized-domain' ||
    code === 'auth/internal-error'
  ) {
    return true;
  }

  return (
    rawMessage.includes('popup') ||
    rawMessage.includes('web-storage') ||
    rawMessage.includes('storage') ||
    rawMessage.includes('cookie') ||
    rawMessage.includes('third-party') ||
    rawMessage.includes('partitioned') ||
    rawMessage.includes('pending promise was never set') ||
    rawMessage.includes('cross-origin') ||
    rawMessage.includes('operation-not-supported')
  );
}

export function formatFirebaseAuthError(
  error: unknown,
  options?: { inIframe?: boolean }
): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error);
  const inIframe = options?.inIframe ?? isEmbeddedIframe();
  const iframeTip = inIframe
    ? ' Embedded preview frames often block Google Sign-In popups or third-party browser storage. Try opening CLEANWISE in a new browser tab to sign in.'
    : '';

  if (code === 'auth/unauthorized-domain' || rawMessage.includes('auth/unauthorized-domain')) {
    const currentHost =
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : 'this domain';
    return `Google Sign-In is not authorized for "${currentHost}". Add "${currentHost}" in Firebase Console (${firebaseConfig.projectId}) → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/operation-not-allowed' || rawMessage.includes('auth/operation-not-allowed')) {
    return `Google Sign-In is not enabled in Firebase project "${firebaseConfig.projectId}". Enable Google under Authentication → Sign-in method.`;
  }
  if (code === 'auth/popup-blocked' || rawMessage.includes('auth/popup-blocked')) {
    return `Sign-in popup was blocked by your browser.${iframeTip || ' Allow popups for this site and try signing in again.'}`;
  }
  if (code === 'auth/web-storage-unsupported' || rawMessage.includes('auth/web-storage-unsupported')) {
    return 'Browser storage or third-party cookies are blocked in this embedded view. Open CLEANWISE in a new browser tab or enable cookies/storage to sign in.';
  }
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    rawMessage.includes('auth/popup-closed-by-user')
  ) {
    return `Google Sign-In did not complete because the popup was closed.${iframeTip}`;
  }
  if (code === 'auth/network-request-failed' || rawMessage.includes('auth/network-request-failed')) {
    return 'Network error during Google Sign-In. Check your internet connection and try again.';
  }
  if (code === 'auth/invalid-api-key' || rawMessage.includes('auth/invalid-api-key')) {
    return `Invalid Firebase API key configuration for project "${firebaseConfig.projectId}".`;
  }
  if (
    code === 'auth/operation-not-supported-in-this-environment' ||
    rawMessage.includes('auth/operation-not-supported-in-this-environment')
  ) {
    return `Google Sign-In popups are not supported in this embedded browser environment.${iframeTip || ' Try opening the site in a standalone browser tab.'}`;
  }
  if (
    code === 'auth/unauthorized-continue-uri' ||
    rawMessage.includes('auth/unauthorized-continue-uri')
  ) {
    const currentHost =
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : 'this domain';
    return `Sign-in redirect domain "${currentHost}" is not authorized in Firebase project "${firebaseConfig.projectId}". Add it under Authentication → Settings → Authorized domains.`;
  }
  if (
    code === 'auth/internal-error' ||
    rawMessage.includes('auth/internal-error') ||
    rawMessage.toLowerCase().includes('pending promise was never set')
  ) {
    return `Google Sign-In could not complete inside this browser context.${iframeTip || ` Verify Google Sign-In is enabled and your domain is authorized in Firebase Console (${firebaseConfig.projectId}).`}`;
  }

  return (rawMessage || 'Google Sign-In failed. Please try again.') + (isIframePopupOrStorageError(error) ? iframeTip : '');
}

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
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
