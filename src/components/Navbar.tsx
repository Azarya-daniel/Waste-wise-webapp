import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { Menu, X, LogOut, Sun, Moon, LayoutDashboard } from 'lucide-react';
import { CORE_FEATURES, resolvePrimaryNavSection } from '../lib/routes';
import { useTheme } from '../lib/themeContext';
import { CleanwiseWordmark } from './CleanwiseLogo';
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSelect = (section: WasteSection) => {
    setMobileMenuOpen(false);
    onNavigate(section);
  };

  const primaryActive = resolvePrimaryNavSection(activeSection);
  const isDark = theme === 'dark';
  const themeActionLabel = isDark
    ? 'Switch to light mode'
    : 'Switch to dark mode';

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#07111F]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#1E3252] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleSelect(user ? 'home' : 'landing')}
          aria-label="CLEANWISE home"
          className="inline-flex items-center hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
        >
          <CleanwiseWordmark size="md" />
        </button>

        {/* Zone 2: Six Core Features Navigation */}
        <nav
          aria-label="Primary"
          className="hidden lg:flex items-center gap-4 xl:gap-5 text-[13px] xl:text-sm font-medium text-slate-600 dark:text-slate-300"
        >
          {CORE_FEATURES.map((feature) => {
            const active = primaryActive === feature.section;
            return (
              <button
                key={feature.section}
                type="button"
                onClick={() => handleSelect(feature.section)}
                aria-current={active ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-600 dark:border-emerald-400 text-[#0B192C] dark:text-white font-semibold'
                    : 'border-transparent hover:text-[#0B192C] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {feature.label}
              </button>
            );
          })}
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
            <div className="hidden lg:flex items-center gap-2 shrink-0">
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
              className="hidden lg:inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#0B192C] hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSigningIn ? 'Signing in...' : 'Sign In'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="lg:hidden p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#0F2138] transition-colors cursor-pointer"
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
        <div className="lg:hidden border-t border-slate-200 dark:border-[#1E3252] bg-white dark:bg-[#07111F] px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto">
          {CORE_FEATURES.map((feature) => {
            const active = primaryActive === feature.section;
            return (
              <button
                key={feature.section}
                type="button"
                onClick={() => handleSelect(feature.section)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 font-semibold'
                    : 'text-[#0B192C] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#0F2138]'
                }`}
              >
                {feature.num}. {feature.label}
              </button>
            );
          })}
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
