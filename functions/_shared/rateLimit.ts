export type RateLimitedEndpoint =
  | 'analyze-waste'
  | 'waste-chat'
  | 'research-review'
  | 'wise-ai';

export interface CloudflareKvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void>;
}

export interface CloudflareDurableObjectStubLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface CloudflareDurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): CloudflareDurableObjectStubLike;
}

export interface RateLimitEnv {
  RATE_LIMIT_DO?: CloudflareDurableObjectNamespaceLike;
  RATE_LIMIT_KV?: CloudflareKvNamespaceLike;
  RATE_LIMIT_ALLOW_ISOLATE_FALLBACK?: string;
  RATE_LIMIT_ANALYZE_USER_PER_MIN?: string;
  RATE_LIMIT_ANALYZE_GLOBAL_PER_MIN?: string;
  RATE_LIMIT_CHAT_USER_PER_MIN?: string;
  RATE_LIMIT_CHAT_GLOBAL_PER_MIN?: string;
  RATE_LIMIT_REVIEW_USER_PER_MIN?: string;
  RATE_LIMIT_REVIEW_GLOBAL_PER_MIN?: string;
  RATE_LIMIT_WISE_AI_USER_PER_MIN?: string;
  RATE_LIMIT_WISE_AI_GLOBAL_PER_MIN?: string;
  CF_PAGES?: string;
  CF_PAGES_URL?: string;
  NODE_ENV?: string;
}

export type RateLimitDecision =
  | {
      allowed: true;
      mode: 'durable-object' | 'kv' | 'memory' | 'isolate-fallback';
      headers: Record<string, string>;
    }
  | {
      allowed: false;
      status: 429 | 503;
      source: 'rate-limit';
      scope: 'user' | 'global' | 'infra';
      retryAfterSeconds: number;
      error: string;
      headers: Record<string, string>;
    };

export interface EndpointUsageSummary {
  dayUtc: string;
  mode: 'durable-object' | 'kv' | 'memory' | 'unconfigured';
  endpoints: Record<
    RateLimitedEndpoint,
    {
      allowed: number;
      rateLimited: number;
    }
  >;
}

interface EndpointLimits {
  userPerMinute: number;
  globalPerMinute: number;
  windowSeconds: number;
}

const DEFAULT_LIMITS: Record<RateLimitedEndpoint, EndpointLimits> = {
  'analyze-waste': {
    userPerMinute: 8,
    globalPerMinute: 60,
    windowSeconds: 60,
  },
  'waste-chat': {
    userPerMinute: 20,
    globalPerMinute: 120,
    windowSeconds: 60,
  },
  'research-review': {
    userPerMinute: 10,
    globalPerMinute: 60,
    windowSeconds: 60,
  },
  'wise-ai': {
    userPerMinute: 20,
    globalPerMinute: 120,
    windowSeconds: 60,
  },
};

