import type { WasteSection } from '../types';

export interface RouteDefinition {
  section: WasteSection;
  path: string;
  title: string;
  group: 'public' | 'workspace' | 'science' | 'field';
  protected: boolean;
}

export interface CoreFeatureDefinition {
  section: WasteSection;
  num: string;
  label: string;
  shortDescription: string;
}

export const CORE_FEATURES: readonly CoreFeatureDefinition[] = [
  {
    section: 'dashboard',
    num: '01',
    label: 'Dashboard',
    shortDescription:
      'Personal overview, scan analytics, EcoPoints/XP progress, impact summary, and quick navigation.',
  },
  {
    section: 'intelligence',
    num: '02',
    label: 'AI Waste Scanner',
    shortDescription:
      'Gemini multimodal waste classification across 11 categories, resin detection, and chemistry Q&A.',
  },
  {
    section: 'ecochallenge',
    num: '03',
    label: 'EcoChallenge',
    shortDescription:
      'Verified source-reduction commitments, EcoPoints, derived level/XP progress, and achievement badges.',
  },
  {
    section: 'wastewatch',
    num: '04',
    label: 'WasteWatch',
    shortDescription:
      'Geotagged neighborhood waste hotspot reporting, cleanup tracking, and live interactive map.',
  },
  {
    section: 'explorer',
    num: '05',
    label: 'Waste Science Explorer',
    shortDescription:
      'Material encyclopedia, degradation kinetics, transformation simulator, and global waste baselines.',
  },
  {
    section: 'research',
    num: '06',
    label: 'Research Lab',
    shortDescription:
      'Gravimetric school and community waste audits, hypotheses, mass-balance charts, and AI peer review.',
  },
];

export const ROUTE_DEFINITIONS: Record<WasteSection, RouteDefinition> = {
  landing: {
    section: 'landing',
    path: '/',
    title: 'CLEANWISE — Smarter Thinking. Cleaner Living.',
    group: 'public',
    protected: false,
  },
  home: {
    section: 'home',
    path: '/home',
    title: 'CLEANWISE — Public Overview',
    group: 'public',
    protected: false,
  },
  dashboard: {
    section: 'dashboard',
    path: '/dashboard',
    title: 'Dashboard',
    group: 'workspace',
    protected: true,
  },
  intelligence: {
    section: 'intelligence',
    path: '/scanner',
    title: 'AI Waste Scanner',
    group: 'workspace',
    protected: true,
  },
  archive: {
    section: 'archive',
    path: '/archive',
    title: 'Scan Archive',
    group: 'workspace',
    protected: true,
  },
  explorer: {
    section: 'explorer',
    path: '/explorer',
    title: 'Waste Science Explorer',
    group: 'science',
    protected: false,
  },
  impact: {
    section: 'impact',
    path: '/impact',
    title: 'Environmental Impact Calculator',
    group: 'science',
    protected: false,
  },
  simulator: {
    section: 'simulator',
    path: '/simulator',
    title: 'Waste Transformation Simulator',
    group: 'science',
    protected: false,
  },
  wastewatch: {
    section: 'wastewatch',
    path: '/wastewatch',
    title: 'WasteWatch',
    group: 'field',
    protected: true,
  },
  research: {
    section: 'research',
    path: '/research',
    title: 'Research Lab',
    group: 'field',
    protected: true,
  },
  observatory: {
    section: 'observatory',
    path: '/observatory',
    title: 'Global Waste Observatory',
    group: 'field',
    protected: false,
  },
  ecochallenge: {
    section: 'ecochallenge',
    path: '/ecochallenge',
    title: 'EcoChallenge',
    group: 'field',
    protected: true,
  },
};

const PATH_TO_SECTION: Record<string, WasteSection> = {
  '/': 'landing',
  '/home': 'home',
  '/dashboard': 'dashboard',
  '/scanner': 'intelligence',
  '/intelligence': 'intelligence',
  '/archive': 'archive',
  '/explorer': 'explorer',
  '/impact': 'impact',
  '/simulator': 'simulator',
  '/wastewatch': 'wastewatch',
  '/research': 'research',
  '/observatory': 'observatory',
  '/ecochallenge': 'ecochallenge',
};

export function normalizePathname(pathname: string): string {
  const trimmed = (pathname || '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withoutTrailing = trimmed.replace(/\/+$/, '');
  return (withoutTrailing || '/').toLowerCase();
}

export function resolveSectionFromPath(pathname: string): WasteSection {
  const normalized = normalizePathname(pathname);
  return PATH_TO_SECTION[normalized] ?? 'landing';
}

export function getPathForSection(section: WasteSection): string {
  return ROUTE_DEFINITIONS[section]?.path ?? '/';
}

export function isProtectedSection(section: WasteSection): boolean {
  return ROUTE_DEFINITIONS[section]?.protected ?? false;
}

export function isLandingSection(section: WasteSection): boolean {
  return section === 'landing' || section === 'home';
}

/**
 * Maps supporting sub-routes (/archive, /impact, /simulator, /observatory)
 * to their parent core feature so primary navigation highlights stay consistent
 * across the consolidated six-feature architecture.
 */
export function resolvePrimaryNavSection(section: WasteSection): WasteSection {
  switch (section) {
    case 'archive':
    case 'impact':
      return 'dashboard';
    case 'simulator':
    case 'observatory':
      return 'explorer';
    default:
      return section;
  }
}

/**
 * Pure helper evaluating which route should be active after auth resolves or transitions.
 * - While auth is not ready, returns null (caller waits before mutating URL).
 * - When transitioning unauthenticated -> authenticated (sign-in or first-time registration):
 *   redirects cleanly to 'dashboard'.
 * - When already authenticated on initial load/refresh at '/' ('landing'):
 *   redirects cleanly to 'dashboard', while preserving '/home' and all deep workspace routes.
 * - When transitioning authenticated -> unauthenticated (sign-out):
 *   redirects cleanly to 'landing' ('/').
 */
export function resolveAuthRouteTransition(params: {
  authReady: boolean;
  currentSection: WasteSection;
  wasAuthenticated: boolean | null;
  isAuthenticated: boolean;
}): WasteSection | null {
  if (!params.authReady) {
    return null;
  }

  const { currentSection, wasAuthenticated, isAuthenticated } = params;

  // Explicit sign-in or first-time registration transition
  if (wasAuthenticated === false && isAuthenticated) {
    return 'dashboard';
  }

  // Explicit sign-out transition
  if (wasAuthenticated === true && !isAuthenticated) {
    return 'landing';
  }

  // Initial load / refresh when already authenticated
  if (isAuthenticated && currentSection === 'landing') {
    return 'dashboard';
  }

  return currentSection;
}
