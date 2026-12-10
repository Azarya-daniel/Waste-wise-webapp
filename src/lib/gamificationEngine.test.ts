import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_BADGE_DEFINITIONS,
  LEGACY_ACHIEVEMENT_BADGES,
  LEVEL_TITLES,
  MAX_LEGACY_ECOPOINTS,
  MAX_SAFE_XP,
  MILESTONE_BADGES,
  calculateCanonicalEcoPoints,
  calculateLegacyEcoPointsMigration,
  calculateLevelFromXp,
  calculateLevelProgress,
  calculateStreakTransition,
  calculateStreakTransitionAtCurrentTime,
  evaluateCurrentStreakHealth,
  evaluateLegacyEcoPointBadges,
  evaluateMilestoneBadges,
  evaluateStreakHealth,
  getEligibleMilestoneBadgeIds,
  getLevelTitle,
  getUtcDayKey,
  getUtcMonthKey,
  getUtcPeriodKeys,
  getUtcWeekKey,
  getXpThresholdForLevel,
  parseUtcDayKeyToDayIndex,
  sanitizeNonNegativeInt,
} from './gamificationEngine.ts';
import { ACHIEVEMENT_BADGES, ECO_CHALLENGES } from './wastewiseData.ts';

test('XP & Level thresholds and titles cover Levels 1-10 and expand cleanly beyond Level 10', () => {
  const expectedBoundaries: Array<[number, number, string]> = [
    [1, 0, 'Eco Beginner'],
    [2, 100, 'Material Explorer'],
    [3, 300, 'Waste Analyst'],
    [4, 600, 'Circular Thinker'],
    [5, 1000, 'Eco Researcher'],
    [6, 1500, 'Environmental Innovator'],
    [7, 2100, 'Circular Engineer'],
    [8, 2800, 'Sustainability Leader'],
    [9, 3600, 'Biosphere Guardian'],
    [10, 4500, 'Eco Champion'],
    [11, 5500, 'Eco Champion · Tier 2'],
    [12, 6600, 'Eco Champion · Tier 3'],
  ];

  assert.equal(LEVEL_TITLES.length, 10);

  for (const [level, threshold, title] of expectedBoundaries) {
    assert.equal(getXpThresholdForLevel(level), threshold);
    assert.equal(getLevelTitle(level), title);
    assert.equal(calculateLevelFromXp(threshold), level);
    if (threshold > 0) {
      assert.equal(calculateLevelFromXp(threshold - 1), level - 1);
    }
  }
});

test('XP progress calculations compute exact deltas, integer XP, and safe bounds', () => {
  const p0 = calculateLevelProgress(0);
  assert.deepEqual(
    {
      totalXp: p0.totalXp,
      level: p0.level,
      title: p0.title,
      currentLevelMinXp: p0.currentLevelMinXp,
      nextLevelMinXp: p0.nextLevelMinXp,
      xpIntoLevel: p0.xpIntoLevel,
      xpRequiredForLevel: p0.xpRequiredForLevel,
      xpToNextLevel: p0.xpToNextLevel,
      progressPct: p0.progressPct,
    },
    {
      totalXp: 0,
      level: 1,
      title: 'Eco Beginner',
      currentLevelMinXp: 0,
      nextLevelMinXp: 100,
      xpIntoLevel: 0,
      xpRequiredForLevel: 100,
      xpToNextLevel: 100,
      progressPct: 0,
    }
  );

  const pMidL2 = calculateLevelProgress(150.9);
  assert.equal(pMidL2.totalXp, 150);
  assert.equal(pMidL2.level, 2);
  assert.equal(pMidL2.currentLevelMinXp, 100);
  assert.equal(pMidL2.nextLevelMinXp, 300);
  assert.equal(pMidL2.xpIntoLevel, 50);
  assert.equal(pMidL2.xpRequiredForLevel, 200);
  assert.equal(pMidL2.xpToNextLevel, 150);
  assert.equal(pMidL2.progressPct, 25);

  const pMidL5 = calculateLevelProgress(1200);
  assert.equal(pMidL5.level, 5);
  assert.equal(pMidL5.xpIntoLevel, 200);
  assert.equal(pMidL5.xpRequiredForLevel, 500);
  assert.equal(pMidL5.xpToNextLevel, 300);
  assert.equal(pMidL5.progressPct, 40);

  // Invalid, negative, and extreme values
  assert.equal(sanitizeNonNegativeInt(-500), 0);
  assert.equal(sanitizeNonNegativeInt(Number.NaN), 0);
  assert.equal(sanitizeNonNegativeInt(Number.POSITIVE_INFINITY), 0);
  assert.equal(sanitizeNonNegativeInt(Number.NEGATIVE_INFINITY), 0);
  assert.equal(sanitizeNonNegativeInt('1000'), 0);
  assert.equal(calculateLevelProgress(-99).level, 1);
  assert.equal(calculateLevelProgress(-99).totalXp, 0);

  const huge = calculateLevelProgress(Number.MAX_SAFE_INTEGER);
  assert.equal(huge.totalXp, MAX_SAFE_XP);
  assert.ok(huge.level > 10);
  assert.ok(huge.nextLevelMinXp > huge.totalXp);
  assert.ok(huge.xpToNextLevel > 0);
});

