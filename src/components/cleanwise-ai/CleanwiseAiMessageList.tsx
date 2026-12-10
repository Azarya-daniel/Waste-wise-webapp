import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowDown, RotateCcw, Sparkles } from 'lucide-react';
import type { WiseAiMessageRecord } from '../../types';
import { CleanwiseMark } from '../CleanwiseLogo';
import { CleanwiseAiMessageBubble } from './CleanwiseAiMessageBubble';
import {
  CLEANWISE_TAGLINE,
  CLEANWISE_WELCOME_MESSAGE,
  SUGGESTED_PROMPTS,
} from './constants';

interface CleanwiseAiMessageListProps {
  user: User | null;
  displayName: string | null;
  messages: WiseAiMessageRecord[];
  isOpen: boolean;
  isGenerating: boolean;
  isCreatingConversation: boolean;
  errorState: {
    message: string;
    failedPrompt: string;
    requiresAuth?: boolean;
  } | null;
  onSelectPrompt: (prompt: string) => void;
  onSignIn: () => void;
  onRetryFailedPrompt: () => void;
  onDismissError: () => void;
}

export function CleanwiseAiMessageList({
  user,
  displayName,
  messages,
  isOpen,
  isGenerating,
  isCreatingConversation,
  errorState,
  onSelectPrompt,
  onSignIn,
  onRetryFailedPrompt,
  onDismissError,
}: CleanwiseAiMessageListProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [isPinnedToBottom, setIsPinnedToBottom] = useState(true);

  const isEmptyThread = messages.length === 0;
  const hasActiveStreamingBubble = messages.some((m) => m.pending);
  const showThinkingIndicator = isGenerating && !hasActiveStreamingBubble;

  const latestContentKey =
    messages.length > 0 ? messages[messages.length - 1]?.content.length ?? 0 : 0;

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsPinnedToBottom(distanceFromBottom < 80);
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    setIsPinnedToBottom(true);
    messagesEndRef.current?.scrollIntoView({ behavior, block: 'end' });
  }, []);

  useEffect(() => {
    if (!isOpen || !isPinnedToBottom) return;
    messagesEndRef.current?.scrollIntoView({
      behavior: hasActiveStreamingBubble ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [
    isOpen,
    isPinnedToBottom,
    messages.length,
    latestContentKey,
    isGenerating,
    errorState,
    hasActiveStreamingBubble,
  ]);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-4 space-y-4"
      >
        {isEmptyThread ? (
          <div className="space-y-5 py-1">
            {/* Welcome Card */}
            <div className="rounded-2xl bg-gradient-to-br from-emerald-50/80 to-slate-50 dark:from-[#0F2138] dark:to-[#0B192C] border border-emerald-200 dark:border-emerald-500/25 p-4 dark:shadow-[0_0_28px_rgba(16,185,129,0.08)]">
              <div className="flex items-start gap-3">
                <CleanwiseMark variant="badge" className="w-10 h-10 shrink-0" />
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-display font-bold text-sm text-[#0B192C] dark:text-white">
                      CLEANWISE AI
                    </span>
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      {CLEANWISE_TAGLINE}
                    </span>
                  </div>
                  {displayName && (
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Welcome back, {displayName}
                    </p>
                  )}
                  <p className="text-[13.5px] leading-relaxed text-slate-800 dark:text-slate-100">
                    {CLEANWISE_WELCOME_MESSAGE}
                  </p>
                </div>
              </div>
            </div>

            {!user && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B192C] border border-slate-200 dark:border-slate-800 px-3.5 py-3 flex items-center justify-between gap-3">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                  Sign in with Google to ask CLEANWISE AI questions and keep your conversation history.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold shrink-0 transition-colors cursor-pointer"
                >
                  Sign in
                </button>
              </div>
            )}

            {/* Suggested Prompts */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Sparkles className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>Suggested Environmental Topics</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {SUGGESTED_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => onSelectPrompt(item.prompt)}
                    className="text-left px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-emerald-50/70 dark:bg-[#0B192C] dark:hover:bg-[#10243E] border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-400/40 transition-all group cursor-pointer"
                  >
                    <span className="block text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-0.5">
                      {item.label}
                    </span>
                    <span className="block text-xs text-slate-700 dark:text-slate-200 group-hover:text-[#0B192C] dark:group-hover:text-white leading-snug">
                      {item.prompt}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg) => (
              <CleanwiseAiMessageBubble key={msg.id} message={msg} />
            ))}

            {/* Initial Thinking Indicator before first streamed token arrives */}
            {showThinkingIndicator && (
              <div className="flex gap-2.5 justify-start">
                <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-400/35 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5">
                  <CleanwiseMark variant="outline" className="w-4 h-4" />
                </div>
                <div className="rounded-2xl rounded-tl-sm px-4 py-3 bg-slate-50 dark:bg-[#0F2138] border border-emerald-200 dark:border-emerald-500/25 flex items-center gap-2.5">
                  <span className="flex items-center gap-1" aria-hidden="true">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-bounce motion-reduce:animate-none [animation-delay:0ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-bounce motion-reduce:animate-none [animation-delay:150ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-bounce motion-reduce:animate-none [animation-delay:300ms]" />
                  </span>
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    {isCreatingConversation
                      ? 'Starting conversation…'
                      : 'CLEANWISE AI is analyzing your question…'}
                  </span>
                </div>
              </div>
            )}
          </>
        )}

        {/* Inline Error Message with Retry */}
        {errorState && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-500/35 p-3 space-y-2">
            <p className="text-xs text-rose-900 dark:text-rose-100 leading-relaxed">
              {errorState.message}
            </p>
            <div className="flex items-center gap-2">
              {errorState.requiresAuth ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Sign in with Google
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRetryFailedPrompt}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={onDismissError}
                className="px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {!isEmptyThread && !isPinnedToBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          aria-label="Jump to latest message"
          className="absolute bottom-3 right-4 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/95 dark:bg-[#0B192C]/95 border border-slate-200 dark:border-emerald-500/40 shadow-md text-[11px] font-medium text-[#0B192C] dark:text-emerald-300 hover:border-emerald-500 cursor-pointer"
        >
          <ArrowDown className="w-3 h-3" />
          <span>Latest</span>
        </button>
      )}
    </div>
  );
}
