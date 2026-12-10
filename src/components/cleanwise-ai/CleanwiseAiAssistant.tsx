import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { X } from 'lucide-react';
import { ApiRequestError } from '../../lib/apiClient';
import {
  deleteWiseAiConversation,
  deriveConversationTitle,
  persistWiseAiMessage,
  streamCleanwiseAiPrompt,
  subscribeWiseAiConversations,
  subscribeWiseAiMessages,
} from '../../lib/wiseAiService';
import type {
  WiseAiConversationRecord,
  WiseAiDepth,
  WiseAiMessageRecord,
} from '../../types';
import { CleanwiseMark } from '../CleanwiseLogo';
import { CleanwiseAiComposer } from './CleanwiseAiComposer';
import { CleanwiseAiDepthSelector } from './CleanwiseAiDepthSelector';
import { CleanwiseAiHeader } from './CleanwiseAiHeader';
import { CleanwiseAiHistorySidebar } from './CleanwiseAiHistorySidebar';
import { CleanwiseAiMessageList } from './CleanwiseAiMessageList';
import { executeCleanwiseAiTurn } from './turnExecutor';

interface CleanwiseAiAssistantProps {
  user: User | null;
  onSignIn: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function CleanwiseAiAssistant({
  user,
  onSignIn,
  open,
  onOpenChange,
}: CleanwiseAiAssistantProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open !== undefined ? open : internalOpen;
  const setIsOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === 'function' ? next(isOpen) : next;
      if (open === undefined) {
        setInternalOpen(resolved);
      }
      onOpenChange?.(resolved);
    },
    [isOpen, open, onOpenChange]
  );

  const [isExpanded, setIsExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const [depth, setDepth] = useState<WiseAiDepth>('academic');
  const [inputValue, setInputValue] = useState('');

  const [conversations, setConversations] = useState<WiseAiConversationRecord[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [confirmedConversationIds, setConfirmedConversationIds] = useState<Set<string>>(
    () => new Set()
  );
  const [cloudMessages, setCloudMessages] = useState<WiseAiMessageRecord[]>([]);
  const [localMessages, setLocalMessages] = useState<WiseAiMessageRecord[]>([]);

  const [isCreatingConversation, setIsCreatingConversation] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    failedPrompt: string;
    requiresAuth?: boolean;
  } | null>(null);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);

  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [pendingDeleteConvId, setPendingDeleteConvId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const conversationEpochRef = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const userId = user?.uid ?? null;

  const isActiveConversationPersisted = useMemo(() => {
    if (!activeConversationId) return false;
    if (confirmedConversationIds.has(activeConversationId)) return true;
    return conversations.some((c) => c.id === activeConversationId);
  }, [activeConversationId, confirmedConversationIds, conversations]);

  const markConversationPersisted = useCallback((conversationId: string) => {
    setConfirmedConversationIds((prev) => {
      if (prev.has(conversationId)) return prev;
      const next = new Set(prev);
      next.add(conversationId);
      return next;
    });
  }, []);

  const unmarkConversationPersisted = useCallback((conversationId: string) => {
    setConfirmedConversationIds((prev) => {
      if (!prev.has(conversationId)) return prev;
      const next = new Set(prev);
      next.delete(conversationId);
      return next;
    });
  }, []);

  const displayName = useMemo(() => {
    const raw = user?.displayName?.trim();
    if (!raw) return null;
    return raw.split(/\s+/)[0] || raw;
  }, [user?.displayName]);

  // Subscribe to authenticated user's CLEANWISE AI conversation list
  useEffect(() => {
    conversationEpochRef.current += 1;

    if (!userId) {
      setConversations([]);
      setCloudMessages([]);
      setLocalMessages([]);
      setConfirmedConversationIds(new Set());
      setActiveConversationId(null);
      setIsCreatingConversation(false);
      setCloudNotice(null);
      return;
    }

    let isSubscribed = true;
    const unsub = subscribeWiseAiConversations(
      userId,
      (list) => {
        if (!isSubscribed) return;
        setConversations(list);
      },
      (msg) => {
        if (!isSubscribed) return;
        setCloudNotice(msg);
      }
    );

    return () => {
      isSubscribed = false;
      unsub();
    };
  }, [userId]);

  // Subscribe to active conversation's messages ONLY once parent doc is confirmed in Firestore
  useEffect(() => {
    if (!userId || !activeConversationId || !isActiveConversationPersisted) {
      setCloudMessages([]);
      return;
    }

    let isSubscribed = true;
    const targetConvId = activeConversationId;

    const unsub = subscribeWiseAiMessages(
      userId,
      targetConvId,
      (msgs) => {
        if (!isSubscribed) return;
        setCloudMessages(msgs);
        // Remove local optimistic messages that have synced from Firestore
        const syncedIds = new Set(msgs.map((m) => m.id));
        setLocalMessages((prev) =>
          prev.filter(
            (m) => m.conversationId === targetConvId && !syncedIds.has(m.id)
          )
        );
      },
      (msg) => {
        if (!isSubscribed) return;
        setCloudNotice(msg);
      }
    );

    return () => {
      isSubscribed = false;
      unsub();
    };
  }, [userId, activeConversationId, isActiveConversationPersisted]);

  // Merge synced Firestore messages with unsynced/streaming local messages cleanly
  const displayedMessages = useMemo(() => {
    const merged = new Map<string, WiseAiMessageRecord>();
    for (const msg of cloudMessages) {
      merged.set(msg.id, msg);
    }
    for (const msg of localMessages) {
      if (!activeConversationId || msg.conversationId === activeConversationId) {
        if (!merged.has(msg.id)) {
          merged.set(msg.id, msg);
        }
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0)
    );
  }, [cloudMessages, localMessages, activeConversationId]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  // Close panel on Escape key & focus composer when opened
  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 50);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, setIsOpen]);

  // Cleanup active request on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleStopGenerating = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsGenerating(false);
    setIsCreatingConversation(false);
  }, []);

  const handleStartNewConversation = useCallback(() => {
    conversationEpochRef.current += 1;
    if (isGenerating) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      setIsGenerating(false);
    }
    setIsCreatingConversation(false);
    setActiveConversationId(null);
    setCloudMessages([]);
    setLocalMessages([]);
    setErrorState(null);
    setConfirmClearOpen(false);
    setPendingDeleteConvId(null);
    setShowHistory(false);
    window.setTimeout(() => textareaRef.current?.focus(), 60);
  }, [isGenerating]);

  const handleSelectConversation = useCallback(
    (conversationId: string) => {
      if (conversationId === activeConversationId) {
        if (!isExpanded) {
          setShowHistory(false);
        }
        return;
      }
      conversationEpochRef.current += 1;
      if (isGenerating) {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        setIsGenerating(false);
      }
      setIsCreatingConversation(false);
      setCloudMessages([]);
      setActiveConversationId(conversationId);
      setLocalMessages([]);
      setErrorState(null);
      setConfirmClearOpen(false);
      setPendingDeleteConvId(null);
      if (!isExpanded) {
        setShowHistory(false);
      }
    },
    [activeConversationId, isGenerating, isExpanded]
  );

  const handleConfirmClearConversation = useCallback(async () => {
    conversationEpochRef.current += 1;
    if (isGenerating) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      setIsGenerating(false);
    }
    setIsCreatingConversation(false);

    const targetConvId = activeConversationId;
    setConfirmClearOpen(false);
    setErrorState(null);
    setLocalMessages([]);
    setCloudMessages([]);
    setActiveConversationId(null);

    if (user && targetConvId) {
      unmarkConversationPersisted(targetConvId);
      setIsDeleting(true);
      try {
        await deleteWiseAiConversation(user.uid, targetConvId);
      } catch {
        setCloudNotice(
          'Cleared locally. Could not remove thread from Firestore until updated rules are deployed.'
        );
      } finally {
        setIsDeleting(false);
      }
    }
  }, [isGenerating, activeConversationId, user, unmarkConversationPersisted]);

  const handleDeleteHistoryItem = useCallback(
    async (convId: string) => {
      if (!user) return;
      setIsDeleting(true);
      setPendingDeleteConvId(null);
      unmarkConversationPersisted(convId);
      if (activeConversationId === convId) {
        conversationEpochRef.current += 1;
        setActiveConversationId(null);
        setCloudMessages([]);
        setLocalMessages([]);
      }
      try {
        await deleteWiseAiConversation(user.uid, convId);
      } catch {
        setCloudNotice(
          'Unable to delete conversation from Firestore right now.'
        );
      } finally {
        setIsDeleting(false);
      }
    },
    [user, activeConversationId, unmarkConversationPersisted]
  );

  const sendPrompt = useCallback(
    async (rawPromptText: string, options?: { skipAddingUserBubble?: boolean }) => {
      const trimmed = rawPromptText.trim();
      if (!trimmed || isGenerating) return;

      if (!user) {
        setErrorState({
          message:
            'Please sign in with Google to ask CLEANWISE AI and sync your conversation history securely.',
          failedPrompt: trimmed,
          requiresAuth: true,
        });
        return;
      }

      setErrorState(null);
      setConfirmClearOpen(false);

      const turnEpoch = conversationEpochRef.current;
      const isBrandNewThread = !activeConversationId;
      const conversationId =
        activeConversationId ??
        `conv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const needsParentCreation = isBrandNewThread || !isActiveConversationPersisted;
      const threadTitle =
        activeConversation?.title || deriveConversationTitle(trimmed);

      if (isBrandNewThread) {
        setActiveConversationId(conversationId);
      }

      const historyBeforeSend = displayedMessages
        .filter((m) => !m.error && !m.pending)
        .slice(-20)
        .map((m) => ({ role: m.role, content: m.content }));

      const baseCount =
        activeConversation?.messageCount ?? displayedMessages.length;

      if (!options?.skipAddingUserBubble) {
        setInputValue('');
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsGenerating(true);

      try {
        await executeCleanwiseAiTurn({
          uid: user.uid,
          conversationId,
          threadTitle,
          trimmedPrompt: trimmed,
          historyBeforeSend,
          depth,
          baseCount,
          needsParentCreation,
          skipAddingUserBubble: Boolean(options?.skipAddingUserBubble),
          signal: controller.signal,
          persistMessage: persistWiseAiMessage,
          streamPromptToAi: streamCleanwiseAiPrompt,
          onUserBubble: (userMsgId, userTimestampMs) => {
            if (conversationEpochRef.current !== turnEpoch) return;
            const optimisticUserMsg: WiseAiMessageRecord = {
              id: userMsgId,
              uid: user.uid,
              conversationId,
              role: 'user',
              content: trimmed,
              createdAtMs: userTimestampMs,
            };
            setLocalMessages((prev) => [...prev, optimisticUserMsg]);
          },
          onCreatingParentChange: (creating) => {
            if (conversationEpochRef.current === turnEpoch) {
              setIsCreatingConversation(creating);
            }
          },
          onParentCommitted: (committedConvId) => {
            markConversationPersisted(committedConvId);
          },
          onParentCommitFailed: () => {
            if (conversationEpochRef.current !== turnEpoch) return;
            setCloudNotice(
              needsParentCreation
                ? 'Could not create conversation in Firestore. Keeping messages in this session only.'
                : 'Message kept in this session. Deploy updated Firestore rules to persist CLEANWISE AI history.'
            );
          },
          onAssistantStart: (assistantMsgId, assistantTimestampMs) => {
            if (conversationEpochRef.current !== turnEpoch) return;
            const streamingMsg: WiseAiMessageRecord = {
              id: assistantMsgId,
              uid: user.uid,
              conversationId,
              role: 'assistant',
              content: '',
              createdAtMs: assistantTimestampMs,
              pending: true,
            };
            setLocalMessages((prev) => [...prev, streamingMsg]);
          },
          onAssistantDelta: (assistantMsgId, accumulatedContent) => {
            if (conversationEpochRef.current !== turnEpoch) return;
            setLocalMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: accumulatedContent, pending: true }
                  : m
              )
            );
          },
          onAssistantComplete: (assistantMsgId, finalContent) => {
            if (conversationEpochRef.current !== turnEpoch) return;
            setLocalMessages((prev) => {
              const exists = prev.some((m) => m.id === assistantMsgId);
              if (!exists) {
                return [
                  ...prev,
                  {
                    id: assistantMsgId,
                    uid: user.uid,
                    conversationId,
                    role: 'assistant',
                    content: finalContent,
                    createdAtMs: Date.now(),
                    pending: false,
                  },
                ];
              }
              return prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: finalContent, pending: false }
                  : m
              );
            });
          },
          onAssistantDiscard: (assistantMsgId) => {
            setLocalMessages((prev) =>
              prev.filter((m) => m.id !== assistantMsgId)
            );
          },
          onAssistantPersistFailed: () => {
            if (conversationEpochRef.current !== turnEpoch) return;
            setCloudNotice(
              'Reply kept in this session. Deploy updated Firestore rules to persist CLEANWISE AI history.'
            );
          },
          isStale: () => conversationEpochRef.current !== turnEpoch,
        });
      } catch (err) {
        if (conversationEpochRef.current !== turnEpoch) {
          return;
        }
        if (err instanceof ApiRequestError && err.status === 499) {
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'CLEANWISE AI could not complete your request. Please try again.';
        setErrorState({
          message,
          failedPrompt: trimmed,
          requiresAuth:
            err instanceof ApiRequestError && err.status === 401,
        });
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        if (conversationEpochRef.current === turnEpoch) {
          setIsGenerating(false);
          setIsCreatingConversation(false);
        }
      }
    },
    [
      isGenerating,
      user,
      activeConversationId,
      isActiveConversationPersisted,
      activeConversation,
      displayedMessages,
      depth,
      markConversationPersisted,
    ]
  );

  const handleRetryFailedPrompt = useCallback(() => {
    if (!errorState?.failedPrompt) return;
    const retryText = errorState.failedPrompt;
    const lastMsg = displayedMessages[displayedMessages.length - 1];
    const alreadyHasBubble =
      lastMsg?.role === 'user' && lastMsg.content.trim() === retryText;
    void sendPrompt(retryText, { skipAddingUserBubble: alreadyHasBubble });
  }, [errorState, displayedMessages, sendPrompt]);

  const isEmptyThread = displayedMessages.length === 0;

  return (
    <>
      {/* Floating Bottom-Right CLEANWISE AI Launcher */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open CLEANWISE AI environmental assistant"
          className="fixed bottom-5 right-5 z-50 group flex items-center gap-3 pl-3.5 pr-4 py-3 rounded-2xl bg-white dark:bg-[#0B192C] text-[#0B192C] dark:text-white border border-emerald-500/40 dark:border-emerald-400/35 shadow-[0_14px_34px_-8px_rgba(11,25,44,0.18),0_0_20px_rgba(16,185,129,0.14)] dark:shadow-[0_14px_34px_-8px_rgba(7,17,31,0.75),0_0_24px_rgba(16,185,129,0.22)] hover:border-emerald-600/70 dark:hover:border-emerald-400/70 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <CleanwiseMark variant="badge" className="w-9 h-9 shrink-0" />
          <span className="flex flex-col items-start text-left">
            <span className="font-display font-semibold text-sm tracking-tight text-[#0B192C] dark:text-white whitespace-nowrap leading-tight">
              CLEANWISE AI
            </span>
            <span className="text-[11px] text-emerald-700 dark:text-emerald-300/90 whitespace-nowrap leading-tight">
              Environmental Assistant
            </span>
          </span>
        </button>
      )}

      {/* Expandable CLEANWISE AI Assistant Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="CLEANWISE AI Environmental Science Assistant"
          className={`fixed z-50 flex flex-col overflow-hidden bg-white dark:bg-[#07111F] text-[#0B192C] dark:text-slate-100 border border-slate-200 dark:border-emerald-500/30 shadow-[0_24px_64px_-12px_rgba(11,25,44,0.24)] dark:shadow-[0_24px_64px_-12px_rgba(2,8,20,0.9),0_0_36px_rgba(16,185,129,0.16)] transition-all duration-200 ${
            isExpanded
              ? 'inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[min(920px,calc(100vw-40px))] sm:h-[min(780px,calc(100vh-56px))] sm:rounded-2xl'
              : 'inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[440px] sm:h-[min(680px,calc(100vh-64px))] sm:rounded-2xl'
          }`}
        >
          <div className="h-[2px] w-full bg-gradient-to-r from-emerald-500/20 via-emerald-500 dark:via-emerald-400 to-teal-400/20 shrink-0" />

          <CleanwiseAiHeader
            activeConversationTitle={activeConversation?.title ?? null}
            showHistory={showHistory}
            isExpanded={isExpanded}
            isEmptyThread={isEmptyThread}
            isDeleting={isDeleting}
            onToggleHistory={() => setShowHistory((prev) => !prev)}
            onStartNewConversation={handleStartNewConversation}
            onRequestClearConversation={() => setConfirmClearOpen(true)}
            onToggleExpanded={() => setIsExpanded((prev) => !prev)}
            onClose={() => setIsOpen(false)}
          />

          {/* Inline Clear Confirmation Banner (No window.confirm) */}
          {confirmClearOpen && (
            <div className="px-4 py-2.5 bg-rose-50 dark:bg-rose-950/60 border-b border-rose-200 dark:border-rose-500/35 flex items-center justify-between gap-3 shrink-0">
              <p className="text-xs text-rose-900 dark:text-rose-100">
                Clear this conversation and delete its saved messages?
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(false)}
                  className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmClearConversation()}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                >
                  Clear thread
                </button>
              </div>
            </div>
          )}

          {/* Non-blocking Cloud Sync Notice */}
          {cloudNotice && (
            <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-500/30 flex items-center justify-between gap-2 text-[11.5px] text-amber-900 dark:text-amber-200 shrink-0">
              <span>{cloudNotice}</span>
              <button
                type="button"
                onClick={() => setCloudNotice(null)}
                aria-label="Dismiss notice"
                className="text-amber-700 dark:text-amber-300 hover:text-[#0B192C] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Main Body: Optional History Sidebar + Chat Stream */}
          <div className="flex-1 flex min-h-0 relative overflow-hidden">
            {showHistory && (
              <CleanwiseAiHistorySidebar
                user={user}
                isExpanded={isExpanded}
                conversations={conversations}
                activeConversationId={activeConversationId}
                pendingDeleteConvId={pendingDeleteConvId}
                onStartNewConversation={handleStartNewConversation}
                onSelectConversation={handleSelectConversation}
                onRequestDeleteConversation={(id) => setPendingDeleteConvId(id)}
                onCancelDeleteConversation={() => setPendingDeleteConvId(null)}
                onConfirmDeleteConversation={(id) =>
                  void handleDeleteHistoryItem(id)
                }
                onCloseSidebar={() => setShowHistory(false)}
                onSignIn={onSignIn}
              />
            )}

            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              <CleanwiseAiDepthSelector
                depth={depth}
                onChangeDepth={setDepth}
              />

              <CleanwiseAiMessageList
                user={user}
                displayName={displayName}
                messages={displayedMessages}
                isOpen={isOpen}
                isGenerating={isGenerating}
                isCreatingConversation={isCreatingConversation}
                errorState={errorState}
                onSelectPrompt={(prompt) => void sendPrompt(prompt)}
                onSignIn={onSignIn}
                onRetryFailedPrompt={handleRetryFailedPrompt}
                onDismissError={() => setErrorState(null)}
              />

              <CleanwiseAiComposer
                value={inputValue}
                isGenerating={isGenerating}
                isOpen={isOpen}
                textareaRef={textareaRef}
                onChange={setInputValue}
                onSubmit={() => void sendPrompt(inputValue)}
                onStop={handleStopGenerating}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