test('UTC period keys handle midnight rollovers, timezone offsets, ISO weeks, and invalid dates', () => {
  // UTC midnight boundary
  assert.equal(getUtcDayKey('2026-12-06T23:59:59.999Z'), '2026-12-06');
  assert.equal(getUtcDayKey('2026-12-07T00:00:00.000Z'), '2026-12-07');

  // Offset conversion into UTC day
  assert.equal(getUtcDayKey('2026-12-06T22:00:00-05:00'), '2026-12-07');

  // ISO-8601 week boundaries across year edges
  assert.equal(getUtcWeekKey('2025-12-29T12:00:00Z'), '2026-W01');
  assert.equal(getUtcWeekKey('2026-01-04T23:59:59Z'), '2026-W01');
  assert.equal(getUtcWeekKey('2026-01-05T00:00:00Z'), '2026-W02');
  assert.equal(getUtcWeekKey('2023-01-01T12:00:00Z'), '2022-W52');

  // Monthly boundary
  assert.equal(getUtcMonthKey('2026-12-31T23:59:59Z'), '2026-12');
  assert.equal(getUtcMonthKey('2027-01-01T00:00:00Z'), '2027-01');

  // Combined period keys
  assert.deepEqual(getUtcPeriodKeys('2026-12-06T15:00:00Z'), {
    dayKey: '2026-12-06',
    weekKey: '2026-W49',
    monthKey: '2026-12',
  });

  // Strict calendar validation on day keys
  assert.ok(parseUtcDayKeyToDayIndex('2024-02-29') !== null); // Leap year
  assert.equal(parseUtcDayKeyToDayIndex('2026-02-29'), null); // Non-leap year
  assert.equal(parseUtcDayKeyToDayIndex('2026-13-01'), null);
  assert.equal(parseUtcDayKeyToDayIndex('invalid'), null);

  // Invalid date inputs
  assert.equal(getUtcDayKey(''), null);
  assert.equal(getUtcDayKey('not-a-date'), null);
  assert.equal(getUtcWeekKey(Number.NaN), null);
  assert.equal(getUtcMonthKey(new Date('invalid')), null);
  assert.equal(getUtcPeriodKeys(null), null);
});

