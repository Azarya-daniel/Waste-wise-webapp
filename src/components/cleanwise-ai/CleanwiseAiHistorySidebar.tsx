import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, MessageSquarePlus, Search, Trash2, X } from 'lucide-react';
import type { WiseAiConversationRecord } from '../../types';

interface CleanwiseAiHistorySidebarProps {
  user: User | null;
  isExpanded: boolean;
  conversations: WiseAiConversationRecord[];
  activeConversationId: string | null;
  pendingDeleteConvId: string | null;
  onStartNewConversation: () => void;
  onSelectConversation: (conversationId: string) => void;
  onRequestDeleteConversation: (conversationId: string) => void;
  onCancelDeleteConversation: () => void;
  onConfirmDeleteConversation: (conversationId: string) => void;
  onCloseSidebar: () => void;
  onSignIn: () => void;
}

function formatConversationDate(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return 'Just now';
  try {
    const diffMs = Date.now() - ms;
    const diffMin = Math.floor(diffMs / 60_000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return new Date(ms).toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export function CleanwiseAiHistorySidebar({
  user,
  isExpanded,
  conversations,
  activeConversationId,
  pendingDeleteConvId,
  onStartNewConversation,
  onSelectConversation,
  onRequestDeleteConversation,
  onCancelDeleteConversation,
  onConfirmDeleteConversation,
  onCloseSidebar,
  onSignIn,
}: CleanwiseAiHistorySidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.lastMessagePreview && c.lastMessagePreview.toLowerCase().includes(q))
    );
  }, [conversations, searchQuery]);

  return (
    <aside
      aria-label="CLEANWISE AI Conversation History"
      className={`${
        isExpanded
          ? 'w-72 shrink-0 border-r border-slate-200 dark:border-slate-800/90'
          : 'absolute inset-0 z-20'
      } bg-slate-50 dark:bg-[#091526] flex flex-col min-h-0`}
    >
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Conversation History
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onStartNewConversation}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-300 dark:border-emerald-400/30 text-[11.5px] font-medium text-emerald-800 dark:text-emerald-300 cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            New
          </button>
          {!isExpanded && (
            <button
              type="button"
              onClick={onCloseSidebar}
              aria-label="Close history"
              className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-[#0B192C] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {user && conversations.length > 0 && (
        <div className="px-2.5 pt-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter threads..."
              aria-label="Filter conversation threads"
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-white dark:bg-[#07111F] border border-slate-200 dark:border-slate-800 text-xs text-[#0B192C] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {!user ? (
          <div className="p-4 rounded-xl bg-white dark:bg-[#0F2138] border border-slate-200 dark:border-slate-800 text-center space-y-2.5">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Sign in with Google to save and revisit your environmental science conversations across sessions.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="w-full py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Sign in with Google
            </button>
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
            No saved conversations yet. Ask CLEANWISE AI a question to start your research history.
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
            No matching conversations found.
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            const isPendingDelete = pendingDeleteConvId === conv.id;
            return (
              <div
                key={conv.id}
                className={`group rounded-xl border transition-colors ${
                  isActive
                    ? 'bg-emerald-50 dark:bg-emerald-500/12 border-emerald-300 dark:border-emerald-400/40'
                    : 'bg-white dark:bg-[#0B192C]/60 border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5 p-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-[#0B192C] dark:text-white truncate">
                      {conv.title}
                    </p>
                    {conv.lastMessagePreview && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {conv.lastMessagePreview}
                      </p>
                    )}
                    <div className="flex items-center gap-2 mt-1 text-[10.5px] font-mono text-slate-500 dark:text-slate-500 tabular-nums">
                      <span>{conv.messageCount} msgs</span>
                      <span>·</span>
                      <span>{formatConversationDate(conv.updatedAtMs)}</span>
                    </div>
                  </button>

                  {isPendingDelete ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onConfirmDeleteConversation(conv.id)}
                        title="Confirm delete"
                        aria-label="Confirm delete conversation"
                        className="p-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={onCancelDeleteConversation}
                        title="Cancel"
                        aria-label="Cancel delete conversation"
                        className="p-1.5 rounded-md bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRequestDeleteConversation(conv.id)}
                      title="Delete conversation"
                      aria-label="Delete conversation"
                      className="p-1.5 rounded-md text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 opacity-70 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
