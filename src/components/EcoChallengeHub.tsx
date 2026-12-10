import React, { useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Award, CheckCircle2, Circle } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { calculateLevelProgress } from '../lib/gamificationEngine';
import { ACHIEVEMENT_BADGES, ECO_CHALLENGES } from '../lib/wastewiseData';
import type { UserProgressProfile } from '../types';

interface EcoChallengeHubProps {
  user: User | null;
  onSignIn: () => void;
  profile: UserProgressProfile | null;
}

const VALID_CHALLENGE_IDS = new Set(ECO_CHALLENGES.map((c) => c.id));

export const EcoChallengeHub: React.FC<EcoChallengeHubProps> = ({
  user,
  onSignIn,
  profile,
}) => {
  const [pillarFilter, setPillarFilter] = useState<string>('All');
  const [localCompleted, setLocalCompleted] = useState<string[]>([]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const updatingLockRef = useRef(false);

  const rawCompleted = user
    ? profile?.completedChallenges || []
    : localCompleted;
  const completedIds = Array.from(
    new Set(rawCompleted.filter((id) => VALID_CHALLENGE_IDS.has(id)))
  );

  const totalPoints = ECO_CHALLENGES.reduce(
    (sum, c) => (completedIds.includes(c.id) ? sum + c.points : sum),
    0
  );

  const unlockedBadges = ACHIEVEMENT_BADGES.filter(
    (b) => totalPoints >= b.thresholdPoints
  );
  const levelProgress = calculateLevelProgress(totalPoints);

  const pillars = ['All', 'Reduce', 'Reuse', 'Recycle', 'Science Audit', 'Community'];
  const visibleChallenges =
    pillarFilter === 'All'
      ? ECO_CHALLENGES
      : ECO_CHALLENGES.filter((c) => c.pillar === pillarFilter);

  const toggleChallenge = async (challengeId: string) => {
    if (!VALID_CHALLENGE_IDS.has(challengeId) || updatingLockRef.current) return;
    setSyncError(null);

    const alreadyDone = completedIds.includes(challengeId);
    const nextCompleted = Array.from(
      new Set(
        alreadyDone
          ? completedIds.filter((id) => id !== challengeId)
          : [...completedIds, challengeId]
      )
    );

    if (!user) {
      setLocalCompleted(nextCompleted);
      return;
    }

    const nextPoints = ECO_CHALLENGES.reduce(
      (sum, c) => (nextCompleted.includes(c.id) ? sum + c.points : sum),
      0
    );
    const nextBadges = ACHIEVEMENT_BADGES.filter(
      (b) => nextPoints >= b.thresholdPoints
    ).map((b) => b.id);

    updatingLockRef.current = true;
    setUpdatingId(challengeId);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        ecoPoints: nextPoints,
        completedChallenges: nextCompleted,
        badges: nextBadges,
        loggedActionsCount: nextCompleted.length,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      } catch {
        setSyncError(
          'Unable to save challenge progress right now. Please try again.'
        );
      }
    } finally {
      updatingLockRef.current = false;
      setUpdatingId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
        <div className="max-w-3xl">
          <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-2">
            Core Feature 03 · Measurable Source Reduction &amp; Civic Action
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B192C] dark:text-white">
            EcoChallenge
          </h1>
          <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Commit to verified waste-reduction, contamination-prevention, and
            citizen-science milestones. Every action explains the underlying
            environmental physics or chemistry.
          </p>
        </div>

        {!user && (
          <button
            type="button"
            onClick={onSignIn}
            className="px-4 py-2.5 bg-[#0B192C] dark:bg-emerald-600 hover:bg-emerald-700 dark:hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign In to Sync Progress
          </button>
        )}
      </div>

      {syncError && (
        <div className="mb-6 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-800 dark:text-rose-200">
          {syncError}
        </div>
      )}

      {/* Progress & Badges Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-8">
        <div className="lg:col-span-5 bg-slate-50 dark:bg-[#0B192C] text-[#0B192C] dark:text-white rounded-xl p-6 border border-slate-200 dark:border-[#1E3252] transition-colors flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                EcoPoints &amp; Level Progress
              </p>
              <span className="text-xs font-mono font-semibold text-[#0B192C] dark:text-emerald-200 tabular-nums">
                Lv. {levelProgress.level} · {levelProgress.title}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-3">
              <span className="font-mono tabular-nums text-4xl font-bold">
                {totalPoints}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-300 tabular-nums">
                EcoPoints ({levelProgress.totalXp} XP) ·{' '}
                {ECO_CHALLENGES.reduce((s, c) => s + c.points, 0)} max pts
              </span>
            </div>
            <div className="mt-4 h-2.5 bg-slate-200 dark:bg-[#162B47] rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full transition-all duration-200"
                style={{
                  width: `${levelProgress.progressPct}%`,
                }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                {levelProgress.xpIntoLevel}/{levelProgress.xpRequiredForLevel} XP in level
              </span>
              <span>
                {levelProgress.xpToNextLevel} XP to Lv. {levelProgress.level + 1}
              </span>
            </div>
          </div>
          <p className="pt-3 border-t border-slate-200 dark:border-[#1E3252] text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            {completedIds.length} of {ECO_CHALLENGES.length} challenges
            completed · {unlockedBadges.length} badges unlocked
          </p>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 transition-colors">
          <h2 className="font-display text-base font-semibold text-[#0B192C] dark:text-white mb-3">
            Achievement Badges
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ACHIEVEMENT_BADGES.map((badge) => {
              const earned = totalPoints >= badge.thresholdPoints;
              return (
                <div
                  key={badge.id}
                  className={`p-3.5 rounded-lg border flex items-start gap-3 transition-colors ${
                    earned
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-500/40 text-[#0B192C] dark:text-emerald-100'
                      : 'bg-slate-50 dark:bg-[#0F2138] border-slate-200 dark:border-[#1E3252] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Award
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      earned ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <div>
                    <div className="text-xs font-semibold">
                      {badge.id}{' '}
                      <span className="font-mono font-normal">
                        ({badge.thresholdPoints} pts)
                      </span>
                    </div>
                    <div className="text-[11px] mt-0.5">{badge.description}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filter Segmented Bar */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-[#0B192C] border border-transparent dark:border-[#1E3252] rounded-lg overflow-x-auto mb-6 w-fit max-w-full transition-colors">
        {pillars.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPillarFilter(p)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              pillarFilter === p
                ? 'bg-white dark:bg-[#132642] text-[#0B192C] dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#0B192C] dark:hover:text-white'
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      {/* Challenges Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {visibleChallenges.map((item) => {
          const done = completedIds.includes(item.id);
          const busy = updatingId === item.id;
          return (
            <div
              key={item.id}
              className={`bg-white dark:bg-[#0B192C] border rounded-xl p-6 flex flex-col justify-between transition-colors ${
                done
                  ? 'border-emerald-500 bg-emerald-50/20 dark:border-emerald-400/60 dark:bg-emerald-950/25'
                  : 'border-slate-200 dark:border-[#1E3252]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs font-mono mb-2">
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    {item.pillar}
                  </span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-400">
                    +{item.points} pts
                  </span>
                </div>
                <h3 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.scientificRationale}
                </p>
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  <strong className="text-[#0B192C] dark:text-slate-200">Verification:</strong>{' '}
                  {item.verificationStep}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-[#1E3252] flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleChallenge(item.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                    done
                      ? 'bg-emerald-700 dark:bg-emerald-600 text-white hover:bg-emerald-800 dark:hover:bg-emerald-500'
                      : 'bg-slate-100 dark:bg-[#0F2138] text-[#0B192C] dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-[#163052]'
                  }`}
                >
                  {done ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Completed
                    </>
                  ) : (
                    <>
                      <Circle className="w-4 h-4" />
                      Mark Action Complete
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
