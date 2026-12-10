import {
  Eraser,
  History,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  X,
} from 'lucide-react';
import { CleanwiseMark } from '../CleanwiseLogo';
import { CLEANWISE_TAGLINE } from './constants';

interface CleanwiseAiHeaderProps {
  activeConversationTitle: string | null;
  showHistory: boolean;
  isExpanded: boolean;
  isEmptyThread: boolean;
  isDeleting: boolean;
  onToggleHistory: () => void;
  onStartNewConversation: () => void;
  onRequestClearConversation: () => void;
  onToggleExpanded: () => void;
  onClose: () => void;
}

export function CleanwiseAiHeader({
  activeConversationTitle,
  showHistory,
  isExpanded,
  isEmptyThread,
  isDeleting,
  onToggleHistory,
  onStartNewConversation,
  onRequestClearConversation,
  onToggleExpanded,
  onClose,
}: CleanwiseAiHeaderProps) {
  return (
    <header className="flex items-center justify-between gap-2 px-4 py-3 bg-slate-50 dark:bg-[#0B192C]/95 border-b border-slate-200 dark:border-slate-800/90 shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <CleanwiseMark variant="badge" className="w-9 h-9 shrink-0" />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-display font-bold text-sm sm:text-[15px] text-[#0B192C] dark:text-white tracking-tight truncate">
              CLEANWISE AI
            </h2>
            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300/90 hidden sm:inline">
              Science Companion
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {activeConversationTitle || CLEANWISE_TAGLINE}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onToggleHistory}
          title="Conversation history"
          aria-label="Toggle conversation history"
          aria-pressed={showHistory}
          className={`p-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            showHistory
              ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-400/35'
              : 'text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/80 border border-transparent'
          }`}
        >
          <History className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onStartNewConversation}
          title="New conversation"
          aria-label="Start new conversation"
          className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4" />
        </button>

        {!isEmptyThread && (
          <button
            type="button"
            onClick={onRequestClearConversation}
            disabled={isDeleting}
            title="Clear conversation"
            aria-label="Clear active conversation"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Eraser className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onToggleExpanded}
          title={isExpanded ? 'Compact view' : 'Expand view'}
          aria-label={isExpanded ? 'Compact view' : 'Expand view'}
          className="hidden sm:inline-flex p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
        >
          {isExpanded ? (
            <Minimize2 className="w-4 h-4" />
          ) : (
            <Maximize2 className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          onClick={onClose}
          title="Close CLEANWISE AI"
          aria-label="Close CLEANWISE AI assistant"
          className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
