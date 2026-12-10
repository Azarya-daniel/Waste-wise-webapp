import { IMPACT_FACTORS } from './wastewiseData';
import {
  normalizeResinCode,
  normalizeWasteCategory,
  normalizeWasteNature,
  SCANNER_WASTE_CATEGORIES,
  type ScannerWasteCategory,
} from './wasteAnalysisSchema';
import type {
  ResearchRecord,
  SavedScanRecord,
  UserProgressProfile,
  WasteNature,
  WasteReportRecord,
} from '../types';

export interface CategoryDistributionItem {
  category: ScannerWasteCategory;
  shortLabel: string;
  count: number;
  sharePct: number;
}

export interface NatureComparisonItem {
  nature: WasteNature;
  label: string;
  count: number;
  sharePct: number;
}

export interface TrendBucketItem {
  key: string;
  label: string;
  count: number;
}

export interface EcoInsightItem {
  id: string;
  title: string;
  body: string;
  tone: 'emerald' | 'amber' | 'sky' | 'neutral';
  actionLabel?: string;
  actionTarget?: 'intelligence' | 'explorer' | 'ecochallenge' | 'wastewatch' | 'research' | 'archive' | 'wiseai';
}

export interface EstimatedDiversionImpact {
  eligibleItemCount: number;
  co2eAvoidedKg: number;
  energySavedMj: number;
  waterSavedL: number;
  researchGravimetricMassKg: number;
}

export interface DashboardAnalytics {
  totalScans: number;
  distinctCategoriesCount: number;
  totalTaxonomyCategories: number;
  recyclableOrCircularCount: number;
  compostableCount: number;
  hazardousOrEwasteCount: number;
  compositeCount: number;
  scansLast7Days: number;
  ecoPoints: number;
  completedChallengesCount: number;
  unlockedBadgesCount: number;
  userReportsCount: number;
  researchRecordsCount: number;
  categoryDistribution: CategoryDistributionItem[];
  natureBreakdown: NatureComparisonItem[];
  weeklyTrend: TrendBucketItem[];
  monthlyTrend: TrendBucketItem[];
  estimatedImpact: EstimatedDiversionImpact;
  insights: EcoInsightItem[];
  recentScans: SavedScanRecord[];
}

const SHORT_CATEGORY_LABELS: Record<ScannerWasteCategory, string> = {
  'Organic / Biodegradable Waste': 'Organic',
  'Plastic Waste': 'Plastics',
  'Paper and Cardboard': 'Paper & Fiber',
  'Glass Waste': 'Glass',
  'Metal Waste': 'Metals',
  'Electronic Waste': 'E-Waste',
  'Textile Waste': 'Textiles',
  'Hazardous Household Waste': 'Hazardous',
  'Rubber Waste': 'Rubber',
  'Mixed / Composite Waste': 'Composite',
  'Other / Uncertain Waste': 'Other / Uncertain',
};

export function extractTimestampMs(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? value : value * 1000;
  }
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.getTime() : null;
  }
  if (typeof value === 'object') {
    const record = value as {
      seconds?: unknown;
      toMillis?: () => number;
    };
    if (typeof record.toMillis === 'function') {
      try {
        const ms = record.toMillis();
        return Number.isFinite(ms) ? ms : null;
      } catch {
        return null;
      }
    }
    if (typeof record.seconds === 'number' && Number.isFinite(record.seconds)) {
      return record.seconds * 1000;
    }
  }
  return null;
}

// Conservative per-item mass & EPA WARM v16 circular displacement map
// Used ONLY to compute transparent, order-of-magnitude diversion estimates when items are routed properly.
const ITEM_DIVERSION_ESTIMATE_MAP: Partial<
  Record<
    ScannerWasteCategory,
    {
      factorKey: keyof typeof IMPACT_FACTORS;
      pathway: 'recycling' | 'composting';
      assumedItemMassKg: number;
    }
  >
> = {
  'Organic / Biodegradable Waste': {
    factorKey: 'organic_food',
    pathway: 'composting',
    assumedItemMassKg: 0.15,
  },
  'Plastic Waste': {
    factorKey: 'plastic_pet',
    pathway: 'recycling',
    assumedItemMassKg: 0.03,
  },
  'Paper and Cardboard': {
    factorKey: 'paper_cardboard',
    pathway: 'recycling',
    assumedItemMassKg: 0.08,
  },
  'Glass Waste': {
    factorKey: 'glass',
    pathway: 'recycling',
    assumedItemMassKg: 0.25,
  },
  'Metal Waste': {
    factorKey: 'aluminum',
    pathway: 'recycling',
    assumedItemMassKg: 0.015,
  },
  'Electronic Waste': {
    factorKey: 'ewaste',
    pathway: 'recycling',
    assumedItemMassKg: 0.35,
  },
};

