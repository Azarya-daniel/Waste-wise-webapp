import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Archive,
  ArrowRight,
  Award,
  BarChart3,
  CheckCircle2,
  FlaskConical,
  Info,
  Leaf,
  MapPin,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import {
  computeDashboardAnalytics,
  extractTimestampMs,
} from '../lib/dashboardAnalytics';
import { normalizeWasteCategory } from '../lib/wasteAnalysisSchema';
import type {
  ResearchRecord,
  SavedScanRecord,
  UserProgressProfile,
  WasteReportRecord,
  WasteSection,
} from '../types';

interface DashboardProps {
  user: User;
  userProfile: UserProgressProfile | null;
  scans: SavedScanRecord[];
  scansLoading: boolean;
  communityReports: WasteReportRecord[];
  researchRecords: ResearchRecord[];
  onNavigate: (section: WasteSection) => void;
  onOpenScanInScanner: (scan: SavedScanRecord) => void;
  onOpenWiseAi: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  user,
  userProfile,
  scans,
  scansLoading,
  communityReports,
  researchRecords,
  onNavigate,
  onOpenScanInScanner,
  onOpenWiseAi,
}) => {
  const [trendMode, setTrendMode] = useState<'weekly' | 'monthly'>('weekly');

  const analytics = useMemo(
    () =>
      computeDashboardAnalytics({
        scans,
        userProfile,
        communityReports,
        researchRecords,
        userUid: user.uid,
      }),
    [scans, userProfile, communityReports, researchRecords, user.uid]
  );

  const firstName = useMemo(() => {
    const rawName = userProfile?.displayName || user.displayName || '';
    const trimmed = rawName.trim();
    if (trimmed) {
      return trimmed.split(/\s+/)[0];
    }
    return user.email?.split('@')[0] || 'Researcher';
  }, [userProfile?.displayName, user.displayName, user.email]);

  const activeTrendSeries =
    trendMode === 'weekly' ? analytics.weeklyTrend : analytics.monthlyTrend;
  const maxTrendCount = Math.max(
    1,
    ...activeTrendSeries.map((item) => item.count)
  );

  const quickActions: Array<{
    id: string;
    label: string;
    detail: string;
    icon: React.ComponentType<{ className?: string }>;
    onClick: () => void;
  }> = [
    {
      id: 'scan',
      label: 'Start a Waste Scan',
      detail: 'Identify materials & resin codes',
      icon: ScanLine,
      onClick: () => onNavigate('intelligence'),
    },
    {
      id: 'explorer',
      label: 'Explore Waste Science',
      detail: 'Polymers, alloys & kinetics',
      icon: FlaskConical,
      onClick: () => onNavigate('explorer'),
    },
    {
      id: 'wiseai',
      label: 'Open Wise AI',
      detail: 'Ask environmental science questions',
      icon: Sparkles,
      onClick: onOpenWiseAi,
    },
    {
      id: 'wastewatch',
      label: 'View WasteWatch',
      detail: 'Community hotspots & live map',
      icon: MapPin,
      onClick: () => onNavigate('wastewatch'),
    },
    {
      id: 'ecochallenge',
      label: 'Continue EcoChallenges',
      detail: `${analytics.completedChallengesCount}/8 habits completed`,
      icon: Award,
      onClick: () => onNavigate('ecochallenge'),
    },
    {
      id: 'archive',
      label: 'Open Scan Archive',
      detail: `${analytics.totalScans} saved specimen${
        analytics.totalScans === 1 ? '' : 's'
      }`,
      icon: Archive,
      onClick: () => onNavigate('archive'),
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Welcome Banner */}
      <section className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
            Environmental Intelligence Workspace
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] dark:text-white">
            Welcome back, {firstName}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Every properly classified material preserves circular feedstock
            purity and keeps preventable methane and microplastics out of
            ecosystems. Track your verified scans, composition breakdowns, and
            field actions below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('intelligence')}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ScanLine className="w-4 h-4" />
            New Waste Scan
          </button>
          <button
            type="button"
            onClick={onOpenWiseAi}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-[#0F2138] dark:hover:bg-[#163052] border border-slate-200 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
            Ask Wise AI
          </button>
        </div>
      </section>

      {/* Overview KPI Strip (Strictly Real Stored Data) */}
      <section aria-label="Activity summary">
        {scansLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-32 rounded-xl bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Waste Scans
              </p>
              <p className="mt-2 font-mono tabular-nums text-3xl font-bold text-[#0B192C] dark:text-white">
                {analytics.totalScans}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {analytics.scansLast7Days} logged in the last 7 days
              </p>
            </div>

            <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Categories Identified
              </p>
              <p className="mt-2 font-mono tabular-nums text-3xl font-bold text-emerald-700 dark:text-emerald-300">
                {analytics.distinctCategoriesCount}
                <span className="text-base font-normal text-slate-400 dark:text-slate-500">
                  {' '}
                  / {analytics.totalTaxonomyCategories}
                </span>
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Distinct material streams analyzed
              </p>
            </div>

            <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Circular / Compostable
              </p>
              <p className="mt-2 font-mono tabular-nums text-3xl font-bold text-[#0B192C] dark:text-white">
                {analytics.recyclableOrCircularCount}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {analytics.compostableCount} organic ·{' '}
                {analytics.hazardousOrEwasteCount} hazard/e-waste
              </p>
            </div>

            <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                EcoChallenge &amp; Field Activity
              </p>
              <p className="mt-2 font-mono tabular-nums text-3xl font-bold text-emerald-700 dark:text-emerald-300">
                {analytics.ecoPoints}{' '}
                <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                  pts
                </span>
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {analytics.completedChallengesCount} challenges ·{' '}
                {analytics.researchRecordsCount} labs ·{' '}
                {analytics.userReportsCount} reports
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Main Analytics Grid: Category Distribution + Organic vs Inorganic + Trends */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Waste Category Distribution */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-5">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Taxonomy Breakdown
                </p>
                <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-0.5">
                  Waste Category Distribution
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {analytics.totalScans} saved item
                {analytics.totalScans === 1 ? '' : 's'}
              </span>
            </div>

            {analytics.totalScans === 0 ? (
              <div className="py-10 px-4 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-dashed border-slate-200 dark:border-[#243B5E] text-center">
                <BarChart3 className="w-6 h-6 text-emerald-700 dark:text-emerald-300 mx-auto mb-2" />
                <p className="text-sm font-medium text-[#0B192C] dark:text-white">
                  No saved scan classifications yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Category distribution bars will populate automatically from
                  your saved AI Waste Scanner specimens.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('intelligence')}
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white cursor-pointer"
                >
                  Scan first specimen
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                {analytics.categoryDistribution.map((item) => (
                  <div key={item.category}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#0B192C] dark:text-slate-100 truncate pr-3">
                        {item.category}
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                        {item.count} ({item.sharePct}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-[#0F2138] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-300"
                        style={{ width: `${Math.max(item.sharePct, 4)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Organic vs Inorganic Comparison */}
          <div className="mt-7 pt-5 border-t border-slate-100 dark:border-[#1E3252]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Organic vs. Inorganic &amp; Mixed Composition
              </h3>
            </div>

            {analytics.totalScans === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save scans to compare organic biodegradable streams against
                inorganic polymers, metals, glass, and composite materials.
              </p>
            ) : (
              <>
                <div className="h-3 rounded-full bg-slate-100 dark:bg-[#0F2138] overflow-hidden flex">
                  {analytics.natureBreakdown.map((seg) => {
                    if (seg.count === 0) return null;
                    const colorClass =
                      seg.nature === 'organic'
                        ? 'bg-emerald-600 dark:bg-emerald-400'
                        : seg.nature === 'inorganic'
                        ? 'bg-[#0B192C] dark:bg-sky-400'
                        : seg.nature === 'mixed'
                        ? 'bg-amber-500 dark:bg-amber-400'
                        : 'bg-slate-400 dark:bg-slate-500';
                    return (
                      <div
                        key={seg.nature}
                        title={`${seg.label}: ${seg.count} (${seg.sharePct}%)`}
                        className={`${colorClass} h-full transition-all duration-300`}
                        style={{ width: `${seg.sharePct}%` }}
                      />
                    );
                  })}
                </div>
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {analytics.natureBreakdown.map((seg) => {
                    const dotColor =
                      seg.nature === 'organic'
                        ? 'bg-emerald-600 dark:bg-emerald-400'
                        : seg.nature === 'inorganic'
                        ? 'bg-[#0B192C] dark:bg-sky-400'
                        : seg.nature === 'mixed'
                        ? 'bg-amber-500 dark:bg-amber-400'
                        : 'bg-slate-400 dark:bg-slate-500';
                    return (
                      <div
                        key={seg.nature}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-[#0F2138]"
                      >
                        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 truncate">
                          <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                          {seg.label}
                        </span>
                        <span className="font-mono font-semibold text-[#0B192C] dark:text-white tabular-nums">
                          {seg.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Weekly / Monthly Scan Trends & Estimated Impact */}
        <div className="lg:col-span-5 space-y-6">
          {/* Scan Activity Trends */}
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6">
            <div className="flex items-center justify-between gap-3 mb-5">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Activity Cadence
                </p>
                <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-0.5">
                  Scan Activity Trend
                </h2>
              </div>

              <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#243B5E] bg-slate-50 dark:bg-[#0F2138] p-0.5">
                <button
                  type="button"
                  onClick={() => setTrendMode('weekly')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    trendMode === 'weekly'
                      ? 'bg-white dark:bg-[#163052] text-[#0B192C] dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-[#0B192C] dark:hover:text-white'
                  }`}
                >
                  Weekly
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMode('monthly')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    trendMode === 'monthly'
                      ? 'bg-white dark:bg-[#163052] text-[#0B192C] dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-[#0B192C] dark:hover:text-white'
                  }`}
                >
                  Monthly
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-2 items-end h-36 pt-4">
              {activeTrendSeries.map((bucket) => {
                const heightPct =
                  bucket.count > 0
                    ? Math.max(18, Math.round((bucket.count / maxTrendCount) * 100))
                    : 6;
                return (
                  <div
                    key={bucket.key}
                    className={`flex flex-col items-center justify-end h-full ${
                      trendMode === 'monthly' ? 'col-span-1' : ''
                    }`}
                  >
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mb-1">
                      {bucket.count}
                    </span>
                    <div className="w-full max-w-[30px] flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-md transition-all duration-300 ${
                          bucket.count > 0
                            ? 'bg-emerald-600 dark:bg-emerald-400'
                            : 'bg-slate-200 dark:bg-[#163052]'
                        }`}
                        style={{ height: `${heightPct}%` }}
                        title={`${bucket.label}: ${bucket.count} scans`}
                      />
                    </div>
                    <span className="mt-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {bucket.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Transparent Environmental Impact Estimates */}
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6">
            <div className="flex items-start justify-between gap-2 mb-4">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Reference Diversion Estimate
                </p>
                <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-0.5">
                  Potential Impact Summary
                </h2>
              </div>
              <Leaf className="w-5 h-5 text-emerald-700 dark:text-emerald-300 shrink-0" />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F2138]">
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  CO₂e Avoided
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-[#0B192C] dark:text-white tabular-nums">
                  {analytics.estimatedImpact.co2eAvoidedKg}
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                    {' '}
                    kg
                  </span>
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F2138]">
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Energy Saved
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {analytics.estimatedImpact.energySavedMj}
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                    {' '}
                    MJ
                  </span>
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F2138]">
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Water Saved
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-[#0B192C] dark:text-white tabular-nums">
                  {analytics.estimatedImpact.waterSavedL}
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                    {' '}
                    L
                  </span>
                </p>
              </div>
            </div>

            {analytics.estimatedImpact.researchGravimetricMassKg > 0 && (
              <p className="mt-3 text-xs text-emerald-800 dark:text-emerald-300 font-medium tabular-nums">
                Measured Research Lab mass audited:{' '}
                {analytics.estimatedImpact.researchGravimetricMassKg} kg across{' '}
                {analytics.researchRecordsCount} record
                {analytics.researchRecordsCount === 1 ? '' : 's'}.
              </p>
            )}

            <div className="mt-3.5 flex items-start gap-2 text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
              <span>
                Illustrative per-item displacement estimates across{' '}
                {analytics.estimatedImpact.eligibleItemCount} circular-eligible
                saved scan
                {analytics.estimatedImpact.eligibleItemCount === 1 ? '' : 's'}{' '}
                modeled with EPA WARM v16 factors when diverted cleanly instead
                of landfilled.
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* AI Eco Insights + Quick Actions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* AI Eco Insights */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Actionable Material Guidance
              </p>
              <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-0.5">
                AI Eco Insights
              </h2>
            </div>
            <Sparkles className="w-5 h-5 text-emerald-700 dark:text-emerald-300" />
          </div>

          <div className="space-y-3">
            {analytics.insights.map((insight) => {
              const containerTone =
                insight.tone === 'emerald'
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-500/30'
                  : insight.tone === 'amber'
                  ? 'bg-amber-50/70 dark:bg-amber-950/35 border-amber-200 dark:border-amber-500/30'
                  : insight.tone === 'sky'
                  ? 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200 dark:border-sky-500/30'
                  : 'bg-slate-50 dark:bg-[#0F2138] border-slate-200 dark:border-[#243B5E]';

              return (
                <div
                  key={insight.id}
                  className={`p-4 rounded-xl border ${containerTone} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-[#0B192C] dark:text-white">
                      {insight.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {insight.body}
                    </p>
                  </div>
                  {insight.actionLabel && insight.actionTarget && (
                    <button
                      type="button"
                      onClick={() => {
                        if (insight.actionTarget === 'wiseai') {
                          onOpenWiseAi();
                        } else if (insight.actionTarget) {
                          onNavigate(insight.actionTarget);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#243B5E] text-xs font-semibold text-[#0B192C] dark:text-slate-100 hover:border-emerald-500 dark:hover:border-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
                    >
                      {insight.actionLabel}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Quick Actions Grid */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6">
          <div className="mb-5">
            <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Shortcuts
            </p>
            <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-0.5">
              Quick Actions
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={action.onClick}
                  className="text-left p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E] hover:border-emerald-500 dark:hover:border-emerald-400 transition-colors cursor-pointer flex items-start gap-3"
                >
                  <div className="w-8 h-8 rounded-lg bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0B192C] dark:text-white truncate">
                      {action.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {action.detail}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Recent Saved Scans */}
      <section className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Saved Specimens
            </p>
            <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-0.5">
              Recent Scan History
            </h2>
          </div>
          {analytics.totalScans > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('archive')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View Full Scan Archive
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {analytics.recentScans.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No scans saved yet. Any specimen you archive from the AI Waste
            Scanner will appear here for instant review.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {analytics.recentScans.map((scan) => {
              const cat = normalizeWasteCategory(scan.wasteCategory, {
                objectName: scan.objectName,
                material: scan.material,
                primaryMaterial: scan.primaryMaterial,
                secondaryMaterials: scan.secondaryMaterials,
                isComposite: scan.isComposite,
                subCategory: scan.subCategory,
                summary: scan.summary,
              });
              const createdMs = extractTimestampMs(scan.createdAt);
              const dateText = createdMs
                ? new Date(createdMs).toLocaleDateString([], {
                    month: 'short',
                    day: 'numeric',
                  })
                : 'Saved';

              return (
                <button
                  key={scan.id}
                  type="button"
                  onClick={() => onOpenScanInScanner(scan)}
                  className="text-left p-4 rounded-xl bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E] hover:border-emerald-500 dark:hover:border-emerald-400 transition-colors cursor-pointer flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
                      <span className="truncate">{cat}</span>
                      <span className="text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                        {dateText}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-semibold text-[#0B192C] dark:text-white mt-1 truncate">
                      {scan.objectName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {scan.primaryMaterial || scan.material}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      {scan.confidence} confidence
                    </span>
                    <span className="inline-flex items-center gap-1">
                      Inspect
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
