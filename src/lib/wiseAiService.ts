import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ApiRequestError,
  postApiJson,
  postApiSse,
  recordEndpointCooldownFromResponse,
} from './apiClient';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  WiseAiApiResponse,
  WiseAiConversationRecord,
  WiseAiDepth,
  WiseAiMessageRecord,
} from '../types';

export interface SendWiseAiPromptInput {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  depth: WiseAiDepth;
  conversationTitle?: string;
  signal?: AbortSignal;
}

export function generateWiseAiId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`.slice(0, 64);
}

export function deriveConversationTitle(rawPrompt: string): string {
  const singleLine = rawPrompt.replace(/\s+/g, ' ').trim();
  if (!singleLine) return 'Environmental Science Thread';
  if (singleLine.length <= 56) return singleLine;
  const sliced = singleLine.slice(0, 55);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${lastSpace > 24 ? sliced.slice(0, lastSpace) : sliced}…`.slice(0, 120);
}

export function buildMessagePreview(rawContent: string): string {
  const compact = rawContent.replace(/[#*_`>\-\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (compact.length <= 180) return compact;
  return `${compact.slice(0, 177)}...`;
}

function toTimestampMillis(value: unknown, fallbackMs = 0): number {
  if (!value || typeof value !== 'object') return fallbackMs;
  const ts = value as { toMillis?: () => number; seconds?: number };
  if (typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  if (typeof ts.seconds === 'number') {
    return ts.seconds * 1000;
  }
  return fallbackMs;
}

export interface StreamCleanwiseAiPromptInput extends SendWiseAiPromptInput {
  onMeta?: (meta: { depth: WiseAiDepth; model: string }) => void;
  onDelta?: (deltaText: string, accumulatedText: string) => void;
}

export interface ParsedSseEvent {
  event: string;
  data: unknown;
}

export function parseSseEventBlock(rawBlock: string): ParsedSseEvent | null {
  const lines = rawBlock.split(/\r?\n/);
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim() || 'message';
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  const rawData = dataLines.join('\n');
  try {
    return {
      event: eventName,
      data: JSON.parse(rawData),
    };
  } catch {
    return {
      event: eventName,
      data: rawData,
    };
  }
}

export async function sendWiseAiPrompt(
  input: SendWiseAiPromptInput
): Promise<WiseAiApiResponse> {
  return await postApiJson<WiseAiApiResponse>(
    '/api/wise-ai',
    {
      message: input.message,
      history: input.history.slice(-20),
      depth: input.depth,
      ...(input.conversationTitle
        ? { conversationTitle: input.conversationTitle.slice(0, 120) }
        : {}),
    },
    'CLEANWISE AI conversation',
    {
      signal: input.signal,
      timeoutMs: 35_000,
      requireAuth: true,
    }
  );
}

export async function streamCleanwiseAiPrompt(
  input: StreamCleanwiseAiPromptInput
): Promise<WiseAiApiResponse> {
  const connection = await postApiSse<WiseAiApiResponse>(
    '/api/wise-ai',
    {
      stream: true,
      message: input.message,
      history: input.history.slice(-20),
      depth: input.depth,
      ...(input.conversationTitle
        ? { conversationTitle: input.conversationTitle.slice(0, 120) }
        : {}),
    },
    'CLEANWISE AI conversation',
    {
      signal: input.signal,
      timeoutMs: 35_000,
      requireAuth: true,
    }
  );

  if (connection.kind === 'json') {
    const reply = (connection.data.reply || '').trim();
    if (!reply) {
      throw new ApiRequestError(
        'CLEANWISE AI returned an empty response. Please try again.',
        { status: 502, source: 'parse' }
      );
    }
    input.onDelta?.(reply, reply);
    return connection.data;
  }

  const reader = connection.response.body!.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';
  let donePayload: WiseAiApiResponse | null = null;

  const processBlock = (block: string) => {
    const parsed = parseSseEventBlock(block);
    if (!parsed || !parsed.data || typeof parsed.data !== 'object') return;

    const payload = parsed.data as Record<string, unknown>;
    const eventType =
      typeof payload.type === 'string' ? payload.type : parsed.event;

    if (eventType === 'meta') {
      input.onMeta?.({
        depth:
          payload.depth === 'foundational' || payload.depth === 'technical'
            ? payload.depth
            : input.depth,
        model: typeof payload.model === 'string' ? payload.model : '',
      });
      return;
    }

    if (eventType === 'delta' && typeof payload.text === 'string' && payload.text) {
      accumulated += payload.text;
      input.onDelta?.(payload.text, accumulated);
      return;
    }

    if (eventType === 'done') {
      const replyText =
        typeof payload.reply === 'string' && payload.reply.trim()
          ? payload.reply.trim()
          : accumulated.trim();
      donePayload = {
        reply: replyText,
        depth:
          payload.depth === 'foundational' || payload.depth === 'technical'
            ? payload.depth
            : input.depth,
        generatedAt:
          typeof payload.generatedAt === 'string'
            ? payload.generatedAt
            : new Date().toISOString(),
      };
      return;
    }

    if (eventType === 'error') {
      const status =
        typeof payload.status === 'number' ? payload.status : 502;
      const source =
        typeof payload.source === 'string' ? payload.source : 'upstream';
      const retryAfterSeconds =
        typeof payload.retryAfterSeconds === 'number'
          ? payload.retryAfterSeconds
          : undefined;
      recordEndpointCooldownFromResponse(
        connection.endpointKey,
        status,
        source,
        retryAfterSeconds
      );
      throw new ApiRequestError(
        typeof payload.error === 'string' && payload.error.trim()
          ? payload.error
          : 'CLEANWISE AI encountered an error while streaming the response.',
        { status, source, retryAfterSeconds }
      );
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? '';
        for (const block of blocks) {
          if (block.trim()) {
            processBlock(block);
          }
        }
      }
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) {
          processBlock(buffer);
        }
        break;
      }
    }
  } catch (err) {
    if (connection.didTimeout()) {
      throw new ApiRequestError(
        'CLEANWISE AI timed out while streaming the response. Please try again.',
        { status: 504, source: 'timeout' }
      );
    }
    if (
      input.signal?.aborted ||
      (err instanceof DOMException && err.name === 'AbortError') ||
      (err instanceof Error && err.name === 'AbortError')
    ) {
      throw new ApiRequestError(
        'Request cancelled during CLEANWISE AI conversation.',
        { status: 499, source: 'validation' }
      );
    }
    throw err;
  } finally {
    connection.cleanup();
    try {
      await reader.cancel();
    } catch {
      // Stream already closed
    }
  }

  if (donePayload) {
    return donePayload;
  }

  if (accumulated.trim()) {
    return {
      reply: accumulated.trim(),
      depth: input.depth,
      generatedAt: new Date().toISOString(),
    };
  }

  throw new ApiRequestError(
    'CLEANWISE AI stream closed before returning a complete answer. Please try again.',
    { status: 502, source: 'upstream' }
  );
}

