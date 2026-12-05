import firebaseConfig from '../../firebase-applet-config.json';

const GOOGLE_SECURETOKEN_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const UID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const CLOCK_SKEW_SECONDS = 60;
const MIN_JWKS_CACHE_MS = 60_000;
const MAX_JWKS_CACHE_MS = 3_600_000;

export interface FirebaseAuthEnv {
  FIREBASE_PROJECT_ID?: string;
  ADMIN_UIDS?: string;
}

export interface VerifiedFirebaseUser {
  uid: string;
  emailVerified: boolean;
  isAdmin: boolean;
  issuedAt: number;
  expiresAt: number;
}

export type FirebaseAuthVerificationResult =
  | { ok: true; user: VerifiedFirebaseUser }
  | {
      ok: false;
      status: 401 | 403;
      source: 'auth';
      error: string;
    };

interface JwkKeyRecord extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
  kty?: string;
}

interface JwksResponsePayload {
  keys?: JwkKeyRecord[];
}

interface JwtHeader {
  alg?: unknown;
  kid?: unknown;
  typ?: unknown;
}

interface FirebaseJwtPayload {
  iss?: unknown;
  aud?: unknown;
  sub?: unknown;
  user_id?: unknown;
  exp?: unknown;
  iat?: unknown;
  auth_time?: unknown;
  email_verified?: unknown;
  admin?: unknown;
  firebase?: {
    sign_in_provider?: unknown;
  };
}

let cachedJwks: {
  keys: Map<string, JwkKeyRecord>;
  expiresAtMs: number;
} | null = null;

const importedKeyCache = new Map<string, CryptoKey>();

function readProcessEnvValue(key: string): string {
  if (typeof process !== 'undefined' && process.env) {
    const val = process.env[key];
    return typeof val === 'string' ? val.trim() : '';
  }
  return '';
}

export function resolveFirebaseProjectId(env?: FirebaseAuthEnv): string {
  const fromEnv =
    typeof env?.FIREBASE_PROJECT_ID === 'string'
      ? env.FIREBASE_PROJECT_ID.trim()
      : '';
  if (fromEnv) return fromEnv;

  const fromProcess = readProcessEnvValue('FIREBASE_PROJECT_ID');
  if (fromProcess) return fromProcess;

  return firebaseConfig.projectId;
}

function parseAdminUids(env?: FirebaseAuthEnv): Set<string> {
  const raw =
    (typeof env?.ADMIN_UIDS === 'string' ? env.ADMIN_UIDS : '') ||
    readProcessEnvValue('ADMIN_UIDS');
  const out = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (trimmed && UID_PATTERN.test(trimmed)) {
      out.add(trimmed);
    }
  }
  return out;
}