interface MemoryBucket {
  count: number;
  expiresAtMs: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();
const memoryUsageCounters = new Map<
  string,
  Record<RateLimitedEndpoint, { allowed: number; rateLimited: number }>
>();

function readEnvString(env: RateLimitEnv | undefined, key: keyof RateLimitEnv): string {
  const fromBinding = env && typeof env[key] === 'string' ? (env[key] as string).trim() : '';
  if (fromBinding) return fromBinding;
  if (typeof process !== 'undefined' && process.env) {
    const fromProc = process.env[key];
    return typeof fromProc === 'string' ? fromProc.trim() : '';
  }
  return '';
}

function parsePositiveInt(raw: string, fallback: number, max = 10_000): number {
  if (!raw) return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(max, Math.floor(num));
}

export function resolveEndpointLimits(
  endpoint: RateLimitedEndpoint,
  env?: RateLimitEnv
): EndpointLimits {
  const defaults = DEFAULT_LIMITS[endpoint];
  if (endpoint === 'analyze-waste') {
    return {
      userPerMinute: parsePositiveInt(
        readEnvString(env, 'RATE_LIMIT_ANALYZE_USER_PER_MIN'),
        defaults.userPerMinute
      ),
      globalPerMinute: parsePositiveInt(
        readEnvString(env, 'RATE_LIMIT_ANALYZE_GLOBAL_PER_MIN'),
        defaults.globalPerMinute
      ),
      windowSeconds: defaults.windowSeconds,
    };
  }
  if (endpoint === 'waste-chat') {
    return {
      userPerMinute: parsePositiveInt(
        readEnvString(env, 'RATE_LIMIT_CHAT_USER_PER_MIN'),
        defaults.userPerMinute
      ),
      globalPerMinute: parsePositiveInt(
        readEnvString(env, 'RATE_LIMIT_CHAT_GLOBAL_PER_MIN'),
        defaults.globalPerMinute
      ),
      windowSeconds: defaults.windowSeconds,
    };
  }
  if (endpoint === 'wise-ai') {
    return {
      userPerMinute: parsePositiveInt(
        readEnvString(env, 'RATE_LIMIT_WISE_AI_USER_PER_MIN'),
        defaults.userPerMinute
      ),
      globalPerMinute: parsePositiveInt(
        readEnvString(env, 'RATE_LIMIT_WISE_AI_GLOBAL_PER_MIN'),
        defaults.globalPerMinute
      ),
      windowSeconds: defaults.windowSeconds,
    };
  }
  return {
    userPerMinute: parsePositiveInt(
      readEnvString(env, 'RATE_LIMIT_REVIEW_USER_PER_MIN'),
      defaults.userPerMinute
    ),
    globalPerMinute: parsePositiveInt(
      readEnvString(env, 'RATE_LIMIT_REVIEW_GLOBAL_PER_MIN'),
      defaults.globalPerMinute
    ),
    windowSeconds: defaults.windowSeconds,
  };
}

export function getRateLimiterMode(
  env?: RateLimitEnv
): 'durable-object' | 'kv' | 'memory' | 'unconfigured' {
  if (env?.RATE_LIMIT_DO && typeof env.RATE_LIMIT_DO.idFromName === 'function') {
    return 'durable-object';
  }
  if (env?.RATE_LIMIT_KV && typeof env.RATE_LIMIT_KV.get === 'function') {
    return 'kv';
  }
  // Detect Cloudflare edge runtime vs Node.js local Express runtime
  const isCloudflareRuntime =
    Boolean(readEnvString(env, 'CF_PAGES')) ||
    Boolean(readEnvString(env, 'CF_PAGES_URL')) ||
    (typeof process === 'undefined' || !process.versions?.node);
  return isCloudflareRuntime ? 'unconfigured' : 'memory';
}

function getUtcDayKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function createEmptyEndpointStats(): Record<
  RateLimitedEndpoint,
  { allowed: number; rateLimited: number }
> {
  return {
    'analyze-waste': { allowed: 0, rateLimited: 0 },
    'waste-chat': { allowed: 0, rateLimited: 0 },
    'research-review': { allowed: 0, rateLimited: 0 },
    'wise-ai': { allowed: 0, rateLimited: 0 },
  };
}

function recordMemoryStat(
  endpoint: RateLimitedEndpoint,
  outcome: 'allowed' | 'rateLimited',
  nowMs: number
): void {
  const day = getUtcDayKey(nowMs);
  const current = memoryUsageCounters.get(day) ?? createEmptyEndpointStats();
  current[endpoint][outcome] += 1;
  memoryUsageCounters.set(day, current);
}

function checkMemoryRateLimit(
  endpoint: RateLimitedEndpoint,
  uid: string,
  limits: EndpointLimits,
  mode: 'memory' | 'isolate-fallback',
  nowMs: number
): RateLimitDecision {
  for (const [key, entry] of memoryBuckets.entries()) {
    if (entry.expiresAtMs <= nowMs) {
      memoryBuckets.delete(key);
    }
  }

  const windowMs = limits.windowSeconds * 1000;
  const windowId = Math.floor(nowMs / windowMs);
  const resetEpochSec = Math.ceil(((windowId + 1) * windowMs) / 1000);
  const retryAfterSeconds = Math.max(1, resetEpochSec - Math.floor(nowMs / 1000));

  const userKey = `user:${endpoint}:${uid}:${windowId}`;
  const globalKey = `global:${endpoint}:${windowId}`;

  const userBucket = memoryBuckets.get(userKey) ?? {
    count: 0,
    expiresAtMs: (windowId + 1) * windowMs + 5000,
  };
  const globalBucket = memoryBuckets.get(globalKey) ?? {
    count: 0,
    expiresAtMs: (windowId + 1) * windowMs + 5000,
  };

  if (userBucket.count + 1 > limits.userPerMinute) {
    recordMemoryStat(endpoint, 'rateLimited', nowMs);
    return {
      allowed: false,
      status: 429,
      source: 'rate-limit',
      scope: 'user',
      retryAfterSeconds,
      error: `Per-user request limit reached for ${endpoint}. Please wait ${retryAfterSeconds} seconds before trying again.`,
      headers: {
        'Retry-After': String(retryAfterSeconds),
        'X-RateLimit-Limit': String(limits.userPerMinute),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(resetEpochSec),
      },
    };
  }

  if (globalBucket.count + 1 > limits.globalPerMinute) {
    recordMemoryStat(endpoint, 'rateLimited', nowMs);
    return {
      allowed: false,
      status: 429,
      source: 'rate-limit',
      scope: 'global',
      retryAfterSeconds,
      error: `Service request capacity limit reached. Please wait ${retryAfterSeconds} seconds before trying again.`,
      headers: {
        'Retry-After': String(retryAfterSeconds),
        'X-RateLimit-Limit': String(limits.globalPerMinute),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(resetEpochSec),
      },
    };
  }

  userBucket.count += 1;
  globalBucket.count += 1;
  memoryBuckets.set(userKey, userBucket);
  memoryBuckets.set(globalKey, globalBucket);
  recordMemoryStat(endpoint, 'allowed', nowMs);

  return {
    allowed: true,
    mode,
    headers: {
      'X-RateLimit-Limit': String(limits.userPerMinute),
      'X-RateLimit-Remaining': String(Math.max(0, limits.userPerMinute - userBucket.count)),
      'X-RateLimit-Reset': String(resetEpochSec),
    },
  };
}

async function incrementKvCounter(
  kv: CloudflareKvNamespaceLike,
  key: string,
  ttlSeconds: number
): Promise<number> {
  const existing = await kv.get(key);
  const parsed = existing ? Number(existing) : 0;
  const nextCount = (Number.isFinite(parsed) && parsed > 0 ? parsed : 0) + 1;
  await kv.put(key, String(nextCount), {
    expirationTtl: Math.max(60, ttlSeconds),
  });
  return nextCount;
}

async function checkKvRateLimit(
  kv: CloudflareKvNamespaceLike,
  endpoint: RateLimitedEndpoint,
  uid: string,
  limits: EndpointLimits,
  nowMs: number
): Promise<RateLimitDecision> {
  const windowMs = limits.windowSeconds * 1000;
  const windowId = Math.floor(nowMs / windowMs);
  const resetEpochSec = Math.ceil(((windowId + 1) * windowMs) / 1000);
  const retryAfterSeconds = Math.max(1, resetEpochSec - Math.floor(nowMs / 1000));
  const ttlSeconds = limits.windowSeconds + 60;

  const userKey = `rl:v1:user:${endpoint}:${uid}:${windowId}`;
  const globalKey = `rl:v1:global:${endpoint}:${windowId}`;

  const [userRaw, globalRaw] = await Promise.all([kv.get(userKey), kv.get(globalKey)]);
  const currentUser = userRaw && Number.isFinite(Number(userRaw)) ? Number(userRaw) : 0;
  const currentGlobal =
    globalRaw && Number.isFinite(Number(globalRaw)) ? Number(globalRaw) : 0;

  const dayKey = `rl:v1:stats:${getUtcDayKey(nowMs)}`;
  const recordStatKv = async (outcome: 'allowed' | 'rateLimited') => {
    try {
      const rawStats = await kv.get(dayKey);
      const stats = rawStats
        ? (JSON.parse(rawStats) as Record<
            RateLimitedEndpoint,
            { allowed: number; rateLimited: number }
          >)
        : createEmptyEndpointStats();
      stats[endpoint][outcome] = (stats[endpoint][outcome] ?? 0) + 1;
      await kv.put(dayKey, JSON.stringify(stats), { expirationTtl: 86_400 * 7 });
    } catch {
      // Non-fatal stats update
    }
  };

  if (currentUser + 1 > limits.userPerMinute) {
    await recordStatKv('rateLimited');
    return {
      allowed: false,
      status: 429,
      source: 'rate-limit',
      scope: 'user',
      retryAfterSeconds,
      error: `Per-user request limit reached for ${endpoint}. Please wait ${retryAfterSeconds} seconds before trying again.`,
      headers: {
        'Retry-After': String(retryAfterSeconds),
        'X-RateLimit-Limit': String(limits.userPerMinute),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(resetEpochSec),
      },
    };
  }

  if (currentGlobal + 1 > limits.globalPerMinute) {
    await recordStatKv('rateLimited');
    return {
      allowed: false,
      status: 429,
      source: 'rate-limit',
      scope: 'global',
      retryAfterSeconds,
      error: `Global request capacity limit reached. Please wait ${retryAfterSeconds} seconds before trying again.`,
      headers: {
        'Retry-After': String(retryAfterSeconds),
        'X-RateLimit-Limit': String(limits.globalPerMinute),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(resetEpochSec),
      },
    };
  }

  const [nextUser] = await Promise.all([
    incrementKvCounter(kv, userKey, ttlSeconds),
    incrementKvCounter(kv, globalKey, ttlSeconds),
    recordStatKv('allowed'),
  ]);

  return {
    allowed: true,
    mode: 'kv',
    headers: {
      'X-RateLimit-Limit': String(limits.userPerMinute),
      'X-RateLimit-Remaining': String(Math.max(0, limits.userPerMinute - nextUser)),
      'X-RateLimit-Reset': String(resetEpochSec),
    },
  };
}

async function checkDurableObjectRateLimit(
  doNamespace: CloudflareDurableObjectNamespaceLike,
  endpoint: RateLimitedEndpoint,
  uid: string,
  limits: EndpointLimits,
  nowMs: number
): Promise<RateLimitDecision> {
  const id = doNamespace.idFromName(`wastewise-rate-limiter:${endpoint}`);
  const stub = doNamespace.get(id);
  const response = await stub.fetch('https://rate-limiter.internal/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint,
      uid,
      userPerMinute: limits.userPerMinute,
      globalPerMinute: limits.globalPerMinute,
      windowSeconds: limits.windowSeconds,
      nowMs,
    }),
  });

  const payload = (await response.json()) as {
    allowed?: boolean;
    scope?: 'user' | 'global';
    retryAfterSeconds?: number;
    remaining?: number;
    resetEpochSec?: number;
    error?: string;
  };

  if (!response.ok || payload.allowed === false) {
    const retryAfterSeconds = Math.max(1, Math.ceil(payload.retryAfterSeconds ?? 30));
    const resetEpochSec =
      payload.resetEpochSec ?? Math.ceil(nowMs / 1000) + retryAfterSeconds;
    return {
      allowed: false,
      status: 429,
      source: 'rate-limit',
      scope: payload.scope === 'global' ? 'global' : 'user',
      retryAfterSeconds,
      error:
        payload.error ||
        `Rate limit exceeded for ${endpoint}. Please wait ${retryAfterSeconds} seconds before trying again.`,
      headers: {
        'Retry-After': String(retryAfterSeconds),
        'X-RateLimit-Limit': String(limits.userPerMinute),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(resetEpochSec),
      },
    };
  }

  return {
    allowed: true,
    mode: 'durable-object',
    headers: {
      'X-RateLimit-Limit': String(limits.userPerMinute),
      'X-RateLimit-Remaining': String(Math.max(0, payload.remaining ?? 0)),
      'X-RateLimit-Reset': String(
        payload.resetEpochSec ?? Math.ceil(nowMs / 1000) + limits.windowSeconds
      ),
    },
  };
}