function isCircularEligibleScan(
  category: ScannerWasteCategory,
  resinCode: string
): boolean {
  switch (category) {
    case 'Organic / Biodegradable Waste':
    case 'Paper and Cardboard':
    case 'Glass Waste':
    case 'Metal Waste':
      return true;
    case 'Plastic Waste':
      return resinCode === '#1 PET' || resinCode === '#2 HDPE' || resinCode === '#5 PP';
    default:
      return false;
  }
}

function buildWeeklyTrend(
  scanTimestampsMs: number[],
  nowMs: number
): TrendBucketItem[] {
  const buckets: TrendBucketItem[] = [];
  const baseDate = new Date(nowMs);
  baseDate.setHours(0, 0, 0, 0);

  for (let offset = 6; offset >= 0; offset--) {
    const dayStart = new Date(baseDate);
    dayStart.setDate(baseDate.getDate() - offset);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayStart.getDate() + 1);

    const startMs = dayStart.getTime();
    const endMs = dayEnd.getTime();
    const count = scanTimestampsMs.filter((t) => t >= startMs && t < endMs).length;

    const label = dayStart.toLocaleDateString([], { weekday: 'short' });
    const key = `${dayStart.getFullYear()}-${dayStart.getMonth() + 1}-${dayStart.getDate()}`;
    buckets.push({ key, label, count });
  }

  return buckets;
}

function buildMonthlyTrend(
  scanTimestampsMs: number[],
  nowMs: number
): TrendBucketItem[] {
  const buckets: TrendBucketItem[] = [];
  const nowDate = new Date(nowMs);

  for (let offset = 5; offset >= 0; offset--) {
    const monthStart = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth() - offset,
      1
    );
    const monthEnd = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth() - offset + 1,
      1
    );

    const startMs = monthStart.getTime();
    const endMs = monthEnd.getTime();
    const count = scanTimestampsMs.filter((t) => t >= startMs && t < endMs).length;

    const label = monthStart.toLocaleDateString([], { month: 'short' });
    const key = `${monthStart.getFullYear()}-${monthStart.getMonth() + 1}`;
    buckets.push({ key, label, count });
  }

  return buckets;
}

