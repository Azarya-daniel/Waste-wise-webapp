import {
  SCANNER_WASTE_CATEGORIES,
  type ScannerWasteCategory,
} from './wasteAnalysisSchema.ts';
import { ACHIEVEMENT_BADGES, ECO_CHALLENGES } from './wastewiseData.ts';
import type { UserProgressProfile } from '../types.ts';

/**
 * Pure, deterministic gamification calculation foundation for WasteWise (Phase 3.1A).
 *
 * Design invariants:
 * - Zero Firestore, Auth, network, or browser-storage side effects.
 * - Integer-only XP arithmetic with bounded safe limits.
 * - Preserves existing EcoPoints, ECO_CHALLENGES, and ACHIEVEMENT_BADGES unchanged.
 */

export const MAX_SAFE_XP = 1_000_000_000;
export const XP_CURVE_STEP = 100;
export const XP_CURVE_HALF_STEP = XP_CURVE_STEP / 2; // 50 => threshold(L) = 50 * (L - 1) * L
export const LEGACY_ECOPOINTS_TO_XP_RATIO = 1;

const MS_PER_DAY = 86_400_000;
const ALLOWED_FUTURE_SKEW_MS = 60_000;
const UTC_DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const LEVEL_TITLES: readonly string[] = [
  'Eco Beginner', // Level 1
  'Material Explorer', // Level 2
  'Waste Analyst', // Level 3
  'Circular Thinker', // Level 4
  'Eco Researcher', // Level 5
  'Environmental Innovator', // Level 6
  'Circular Engineer', // Level 7
  'Sustainability Leader', // Level 8
  'Biosphere Guardian', // Level 9
  'Eco Champion', // Level 10
];

export interface LevelProgress {
  totalXp: number;
  level: number;
  title: string;
  currentLevelMinXp: number;
  nextLevelMinXp: number;
  xpIntoLevel: number;
  xpRequiredForLevel: number;
  xpToNextLevel: number;
  progressPct: number;
  progressRatio: number;
}

export interface UtcPeriodKeys {
  dayKey: string;
  weekKey: string;
  monthKey: string;
}

export interface StreakState {
  currentStreak: number;
  longestStreak: number;
  lastActiveDayUtc: string | null;
}

export type StreakTransitionStatus =
  | 'started'
  | 'same_day'
  | 'incremented'
  | 'reset'
  | 'ignored_invalid_date'
  | 'ignored_future_date'
  | 'ignored_older_date';

export interface StreakTransitionResult extends StreakState {
  status: StreakTransitionStatus;
  streakChanged: boolean;
  activityDayUtc: string | null;
}

export type StreakDisplayHealth =
  | 'inactive'
  | 'active_today'
  | 'at_risk'
  | 'broken';

export type BadgeKind = 'ecopoints_tier' | 'milestone';

export type MilestoneBadgeId =
  | 'First Specimen'
  | 'Taxonomy Explorer'
  | 'E-Waste Guardian'
  | 'Gravimetric Researcher'
  | 'Civic Mapper'
  | 'Seven-Day Eco Streak'
  | 'Quiz Scholar';

export interface MilestoneMetricsInput {
  totalScans?: unknown;
  distinctScanCategories?: unknown;
  ewasteOrHazardActions?: unknown;
  completedResearchAudits?: unknown;
  communityReportsCount?: unknown;
  currentStreak?: unknown;
  longestStreak?: unknown;
  passedQuizzesCount?: unknown;
  highScoreQuizzesCount?: unknown;
}

export interface NormalizedMilestoneMetrics {
  totalScans: number;
  distinctScanCategories: number;
  ewasteOrHazardActions: number;
  completedResearchAudits: number;
  communityReportsCount: number;
  currentStreak: number;
  longestStreak: number;
  passedQuizzesCount: number;
  highScoreQuizzesCount: number;
}

export interface MilestoneBadgeDefinition {
  id: MilestoneBadgeId;
  slug: string;
  kind: 'milestone';
  category: 'scanner' | 'science' | 'community' | 'consistency' | 'learning';
  description: string;
  targetValue: number;
  metricLabel: string;
  evaluateProgress: (metrics: NormalizedMilestoneMetrics) => number;
}

export interface LegacyAchievementBadgeDefinition {
  id: string;
  slug: string;
  kind: 'ecopoints_tier';
  thresholdPoints: number;
  description: string;
}

export type BadgeCatalogEntry =
  | LegacyAchievementBadgeDefinition
  | MilestoneBadgeDefinition;