test('Streak transitions handle start, same-day idempotency, consecutive days, missed-day resets, and longest preservation', () => {
  const refNow = '2026-12-10T18:00:00Z';

  // 1. First qualifying activity
  const s1 = calculateStreakTransition({
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDayUtc: null,
    activityDate: '2026-12-01T01:00:00Z',
    referenceNow: refNow,
  });
  assert.equal(s1.status, 'started');
  assert.equal(s1.currentStreak, 1);
  assert.equal(s1.longestStreak, 1);
  assert.equal(s1.lastActiveDayUtc, '2026-12-01');
  assert.equal(s1.streakChanged, true);

  // 2. Multiple activities on the same UTC day must NOT increment streak
  const sSameDay = calculateStreakTransition({
    ...s1,
    activityDate: '2026-12-01T23:59:59Z',
    referenceNow: refNow,
  });
  assert.equal(sSameDay.status, 'same_day');
  assert.equal(sSameDay.currentStreak, 1);
  assert.equal(sSameDay.longestStreak, 1);
  assert.equal(sSameDay.streakChanged, false);

  // 3. Consecutive UTC days (including 2-second midnight crossover)
  const s2 = calculateStreakTransition({
    ...sSameDay,
    activityDate: '2026-12-02T00:00:01Z',
    referenceNow: refNow,
  });
  assert.equal(s2.status, 'incremented');
  assert.equal(s2.currentStreak, 2);
  assert.equal(s2.longestStreak, 2);
  assert.equal(s2.streakChanged, true);

  const s3 = calculateStreakTransition({
    ...s2,
    activityDate: '2026-12-03T12:00:00Z',
    referenceNow: refNow,
  });
  assert.equal(s3.currentStreak, 3);
  assert.equal(s3.longestStreak, 3);

  // 4. Missed a full UTC day (skip Dec 4, active Dec 5) => reset to 1, preserve longestStreak = 3
  const sReset = calculateStreakTransition({
    ...s3,
    activityDate: '2026-12-05T09:00:00Z',
    referenceNow: refNow,
  });
  assert.equal(sReset.status, 'reset');
  assert.equal(sReset.currentStreak, 1);
  assert.equal(sReset.longestStreak, 3);
  assert.equal(sReset.lastActiveDayUtc, '2026-12-05');
  assert.equal(sReset.streakChanged, true);

  // 5. Invalid, future, and out-of-order older dates are safely ignored
  const sInvalid = calculateStreakTransition({
    ...sReset,
    activityDate: 'invalid-date',
    referenceNow: refNow,
  });
  assert.equal(sInvalid.status, 'ignored_invalid_date');
  assert.equal(sInvalid.currentStreak, 1);
  assert.equal(sInvalid.longestStreak, 3);

  const sFutureDay = calculateStreakTransition({
    ...sReset,
    activityDate: '2026-12-11T00:00:00Z',
    referenceNow: refNow,
  });
  assert.equal(sFutureDay.status, 'ignored_future_date');
  assert.equal(sFutureDay.lastActiveDayUtc, '2026-12-05');

  const sFutureSameDay = calculateStreakTransition({
    ...sReset,
    activityDate: '2026-12-10T20:00:00Z',
    referenceNow: refNow,
  });
  assert.equal(sFutureSameDay.status, 'ignored_future_date');

  const sOlder = calculateStreakTransition({
    ...sReset,
    activityDate: '2026-12-02T10:00:00Z',
    referenceNow: refNow,
  });
  assert.equal(sOlder.status, 'ignored_older_date');
  assert.equal(sOlder.lastActiveDayUtc, '2026-12-05');

  // 6. Invalid/missing referenceNow is ignored deterministically without touching system clock
  const sInvalidRef = calculateStreakTransition({
    ...sReset,
    activityDate: '2026-12-06T12:00:00Z',
    referenceNow: undefined,
  });
  assert.equal(sInvalidRef.status, 'ignored_invalid_date');
  assert.equal(sInvalidRef.currentStreak, 1);
  assert.equal(sInvalidRef.lastActiveDayUtc, '2026-12-05');

  // 7. Streak display health helper
  assert.equal(
    evaluateStreakHealth(
      { currentStreak: 3, lastActiveDayUtc: '2026-12-10' },
      refNow
    ),
    'active_today'
  );
  assert.equal(
    evaluateStreakHealth(
      { currentStreak: 3, lastActiveDayUtc: '2026-12-09' },
      refNow
    ),
    'at_risk'
  );
  assert.equal(
    evaluateStreakHealth(
      { currentStreak: 3, lastActiveDayUtc: '2026-12-08' },
      refNow
    ),
    'broken'
  );
  assert.equal(
    evaluateStreakHealth({ currentStreak: 0, lastActiveDayUtc: null }, refNow),
    'inactive'
  );
  assert.equal(
    evaluateStreakHealth(
      { currentStreak: 3, lastActiveDayUtc: '2026-12-10' },
      undefined
    ),
    'inactive'
  );
});

test('Real-time streak convenience wrappers handle valid, invalid, and inactive states cleanly', () => {
  const now = new Date();
  const todayUtcKey = getUtcDayKey(now);
  assert.ok(todayUtcKey !== null);

  // Valid activity produces a valid transition
  const started = calculateStreakTransitionAtCurrentTime({
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDayUtc: null,
    activityDate: now,
  });
  assert.equal(started.status, 'started');
  assert.equal(started.currentStreak, 1);
  assert.equal(started.longestStreak, 1);
  assert.equal(started.lastActiveDayUtc, todayUtcKey);
  assert.equal(started.streakChanged, true);

  // Invalid activity date is safely ignored without modifying existing streak state
  const invalid = calculateStreakTransitionAtCurrentTime({
    currentStreak: 4,
    longestStreak: 7,
    lastActiveDayUtc: '2026-12-01',
    activityDate: 'not-a-valid-date',
  });
  assert.equal(invalid.status, 'ignored_invalid_date');
  assert.equal(invalid.currentStreak, 4);
  assert.equal(invalid.longestStreak, 7);
  assert.equal(invalid.lastActiveDayUtc, '2026-12-01');
  assert.equal(invalid.streakChanged, false);
  assert.equal(invalid.activityDayUtc, null);

  // Valid current streak active today returns 'active_today'
  assert.equal(
    evaluateCurrentStreakHealth({
      currentStreak: 3,
      lastActiveDayUtc: todayUtcKey,
    }),
    'active_today'
  );

  // Inactive streak returns 'inactive'
  assert.equal(
    evaluateCurrentStreakHealth({
      currentStreak: 0,
      lastActiveDayUtc: null,
    }),
    'inactive'
  );
});