function buildEcoInsights(params: {
  totalScans: number;
  categoryDistribution: CategoryDistributionItem[];
  compostableCount: number;
  hazardousOrEwasteCount: number;
  compositeCount: number;
  plasticResins: Record<string, number>;
  ecoPoints: number;
  completedChallengesCount: number;
  researchRecordsCount: number;
  userReportsCount: number;
}): EcoInsightItem[] {
  const insights: EcoInsightItem[] = [];

  if (params.totalScans === 0) {
    insights.push({
      id: 'first-scan',
      title: 'Start building your material baseline',
      body: 'Run your first photograph or lab specimen through the AI Waste Scanner and save it to your archive to unlock personalized polymer, organic fraction, and diversion analytics.',
      tone: 'emerald',
      actionLabel: 'Scan a material',
      actionTarget: 'intelligence',
    });
  } else {
    const topCategory = params.categoryDistribution[0];
    if (topCategory) {
      insights.push({
        id: 'dominant-category',
        title: `Most frequently identified: ${topCategory.category}`,
        body: `${topCategory.count} of your ${params.totalScans} saved scan${
          params.totalScans === 1 ? '' : 's'
        } (${topCategory.sharePct}%) belong to ${topCategory.category}. Review contamination thresholds and recovery tolerances in the Science Explorer.`,
        tone: 'sky',
        actionLabel: 'Inspect chemistry',
        actionTarget: 'explorer',
      });
    }

    const lowCurbsidePlastics =
      (params.plasticResins['#3 PVC'] ?? 0) +
      (params.plasticResins['#4 LDPE'] ?? 0) +
      (params.plasticResins['#6 PS'] ?? 0) +
      (params.plasticResins['#7 Other'] ?? 0) +
      (params.plasticResins['Uncertain Plastic'] ?? 0);

    if (lowCurbsidePlastics > 0) {
      insights.push({
        id: 'plastic-resin-separation',
        title: 'Keep #3, #4 films, #6 PS & #7 out of single-stream bins',
        body: `Your archive includes ${lowCurbsidePlastics} non-standard or uncertain plastic item${
          lowCurbsidePlastics === 1 ? '' : 's'
        }. Only #1 PET, #2 HDPE, and #5 PP typically maintain clean curbside sorting purity.`,
        tone: 'amber',
        actionLabel: 'Compare resin codes',
        actionTarget: 'explorer',
      });
    }

    if (params.compositeCount > 0) {
      insights.push({
        id: 'composite-alert',
        title: 'Multi-material & laminated packaging detected',
        body: `You have logged ${params.compositeCount} composite item${
          params.compositeCount === 1 ? '' : 's'
        }. Bonded foil, poly-lined paper, and coated layers require dedicated carton programs or residual bins to avoid ruining clean fiber bales.`,
        tone: 'amber',
        actionLabel: 'Ask CLEANWISE AI why',
        actionTarget: 'wiseai',
      });
    }

    if (params.hazardousOrEwasteCount > 0) {
      insights.push({
        id: 'hazardous-safety',
        title: 'Prioritize certified take-back for hazardous & e-waste',
        body: `${params.hazardousOrEwasteCount} saved scan${
          params.hazardousOrEwasteCount === 1 ? '' : 's'
        } involve electronics or household hazards. Never place batteries, lamps, or circuit boards in curbside bins—route to WEEE/HHW drop-offs.`,
        tone: 'amber',
        actionLabel: 'Review archive items',
        actionTarget: 'archive',
      });
    }

    if (params.compostableCount > 0) {
      insights.push({
        id: 'organic-compost',
        title: 'Balance nitrogen organics with carbon browns',
        body: `With ${params.compostableCount} organic specimen${
          params.compostableCount === 1 ? '' : 's'
        } scanned, pairing kitchen greens with 2–3× dry shredded leaves or uncoated paper prevents anaerobic methane generation.`,
        tone: 'emerald',
        actionLabel: 'Log compost habit',
        actionTarget: 'ecochallenge',
      });
    }
  }

  if (params.completedChallengesCount === 0) {
    insights.push({
      id: 'ecochallenge-start',
      title: 'Turn material diagnostics into measurable EcoChallenges',
      body: 'Complete your first verified source-reduction or zero-contamination milestone in EcoChallenge to earn EcoPoints and unlock Polymer Detective.',
      tone: 'emerald',
      actionLabel: 'Open EcoChallenge',
      actionTarget: 'ecochallenge',
    });
  } else if (params.researchRecordsCount === 0) {
    insights.push({
      id: 'research-audit-next',
      title: 'Quantify a physical batch in the Research Lab',
      body: `You have earned ${params.ecoPoints} EcoPoints across ${params.completedChallengesCount} challenge${
        params.completedChallengesCount === 1 ? '' : 's'
      }. Try recording a gravimetric mass-balance audit in the Research Lab.`,
      tone: 'neutral',
      actionLabel: 'Open Research Lab',
      actionTarget: 'research',
    });
  } else if (params.userReportsCount === 0) {
    insights.push({
      id: 'wastewatch-next',
      title: 'Contribute a neighborhood field observation',
      body: 'Document unmanaged litter or illegal dumping hotspots in WasteWatch to connect local observations with global observatory baselines.',
      tone: 'neutral',
      actionLabel: 'Open WasteWatch',
      actionTarget: 'wastewatch',
    });
  }

  return insights.slice(0, 4);
}

