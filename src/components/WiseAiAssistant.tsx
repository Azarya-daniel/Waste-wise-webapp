import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowUp,
  Check,
  Clock,
  Eraser,
  History,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { ApiRequestError } from '../lib/apiClient';
import {
  deleteWiseAiConversation,
  deriveConversationTitle,
  generateWiseAiId,
  persistWiseAiMessage,
  sendWiseAiPrompt,
  subscribeWiseAiConversations,
  subscribeWiseAiMessages,
} from '../lib/wiseAiService';
import type {
  WiseAiConversationRecord,
  WiseAiDepth,
  WiseAiMessageRecord,
} from '../types';

interface WiseAiAssistantProps {
  user: User | null;
  onSignIn: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const WELCOME_MESSAGE =
  "Hello! I'm Wise AI, your environmental science companion. I can help you explore waste science, understand environmental challenges, and discover practical solutions. What would you like to learn today?";

const SUGGESTED_PROMPTS = [
  {
    label: 'Composting & food waste',
    prompt:
      'Why are fruit peels and coffee grounds compostable while cooked oily food requires extra care?',
  },
  {
    label: 'Wastewater treatment stages',
    prompt:
      'How does municipal wastewater and sewage treatment work step by step from screening to discharge?',
  },
  {
    label: 'Landfill methane chemistry',
    prompt:
      'What happens to organic waste buried inside an anaerobic landfill versus aerobic composting?',
  },
  {
    label: 'Polymer identification',
    prompt:
      'How can I distinguish #1 PET, #2 HDPE, and #5 PP plastics accurately and how do their recycling streams differ?',
  },
  {
    label: 'Microplastics & ecosystems',
    prompt:
      'How do microplastics enter rivers and oceans, and what impacts do they have on aquatic food webs?',
  },
];

const DEPTH_OPTIONS: Array<{
  id: WiseAiDepth;
  label: string;
  hint: string;
}> = [
  {
    id: 'foundational',
    label: 'Foundational',
    hint: 'Clear everyday explanations & practical takeaways',
  },
  {
    id: 'academic',
    label: 'Academic',
    hint: 'Structured mechanisms & environmental trade-offs',
  },
  {
    id: 'technical',
    label: 'Technical',
    hint: 'Chemistry, unit operations, C:N & BOD/COD rigor',
  },
];

function WiseAiEmblem({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M16 2.75L27.5 9.35V22.65L16 29.25L4.5 22.65V9.35L16 2.75Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M16 8.2C12.2 10.6 10.4 14.3 11.4 18.2C12.1 20.8 14.3 22.6 16 23.4C17.7 22.6 19.9 20.8 20.6 18.2C21.6 14.3 19.8 10.6 16 8.2Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <path
        d="M16 10.5V23.2M16 14.8L19.1 12.9M16 17.8L12.9 15.8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#0B192C] dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/70 font-mono text-[12px] text-emerald-700 dark:text-emerald-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function WiseAiFormattedContent({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: Array<{ ordered: boolean; text: string }> = [];
  let listType: 'ul' | 'ol' | null = null;

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    if (listType === 'ol') {
      blocks.push(
        <ol
          key={keyPrefix}
          className="my-2 space-y-1.5 pl-5 list-decimal text-slate-700 dark:text-slate-200"
        >
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineFormatting(item.text)}
            </li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul
          key={keyPrefix}
          className="my-2 space-y-1.5 pl-4 list-disc marker:text-emerald-600 dark:marker:text-emerald-400 text-slate-700 dark:text-slate-200"
        >
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineFormatting(item.text)}
            </li>
          ))}
        </ul>
      );
    }
    listItems = [];
    listType = null;
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(`list-${index}`);
      return;
    }

    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushList(`list-${index}`);
      blocks.push(
        <h4
          key={`h-${index}`}
          className="mt-3 first:mt-0 mb-1 text-[13px] font-semibold tracking-tight text-emerald-700 dark:text-emerald-300 font-display"
        >
          {renderInlineFormatting(headingMatch[1])}
        </h4>
      );
      return;
    }

    const unorderedMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (unorderedMatch) {
      if (listType === 'ol') flushList(`list-${index}`);
      listType = 'ul';
      listItems.push({ ordered: false, text: unorderedMatch[1] });
      return;
    }

    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (listType === 'ul') flushList(`list-${index}`);
      listType = 'ol';
      listItems.push({ ordered: true, text: orderedMatch[1] });
      return;
    }

    flushList(`list-${index}`);
    blocks.push(
      <p key={`p-${index}`} className="my-1.5 first:mt-0 last:mb-0 leading-relaxed text-slate-800 dark:text-slate-100">
        {renderInlineFormatting(trimmed)}
      </p>
    );
  });

  flushList('list-end');

  return <div className="text-[13.5px] leading-relaxed">{blocks}</div>;
}