export interface MilestoneBadgeEvaluation {
  id: MilestoneBadgeId;
  slug: string;
  description: string;
  category: MilestoneBadgeDefinition['category'];
  eligible: boolean;
  currentValue: number;
  targetValue: number;
  progressPct: number;
}

export type LegacyMigrationDiscrepancyReason =
  | 'points_mismatch'
  | 'challenge_list_duplicates_or_invalid'
  | 'logged_actions_count_mismatch'
  | 'missing_eligible_badge'
  | 'stored_badge_without_canonical_points'
  | 'unrecognized_or_malformed_badges';

export interface LegacyEcoPointsMigrationInput {
  profile?: Partial<UserProgressProfile> | null;
  ecoPoints?: unknown;
  completedChallenges?: unknown;
  badges?: unknown;
  existingTotalXp?: unknown;
  alreadyMigratedLegacyXp?: unknown;
}

export interface LegacyEcoPointsMigrationResult {
  canonicalEcoPoints: number;
  reportedEcoPoints: number;
  validCompletedChallengeIds: string[];
  discrepancyDetected: boolean;
  badgeDiscrepancyDetected: boolean;
  discrepancyReasons: LegacyMigrationDiscrepancyReason[];
  baselineXp: number;
  xpDeltaToGrant: number;
  alreadyMigrated: boolean;
  existingTotalXp: number;
  projectedTotalXp: number;
  projectedLevel: LevelProgress;
  existingStoredLegacyBadges: string[];
  eligibleLegacyBadges: string[];
  legacyBadgesPreserved: string[];
  missingEligibleLegacyBadges: string[];
  extraStoredLegacyBadges: string[];
  unrecognizedStoredBadges: string[];
  conversionRatio: number;
}

export const MAX_LEGACY_ECOPOINTS = ECO_CHALLENGES.reduce(
  (sum, item) => sum + item.points,
  0
);

const CHALLENGE_POINT_MAP = new Map<string, number>(
  ECO_CHALLENGES.map((item) => [item.id, item.points])
);

const VALID_LEGACY_BADGE_IDS = new Set<string>(
  ACHIEVEMENT_BADGES.map((badge) => badge.id)
);

const MAX_TAXONOMY_CATEGORY_COUNT: number = SCANNER_WASTE_CATEGORIES.length;

/**
 * Safely normalizes any unknown numeric value into a bounded non-negative integer.
 * Non-finite inputs (NaN, Infinity, -Infinity), negatives, and non-numbers clamp to 0.
 */
export function sanitizeNonNegativeInt(
  raw: unknown,
  max = MAX_SAFE_XP
): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return 0;
  }
  if (raw <= 0) {
    return 0;
  }
  const safeMax =
    typeof max === 'number' && Number.isFinite(max) && max >= 0
      ? Math.floor(max)
      : MAX_SAFE_XP;
  return Math.min(safeMax, Math.floor(raw));
}

/**
 * Cumulative XP required to reach `level` (1-indexed).
 * Progression curve: threshold(L) = 50 * (L - 1) * L.
 * Level 1 => 0 XP, Level 2 => 100 XP, Level 3 => 300 XP, ..., Level 10 => 4,500 XP.
 * Each subsequent level requires +100 * L additional XP.
 */
export function getXpThresholdForLevel(level: unknown): number {
  const safeLevel = Math.max(1, sanitizeNonNegativeInt(level, 10_000_000));
  return XP_CURVE_HALF_STEP * (safeLevel - 1) * safeLevel;
}

/**
 * Returns the display title for any level >= 1, expanding cleanly past Level 10.
 */
export function getLevelTitle(level: unknown): string {
  const safeLevel = Math.max(1, sanitizeNonNegativeInt(level, 1_000_000));
  if (safeLevel <= LEVEL_TITLES.length) {
    return LEVEL_TITLES[safeLevel - 1];
  }
  return `${LEVEL_TITLES[LEVEL_TITLES.length - 1]} · Tier ${
    safeLevel - LEVEL_TITLES.length + 1
  }`;
}

/**
 * Computes the 1-indexed level for a given integer XP total.
 * Uses the closed-form quadratic inverse with exact boundary verification so
 * IEEE-754 floating-point rounding never misclassifies exact thresholds.
 */