export function subscribeWiseAiConversations(
  uid: string,
  onData: (conversations: WiseAiConversationRecord[]) => void,
  onPermissionOrSyncError: (friendlyMessage: string) => void
): () => void {
  const q = query(
    collection(db, 'wiseAiConversations'),
    where('uid', '==', uid),
    limit(40)
  );

  return onSnapshot(
    q,
    (snap) => {
      const records: WiseAiConversationRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as Omit<WiseAiConversationRecord, 'id'>;
          return {
            id: d.id,
            ...data,
            updatedAtMs: toTimestampMillis(data.updatedAt, toTimestampMillis(data.createdAt)),
          };
        })
        .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
      onData(records);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'wiseAiConversations');
      } catch {
        onPermissionOrSyncError(
          'Cloud history sync paused. Verify Firestore rules to enable cross-session CLEANWISE AI history.'
        );
      }
    }
  );
}

export function subscribeWiseAiMessages(
  uid: string,
  conversationId: string,
  onData: (messages: WiseAiMessageRecord[]) => void,
  onPermissionOrSyncError: (friendlyMessage: string) => void
): () => void {
  const q = query(
    collection(db, 'wiseAiConversations', conversationId, 'messages'),
    where('uid', '==', uid),
    limit(250)
  );

  return onSnapshot(
    q,
    (snap) => {
      const records: WiseAiMessageRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as Omit<WiseAiMessageRecord, 'id'>;
          return {
            id: d.id,
            ...data,
            createdAtMs: toTimestampMillis(data.createdAt, Date.now()),
          };
        })
        .sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
      onData(records);
    },
    (err) => {
      try {
        handleFirestoreError(
          err,
          OperationType.LIST,
          `wiseAiConversations/${conversationId}/messages`
        );
      } catch {
        onPermissionOrSyncError(
          'Unable to load saved messages for this conversation. Verify Firestore rules deployment.'
        );
      }
    }
  );
}

