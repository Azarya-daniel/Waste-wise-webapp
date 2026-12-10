import React from 'react';
import { resolvePrimaryNavSection } from '../lib/routes';
import type { WasteSection } from '../types';

interface WorkspaceSubnavProps {
  activeSection: WasteSection;
  onNavigate: (section: WasteSection) => void;
}

const WORKSPACE_TABS: { id: WasteSection; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'intelligence', label: 'AI Waste Scanner' },
  { id: 'ecochallenge', label: 'EcoChallenge' },
  { id: 'wastewatch', label: 'WasteWatch' },
  { id: 'explorer', label: 'Waste Science Explorer' },
  { id: 'research', label: 'Research Lab' },
];

export const WorkspaceSubnav: React.FC<WorkspaceSubnavProps> = ({
  activeSection,
  onNavigate,
}) => {
  const primaryActive = resolvePrimaryNavSection(activeSection);

  return (
    <div className="bg-slate-50 dark:bg-[#0B192C] border-b border-slate-200 dark:border-[#1E3252] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div
          role="tablist"
          aria-label="CLEANWISE core features"
          className="flex items-center gap-1.5 py-2.5 overflow-x-auto"
        >
          {WORKSPACE_TABS.map((tab) => {
            const active = primaryActive === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => onNavigate(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0B192C] dark:bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#132642]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