export function calculateLevelFromXp(rawXp: unknown): number {
  const safeXp = sanitizeNonNegativeInt(rawXp, MAX_SAFE_XP);
  // Solve 50 * (L^2 - L) <= safeXp => L = floor((1 + sqrt(1 + 4 * safeXp / 50)) / 2)
  let level = Math.max(
    1,
    Math.floor((1 + Math.sqrt(1 + (4 * safeXp) / XP_CURVE_HALF_STEP)) / 2)
  );

  while (getXpThresholdForLevel(level + 1) <= safeXp) {
    level += 1;
  }
  while (level > 1 && getXpThresholdForLevel(level) > safeXp) {
    level -= 1;
  }

  return level;
}

/**
 * Computes full XP & level progression telemetry for a given XP value.
 */
export function calculateLevelProgress(rawXp: unknown): LevelProgress {
  const totalXp = sanitizeNonNegativeInt(rawXp, MAX_SAFE_XP);
  const level = calculateLevelFromXp(totalXp);
  const currentLevelMinXp = getXpThresholdForLevel(level);
  const nextLevelMinXp = XP_CURVE_HALF_STEP * level * (level + 1);
  const xpIntoLevel = Math.max(0, totalXp - currentLevelMinXp);
  const xpRequiredForLevel = Math.max(
    XP_CURVE_STEP,
    nextLevelMinXp - currentLevelMinXp
  );
  const xpToNextLevel = Math.max(0, nextLevelMinXp - totalXp);
  const progressRatio = Math.min(
    1,
    Math.max(0, xpIntoLevel / xpRequiredForLevel)
  );
  const progressPct = Math.min(100, Math.floor(progressRatio * 100));

  return {
    totalXp,
    level,
    title: getLevelTitle(level),
    currentLevelMinXp,
    nextLevelMinXp,
    xpIntoLevel,
    xpRequiredForLevel,
    xpToNextLevel,
    progressPct,
    progressRatio,
  };
}

/**
 * Parses a Date, epoch millisecond number, or ISO string into a valid Date.
 * Returns null for invalid, non-finite, or empty inputs.
 */
export function parseValidUtcDate(input: unknown): Date | null {
  if (input instanceof Date) {
    return Number.isFinite(input.getTime()) ? new Date(input.getTime()) : null;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    const d = new Date(input);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;
    const ms = Date.parse(trimmed);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms);
  }
  return null;
}

/**
 * Returns the UTC calendar day key in `YYYY-MM-DD` format, or null if invalid.
 */