test('Badge catalog preserves all 4 legacy badges and evaluates all 7 milestone badges accurately', () => {
  assert.equal(LEGACY_ACHIEVEMENT_BADGES.length, ACHIEVEMENT_BADGES.length);
  assert.deepEqual(
    LEGACY_ACHIEVEMENT_BADGES.map((b) => [b.id, b.thresholdPoints]),
    ACHIEVEMENT_BADGES.map((b) => [b.id, b.thresholdPoints])
  );

  assert.equal(MILESTONE_BADGES.length, 7);
  assert.equal(ALL_BADGE_DEFINITIONS.length, 11);

  assert.deepEqual(evaluateLegacyEcoPointBadges(99), []);
  assert.deepEqual(evaluateLegacyEcoPointBadges(350), [
    'Polymer Detective',
    'Circular Steward',
  ]);
  assert.deepEqual(evaluateLegacyEcoPointBadges(99999), [
    'Polymer Detective',
    'Circular Steward',
    'Field Observer',
    'Zero-Waste Researcher',
  ]);

  // Empty / invalid metrics unlock nothing
  assert.deepEqual(
    getEligibleMilestoneBadgeIds({
      totalScans: -5,
      distinctScanCategories: Number.NaN,
      longestStreak: 0,
    }),
    []
  );

  // Partial progress check
  const partial = evaluateMilestoneBadges({
    totalScans: 2,
    distinctScanCategories: 3,
    ewasteOrHazardActions: 0,
    completedResearchAudits: 1,
    communityReportsCount: 0,
    currentStreak: 2,
    longestStreak: 7,
    highScoreQuizzesCount: 2,
  });

  const byId = new Map(partial.map((b) => [b.id, b]));
  assert.equal(byId.get('First Specimen')?.eligible, true);
  assert.equal(byId.get('Taxonomy Explorer')?.eligible, false);
  assert.equal(byId.get('Taxonomy Explorer')?.progressPct, 60);
  assert.equal(byId.get('Gravimetric Researcher')?.eligible, true);
  assert.equal(byId.get('Seven-Day Eco Streak')?.eligible, true);
  assert.equal(byId.get('Quiz Scholar')?.eligible, false);

  // Full unlock
  assert.equal(
    getEligibleMilestoneBadgeIds({
      totalScans: 10,
      distinctScanCategories: 5,
      ewasteOrHazardActions: 1,
      completedResearchAudits: 1,
      communityReportsCount: 1,
      currentStreak: 7,
      highScoreQuizzesCount: 3,
    }).length,
    7
  );
});

