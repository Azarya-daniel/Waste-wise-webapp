import React from 'react';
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
              className="font-display text-xl font-bold text-[#0B192C] dark:text-white hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              WasteWise
            </button>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm">
              Environmental material intelligence platform combining Gemini
              multimodal analysis, polymer science, transparent impact modeling,
              and citizen waste monitoring.
            </p>
          </div>

          <div className="md:col-span-3 space-y-2.5 text-sm">
            <p className="font-semibold text-[#0B192C] dark:text-white">
              Intelligence &amp; Science
            </p>
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
              >
                Application Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('intelligence')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              AI Waste Scanner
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
              onClick={() => onNavigate('impact')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              Impact Intelligence
            </button>
            <button
              type="button"
              onClick={() => onNavigate('simulator')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              Transformation Simulator
            </button>
          </div>

          <div className="md:col-span-4 space-y-2.5 text-sm">
            <p className="font-semibold text-[#0B192C] dark:text-white">
              Community &amp; Research
            </p>
            <button
              type="button"
              onClick={() => onNavigate('wastewatch')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              WasteWatch Community Map
            </button>
            <button
              type="button"
              onClick={() => onNavigate('research')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              Scientific Research Laboratory
            </button>
            <button
              type="button"
              onClick={() => onNavigate('observatory')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              Global Waste Observatory
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ecochallenge')}
              className="block text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
            >
              EcoChallenge
            </button>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p>
            Reference datasets: World Bank What a Waste 2.0 · US EPA WARM v16 ·
            IPCC 2019 Waste Chapter.
          </p>
          <p>
            Mapping powered by Google Maps Platform (
            <a
              href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[#0B192C] dark:hover:text-slate-200"
            >
              Terms
            </a>
            ).
          </p>
        </div>
      </div>
    </footer>
  );
};
