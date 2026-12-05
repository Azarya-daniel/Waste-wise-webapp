import React, { useState, useRef, useEffect } from 'react';
import { User } from 'firebase/auth';
import { ChevronDown, Menu, X, LogOut } from 'lucide-react';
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
    label: 'AI Waste Intelligence',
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

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleSelect('landing')}
          className="font-display text-xl font-bold tracking-tight text-[#0B192C] hover:text-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          WasteWise
        </button>

        {/* Zone 2: 5 concise single-line text navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => handleSelect('intelligence')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'intelligence'
                ? 'border-emerald-600 text-[#0B192C]'
                : 'border-transparent hover:text-[#0B192C] hover:border-slate-300'
            }`}
          >
            AI Scanner
          </button>
          <button
            type="button"
            onClick={() => handleSelect('explorer')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'explorer'
                ? 'border-emerald-600 text-[#0B192C]'
                : 'border-transparent hover:text-[#0B192C] hover:border-slate-300'
            }`}
          >
            Science
          </button>
          <button
            type="button"
            onClick={() => handleSelect('impact')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'impact'
                ? 'border-emerald-600 text-[#0B192C]'
                : 'border-transparent hover:text-[#0B192C] hover:border-slate-300'
            }`}
          >
            Impact
          </button>
          <button
            type="button"
            onClick={() => handleSelect('wastewatch')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeSection === 'wastewatch'
                ? 'border-emerald-600 text-[#0B192C]'
                : 'border-transparent hover:text-[#0B192C] hover:border-slate-300'
            }`}
          >
            WasteWatch
          </button>

          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setModulesOpen((prev) => !prev)}
              aria-expanded={modulesOpen}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-[#0B192C] transition-colors cursor-pointer"
            >
              Platform
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  modulesOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {modulesOpen && (
              <div className="absolute right-0 mt-3 w-[440px] bg-white border border-slate-200 rounded-xl shadow-lg p-3 grid grid-cols-1 gap-1 z-50">
                {ALL_MODULES.map((mod, idx) => (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => handleSelect(mod.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors cursor-pointer flex items-baseline justify-between gap-4 ${
                      activeSection === mod.id
                        ? 'bg-emerald-50 text-emerald-900'
                        : 'hover:bg-slate-50 text-[#0B192C]'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold">
                        0{idx + 1}. {mod.label}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {mod.summary}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {!authReady ? (
            <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
              Loading...
            </span>
          ) : user ? (
            <div className="hidden md:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B192C] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="max-w-[130px] truncate">
                  {user.displayName || user.email || 'Account'}
                </span>
                <LogOut className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isSigningIn}
              onClick={onSignIn}
              className="hidden md:inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#0B192C] hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSigningIn ? 'Signing in...' : 'Sign In'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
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
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto">
          {ALL_MODULES.map((mod, idx) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => handleSelect(mod.id)}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                activeSection === mod.id
                  ? 'bg-emerald-50 text-emerald-900'
                  : 'text-[#0B192C] hover:bg-slate-50'
              }`}
            >
              0{idx + 1}. {mod.label}
            </button>
          ))}
          <div className="pt-3 border-t border-slate-100">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignOut();
                }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-[#0B192C] bg-slate-100 rounded-lg cursor-pointer"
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
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B192C] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg cursor-pointer"
              >
                {isSigningIn ? 'Signing in...' : 'Sign In with Google'}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