export function getUtcDayKey(dateInput: unknown): string | null {
  const d = parseValidUtcDate(dateInput);
  if (!d) return null;
  const year = String(d.getUTCFullYear()).padStart(4, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Validates a `YYYY-MM-DD` UTC day key and returns its integer day index
 * (days since 1970-01-01 UTC), or null if invalid (including Feb 30, month 13, etc.).
 */
export function parseUtcDayKeyToDayIndex(dayKey: unknown): number | null {
  if (typeof dayKey !== 'string') return null;
  const match = UTC_DAY_KEY_RE.exec(dayKey.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return Math.floor(utcMs / MS_PER_DAY);
}

/**
 * Returns the ISO-8601 UTC week period key in `YYYY-Www` format (Monday-start),
 * or null if invalid.
 */
export function getUtcWeekKey(dateInput: unknown): string | null {
  const d = parseValidUtcDate(dateInput);
  if (!d) return null;

  const utcMidnight = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  );
  const isoDay = utcMidnight.getUTCDay() || 7; // Monday=1 .. Sunday=7
  utcMidnight.setUTCDate(utcMidnight.getUTCDate() + 4 - isoDay); // Nearest Thursday

  const isoWeekYear = utcMidnight.getUTCFullYear();
  const yearStartMs = Date.UTC(isoWeekYear, 0, 1);
  const weekNumber = Math.ceil(
    ((utcMidnight.getTime() - yearStartMs) / MS_PER_DAY + 1) / 7
  );

  return `${String(isoWeekYear).padStart(4, '0')}-W${String(
    weekNumber
  ).padStart(2, '0')}`;
}

/**
 * Returns the UTC monthly period key in `YYYY-MM` format, or null if invalid.
 */
export function getUtcMonthKey(dateInput: unknown): string | null {
  const d = parseValidUtcDate(dateInput);
  if (!d) return null;
  const year = String(d.getUTCFullYear()).padStart(4, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Returns all three UTC period keys (`dayKey`, `weekKey`, `monthKey`), or null if invalid.
 */
export function getUtcPeriodKeys(dateInput: unknown): UtcPeriodKeys | null {
  const dayKey = getUtcDayKey(dateInput);
  const weekKey = getUtcWeekKey(dateInput);
  const monthKey = getUtcMonthKey(dateInput);
  if (!dayKey || !weekKey || !monthKey) return null;
  return { dayKey, weekKey, monthKey };
}

/**
 * Pure, deterministic UTC-based streak transition calculator.
 * Requires an explicit `referenceNow` timestamp so calculations never depend silently on system clock.
 *
 * Behavior:
 * - Invalid `activityDate` or invalid `referenceNow` => ignored without modifying streak state.
 * - Future `activityDate` (> `referenceNow` + 60s skew or future UTC day) => ignored.
 * - Older `activityDate` preceding `lastActiveDayUtc` => ignored without overwriting newer state.
 * - Same UTC day as `lastActiveDayUtc` => streak stays unchanged (multiple actions/day never stack).
 * - Next consecutive UTC day (`diffDays === 1`) => increments `currentStreak` by 1.
 * - Missed >= 1 full UTC day (`diffDays >= 2`) => resets `currentStreak` to 1 while preserving `longestStreak`.
 */
export function calculateStreakTransition(input: {
  currentStreak?: unknown;
  longestStreak?: unknown;
  lastActiveDayUtc?: unknown;
  activityDate: unknown;
  referenceNow: unknown;
}): StreakTransitionResult {
  const sanitizedCurrent = sanitizeNonNegativeInt(input.currentStreak, 100_000);
  const sanitizedLongest = Math.max(
    sanitizedCurrent,
    sanitizeNonNegativeInt(input.longestStreak, 100_000)
  );
  const priorLastDayIndex = parseUtcDayKeyToDayIndex(input.lastActiveDayUtc);
  const cleanPriorLastKey =
    priorLastDayIndex !== null
      ? (input.lastActiveDayUtc as string).trim()
      : null;

  const activityDate = parseValidUtcDate(input.activityDate);
  if (!activityDate) {
    return {
      currentStreak: sanitizedCurrent,
      longestStreak: sanitizedLongest,
      lastActiveDayUtc: cleanPriorLastKey,
      status: 'ignored_invalid_date',
      streakChanged: false,
      activityDayUtc: null,
    };
  }

  const activityDayKey = getUtcDayKey(activityDate)!;
  const activityDayIndex = parseUtcDayKeyToDayIndex(activityDayKey)!;

  const refNow = parseValidUtcDate(input.referenceNow);
  if (!refNow) {
    return {
      currentStreak: sanitizedCurrent,
      longestStreak: sanitizedLongest,
      lastActiveDayUtc: cleanPriorLastKey,
      status: 'ignored_invalid_date',
      streakChanged: false,
      activityDayUtc: activityDayKey,
    };
  }

  const refDayKey = getUtcDayKey(refNow)!;
  const refDayIndex = parseUtcDayKeyToDayIndex(refDayKey)!;

  if (
    activityDayIndex > refDayIndex ||
    activityDate.getTime() > refNow.getTime() + ALLOWED_FUTURE_SKEW_MS
  ) {
    return {
      currentStreak: sanitizedCurrent,
      longestStreak: sanitizedLongest,
      lastActiveDayUtc: cleanPriorLastKey,
      status: 'ignored_future_date',
      streakChanged: false,
      activityDayUtc: activityDayKey,
    };
  }

  if (priorLastDayIndex === null || sanitizedCurrent === 0) {
    const nextLongest = Math.max(sanitizedLongest, 1);
    return {
      currentStreak: 1,
      longestStreak: nextLongest,
      lastActiveDayUtc: activityDayKey,
      status: 'started',
      streakChanged: true,
      activityDayUtc: activityDayKey,
    };
  }

  const diffDays = activityDayIndex - priorLastDayIndex;

  if (diffDays < 0) {
    return {
      currentStreak: sanitizedCurrent,
      longestStreak: sanitizedLongest,
      lastActiveDayUtc: cleanPriorLastKey,
      status: 'ignored_older_date',
      streakChanged: false,
      activityDayUtc: activityDayKey,
    };
  }

  if (diffDays === 0) {
    return {
      currentStreak: sanitizedCurrent,
      longestStreak: sanitizedLongest,
      lastActiveDayUtc: activityDayKey,
      status: 'same_day',
      streakChanged: false,
      activityDayUtc: activityDayKey,
    };
  }

  if (diffDays === 1) {
    const nextStreak = sanitizedCurrent + 1;
    const nextLongest = Math.max(sanitizedLongest, nextStreak);
    return {
      currentStreak: nextStreak,
      longestStreak: nextLongest,
      lastActiveDayUtc: activityDayKey,
      status: 'incremented',
      streakChanged: true,
      activityDayUtc: activityDayKey,
    };
  }

  // diffDays >= 2: missed at least one full UTC day
  return {
    currentStreak: 1,
    longestStreak: Math.max(sanitizedLongest, 1),
    lastActiveDayUtc: activityDayKey,
    status: 'reset',
    streakChanged: sanitizedCurrent !== 1,
    activityDayUtc: activityDayKey,
  };
}

/**
 * Pure, deterministic read-only helper evaluating whether a stored streak is still active today,
 * awaiting today's activity (`at_risk`), or broken (`broken`) relative to `referenceNow`.
 */
export function evaluateStreakHealth(
  state: Pick<StreakState, 'currentStreak' | 'lastActiveDayUtc'>,
  referenceNow: unknown
): StreakDisplayHealth {
  const current = sanitizeNonNegativeInt(state.currentStreak, 100_000);
  const lastDayIdx = parseUtcDayKeyToDayIndex(state.lastActiveDayUtc);
  if (current === 0 || lastDayIdx === null) {
    return 'inactive';
  }
  const refDate = parseValidUtcDate(referenceNow);
  if (!refDate) return 'inactive';
  const refDayKey = getUtcDayKey(refDate);
  const refDayIdx = refDayKey ? parseUtcDayKeyToDayIndex(refDayKey) : null;
  if (refDayIdx === null) return 'inactive';

  const gap = refDayIdx - lastDayIdx;
  if (gap <= 0) return 'active_today';
  if (gap === 1) return 'at_risk';
  return 'broken';
}

/**
 * Impure real-time convenience wrapper around `calculateStreakTransition` using current clock time.
 * Prefer `calculateStreakTransition` with an explicit `referenceNow` for deterministic logic and tests.
 */
export function calculateStreakTransitionAtCurrentTime(input: {
  currentStreak?: unknown;
  longestStreak?: unknown;
  lastActiveDayUtc?: unknown;
  activityDate: unknown;
}): StreakTransitionResult {
  return calculateStreakTransition({
    ...input,
    referenceNow: new Date(),
  });
}

/**
 * Impure real-time convenience wrapper around `evaluateStreakHealth` using current clock time.
 * Prefer `evaluateStreakHealth` with an explicit `referenceNow` for deterministic logic and tests.
 */
export function evaluateCurrentStreakHealth(
  state: Pick<StreakState, 'currentStreak' | 'lastActiveDayUtc'>
): StreakDisplayHealth {
  return evaluateStreakHealth(state, new Date());
}

export const LEGACY_ACHIEVEMENT_BADGES: readonly LegacyAchievementBadgeDefinition[] =
  ACHIEVEMENT_BADGES.map((b) => ({
    id: b.id,
    slug: b.id.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    kind: 'ecopoints_tier' as const,
    thresholdPoints: b.thresholdPoints,
    description: b.description,
  }));

export const MILESTONE_BADGES: readonly MilestoneBadgeDefinition[] = [
  {
    id: 'First Specimen',
    slug: 'first-specimen',
    kind: 'milestone',
    category: 'scanner',
    description: 'Scanned and archived your first waste material specimen.',
    targetValue: 1,
    metricLabel: 'saved scan',
    evaluateProgress: (m) => m.totalScans,
  },
  {
    id: 'Taxonomy Explorer',
    slug: 'taxonomy-explorer',
    kind: 'milestone',
    category: 'scanner',
    description:
      'Classified specimens across at least 5 of the 11 CLEANWISE categories.',
    targetValue: 5,
    metricLabel: 'distinct categories',
    evaluateProgress: (m) =>
      Math.min(MAX_TAXONOMY_CATEGORY_COUNT, m.distinctScanCategories),
  },
  {
    id: 'E-Waste Guardian',
    slug: 'ewaste-guardian',
    kind: 'milestone',
    category: 'scanner',
    description:
      'Identified or reported hazardous household waste or lithium/electronic waste.',
    targetValue: 1,
    metricLabel: 'hazard/e-waste action',
    evaluateProgress: (m) => m.ewasteOrHazardActions,
  },
  {
    id: 'Gravimetric Researcher',
    slug: 'gravimetric-researcher',
    kind: 'milestone',
    category: 'science',
    description:
      'Finalized a completed mass-balance audit in the Research Laboratory.',
    targetValue: 1,
    metricLabel: 'completed lab audit',
    evaluateProgress: (m) => m.completedResearchAudits,
  },
  {
    id: 'Civic Mapper',
    slug: 'civic-mapper',
    kind: 'milestone',
    category: 'community',
    description:
      'Published a geotagged environmental observation on the WasteWatch map.',
    targetValue: 1,
    metricLabel: 'WasteWatch report',
    evaluateProgress: (m) => m.communityReportsCount,
  },
  {
    id: 'Seven-Day Eco Streak',
    slug: 'seven-day-eco-streak',
    kind: 'milestone',
    category: 'consistency',
    description:
      'Maintained a qualifying learning or circular action streak for 7 consecutive UTC days.',
    targetValue: 7,
    metricLabel: 'consecutive UTC days',
    evaluateProgress: (m) => Math.max(m.currentStreak, m.longestStreak),
  },
  {
    id: 'Quiz Scholar',
    slug: 'quiz-scholar',
    kind: 'milestone',
    category: 'learning',
    description:
      'Achieved 80% or higher on 3 environmental science knowledge quizzes.',
    targetValue: 3,
    metricLabel: 'high-score quizzes',
    evaluateProgress: (m) => m.highScoreQuizzesCount,
  },
];

export const ALL_BADGE_DEFINITIONS: readonly BadgeCatalogEntry[] = [
  ...LEGACY_ACHIEVEMENT_BADGES,
  ...MILESTONE_BADGES,
];

/**
 * Evaluates legacy EcoPoints achievement badges identically to `EcoChallengeHub`
 * and `firestore.rules` (`hasValidBadgesForPoints`).
 */
export function evaluateLegacyEcoPointBadges(ecoPoints: unknown): string[] {
  const safePoints = sanitizeNonNegativeInt(ecoPoints, MAX_LEGACY_ECOPOINTS);
  return ACHIEVEMENT_BADGES.filter(
    (badge) => safePoints >= badge.thresholdPoints
  ).map((badge) => badge.id);
}

/**
 * Sanitizes milestone metrics safely so negative/NaN/infinite inputs clamp to 0.
 */
export function normalizeMilestoneMetrics(
  input: MilestoneMetricsInput | null | undefined
): NormalizedMilestoneMetrics {
  const safe = input ?? {};
  const currentStreak = sanitizeNonNegativeInt(safe.currentStreak, 100_000);
  const longestStreak = Math.max(
    currentStreak,
    sanitizeNonNegativeInt(safe.longestStreak, 100_000)
  );
  return {
    totalScans: sanitizeNonNegativeInt(safe.totalScans, 1_000_000),
    distinctScanCategories: sanitizeNonNegativeInt(
      safe.distinctScanCategories,
      MAX_TAXONOMY_CATEGORY_COUNT
    ),
    ewasteOrHazardActions: sanitizeNonNegativeInt(
      safe.ewasteOrHazardActions,
      1_000_000
    ),
    completedResearchAudits: sanitizeNonNegativeInt(
      safe.completedResearchAudits,
      1_000_000
    ),
    communityReportsCount: sanitizeNonNegativeInt(
      safe.communityReportsCount,
      1_000_000
    ),
    currentStreak,
    longestStreak,
    passedQuizzesCount: sanitizeNonNegativeInt(
      safe.passedQuizzesCount,
      1_000_000
    ),
    highScoreQuizzesCount: sanitizeNonNegativeInt(
      safe.highScoreQuizzesCount,
      1_000_000
    ),
  };
}

/**
 * Evaluates eligibility and progress for all milestone badges without mutating any state.
 */
export function evaluateMilestoneBadges(
  metricsInput: MilestoneMetricsInput | null | undefined
): MilestoneBadgeEvaluation[] {
  const metrics = normalizeMilestoneMetrics(metricsInput);
  return MILESTONE_BADGES.map((badge) => {
    const rawCurrent = sanitizeNonNegativeInt(
      badge.evaluateProgress(metrics),
      1_000_000
    );
    const eligible = rawCurrent >= badge.targetValue;
    const clampedCurrent = Math.min(rawCurrent, badge.targetValue);
    const progressPct = Math.min(
      100,
      Math.floor((clampedCurrent / badge.targetValue) * 100)
    );
    return {
      id: badge.id,
      slug: badge.slug,
      description: badge.description,
      category: badge.category,
      eligible,
      currentValue: rawCurrent,
      targetValue: badge.targetValue,
      progressPct,
    };
  });
}

/**
 * Convenience helper returning only the IDs of eligible milestone badges.
 */
export function getEligibleMilestoneBadgeIds(
  metricsInput: MilestoneMetricsInput | null | undefined
): MilestoneBadgeId[] {
  return evaluateMilestoneBadges(metricsInput)
    .filter((entry) => entry.eligible)
    .map((entry) => entry.id);
}

/**
 * Computes deduplicated canonical EcoPoints directly from a challenge ID list
 * matching `ECO_CHALLENGES` and `firestore.rules` (`expectedEcoPoints`).
 */
export function calculateCanonicalEcoPoints(completedChallenges: unknown): {
  points: number;
  validChallengeIds: string[];
} {
  if (!Array.isArray(completedChallenges)) {
    return { points: 0, validChallengeIds: [] };
  }

  const seen = new Set<string>();
  const validChallengeIds: string[] = [];
  let points = 0;

  for (const rawId of completedChallenges) {
    if (typeof rawId !== 'string') continue;
    const id = rawId.trim();
    if (!seen.has(id) && CHALLENGE_POINT_MAP.has(id)) {
      seen.add(id);
      validChallengeIds.push(id);
      points += CHALLENGE_POINT_MAP.get(id)!;
    }
  }

  return { points, validChallengeIds };
}

/**
 * Safe, pure calculation helper for future migration from legacy EcoPoints to unified XP.
 *
 * Key guarantees:
 * - Never writes to Firestore or mutates input objects.
 * - Never assumes existing `ecoPoints` are already XP: explicitly separates `reportedEcoPoints`
 *   from `existingTotalXp` and guards against double-migration via `alreadyMigratedLegacyXp`.
 * - Recomputes canonical EcoPoints from valid unique `completedChallenges` when present,
 *   detecting corrupted/inflated `ecoPoints` values.
 * - Preserves all valid stored legacy badge IDs without silently discarding them, while explicitly
 *   distinguishing stored badges, canonical EcoPoints-eligible badges, and badge discrepancies.
 * - Caps baseline migrated XP at `MAX_LEGACY_ECOPOINTS * LEGACY_ECOPOINTS_TO_XP_RATIO` (975 XP).
 */
export function calculateLegacyEcoPointsMigration(
  input: LegacyEcoPointsMigrationInput
): LegacyEcoPointsMigrationResult {
  const profile = input?.profile ?? null;
  const rawChallenges =
    input.completedChallenges !== undefined
      ? input.completedChallenges
      : profile?.completedChallenges;
  const rawReportedPoints =
    input.ecoPoints !== undefined ? input.ecoPoints : profile?.ecoPoints;
  const rawBadges =
    input.badges !== undefined ? input.badges : profile?.badges;

  const reportedEcoPoints = sanitizeNonNegativeInt(
    rawReportedPoints,
    MAX_SAFE_XP
  );

  const hasChallengeArray = Array.isArray(rawChallenges);
  const { points: challengeSumPoints, validChallengeIds } =
    calculateCanonicalEcoPoints(rawChallenges);

  const canonicalEcoPoints = hasChallengeArray
    ? challengeSumPoints
    : Math.min(MAX_LEGACY_ECOPOINTS, reportedEcoPoints);

  const discrepancyReasons: LegacyMigrationDiscrepancyReason[] = [];
  if (reportedEcoPoints !== canonicalEcoPoints) {
    discrepancyReasons.push('points_mismatch');
  }
  if (
    hasChallengeArray &&
    (rawChallenges as unknown[]).length !== validChallengeIds.length
  ) {
    discrepancyReasons.push('challenge_list_duplicates_or_invalid');
  }
  if (
    profile?.loggedActionsCount !== undefined &&
    hasChallengeArray &&
    profile.loggedActionsCount !== validChallengeIds.length
  ) {
    discrepancyReasons.push('logged_actions_count_mismatch');
  }

  // Evaluate legacy badges compatibly without silently discarding valid stored IDs
  const eligibleLegacyBadges = evaluateLegacyEcoPointBadges(canonicalEcoPoints);
  const eligibleSet = new Set<string>(eligibleLegacyBadges);

  const hasStoredBadgesInput = rawBadges !== undefined;
  const existingStoredLegacyBadges: string[] = [];
  const storedBadgeSet = new Set<string>();
  const unrecognizedStoredBadges: string[] = [];
  const unrecognizedSet = new Set<string>();
  let hasMalformedOrDuplicateBadges = false;

  if (Array.isArray(rawBadges)) {
    for (const entry of rawBadges) {
      if (typeof entry !== 'string') {
        hasMalformedOrDuplicateBadges = true;
        continue;
      }
      const trimmed = entry.trim();
      if (!trimmed) {
        hasMalformedOrDuplicateBadges = true;
        continue;
      }
      if (VALID_LEGACY_BADGE_IDS.has(trimmed)) {
        if (storedBadgeSet.has(trimmed)) {
          hasMalformedOrDuplicateBadges = true;
        } else {
          storedBadgeSet.add(trimmed);
          existingStoredLegacyBadges.push(trimmed);
        }
      } else {
        hasMalformedOrDuplicateBadges = true;
        if (!unrecognizedSet.has(trimmed)) {
          unrecognizedSet.add(trimmed);
          unrecognizedStoredBadges.push(trimmed);
        }
      }
    }
  } else if (hasStoredBadgesInput) {
    hasMalformedOrDuplicateBadges = true;
  }

  const missingEligibleLegacyBadges = hasStoredBadgesInput
    ? eligibleLegacyBadges.filter((id) => !storedBadgeSet.has(id))
    : [];

  const extraStoredLegacyBadges = existingStoredLegacyBadges.filter(
    (id) => !eligibleSet.has(id)
  );

  if (missingEligibleLegacyBadges.length > 0) {
    discrepancyReasons.push('missing_eligible_badge');
  }
  if (extraStoredLegacyBadges.length > 0) {
    discrepancyReasons.push('stored_badge_without_canonical_points');
  }
  if (hasMalformedOrDuplicateBadges) {
    discrepancyReasons.push('unrecognized_or_malformed_badges');
  }

  // Preserve valid stored legacy badges + include all canonically eligible badges
  const preservedUnion = new Set<string>([
    ...existingStoredLegacyBadges,
    ...eligibleLegacyBadges,
  ]);
  const legacyBadgesPreserved = ACHIEVEMENT_BADGES.map((b) => b.id).filter(
    (id) => preservedUnion.has(id)
  );

  const badgeDiscrepancyDetected =
    missingEligibleLegacyBadges.length > 0 ||
    extraStoredLegacyBadges.length > 0 ||
    hasMalformedOrDuplicateBadges;

  const discrepancyDetected = discrepancyReasons.length > 0;

  const baselineXp = Math.min(
    MAX_LEGACY_ECOPOINTS * LEGACY_ECOPOINTS_TO_XP_RATIO,
    canonicalEcoPoints * LEGACY_ECOPOINTS_TO_XP_RATIO
  );

  const existingTotalXp = sanitizeNonNegativeInt(
    input.existingTotalXp,
    MAX_SAFE_XP
  );

  const priorMigratedXp = sanitizeNonNegativeInt(
    input.alreadyMigratedLegacyXp,
    MAX_LEGACY_ECOPOINTS * LEGACY_ECOPOINTS_TO_XP_RATIO
  );

  const alreadyMigrated =
    input.alreadyMigratedLegacyXp !== undefined &&
    input.alreadyMigratedLegacyXp !== null &&
    priorMigratedXp > 0;

  const xpDeltaToGrant = alreadyMigrated
    ? Math.max(0, baselineXp - priorMigratedXp)
    : baselineXp;

  const projectedTotalXp = sanitizeNonNegativeInt(
    existingTotalXp + xpDeltaToGrant,
    MAX_SAFE_XP
  );

  return {
    canonicalEcoPoints,
    reportedEcoPoints,
    validCompletedChallengeIds: validChallengeIds,
    discrepancyDetected,
    badgeDiscrepancyDetected,
    discrepancyReasons,
    baselineXp,
    xpDeltaToGrant,
    alreadyMigrated,
    existingTotalXp,
    projectedTotalXp,
    projectedLevel: calculateLevelProgress(projectedTotalXp),
    existingStoredLegacyBadges,
    eligibleLegacyBadges,
    legacyBadgesPreserved,
    missingEligibleLegacyBadges,
    extraStoredLegacyBadges,
    unrecognizedStoredBadges,
    conversionRatio: LEGACY_ECOPOINTS_TO_XP_RATIO,
  };
}

export type { ScannerWasteCategory };
