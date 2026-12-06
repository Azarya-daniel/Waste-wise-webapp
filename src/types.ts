import type {
  CanonicalResinCode,
  ConfidenceLevel,
  LegacyWasteCategory,
  MaterialPropertyItem,
  ScannerWasteCategory,
  WasteAnalysisResult,
  WasteCategory,
  WasteNature,
} from './lib/wasteAnalysisSchema.ts';

export type {
  CanonicalResinCode,
  ConfidenceLevel,
  LegacyWasteCategory,
  MaterialPropertyItem,
  ScannerWasteCategory,
  WasteAnalysisResult,
  WasteCategory,
  WasteNature,
};

export type WasteSection =
  | 'landing'
  | 'home'
  | 'dashboard'
  | 'intelligence'
  | 'archive'
  | 'explorer'
  | 'impact'
  | 'simulator'
  | 'wastewatch'
  | 'research'
  | 'observatory'
  | 'ecochallenge';

export interface SavedScanRecord {
  id: string;
  uid: string;
  objectName: string;
  material: string;
  primaryMaterial?: string;
  secondaryMaterials?: string[];
  isComposite?: boolean;
  wasteCategory: WasteCategory;
  subCategory?: string;
  organicFraction?: string;
  wasteNature?: WasteNature;
  categoryRationale?: string;
  resinCode: string;
  confidence: 'high' | 'medium' | 'low';
  confidenceScore?: number;
  summary: string;
  composition: string;
  physicalChemicalProperties?: MaterialPropertyItem[];
  environmentalConsequences: string;
  biodegradability: string;
  compostingSuitability?: string;
  recyclingOrReuseOptions?: string[];
  recommendedAction: string;
  uncertaintyNotes: string;
  createdAt?: unknown;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export type ReportCategory =
  | 'Plastic Accumulation'
  | 'Illegal Dumping'
  | 'E-Waste Hazard'
  | 'Organic Overflow'
  | 'Waterway Litter'
  | 'Hazardous Material';

export type ReportStatus =
  | 'Reported'
  | 'In Review'
  | 'Cleanup Scheduled'
  | 'Resolved';

export type ReportSeverity = 'Low' | 'Moderate' | 'High';

export interface WasteReportRecord {
  id: string;
  uid: string;
  authorName: string;
  title: string;
  description: string;
  category: ReportCategory;
  status: ReportStatus;
  severity: ReportSeverity;
  locationLabel: string;
  lat: number;
  lng: number;
  upvotes: number;
  visibility: 'public';
  photoDataUrl: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResearchRecord {
  id: string;
  uid: string;
  title: string;
  schoolOrLab: string;
  hypothesis: string;
  methodology: string;
  plasticKg: number;
  paperKg: number;
  organicKg: number;
  metalKg: number;
  glassKg: number;
  ewasteKg: number;
  observations: string;
  conclusion: string;
  status: 'Draft' | 'Completed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProgressProfile {
  uid: string;
  displayName: string;
  ecoPoints: number;
  completedChallenges: string[];
  badges: string[];
  loggedActionsCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type WiseAiDepth = 'foundational' | 'academic' | 'technical';
export type WiseAiRole = 'user' | 'assistant';

export interface WiseAiMessageRecord {
  id: string;
  uid: string;
  conversationId: string;
  role: WiseAiRole;
  content: string;
  createdAt?: unknown;
  createdAtMs?: number;
  pending?: boolean;
  error?: string;
}

export interface WiseAiConversationRecord {
  id: string;
  uid: string;
  title: string;
  messageCount: number;
  lastMessagePreview: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export interface WiseAiApiResponse {
  reply: string;
  depth: WiseAiDepth;
  generatedAt: string;
}

