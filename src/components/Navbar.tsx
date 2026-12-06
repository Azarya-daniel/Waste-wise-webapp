import React, { useState, useRef, useEffect } from 'react';
import { User } from 'firebase/auth';
import { ChevronDown, Menu, X, LogOut, Sun, Moon, LayoutDashboard } from 'lucide-react';
import { useTheme } from '../lib/themeContext';
import type { WasteSection } from '../types';

interface NavbarProps {
  activeSection: WasteSection;
  onNavigate: (section: WasteSection) => void;
  user: User | null;
  authReady: boolean;
  isSigningIn?: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const ALL_MODULES: { id: WasteSection; label: string; summary: string }[] = [
  {
    id: 'intelligence',
    label: 'AI Waste Scanner',
    summary: 'Gemini multimodal specimen recognition & chemistry Q&A',
  },
  {
    id: 'explorer',
    label: 'Waste Science Explorer',
    summary: 'Polymers, alloys, glass, e-waste & degradation kinetics',
  },
  {
    id: 'impact',
    label: 'Environmental Impact',
    summary: 'Transparent carbon, energy & water lifecycle calculator',
  },
  {
    id: 'simulator',
    label: 'Transformation Simulator',
    summary: 'Interactive recycling, composting & disposal pathways',
  },
  {
    id: 'wastewatch',
    label: 'WasteWatch Community',
    summary: 'Geotagged environmental incident reporting & live map',
  },
  {
    id: 'research',
    label: 'Research Laboratory',
    summary: 'Hypothesis logs, school waste audits & mass-balance graphs',
  },
  {
    id: 'observatory',
    label: 'Global Observatory',
    summary: 'Verified global datasets vs. live community metrics',
  },
  {
    id: 'ecochallenge',
    label: 'EcoChallenge',
    summary: 'Action commitments, progress tracking & earned badges',
  },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeSection,
  onNavigate,
  user,
  authReady,
  isSigningIn = false,
  onSignIn,
  onSignOut,
}) => {
  const { theme, toggleTheme } = useTheme();
  const [modulesOpen, setModulesOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setModulesOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (section: WasteSection) => {
    setModulesOpen(false);
    setMobileMenuOpen(false);
    onNavigate(section);
  };

  const handleFeaturesClick = () => {
    setModulesOpen(false);
    setMobileMenuOpen(false);
    const isOnLanding = activeSection === 'landing' || activeSection === 'home';
    if (!isOnLanding) {
      onNavigate(user ? 'home' : 'landing');
      window.setTimeout(() => {
        document.getElementById('features-showcase')?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
      return;
    }
    document.getElementById('features-showcase')?.scrollIntoView({ behavior: 'smooth' });
  };

  const isDark = theme === 'dark';
  const themeActionLabel = isDark
    ? 'Switch to light mode'
    : 'Switch to dark mode';

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#07111F]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#1E3252] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleSelect(user ? 'home' : 'landing')}
          className="font-display text-xl font-bold tracking-tight text-[#0B192C] dark:text-white hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          WasteWise
        </button>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
        >
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'dashboard'
                ? 'border-emerald-600 dark:border-emerald-400 text-[#0B192C] dark:text-white'
                : 'border-transparent hover:text-[#0B192C] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={handleFeaturesClick}
            className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-[#0B192C] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
          >
            Features
          </button>
          <button
            type="button"
            onClick={() => handleSelect('explorer')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'explorer'
                ? 'border-emerald-600 dark:border-emerald-400 text-[#0B192C] dark:text-white'
                : 'border-transparent hover:text-[#0B192C] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            Science
          </button>
          <button
            type="button"
            onClick={() => handleSelect('impact')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'impact'
                ? 'border-emerald-600 dark:border-emerald-400 text-[#0B192C] dark:text-white'
                : 'border-transparent hover:text-[#0B192C] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            Impact
          </button>
          <button
            type="button"
            onClick={() => handleSelect('observatory')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'observatory'
                ? 'border-emerald-600 dark:border-emerald-400 text-[#0B192C] dark:text-white'
                : 'border-transparent hover:text-[#0B192C] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            Observatory
          </button>

          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setModulesOpen((prev) => !prev)}
              aria-expanded={modulesOpen}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-[#0B192C] dark:hover:text-white transition-colors cursor-pointer"
            >
              Platform
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  modulesOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {modulesOpen && (
              <div className="absolute right-0 mt-3 w-[440px] bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl shadow-lg dark:shadow-black/40 p-3 grid grid-cols-1 gap-1 z-50">
                <button
                  type="button"
                  onClick={() => handleSelect('dashboard')}
                  className="w-full text-left px-3 py-2.5 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/60 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 transition-colors cursor-pointer flex items-center justify-between gap-3 mb-1"
                >
                  <div>
                    <div className="text-sm font-semibold">Application Dashboard</div>
                    <div className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                      {user
                        ? 'Personal analytics, recent scans & eco insights'
                        : 'Sign in to view personal analytics, scan trends & archive'}
                    </div>
                  </div>
                  <LayoutDashboard className="w-4 h-4 shrink-0" />
                </button>
                {ALL_MODULES.map((mod, idx) => (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => handleSelect(mod.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors cursor-pointer flex items-baseline justify-between gap-4 ${
                      activeSection === mod.id
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200'
                        : 'hover:bg-slate-50 dark:hover:bg-[#11223A] text-[#0B192C] dark:text-slate-100'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold">
                        0{idx + 1}. {mod.label}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {mod.summary}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: Theme Toggle & Primary Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={themeActionLabel}
            aria-pressed={isDark}
            title={themeActionLabel}
            data-testid="theme-toggle-button"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-[#243B5E] bg-slate-100 hover:bg-slate-200 dark:bg-[#0F2138] dark:hover:bg-[#163052] text-[#0B192C] dark:text-emerald-300 transition-colors duration-200 cursor-pointer shrink-0"
          >
            {isDark ? (
              <Sun className="w-4 h-4 transition-transform duration-200" />
            ) : (
              <Moon className="w-4 h-4 transition-transform duration-200" />
            )}
          </button>

          {!authReady ? (
            <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
              Loading...
            </span>
          ) : user ? (
            <div className="hidden md:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSelect('dashboard')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                Dashboard
              </button>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B192C] dark:text-slate-100 bg-slate-100 hover:bg-slate-200 dark:bg-[#0F2138] dark:hover:bg-[#163052] dark:border dark:border-[#243B5E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="max-w-[110px] truncate">
                  {user.displayName || user.email || 'Account'}
                </span>
                <LogOut className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isSigningIn}
              onClick={onSignIn}
              className="hidden md:inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#0B192C] hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSigningIn ? 'Signing in...' : 'Sign In'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="md:hidden p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#0F2138] transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-[#1E3252] bg-white dark:bg-[#07111F] px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 cursor-pointer flex items-center justify-between gap-2"
          >
            <span>Open Application Dashboard</span>
            <LayoutDashboard className="w-4 h-4 shrink-0" />
          </button>
          <button
            type="button"
            onClick={handleFeaturesClick}
            className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#0B192C] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#0F2138] cursor-pointer"
          >
            Explore Platform Features
          </button>
          {ALL_MODULES.map((mod, idx) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => handleSelect(mod.id)}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeSection === mod.id
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200'
                  : 'text-[#0B192C] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#0F2138]'
              }`}
            >
              0{idx + 1}. {mod.label}
            </button>
          ))}
          <div className="pt-3 border-t border-slate-100 dark:border-[#1E3252]">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignOut();
                }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-[#0B192C] dark:text-slate-100 bg-slate-100 dark:bg-[#0F2138] dark:border dark:border-[#243B5E] rounded-lg cursor-pointer"
              >
                Sign Out ({user.displayName || user.email})
              </button>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignIn();
                }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B192C] dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg cursor-pointer"
              >
                {isSigningIn ? 'Signing in...' : 'Get Started with Google'}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
