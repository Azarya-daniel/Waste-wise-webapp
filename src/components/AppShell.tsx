import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Award,
  ExternalLink,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Microscope,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ScanLine,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  calculateCanonicalEcoPoints,
  calculateLevelProgress,
} from '../lib/gamificationEngine';
import { useTheme } from '../lib/themeContext';
import { resolvePrimaryNavSection, ROUTE_DEFINITIONS } from '../lib/routes';
import { CleanwiseMark, CleanwiseWordmark } from './CleanwiseLogo';
import type { UserProgressProfile, WasteSection } from '../types';

interface AppShellProps {
  activeSection: WasteSection;
  onNavigate: (section: WasteSection) => void;
  user: User;
  userProfile: UserProgressProfile | null;
  onSignOut: () => void;
  onOpenWiseAi: () => void;
  children: React.ReactNode;
}

interface SidebarNavItem {
  section: WasteSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SIDEBAR_GROUPS: Array<{ label: string; items: SidebarNavItem[] }> = [
  {
    label: 'Core Platform',
    items: [
      { section: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { section: 'intelligence', label: 'AI Waste Scanner', icon: ScanLine },
      { section: 'ecochallenge', label: 'EcoChallenge', icon: Award },
      { section: 'wastewatch', label: 'WasteWatch', icon: MapPin },
      { section: 'explorer', label: 'Waste Science Explorer', icon: FlaskConical },
      { section: 'research', label: 'Research Lab', icon: Microscope },
    ],
  },
];

const SIDEBAR_STORAGE_KEY = 'wastewise-sidebar-collapsed';

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onNavigate,
  user,
  userProfile,
  onSignOut,
  onOpenWiseAi,
  children,
}) => {
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // Ignore storage failures
    }
  }, [collapsed]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileDrawerOpen) {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileDrawerOpen]);

  const handleSelect = (section: WasteSection) => {
    setMobileDrawerOpen(false);
    onNavigate(section);
  };

  const isDark = theme === 'dark';
  const primaryNavSection = resolvePrimaryNavSection(activeSection);
  const activeRouteTitle = ROUTE_DEFINITIONS[activeSection]?.title ?? 'Workspace';
  const displayName =
    userProfile?.displayName || user.displayName || user.email || 'CLEANWISE Member';

  const progressSummary = useMemo(() => {
    const { points: canonicalPoints } = calculateCanonicalEcoPoints(
      userProfile?.completedChallenges
    );
    const displayPoints = userProfile?.completedChallenges
      ? canonicalPoints
      : userProfile?.ecoPoints ?? 0;
    const levelProgress = calculateLevelProgress(displayPoints);
    return {
      ecoPoints: displayPoints,
      levelProgress,
    };
  }, [userProfile?.completedChallenges, userProfile?.ecoPoints]);

  const renderSidebarContent = (isMobile: boolean) => {
    const isCollapsedDesktop = !isMobile && collapsed;

    return (
      <div className="flex flex-col h-full">
        {/* Sidebar Brand Header */}
        <div
          className={`h-14 flex items-center border-b border-slate-200 dark:border-[#1E3252] px-3.5 shrink-0 ${
            isCollapsedDesktop ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          {!isCollapsedDesktop ? (
            <button
              type="button"
              onClick={() => handleSelect('dashboard')}
              aria-label="CLEANWISE Dashboard"
              className="inline-flex items-center hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CleanwiseWordmark size="sm" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSelect('dashboard')}
              aria-label="CLEANWISE Dashboard"
              className="hidden"
            />
          )}

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#132642] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={isCollapsedDesktop ? 'Expand sidebar' : 'Collapse sidebar'}
              title={isCollapsedDesktop ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#0B192C] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#132642] transition-colors cursor-pointer"
            >
              {isCollapsedDesktop ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Application navigation"
          className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5"
        >
          {SIDEBAR_GROUPS.map((group) => (
            <div key={group.label}>
              {!isCollapsedDesktop && (
                <p className="px-2.5 mb-1.5 text-[10.5px] font-mono uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {group.label}
                </p>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = primaryNavSection === item.section;
                  return (
                    <button
                      key={item.section}
                      type="button"
                      onClick={() => handleSelect(item.section)}
                      title={isCollapsedDesktop ? item.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        isCollapsedDesktop ? 'justify-center' : 'justify-start'
                      } ${
                        active
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-500/35 font-semibold'
                          : 'text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#11223A] border border-transparent'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      {!isCollapsedDesktop && (
                        <span className="truncate">{item.label}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Utility: Public Landing + Account + Sign Out */}
        <div className="border-t border-slate-200 dark:border-[#1E3252] p-2.5 space-y-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleSelect('home')}
            title={isCollapsedDesktop ? 'Public Landing Page' : undefined}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#11223A] transition-colors cursor-pointer ${
              isCollapsedDesktop ? 'justify-center' : 'justify-start'
            }`}
          >
            <ExternalLink className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
            {!isCollapsedDesktop && (
              <span className="truncate">Public Landing Page</span>
            )}
          </button>

          {!isCollapsedDesktop && (
            <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#1E3252]">
              <p className="text-xs font-semibold text-[#0B192C] dark:text-white truncate">
                {displayName}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-0.5">
                {progressSummary.ecoPoints} EcoPoints · Lv.{' '}
                {progressSummary.levelProgress.level}
              </p>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {progressSummary.levelProgress.title}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileDrawerOpen(false);
              onSignOut();
            }}
            title={isCollapsedDesktop ? 'Sign Out' : undefined}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-300 transition-colors cursor-pointer ${
              isCollapsedDesktop ? 'justify-center' : 'justify-start'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!isCollapsedDesktop && <span>Sign Out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#07111F] text-[#0B192C] dark:text-slate-100 transition-colors duration-200 overflow-x-hidden">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 bg-white dark:bg-[#0B192C] border-r border-slate-200 dark:border-[#1E3252] transition-[width] duration-200 z-30 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0B192C]/60 dark:bg-black/70 backdrop-blur-[1px]"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-white dark:bg-[#0B192C] border-r border-slate-200 dark:border-[#1E3252] shadow-xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Workspace Header */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-[#07111F]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#1E3252] px-4 sm:px-6 flex items-center justify-between gap-4 transition-colors duration-200">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open workspace navigation"
              className="lg:hidden p-2 -ml-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#0F2138] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-[10.5px] font-mono uppercase tracking-wider text-slate-400 dark:text-slate-500 hidden sm:block leading-none mb-0.5">
                CLEANWISE Workspace
              </p>
              <h2 className="font-display text-sm sm:text-base font-semibold text-[#0B192C] dark:text-white truncate">
                {activeRouteTitle}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenWiseAi}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CleanwiseMark variant="outline" className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">CLEANWISE AI</span>
            </button>

            {activeSection !== 'intelligence' && (
              <button
                type="button"
                onClick={() => handleSelect('intelligence')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ScanLine className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New Scan</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={isDark}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              data-testid="theme-toggle-button"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-[#243B5E] bg-slate-100 hover:bg-slate-200 dark:bg-[#0F2138] dark:hover:bg-[#163052] text-[#0B192C] dark:text-emerald-300 transition-colors duration-200 cursor-pointer shrink-0"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
};