export async function enforceRateLimit(
  endpoint: RateLimitedEndpoint,
  uid: string,
  env?: RateLimitEnv,
  nowMs = Date.now()
): Promise<RateLimitDecision> {
  const limits = resolveEndpointLimits(endpoint, env);
  const mode = getRateLimiterMode(env);

  if (mode === 'durable-object' && env?.RATE_LIMIT_DO) {
    try {
      return await checkDurableObjectRateLimit(
        env.RATE_LIMIT_DO,
        endpoint,
        uid,
        limits,
        nowMs
      );
    } catch {
      return {
        allowed: false,
        status: 503,
        source: 'rate-limit',
        scope: 'infra',
        retryAfterSeconds: 15,
        error:
          'Shared rate-limiting service is temporarily unavailable. Please try again shortly.',
        headers: { 'Retry-After': '15' },
      };
    }
  }

  if (mode === 'kv' && env?.RATE_LIMIT_KV) {
    try {
      return await checkKvRateLimit(env.RATE_LIMIT_KV, endpoint, uid, limits, nowMs);
    } catch {
      return {
        allowed: false,
        status: 503,
        source: 'rate-limit',
        scope: 'infra',
        retryAfterSeconds: 15,
        error:
          'Shared rate-limiting store is temporarily unavailable. Please try again shortly.',
        headers: { 'Retry-After': '15' },
      };
    }
  }

  if (mode === 'memory') {
    return checkMemoryRateLimit(endpoint, uid, limits, 'memory', nowMs);
  }

  // Edge runtime without shared DO/KV binding: fail safely unless isolate fallback is explicitly opted into
  const allowFallback =
    readEnvString(env, 'RATE_LIMIT_ALLOW_ISOLATE_FALLBACK').toLowerCase() === 'true';
  if (allowFallback) {
    const conservativeLimits: EndpointLimits = {
      userPerMinute: Math.min(3, limits.userPerMinute),
      globalPerMinute: Math.min(12, limits.globalPerMinute),
      windowSeconds: limits.windowSeconds,
    };
    return checkMemoryRateLimit(
      endpoint,
      uid,
      conservativeLimits,
      'isolate-fallback',
      nowMs
    );
  }

  return {
    allowed: false,
    status: 503,
    source: 'rate-limit',
    scope: 'infra',
    retryAfterSeconds: 30,
    error:
      'Shared rate limiting is not configured on this edge deployment (bind RATE_LIMIT_KV or RATE_LIMIT_DO in Cloudflare Pages). Expensive AI operations are paused for safety.',
    headers: { 'Retry-After': '30' },
  };
}