export async function persistWiseAiMessage(params: {
  uid: string;
  conversationId: string;
  messageId: string;
  role: 'user' | 'assistant';
  content: string;
  title: string;
  isNewConversation: boolean;
  nextMessageCount: number;
}): Promise<void> {
  const safeContent = params.content.trim().slice(0, 8000);
  if (!safeContent) return;

  const safeTitle = params.title.trim().slice(0, 120) || 'CLEANWISE AI Thread';
  const safePreview = buildMessagePreview(safeContent).slice(0, 200);
  const clampedCount = Math.max(0, Math.min(500, params.nextMessageCount));

  const convRef = doc(db, 'wiseAiConversations', params.conversationId);
  const msgRef = doc(
    db,
    'wiseAiConversations',
    params.conversationId,
    'messages',
    params.messageId
  );

  const batch = writeBatch(db);

  if (params.isNewConversation) {
    batch.set(convRef, {
      uid: params.uid,
      title: safeTitle,
      messageCount: clampedCount,
      lastMessagePreview: safePreview,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(convRef, {
      title: safeTitle,
      messageCount: clampedCount,
      lastMessagePreview: safePreview,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(msgRef, {
    uid: params.uid,
    conversationId: params.conversationId,
    role: params.role,
    content: safeContent,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `wiseAiConversations/${params.conversationId}/messages/${params.messageId}`
    );
  }
}

export const WISE_AI_DELETE_BATCH_SIZE = 450;
const MAX_DELETE_BATCH_ITERATIONS = 50;

export interface WiseAiDeleteResult {
  deletedMessagesCount: number;
  messageBatchesCommitted: number;
  parentDeleted: boolean;
}

export interface WiseAiDeleteStoreAdapter<TRef = unknown> {
  fetchOwnedMessageRefs: (
    uid: string,
    conversationId: string,
    batchLimit: number
  ) => Promise<TRef[]>;
  deleteMessageBatch: (refs: TRef[]) => Promise<void>;
  deleteParentConversation: (conversationId: string) => Promise<void>;
}

export async function deleteWiseAiConversationWithStore<TRef>(
  uid: string,
  conversationId: string,
  store: WiseAiDeleteStoreAdapter<TRef>,
  batchSize = WISE_AI_DELETE_BATCH_SIZE
): Promise<WiseAiDeleteResult> {
  const cleanUid = uid.trim();
  const cleanConvId = conversationId.trim();
  if (!cleanUid || !cleanConvId) {
    throw new Error(
      'Valid user and conversation identifiers are required to delete a conversation.'
    );
  }

  // Strictly enforce Firestore's 500-write batch cap with safety headroom
  const safeBatchSize = Math.max(1, Math.min(450, Math.floor(batchSize)));
  let deletedMessagesCount = 0;
  let messageBatchesCommitted = 0;

  for (let iteration = 0; iteration < MAX_DELETE_BATCH_ITERATIONS; iteration += 1) {
    const refs = await store.fetchOwnedMessageRefs(
      cleanUid,
      cleanConvId,
      safeBatchSize
    );

    if (refs.length === 0) {
      break;
    }

    // Never exceed Firestore's 500-operation batch limit
    for (let offset = 0; offset < refs.length; offset += safeBatchSize) {
      const chunk = refs.slice(offset, offset + safeBatchSize);
      await store.deleteMessageBatch(chunk);
      deletedMessagesCount += chunk.length;
      messageBatchesCommitted += 1;
    }

    if (refs.length < safeBatchSize) {
      // Confirm no remaining messages exist only when chunk was full;
      // a smaller chunk guarantees all existing messages were fetched and deleted.
      break;
    }

    if (iteration === MAX_DELETE_BATCH_ITERATIONS - 1) {
      throw new Error(
        `Aborted deleting conversation "${cleanConvId}" after ${deletedMessagesCount} messages to prevent exceeding batch iteration limits. Parent conversation was preserved.`
      );
    }
  }

  // Parent conversation is deleted strictly AFTER all message batches commit.
  await store.deleteParentConversation(cleanConvId);

  return {
    deletedMessagesCount,
    messageBatchesCommitted,
    parentDeleted: true,
  };
}

export async function deleteWiseAiConversation(
  uid: string,
  conversationId: string
): Promise<WiseAiDeleteResult> {
  const stageRef: { current: 'messages' | 'parent' } = { current: 'messages' };

  try {
    return await deleteWiseAiConversationWithStore(uid, conversationId, {
      fetchOwnedMessageRefs: async (ownerUid, convId, batchLimit) => {
        const messagesCol = collection(
          db,
          'wiseAiConversations',
          convId,
          'messages'
        );
        const msgSnap = await getDocs(
          query(messagesCol, where('uid', '==', ownerUid), limit(batchLimit))
        );
        return msgSnap.docs.map((msgDoc) => msgDoc.ref);
      },
      deleteMessageBatch: async (refs) => {
        const batch = writeBatch(db);
        for (const ref of refs) {
          batch.delete(ref);
        }
        await batch.commit();
      },
      deleteParentConversation: async (convId) => {
        stageRef.current = 'parent';
        await deleteDoc(doc(db, 'wiseAiConversations', convId));
      },
    });
  } catch (err) {
    const targetPath =
      stageRef.current === 'parent'
        ? `wiseAiConversations/${conversationId}`
        : `wiseAiConversations/${conversationId}/messages`;
    handleFirestoreError(err, OperationType.DELETE, targetPath);
  }
}
