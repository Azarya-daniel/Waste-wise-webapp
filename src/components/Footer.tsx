import React from 'react';
import { CleanwiseWordmark } from './CleanwiseLogo';
import type { WasteSection } from '../types';

interface FooterProps {
  onNavigate: (section: WasteSection) => void;
  isAuthenticated?: boolean;
}

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  isAuthenticated = false,
}) => {
  return (
    <footer className="bg-slate-100 dark:bg-[#0B192C] text-slate-700 dark:text-slate-300 border-t border-slate-200 dark:border-[#1E3252] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-slate-200 dark:border-[#1E3252]">
          <div className="md:col-span-5">
            <button
              type="button"
              onClick={() => onNavigate(isAuthenticated ? 'home' : 'landing')}
              aria-label="CLEANWISE home"
              className="inline-flex items-center hover:opacity-90 transition-opacity cursor-pointer"
            >
              <CleanwiseWordmark size="md" showTagline />
            </button>
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm">
              Making environmental science accessible, encouraging responsible
              environmental action, and empowering communities through
              technology, research, education, and innovation.
            </p>
          </div>

          <div className="md:col-span-3 space-y-2.5 text-sm">
            <p className="font-semibold text-[#0B192C] dark:text-white">
              Core Workspace
            </p>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('intelligence')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              AI Waste Scanner
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ecochallenge')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              EcoChallenge
            </button>
          </div>

          <div className="md:col-span-4 space-y-2.5 text-sm">
            <p className="font-semibold text-[#0B192C] dark:text-white">
              Science &amp; Community
            </p>
            <button
              type="button"
              onClick={() => onNavigate('wastewatch')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              WasteWatch
            </button>
            <button
              type="button"
              onClick={() => onNavigate('explorer')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              Waste Science Explorer
            </button>
            <button
              type="button"
              onClick={() => onNavigate('research')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              Research Lab
            </button>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p>
            Reference datasets: World Bank What a Waste 2.0 · US EPA WARM v16 ·
            IPCC 2019 Waste Chapter.
          </p>
          <p>
            Interactive mapping powered by Leaflet &amp; OpenStreetMap contributors.
          </p>
        </div>
      </div>
    </footer>
  );
};