export async function getNonPiiUsageSummary(
  env?: RateLimitEnv,
  nowMs = Date.now()
): Promise<EndpointUsageSummary> {
  const dayUtc = getUtcDayKey(nowMs);
  const mode = getRateLimiterMode(env);

  if (mode === 'kv' && env?.RATE_LIMIT_KV) {
    try {
      const raw = await env.RATE_LIMIT_KV.get(`rl:v1:stats:${dayUtc}`);
      const parsed = raw
        ? (JSON.parse(raw) as Record<
            RateLimitedEndpoint,
            { allowed: number; rateLimited: number }
          >)
        : createEmptyEndpointStats();
      return { dayUtc, mode, endpoints: parsed };
    } catch {
      return { dayUtc, mode, endpoints: createEmptyEndpointStats() };
    }
  }

  if (mode === 'durable-object' && env?.RATE_LIMIT_DO) {
    const endpoints = createEmptyEndpointStats();
    const list: RateLimitedEndpoint[] = [
      'analyze-waste',
      'waste-chat',
      'research-review',
      'wise-ai',
    ];
    await Promise.all(
      list.map(async (ep) => {
        try {
          const stub = env.RATE_LIMIT_DO!.get(
            env.RATE_LIMIT_DO!.idFromName(`wastewise-rate-limiter:${ep}`)
          );
          const resp = await stub.fetch(
            `https://rate-limiter.internal/stats?day=${encodeURIComponent(dayUtc)}`
          );
          if (resp.ok) {
            const data = (await resp.json()) as {
              allowed?: number;
              rateLimited?: number;
            };
            endpoints[ep] = {
              allowed: Number(data.allowed) || 0,
              rateLimited: Number(data.rateLimited) || 0,
            };
          }
        } catch {
          // Leave zero counts
        }
      })
    );
    return { dayUtc, mode, endpoints };
  }

  return {
    dayUtc,
    mode,
    endpoints: memoryUsageCounters.get(dayUtc) ?? createEmptyEndpointStats(),
  };
}

export function resetRateLimiterForTesting(): void {
  memoryBuckets.clear();
  memoryUsageCounters.clear();
}