function formatMessageTime(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '';
  try {
    return new Date(ms).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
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

export interface ExecuteWiseAiTurnParams {
  uid: string;
  conversationId: string;
  threadTitle: string;
  trimmedPrompt: string;
  historyBeforeSend: Array<{ role: 'user' | 'assistant'; content: string }>;
  depth: WiseAiDepth;
  baseCount: number;
  needsParentCreation: boolean;
  skipAddingUserBubble: boolean;
  signal: AbortSignal;
  persistMessage: typeof persistWiseAiMessage;
  sendPromptToAi: typeof sendWiseAiPrompt;
  onUserBubble: (messageId: string, createdAtMs: number) => void;
  onCreatingParentChange: (creating: boolean) => void;
  onParentCommitted: (conversationId: string) => void;
  onParentCommitFailed: () => void;
  onAssistantBubble: (messageId: string, reply: string, createdAtMs: number) => void;
  onAssistantPersistFailed: () => void;
  isStale: () => boolean;
}

export async function executeWiseAiConversationTurn(
  params: ExecuteWiseAiTurnParams
): Promise<void> {
  let parentReady = !params.needsParentCreation;

  if (!params.skipAddingUserBubble) {
    const userMsgId = generateWiseAiId('msg');
    params.onUserBubble(userMsgId, Date.now());

    if (params.needsParentCreation) {
      params.onCreatingParentChange(true);
    }
    try {
      await params.persistMessage({
        uid: params.uid,
        conversationId: params.conversationId,
        messageId: userMsgId,
        role: 'user',
        content: params.trimmedPrompt,
        title: params.threadTitle,
        isNewConversation: params.needsParentCreation,
        nextMessageCount: Math.max(1, params.baseCount + 1),
      });
      if (params.needsParentCreation) {
        parentReady = true;
        params.onParentCommitted(params.conversationId);
      }
    } catch {
      if (params.needsParentCreation) {
        parentReady = false;
      }
      params.onParentCommitFailed();
    } finally {
      if (params.needsParentCreation) {
        params.onCreatingParentChange(false);
      }
    }
  }

  if (params.signal.aborted || params.isStale()) {
    return;
  }

  const result = await params.sendPromptToAi({
    message: params.trimmedPrompt,
    history: params.historyBeforeSend,
    depth: params.depth,
    conversationTitle: params.threadTitle,
    signal: params.signal,
  });

  if (params.signal.aborted || params.isStale()) {
    return;
  }

  const assistantMsgId = generateWiseAiId('msg');
  params.onAssistantBubble(assistantMsgId, result.reply, Date.now());

  // Never call batch.update() on a parent conversation that failed to create.
  if (!parentReady) {
    return;
  }

  try {
    await params.persistMessage({
      uid: params.uid,
      conversationId: params.conversationId,
      messageId: assistantMsgId,
      role: 'assistant',
      content: result.reply,
      title: params.threadTitle,
      isNewConversation: false,
      nextMessageCount:
        params.baseCount + (params.skipAddingUserBubble ? 1 : 2),
    });
  } catch {
    params.onAssistantPersistFailed();
  }
}

export function WiseAiAssistant({
  user,
  onSignIn,
  open,
  onOpenChange,
}: WiseAiAssistantProps) {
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
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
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

  // Subscribe to authenticated user's Wise AI conversation list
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

  // Merge synced Firestore messages with unsynced/optimistic local messages cleanly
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

  // Auto-scroll on new messages or loading state
  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [displayedMessages.length, isGenerating, errorState, isOpen]);

  // Auto-resize multiline textarea up to 140px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(140, Math.max(44, el.scrollHeight))}px`;
  }, [inputValue, isOpen]);

  // Close panel on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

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
            'Please sign in with Google to ask Wise AI and sync your conversation history securely.',
          failedPrompt: trimmed,
          requiresAuth: true,
        });
        return;
      }

      setErrorState(null);
      setConfirmClearOpen(false);

      const turnEpoch = conversationEpochRef.current;
      const isBrandNewThread = !activeConversationId;
      const conversationId = activeConversationId ?? generateWiseAiId('conv');
      const needsParentCreation = isBrandNewThread || !isActiveConversationPersisted;
      const threadTitle =
        activeConversation?.title || deriveConversationTitle(trimmed);

      if (isBrandNewThread) {
        setActiveConversationId(conversationId);
      }

      const historyBeforeSend = displayedMessages
        .filter((m) => !m.error)
        .slice(-20)
        .map((m) => ({ role: m.role, content: m.content }));

      const baseCount = activeConversation?.messageCount ?? displayedMessages.length;

      if (!options?.skipAddingUserBubble) {
        setInputValue('');
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsGenerating(true);

      try {
        await executeWiseAiConversationTurn({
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
          sendPromptToAi: sendWiseAiPrompt,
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
                : 'Message kept in this session. Deploy updated Firestore rules to persist Wise AI history.'
            );
          },
          onAssistantBubble: (assistantMsgId, reply, assistantTimestampMs) => {
            if (conversationEpochRef.current !== turnEpoch) return;
            const optimisticAssistantMsg: WiseAiMessageRecord = {
              id: assistantMsgId,
              uid: user.uid,
              conversationId,
              role: 'assistant',
              content: reply,
              createdAtMs: assistantTimestampMs,
            };
            setLocalMessages((prev) => [...prev, optimisticAssistantMsg]);
          },
          onAssistantPersistFailed: () => {
            if (conversationEpochRef.current !== turnEpoch) return;
            setCloudNotice(
              'Reply kept in this session. Deploy updated Firestore rules to persist Wise AI history.'
            );
          },
          isStale: () => conversationEpochRef.current !== turnEpoch,
        });
      } catch (err) {
        if (conversationEpochRef.current !== turnEpoch) {
          return;
        }
        if (err instanceof ApiRequestError && err.status === 499) {
          // User pressed Stop generating
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Wise AI could not complete your request. Please try again.';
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

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(inputValue);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendPrompt(inputValue);
    }
  };

  const handleRetryFailedPrompt = () => {
    if (!errorState?.failedPrompt) return;
    const retryText = errorState.failedPrompt;
    // Skip adding duplicate user bubble if it is already the latest message in the stream
    const lastMsg = displayedMessages[displayedMessages.length - 1];
    const alreadyHasBubble =
      lastMsg?.role === 'user' && lastMsg.content.trim() === retryText;
    void sendPrompt(retryText, { skipAddingUserBubble: alreadyHasBubble });
  };

  const isEmptyThread = displayedMessages.length === 0;

  return (
    <>
      {/* Floating Bottom-Right Wise AI Launcher */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open Wise AI environmental assistant"
          className="fixed bottom-5 right-5 z-50 group flex items-center gap-3 pl-3.5 pr-4 py-3 rounded-2xl bg-white dark:bg-[#0B192C] text-[#0B192C] dark:text-white border border-emerald-500/40 dark:border-emerald-400/35 shadow-[0_14px_34px_-8px_rgba(11,25,44,0.18),0_0_20px_rgba(16,185,129,0.14)] dark:shadow-[0_14px_34px_-8px_rgba(7,17,31,0.75),0_0_24px_rgba(16,185,129,0.22)] hover:border-emerald-600/70 dark:hover:border-emerald-400/70 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-400/40 flex items-center justify-center text-emerald-700 dark:text-emerald-300 group-hover:bg-emerald-100 dark:group-hover:bg-emerald-500/25 transition-colors">
            <WiseAiEmblem className="w-5 h-5" />
          </span>
          <span className="flex flex-col items-start text-left">
            <span className="font-display font-semibold text-sm tracking-tight text-[#0B192C] dark:text-white whitespace-nowrap leading-tight">
              Wise AI
            </span>
            <span className="text-[11px] text-emerald-700 dark:text-emerald-300/90 whitespace-nowrap leading-tight">
              Environmental Assistant
            </span>
          </span>
        </button>
      )}

      {/* Expandable Wise AI Assistant Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Wise AI Environmental Science Assistant"
          className={`fixed z-50 flex flex-col overflow-hidden bg-white dark:bg-[#07111F] text-[#0B192C] dark:text-slate-100 border border-slate-200 dark:border-emerald-500/30 shadow-[0_24px_64px_-12px_rgba(11,25,44,0.24)] dark:shadow-[0_24px_64px_-12px_rgba(2,8,20,0.9),0_0_36px_rgba(16,185,129,0.16)] transition-all duration-200 ${
            isExpanded
              ? 'inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[min(920px,calc(100vw-40px))] sm:h-[min(780px,calc(100vh-56px))] sm:rounded-2xl'
              : 'inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[440px] sm:h-[min(680px,calc(100vh-64px))] sm:rounded-2xl'
          }`}
        >
          {/* Subtle Top Emerald Accent Line */}
          <div className="h-[2px] w-full bg-gradient-to-r from-emerald-500/20 via-emerald-500 dark:via-emerald-400 to-teal-400/20 shrink-0" />

          {/* Header */}
          <header className="flex items-center justify-between gap-2 px-4 py-3 bg-slate-50 dark:bg-[#0B192C]/95 border-b border-slate-200 dark:border-slate-800/90 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-400/40 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0 dark:shadow-[0_0_16px_rgba(16,185,129,0.2)]">
                <WiseAiEmblem className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-display font-bold text-sm sm:text-[15px] text-[#0B192C] dark:text-white tracking-tight truncate">
                    Wise AI
                  </h2>
                  <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300/90 hidden sm:inline">
                    Science Companion
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {activeConversation
                    ? activeConversation.title
                    : 'Waste, environmental & wastewater science'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowHistory((prev) => !prev)}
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
                onClick={handleStartNewConversation}
                title="New conversation"
                aria-label="Start new conversation"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>

              {!isEmptyThread && (
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(true)}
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
                onClick={() => setIsExpanded((prev) => !prev)}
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
                onClick={() => setIsOpen(false)}
                title="Close Wise AI"
                aria-label="Close Wise AI assistant"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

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
            {/* Conversation History Sidebar */}
            {showHistory && (
              <aside
                aria-label="Wise AI Conversation History"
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
                      onClick={handleStartNewConversation}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-300 dark:border-emerald-400/30 text-[11.5px] font-medium text-emerald-800 dark:text-emerald-300 cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      New
                    </button>
                    {!isExpanded && (
                      <button
                        type="button"
                        onClick={() => setShowHistory(false)}
                        aria-label="Close history"
                        className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-[#0B192C] dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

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
                      No saved conversations yet. Ask Wise AI a question to start your research history.
                    </div>
                  ) : (
                    conversations.map((conv) => {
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
                              onClick={() => handleSelectConversation(conv.id)}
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
                                  onClick={() => void handleDeleteHistoryItem(conv.id)}
                                  title="Confirm delete"
                                  aria-label="Confirm delete conversation"
                                  className="p-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteConvId(null)}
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
                                onClick={() => setPendingDeleteConvId(conv.id)}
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
            )}

            {/* Chat Thread Viewport */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              {/* Scientific Depth Bar */}
              <div className="px-4 py-2 bg-slate-50/90 dark:bg-[#091526]/80 border-b border-slate-200 dark:border-slate-800/70 flex items-center justify-between gap-2 shrink-0">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Explanation Depth
                </span>
                <div
                  role="group"
                  aria-label="Explanation depth level"
                  className="inline-flex rounded-lg bg-slate-200/70 dark:bg-[#07111F] p-0.5 border border-slate-200 dark:border-slate-800"
                >
                  {DEPTH_OPTIONS.map((opt) => {
                    const active = depth === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.hint}
                        onClick={() => setDepth(opt.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-400/35 shadow-xs dark:shadow-none'
                            : 'text-slate-600 dark:text-slate-400 hover:text-[#0B192C] dark:hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scrollable Messages or Welcome View */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                {isEmptyThread ? (
                  <div className="space-y-5 py-1">
                    {/* Welcome Card */}
                    <div className="rounded-2xl bg-gradient-to-br from-emerald-50/80 to-slate-50 dark:from-[#0F2138] dark:to-[#0B192C] border border-emerald-200 dark:border-emerald-500/25 p-4 dark:shadow-[0_0_28px_rgba(16,185,129,0.08)]">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-400/40 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
                          <WiseAiEmblem className="w-5 h-5" />
                        </div>
                        <div className="space-y-1.5">
                          {displayName && (
                            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                              Welcome back, {displayName}
                            </p>
                          )}
                          <p className="text-[13.5px] leading-relaxed text-slate-800 dark:text-slate-100">
                            {WELCOME_MESSAGE}
                          </p>
                        </div>
                      </div>
                    </div>

                    {!user && (
                      <div className="rounded-xl bg-slate-50 dark:bg-[#0B192C] border border-slate-200 dark:border-slate-800 px-3.5 py-3 flex items-center justify-between gap-3">
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                          Sign in with Google to ask Wise AI questions and keep your conversation history.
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
                            onClick={() => void sendPrompt(item.prompt)}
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
                    {displayedMessages.map((msg) => {
                      const isUser = msg.role === 'user';
                      const timeStr = formatMessageTime(msg.createdAtMs);
                      return (
                        <div
                          key={msg.id}
                          className={`flex gap-2.5 ${
                            isUser ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          {!isUser && (
                            <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-400/35 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5">
                              <WiseAiEmblem className="w-4 h-4" />
                            </div>
                          )}

                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${
                              isUser
                                ? 'bg-[#0B192C] border border-[#1E3252] dark:bg-emerald-950/75 dark:border-emerald-400/35 text-white rounded-tr-sm'
                                : 'bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-tl-sm'
                            }`}
                          >
                            {isUser ? (
                              <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap break-words text-white">
                                {msg.content}
                              </p>
                            ) : (
                              <WiseAiFormattedContent content={msg.content} />
                            )}

                            {timeStr && (
                              <div
                                className={`mt-1.5 flex items-center gap-1 text-[10px] font-mono tabular-nums ${
                                  isUser
                                    ? 'justify-end text-emerald-300/90 dark:text-emerald-300/75'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                <Clock className="w-2.5 h-2.5" />
                                <span>{timeStr}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Typing Indicator */}
                    {isGenerating && (
                      <div className="flex gap-2.5 justify-start">
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-400/35 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5">
                          <WiseAiEmblem className="w-4 h-4" />
                        </div>
                        <div className="rounded-2xl rounded-tl-sm px-4 py-3 bg-slate-50 dark:bg-[#0F2138] border border-emerald-200 dark:border-emerald-500/25 flex items-center gap-2.5">
                          <span className="flex items-center gap-1" aria-hidden="true">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-bounce [animation-delay:0ms]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-bounce [animation-delay:150ms]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-bounce [animation-delay:300ms]" />
                          </span>
                          <span className="text-xs text-slate-600 dark:text-slate-300">
                            {isCreatingConversation
                              ? 'Starting conversation…'
                              : 'Wise AI is analyzing your question…'}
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
                          onClick={handleRetryFailedPrompt}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Retry
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setErrorState(null)}
                        className="px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              <form
                onSubmit={handleFormSubmit}
                className="p-3 bg-slate-50 dark:bg-[#0B192C]/95 border-t border-slate-200 dark:border-slate-800/90 shrink-0"
              >
                <div className="rounded-xl bg-white dark:bg-[#07111F] border border-slate-300 dark:border-slate-700/80 focus-within:border-emerald-600 dark:focus-within:border-emerald-400/70 focus-within:shadow-[0_0_16px_rgba(16,185,129,0.12)] dark:focus-within:shadow-[0_0_18px_rgba(16,185,129,0.16)] transition-all p-2 flex items-end gap-2">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    maxLength={4000}
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={handleTextareaKeyDown}
                    placeholder="Ask about waste sorting, sewage treatment, ecosystems…"
                    aria-label="Ask Wise AI a question"
                    className="flex-1 bg-transparent text-[13.5px] text-[#0B192C] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-none outline-none px-1.5 py-1.5 max-h-[140px] leading-relaxed"
                  />

                  {isGenerating ? (
                    <button
                      type="button"
                      onClick={handleStopGenerating}
                      aria-label="Stop generating response"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shrink-0 transition-colors cursor-pointer min-h-[38px]"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!inputValue.trim()}
                      aria-label="Send message to Wise AI"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-500 dark:hover:bg-emerald-400 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500 text-white dark:text-[#07111F] font-semibold shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  )}
                </div>

                <div className="mt-1.5 px-1 flex items-center justify-between text-[10.5px] text-slate-500">
                  <span>Enter to send · Shift+Enter for new line</span>
                  {inputValue.length > 2800 && (
                    <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {inputValue.length}/4000
                    </span>
                  )}
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
