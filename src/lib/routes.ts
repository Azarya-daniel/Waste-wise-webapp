import type { WasteSection } from '../types';

export interface RouteDefinition {
  section: WasteSection;
  path: string;
  title: string;
  group: 'public' | 'workspace' | 'science' | 'field';
  protected: boolean;
}

export const ROUTE_DEFINITIONS: Record<WasteSection, RouteDefinition> = {
  landing: {
    section: 'landing',
    path: '/',
    title: 'WasteWise — Environmental Material Intelligence',
    group: 'public',
    protected: false,
  },
  home: {
    section: 'home',
    path: '/home',
    title: 'WasteWise — Public Overview',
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
    title: 'Environmental Impact',
    group: 'science',
    protected: false,
  },
  simulator: {
    section: 'simulator',
    path: '/simulator',
    title: 'Transformation Simulator',
    group: 'science',
    protected: false,
  },
  wastewatch: {
    section: 'wastewatch',
    path: '/wastewatch',
    title: 'WasteWatch Community',
    group: 'field',
    protected: true,
  },
  research: {
    section: 'research',
    path: '/research',
    title: 'Research Laboratory',
    group: 'field',
    protected: true,
  },
  observatory: {
    section: 'observatory',
    path: '/observatory',
    title: 'Global Observatory',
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