test('Legacy EcoPoints migration helper safely converts EcoPoints without double-counting or trusting tampered values', () => {
  assert.equal(MAX_LEGACY_ECOPOINTS, 975);
  assert.equal(ECO_CHALLENGES.length, 8);

  // Canonical deduplication and unknown ID filtering
  const canonical = calculateCanonicalEcoPoints([
    'zero-single-pet-week',
    'zero-single-pet-week',
    'resin-audit-home',
    'unknown-challenge-id',
  ]);
  assert.equal(canonical.points, 220);
  assert.deepEqual(canonical.validChallengeIds, [
    'zero-single-pet-week',
    'resin-audit-home',
  ]);

  // Standard clean migration on a legacy profile
  const cleanMigration = calculateLegacyEcoPointsMigration({
    profile: {
      uid: 'user_1',
      displayName: 'Test User',
      ecoPoints: 310,
      completedChallenges: [
        'zero-single-pet-week',
        'resin-audit-home',
        'clean-dry-prep',
      ],
      badges: ['Polymer Detective', 'Circular Steward'],
      loggedActionsCount: 3,
    },
    existingTotalXp: 100,
  });

  assert.equal(cleanMigration.canonicalEcoPoints, 310);
  assert.equal(cleanMigration.discrepancyDetected, false);
  assert.equal(cleanMigration.badgeDiscrepancyDetected, false);
  assert.deepEqual(cleanMigration.discrepancyReasons, []);
  assert.equal(cleanMigration.baselineXp, 310);
  assert.equal(cleanMigration.xpDeltaToGrant, 310);
  assert.equal(cleanMigration.alreadyMigrated, false);
  assert.equal(cleanMigration.projectedTotalXp, 410);
  assert.equal(cleanMigration.projectedLevel.level, 3);
  assert.deepEqual(cleanMigration.existingStoredLegacyBadges, [
    'Polymer Detective',
    'Circular Steward',
  ]);
  assert.deepEqual(cleanMigration.eligibleLegacyBadges, [
    'Polymer Detective',
    'Circular Steward',
  ]);
  assert.deepEqual(cleanMigration.legacyBadgesPreserved, [
    'Polymer Detective',
    'Circular Steward',
  ]);
  assert.deepEqual(cleanMigration.missingEligibleLegacyBadges, []);
  assert.deepEqual(cleanMigration.extraStoredLegacyBadges, []);
  assert.deepEqual(cleanMigration.unrecognizedStoredBadges, []);

  // Valid stored legacy badges are preserved even when canonical points are lower, with discrepancy flagged
  const extraStoredBadgeMigration = calculateLegacyEcoPointsMigration({
    profile: {
      ecoPoints: 0,
      completedChallenges: [],
      badges: ['Field Observer'],
      loggedActionsCount: 0,
    },
  });
  assert.deepEqual(extraStoredBadgeMigration.existingStoredLegacyBadges, [
    'Field Observer',
  ]);
  assert.deepEqual(extraStoredBadgeMigration.eligibleLegacyBadges, []);
  assert.deepEqual(extraStoredBadgeMigration.legacyBadgesPreserved, [
    'Field Observer',
  ]);
  assert.deepEqual(extraStoredBadgeMigration.extraStoredLegacyBadges, [
    'Field Observer',
  ]);
  assert.equal(extraStoredBadgeMigration.badgeDiscrepancyDetected, true);
  assert.equal(extraStoredBadgeMigration.discrepancyDetected, true);
  assert.ok(
    extraStoredBadgeMigration.discrepancyReasons.includes(
      'stored_badge_without_canonical_points'
    )
  );

  // Missing eligible badge & unrecognized/duplicate stored badges are separated and reported
  const mixedBadgeDiscrepancy = calculateLegacyEcoPointsMigration({
    profile: {
      ecoPoints: 310,
      completedChallenges: [
        'zero-single-pet-week',
        'resin-audit-home',
        'clean-dry-prep',
      ],
      badges: [
        'Polymer Detective',
        'Polymer Detective',
        'Unknown Legacy Badge',
      ],
      loggedActionsCount: 3,
    },
  });
  assert.deepEqual(mixedBadgeDiscrepancy.existingStoredLegacyBadges, [
    'Polymer Detective',
  ]);
  assert.deepEqual(mixedBadgeDiscrepancy.eligibleLegacyBadges, [
    'Polymer Detective',
    'Circular Steward',
  ]);
  assert.deepEqual(mixedBadgeDiscrepancy.legacyBadgesPreserved, [
    'Polymer Detective',
    'Circular Steward',
  ]);
  assert.deepEqual(mixedBadgeDiscrepancy.missingEligibleLegacyBadges, [
    'Circular Steward',
  ]);
  assert.deepEqual(mixedBadgeDiscrepancy.unrecognizedStoredBadges, [
    'Unknown Legacy Badge',
  ]);
  assert.equal(mixedBadgeDiscrepancy.badgeDiscrepancyDetected, true);
  assert.ok(
    mixedBadgeDiscrepancy.discrepancyReasons.includes('missing_eligible_badge')
  );
  assert.ok(
    mixedBadgeDiscrepancy.discrepancyReasons.includes(
      'unrecognized_or_malformed_badges'
    )
  );

  // Tampered/inflated ecoPoints in profile are ignored in favor of valid completedChallenges
  const tamperedMigration = calculateLegacyEcoPointsMigration({
    profile: {
      ecoPoints: 99999,
      completedChallenges: ['resin-audit-home'],
    },
  });
  assert.equal(tamperedMigration.canonicalEcoPoints, 100);
  assert.equal(tamperedMigration.discrepancyDetected, true);
  assert.ok(tamperedMigration.discrepancyReasons.includes('points_mismatch'));
  assert.equal(tamperedMigration.xpDeltaToGrant, 100);

  // Idempotent repeat migration does NOT double-grant XP
  const repeatMigration = calculateLegacyEcoPointsMigration({
    profile: {
      ecoPoints: 310,
      completedChallenges: [
        'zero-single-pet-week',
        'resin-audit-home',
        'clean-dry-prep',
      ],
    },
    existingTotalXp: 410,
    alreadyMigratedLegacyXp: 310,
  });
  assert.equal(repeatMigration.alreadyMigrated, true);
  assert.equal(repeatMigration.xpDeltaToGrant, 0);
  assert.equal(repeatMigration.projectedTotalXp, 410);
});
