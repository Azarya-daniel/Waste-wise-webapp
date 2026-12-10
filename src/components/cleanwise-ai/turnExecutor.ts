import { ApiRequestError } from '../../lib/apiClient';
import {
  generateWiseAiId,
  persistWiseAiMessage,
  type StreamCleanwiseAiPromptInput,
} from '../../lib/wiseAiService';
import type { WiseAiApiResponse, WiseAiDepth } from '../../types';

export interface ExecuteCleanwiseAiTurnParams {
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
  persistMessage?: typeof persistWiseAiMessage;
  streamPromptToAi: (
    input: StreamCleanwiseAiPromptInput
  ) => Promise<WiseAiApiResponse>;
  onUserBubble: (messageId: string, createdAtMs: number) => void;
  onCreatingParentChange: (creating: boolean) => void;
  onParentCommitted: (conversationId: string) => void;
  onParentCommitFailed: () => void;
  onAssistantStart: (messageId: string, createdAtMs: number) => void;
  onAssistantDelta: (messageId: string, accumulatedContent: string) => void;
  onAssistantComplete: (
    messageId: string,
    finalContent: string,
    meta: { stopped: boolean }
  ) => void;
  onAssistantDiscard: (messageId: string) => void;
  onAssistantPersistFailed: () => void;
  isStale: () => boolean;
}

export async function executeCleanwiseAiTurn(
  params: ExecuteCleanwiseAiTurnParams
): Promise<void> {
  const persist = params.persistMessage ?? persistWiseAiMessage;
  let parentReady = !params.needsParentCreation;

  if (!params.skipAddingUserBubble) {
    const userMsgId = generateWiseAiId('msg');
    params.onUserBubble(userMsgId, Date.now());

    if (params.needsParentCreation) {
      params.onCreatingParentChange(true);
    }
    try {
      await persist({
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

  const assistantMsgId = generateWiseAiId('msg');
  let assistantBubbleStarted = false;
  let accumulatedReply = '';

  try {
    const result = await params.streamPromptToAi({
      message: params.trimmedPrompt,
      history: params.historyBeforeSend,
      depth: params.depth,
      conversationTitle: params.threadTitle,
      signal: params.signal,
      onDelta: (_delta, fullText) => {
        if (params.signal.aborted || params.isStale()) {
          return;
        }
        accumulatedReply = fullText;
        if (!assistantBubbleStarted) {
          assistantBubbleStarted = true;
          params.onAssistantStart(assistantMsgId, Date.now());
        }
        params.onAssistantDelta(assistantMsgId, fullText);
      },
    });

    if (params.signal.aborted || params.isStale()) {
      if (assistantBubbleStarted) {
        if (accumulatedReply.trim()) {
          params.onAssistantComplete(assistantMsgId, accumulatedReply.trim(), {
            stopped: true,
          });
        } else {
          params.onAssistantDiscard(assistantMsgId);
        }
      }
      return;
    }

    const finalReply = (result.reply || accumulatedReply).trim();
    if (!finalReply) {
      if (assistantBubbleStarted) {
        params.onAssistantDiscard(assistantMsgId);
      }
      return;
    }

    if (!assistantBubbleStarted) {
      assistantBubbleStarted = true;
      params.onAssistantStart(assistantMsgId, Date.now());
    }
    params.onAssistantComplete(assistantMsgId, finalReply, { stopped: false });

    // Never call batch.update() on a parent conversation that failed to create.
    if (!parentReady) {
      return;
    }

    try {
      await persist({
        uid: params.uid,
        conversationId: params.conversationId,
        messageId: assistantMsgId,
        role: 'assistant',
        content: finalReply,
        title: params.threadTitle,
        isNewConversation: false,
        nextMessageCount:
          params.baseCount + (params.skipAddingUserBubble ? 1 : 2),
      });
    } catch {
      params.onAssistantPersistFailed();
    }
  } catch (err) {
    const isCancelled =
      params.signal.aborted ||
      (err instanceof ApiRequestError && err.status === 499);

    if (isCancelled) {
      if (assistantBubbleStarted) {
        if (!params.isStale() && accumulatedReply.trim()) {
          params.onAssistantComplete(assistantMsgId, accumulatedReply.trim(), {
            stopped: true,
          });
        } else {
          params.onAssistantDiscard(assistantMsgId);
        }
      }
      if (err instanceof ApiRequestError && err.status === 499) {
        return;
      }
      return;
    }

    if (assistantBubbleStarted) {
      params.onAssistantDiscard(assistantMsgId);
    }
    throw err;
  }
}