function base64UrlToUint8Array(segment: string): Uint8Array<ArrayBuffer> | null {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) {
    return null;
  }
  const padded = segment
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(segment.length / 4) * 4, '=');
  try {
    const binary = atob(padded);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  const bytes = base64UrlToUint8Array(segment);
  if (!bytes) return null;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function parseMaxAgeMs(cacheControlHeader: string | null): number {
  if (!cacheControlHeader) return 300_000;
  const match = cacheControlHeader.match(/max-age\s*=\s*(\d+)/i);
  if (!match) return 300_000;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return MIN_JWKS_CACHE_MS;
  return Math.max(
    MIN_JWKS_CACHE_MS,
    Math.min(MAX_JWKS_CACHE_MS, seconds * 1000)
  );
}

async function fetchGoogleJwks(forceRefresh = false): Promise<Map<string, JwkKeyRecord>> {
  const nowMs = Date.now();
  if (!forceRefresh && cachedJwks && nowMs < cachedJwks.expiresAtMs) {
    return cachedJwks.keys;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(GOOGLE_SECURETOKEN_JWKS_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Unable to retrieve Firebase verification keys (HTTP ${response.status}).`);
    }
    const data = (await response.json()) as JwksResponsePayload;
    const keyMap = new Map<string, JwkKeyRecord>();
    for (const key of data.keys ?? []) {
      if (key && typeof key.kid === 'string' && key.kty === 'RSA') {
        keyMap.set(key.kid, key);
      }
    }
    if (keyMap.size === 0) {
      throw new Error('Firebase JWKS endpoint returned no valid RSA keys.');
    }
    const maxAgeMs = parseMaxAgeMs(response.headers.get('cache-control'));
    cachedJwks = {
      keys: keyMap,
      expiresAtMs: nowMs + maxAgeMs,
    };
    importedKeyCache.clear();
    return keyMap;
  } finally {
    clearTimeout(timer);
  }
}

async function getCryptoVerifyKey(
  kid: string,
  customJwks?: Map<string, JwkKeyRecord>
): Promise<CryptoKey | null> {
  if (customJwks) {
    const jwk = customJwks.get(kid);
    if (!jwk) return null;
    return await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
  }

  const cachedKey = importedKeyCache.get(kid);
  if (cachedKey) {
    return cachedKey;
  }

  let keys = await fetchGoogleJwks(false);
  let jwk = keys.get(kid);
  if (!jwk) {
    keys = await fetchGoogleJwks(true);
    jwk = keys.get(kid);
  }
  if (!jwk) {
    return null;
  }

  const imported = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  importedKeyCache.set(kid, imported);
  return imported;
}

export function extractBearerToken(authHeader: string | null | undefined): string | null {
  if (typeof authHeader !== 'string') return null;
  const trimmed = authHeader.trim();
  const match = trimmed.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token || token.length > 16_384) return null;
  return token;
}

export interface VerifyTokenOptions {
  env?: FirebaseAuthEnv;
  nowSeconds?: number;
  jwksOverride?: Map<string, JwkKeyRecord>;
  requireEmailVerified?: boolean;
}

export async function verifyFirebaseIdToken(
  token: string,
  options?: VerifyTokenOptions
): Promise<FirebaseAuthVerificationResult> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Invalid Firebase authentication token format.',
    };
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeBase64UrlJson<JwtHeader>(encodedHeader);
  const payload = decodeBase64UrlJson<FirebaseJwtPayload>(encodedPayload);
  const signatureBytes = base64UrlToUint8Array(encodedSignature);

  if (!header || !payload || !signatureBytes) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Malformed Firebase authentication token.',
    };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid.trim()) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Unsupported Firebase token signing algorithm or missing key ID.',
    };
  }

  let verifyKey: CryptoKey | null = null;
  try {
    verifyKey = await getCryptoVerifyKey(header.kid, options?.jwksOverride);
  } catch {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Unable to verify authentication token signing key.',
    };
  }

  if (!verifyKey) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Unrecognized Firebase token signing key.',
    };
  }

  const encodedSigningInput = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
  const signedInput = new Uint8Array(new ArrayBuffer(encodedSigningInput.byteLength));
  signedInput.set(encodedSigningInput);
  const signatureValid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    verifyKey,
    signatureBytes,
    signedInput
  );

  if (!signatureValid) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Invalid Firebase authentication token signature.',
    };
  }

  const projectId = resolveFirebaseProjectId(options?.env);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSeconds = options?.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (payload.iss !== expectedIssuer || payload.aud !== projectId) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Firebase token issuer or audience does not match this WasteWise project.',
    };
  }

  if (
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp) ||
    payload.exp <= nowSeconds - 30
  ) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Your Firebase session token has expired. Please refresh or sign in again.',
    };
  }

  if (
    typeof payload.iat !== 'number' ||
    !Number.isFinite(payload.iat) ||
    payload.iat > nowSeconds + CLOCK_SKEW_SECONDS
  ) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Invalid Firebase token issued-at timestamp.',
    };
  }

  if (
    typeof payload.auth_time !== 'number' ||
    !Number.isFinite(payload.auth_time) ||
    payload.auth_time > nowSeconds + CLOCK_SKEW_SECONDS
  ) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Invalid Firebase token authentication timestamp.',
    };
  }

  if (typeof payload.sub !== 'string' || !UID_PATTERN.test(payload.sub)) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Firebase token is missing a valid user subject identifier.',
    };
  }

  if (payload.user_id !== undefined && payload.user_id !== payload.sub) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Firebase token identity claims are inconsistent.',
    };
  }

  const signInProvider =
    typeof payload.firebase?.sign_in_provider === 'string'
      ? payload.firebase.sign_in_provider
      : '';
  if (signInProvider === 'anonymous') {
    return {
      ok: false,
      status: 403,
      source: 'auth',
      error: 'Anonymous sessions are not permitted to access AI analysis endpoints. Please sign in with Google.',
    };
  }

  const emailVerified = payload.email_verified === true;
  const requireVerified = options?.requireEmailVerified ?? true;
  if (requireVerified && !emailVerified) {
    return {
      ok: false,
      status: 403,
      source: 'auth',
      error: 'A verified Google account is required to access WasteWise AI endpoints.',
    };
  }

  const adminUids = parseAdminUids(options?.env);
  const isAdmin = payload.admin === true || adminUids.has(payload.sub);

  return {
    ok: true,
    user: {
      uid: payload.sub,
      emailVerified,
      isAdmin,
      issuedAt: payload.iat,
      expiresAt: payload.exp,
    },
  };
}

export async function authenticateFirebaseRequest(
  request: Pick<Request, 'headers'>,
  env?: FirebaseAuthEnv
): Promise<FirebaseAuthVerificationResult> {
  const token = extractBearerToken(request.headers.get('authorization'));
  if (!token) {
    return {
      ok: false,
      status: 401,
      source: 'auth',
      error: 'Authentication required. Please sign in with Google to use WasteWise AI services.',
    };
  }

  return await verifyFirebaseIdToken(token, { env });
}

export function resetFirebaseAuthCachesForTesting(): void {
  cachedJwks = null;
  importedKeyCache.clear();
}