export function computeDashboardAnalytics(params: {
  scans: SavedScanRecord[];
  userProfile: UserProgressProfile | null;
  communityReports: WasteReportRecord[];
  researchRecords: ResearchRecord[];
  userUid: string | null;
  nowMs?: number;
}): DashboardAnalytics {
  const nowMs = params.nowMs ?? Date.now();
  const scans = params.scans ?? [];

  const categoryCounts = new Map<ScannerWasteCategory, number>();
  const natureCounts: Record<WasteNature, number> = {
    organic: 0,
    inorganic: 0,
    mixed: 0,
    uncertain: 0,
  };
  const plasticResins: Record<string, number> = {};

  let recyclableOrCircularCount = 0;
  let compostableCount = 0;
  let hazardousOrEwasteCount = 0;
  let compositeCount = 0;

  let eligibleItemCount = 0;
  let co2eAvoidedKg = 0;
  let energySavedMj = 0;
  let waterSavedL = 0;

  const scanTimestampsMs: number[] = [];
  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  let scansLast7Days = 0;

  for (const scan of scans) {
    const context = {
      objectName: scan.objectName,
      material: scan.material,
      primaryMaterial: scan.primaryMaterial,
      secondaryMaterials: scan.secondaryMaterials,
      isComposite: scan.isComposite,
      subCategory: scan.subCategory,
      summary: scan.summary,
    };

    const category = normalizeWasteCategory(scan.wasteCategory, context);
    const nature = normalizeWasteNature(scan.wasteNature, category, context);
    const resinCode = normalizeResinCode(scan.resinCode, category, context);

    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
    natureCounts[nature] += 1;

    if (category === 'Plastic Waste') {
      plasticResins[resinCode] = (plasticResins[resinCode] ?? 0) + 1;
    }

    if (category === 'Organic / Biodegradable Waste') {
      compostableCount += 1;
    }
    if (
      category === 'Hazardous Household Waste' ||
      category === 'Electronic Waste'
    ) {
      hazardousOrEwasteCount += 1;
    }
    if (category === 'Mixed / Composite Waste' || scan.isComposite === true) {
      compositeCount += 1;
    }

    if (isCircularEligibleScan(category, resinCode)) {
      recyclableOrCircularCount += 1;
    }

    const diversionSpec = ITEM_DIVERSION_ESTIMATE_MAP[category];
    if (diversionSpec && (category !== 'Plastic Waste' || isCircularEligibleScan(category, resinCode))) {
      const factorSet = IMPACT_FACTORS[diversionSpec.factorKey];
      const circularFactor = factorSet.pathways[diversionSpec.pathway];
      const landfillFactor = factorSet.pathways.sanitary_landfill;

      if (circularFactor && landfillFactor) {
        eligibleItemCount += 1;
        // Difference between landfill disposal and proper diversion
        co2eAvoidedKg +=
          (landfillFactor.co2ePerKg - circularFactor.co2ePerKg) *
          diversionSpec.assumedItemMassKg;
        energySavedMj +=
          (landfillFactor.energyMjPerKg - circularFactor.energyMjPerKg) *
          diversionSpec.assumedItemMassKg;
        waterSavedL +=
          (landfillFactor.waterLitersPerKg - circularFactor.waterLitersPerKg) *
          diversionSpec.assumedItemMassKg;
      }
    }

    const tsMs = extractTimestampMs(scan.createdAt);
    if (tsMs !== null) {
      scanTimestampsMs.push(tsMs);
      if (tsMs >= sevenDaysAgoMs) {
        scansLast7Days += 1;
      }
    }
  }

  const totalScans = scans.length;
  const categoryDistribution: CategoryDistributionItem[] = Array.from(
    categoryCounts.entries()
  )
    .map(([category, count]) => ({
      category,
      shortLabel: SHORT_CATEGORY_LABELS[category] ?? category,
      count,
      sharePct: totalScans > 0 ? Math.round((count / totalScans) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));

  const natureMeta: Array<{ nature: WasteNature; label: string }> = [
    { nature: 'organic', label: 'Organic' },
    { nature: 'inorganic', label: 'Inorganic' },
    { nature: 'mixed', label: 'Mixed / Composite' },
    { nature: 'uncertain', label: 'Uncertain' },
  ];

  const natureBreakdown: NatureComparisonItem[] = natureMeta.map((item) => ({
    nature: item.nature,
    label: item.label,
    count: natureCounts[item.nature],
    sharePct:
      totalScans > 0
        ? Math.round((natureCounts[item.nature] / totalScans) * 100)
        : 0,
  }));

  const userReportsCount = params.userUid
    ? params.communityReports.filter((r) => r.uid === params.userUid).length
    : 0;

  const researchGravimetricMassKg = params.researchRecords.reduce((sum, rec) => {
    const batchMass =
      (Number(rec.plasticKg) || 0) +
      (Number(rec.paperKg) || 0) +
      (Number(rec.organicKg) || 0) +
      (Number(rec.metalKg) || 0) +
      (Number(rec.glassKg) || 0) +
      (Number(rec.ewasteKg) || 0);
    return sum + Math.max(0, batchMass);
  }, 0);

  const ecoPoints = params.userProfile?.ecoPoints ?? 0;
  const completedChallengesCount =
    params.userProfile?.completedChallenges?.length ?? 0;
  const unlockedBadgesCount = params.userProfile?.badges?.length ?? 0;

  return {
    totalScans,
    distinctCategoriesCount: categoryCounts.size,
    totalTaxonomyCategories: SCANNER_WASTE_CATEGORIES.length,
    recyclableOrCircularCount,
    compostableCount,
    hazardousOrEwasteCount,
    compositeCount,
    scansLast7Days,
    ecoPoints,
    completedChallengesCount,
    unlockedBadgesCount,
    userReportsCount,
    researchRecordsCount: params.researchRecords.length,
    categoryDistribution,
    natureBreakdown,
    weeklyTrend: buildWeeklyTrend(scanTimestampsMs, nowMs),
    monthlyTrend: buildMonthlyTrend(scanTimestampsMs, nowMs),
    estimatedImpact: {
      eligibleItemCount,
      co2eAvoidedKg: Math.max(0, Number(co2eAvoidedKg.toFixed(2))),
      energySavedMj: Math.max(0, Number(energySavedMj.toFixed(1))),
      waterSavedL: Math.max(0, Number(waterSavedL.toFixed(1))),
      researchGravimetricMassKg: Number(researchGravimetricMassKg.toFixed(1)),
    },
    insights: buildEcoInsights({
      totalScans,
      categoryDistribution,
      compostableCount,
      hazardousOrEwasteCount,
      compositeCount,
      plasticResins,
      ecoPoints,
      completedChallengesCount,
      researchRecordsCount: params.researchRecords.length,
      userReportsCount,
    }),
    recentScans: scans.slice(0, 6),
  };
}
