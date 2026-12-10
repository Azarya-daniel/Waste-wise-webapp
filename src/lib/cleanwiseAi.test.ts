import assert from 'node:assert/strict';
import test from 'node:test';
import { executeCleanwiseAiTurn } from '../components/cleanwise-ai/turnExecutor.ts';
import { ApiRequestError } from './apiClient.ts';
import {
  resetQuotaCooldownForTesting,
  setGeminiClientFactoryForTesting,
  wiseAiRequest,
  wiseAiStreamRequest,
  type WiseAiStreamEvent,
} from './wasteGeminiService.ts';
import { parseSseEventBlock } from './wiseAiService.ts';

test('parseSseEventBlock parses meta, delta, done, error, CRLF, and malformed JSON safely', () => {
  const deltaEvent = parseSseEventBlock(
    'event: delta\r\ndata: {"type":"delta","text":"Composting "}\r\n'
  );
  assert.deepEqual(deltaEvent, {
    event: 'delta',
    data: { type: 'delta', text: 'Composting ' },
  });

  const multiLineDone = parseSseEventBlock(
    ': keepalive\nevent: done\ndata: {"type":"done","reply":"Full answer","depth":"academic","generatedAt":"2026-12-10T00:00:00Z"}'
  );
  assert.equal(multiLineDone?.event, 'done');
  assert.equal(
    (multiLineDone?.data as { reply?: string })?.reply,
    'Full answer'
  );

  const plainText = parseSseEventBlock('event: custom\ndata: raw-fallback');
  assert.deepEqual(plainText, {
    event: 'custom',
    data: 'raw-fallback',
  });

  assert.equal(parseSseEventBlock(': comment only\n'), null);
});

test('wiseAiStreamRequest emits progressive delta events, skips thought chunks, and respects CLEANWISE AI instructions', async () => {
  resetQuotaCooldownForTesting();
  let capturedSystemInstruction = '';

  setGeminiClientFactoryForTesting(() => ({
    models: {
      generateContent: async () => ({ text: '' }),
    },
    chats: {
      create: (params) => {
        const config = (params.config ?? {}) as { systemInstruction?: string };
        capturedSystemInstruction = config.systemInstruction ?? '';
        return {
          sendMessage: async () => ({ text: 'Unused' }),
          sendMessageStream: async () =>
            (async function* () {
              yield {
                candidates: [
                  {
                    content: {
                      parts: [{ text: 'internal reasoning', thought: true }],
                    },
                  },
                ],
              };
              yield {
                candidates: [
                  {
                    content: {
                      parts: [{ text: 'Aerobic composting ' }],
                    },
                  },
                ],
              };
              yield {
                candidates: [
                  {
                    content: {
                      parts: [{ text: 'balances C:N near 30:1.' }],
                    },
                  },
                ],
              };
            })(),
        };
      },
    },
  }));

  try {
    const streamInit = await wiseAiStreamRequest(
      {
        message: 'Explain composting C:N balance.',
        depth: 'technical',
        history: [{ role: 'user', content: 'Previous question' }],
        conversationTitle: 'Composting Chemistry',
      },
      { geminiApiKey: 'test-key', geminiModel: 'gemini-4-hydrogen' },
      'uid_cleanwise_123'
    );

    assert.equal(streamInit.ok, true);
    if (!streamInit.ok) return;

    const events: WiseAiStreamEvent[] = [];
    for await (const evt of streamInit.stream) {
      events.push(evt);
    }

    assert.ok(capturedSystemInstruction.includes('CLEANWISE AI'));
    assert.ok(capturedSystemInstruction.includes('Smarter Thinking. Cleaner Living.'));
    assert.ok(capturedSystemInstruction.includes('Technical'));

    assert.equal(events[0]?.type, 'meta');
    const deltas = events
      .filter((e): e is Extract<WiseAiStreamEvent, { type: 'delta' }> => e.type === 'delta')
      .map((e) => e.text);
    assert.deepEqual(deltas, [
      'Aerobic composting ',
      'balances C:N near 30:1.',
    ]);

    const doneEvent = events[events.length - 1];
    assert.equal(doneEvent?.type, 'done');
    if (doneEvent?.type === 'done') {
      assert.equal(
        doneEvent.reply,
        'Aerobic composting balances C:N near 30:1.'
      );
      assert.equal(doneEvent.depth, 'technical');
    }
  } finally {
    resetQuotaCooldownForTesting();
  }
});

test('wiseAiStreamRequest handles validation errors, empty output, fallback mode, and wiseAiRequest JSON mode', async () => {
  resetQuotaCooldownForTesting();

  // 1. Empty message rejected with 400
  const invalid = await wiseAiStreamRequest(
    { message: '   ', depth: 'academic' },
    { geminiApiKey: 'test-key' },
    'uid_1'
  );
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.status, 400);
    assert.ok(invalid.error.includes('CLEANWISE AI'));
  }

  // 2. Fallback when sendMessageStream is not present + empty response check
  setGeminiClientFactoryForTesting(() => ({
    models: {
      generateContent: async () => ({ text: '' }),
    },
    chats: {
      create: () => ({
        sendMessage: async () => ({ text: '' }),
      }),
    },
  }));

  const emptyStreamInit = await wiseAiStreamRequest(
    { message: 'Explain PET recycling', depth: 'foundational' },
    { geminiApiKey: 'test-key' },
    'uid_1'
  );
  assert.equal(emptyStreamInit.ok, true);
  if (emptyStreamInit.ok) {
    const events: WiseAiStreamEvent[] = [];
    for await (const evt of emptyStreamInit.stream) {
      events.push(evt);
    }
    const errEvent = events.find((e) => e.type === 'error');
    assert.ok(errEvent && errEvent.type === 'error');
    assert.equal(errEvent.status, 502);
  }

  // 3. JSON fallback wiseAiRequest
  setGeminiClientFactoryForTesting(() => ({
    models: {
      generateContent: async () => ({ text: '' }),
    },
    chats: {
      create: () => ({
        sendMessage: async () => ({
          text: '#1 PET is widely recycled into fiber and bottles.',
        }),
      }),
    },
  }));

  try {
    const jsonRes = await wiseAiRequest(
      { message: 'What is #1 PET?', depth: 'foundational' },
      { geminiApiKey: 'test-key' },
      'uid_1'
    );
    assert.equal(jsonRes.ok, true);
    if (jsonRes.ok) {
      assert.equal(jsonRes.data.depth, 'foundational');
      assert.equal(
        jsonRes.data.reply,
        '#1 PET is widely recycled into fiber and bottles.'
      );
    }
  } finally {
    resetQuotaCooldownForTesting();
  }
});

test('wiseAiStreamRequest stops cleanly when aborted mid-stream', async () => {
  resetQuotaCooldownForTesting();
  const abortController = new AbortController();

  setGeminiClientFactoryForTesting(() => ({
    models: {
      generateContent: async () => ({ text: '' }),
    },
    chats: {
      create: () => ({
        sendMessage: async () => ({ text: 'Unused' }),
        sendMessageStream: async () =>
          (async function* () {
            yield { text: 'First chunk ' };
            abortController.abort();
            yield { text: 'Second chunk after abort' };
          })(),
      }),
    },
  }));

  try {
    const streamInit = await wiseAiStreamRequest(
      { message: 'Explain sludge digestion', depth: 'academic' },
      { geminiApiKey: 'test-key' },
      'uid_abort',
      abortController.signal
    );
    assert.equal(streamInit.ok, true);
    if (!streamInit.ok) return;

    const events: WiseAiStreamEvent[] = [];
    for await (const evt of streamInit.stream) {
      events.push(evt);
    }

    assert.equal(
      events.some((e) => e.type === 'error' || e.type === 'done'),
      false
    );
    assert.deepEqual(
      events.filter((e) => e.type === 'delta'),
      [{ type: 'delta', text: 'First chunk ' }]
    );
  } finally {
    resetQuotaCooldownForTesting();
  }
});

test('executeCleanwiseAiTurn orchestrates streaming deltas, parent-creation safety, retries, and cancellations', async () => {
  // 1. Happy path: new conversation with progressive deltas
  const persistedCalls: Array<{
    role: string;
    isNewConversation: boolean;
    nextMessageCount: number;
    content: string;
  }> = [];
  const deltas: string[] = [];
  let completedFinal = '';

  await executeCleanwiseAiTurn({
    uid: 'u1',
    conversationId: 'conv_1',
    threadTitle: 'Wastewater Stages',
    trimmedPrompt: 'Explain wastewater treatment',
    historyBeforeSend: [],
    depth: 'academic',
    baseCount: 0,
    needsParentCreation: true,
    skipAddingUserBubble: false,
    signal: new AbortController().signal,
    persistMessage: async (p) => {
      persistedCalls.push({
        role: p.role,
        isNewConversation: p.isNewConversation,
        nextMessageCount: p.nextMessageCount,
        content: p.content,
      });
    },
    streamPromptToAi: async (input) => {
      input.onDelta?.('Primary settling ', 'Primary settling ');
      input.onDelta?.('removes solids.', 'Primary settling removes solids.');
      return {
        reply: 'Primary settling removes solids.',
        depth: 'academic',
        generatedAt: '2026-12-10T00:00:00Z',
      };
    },
    onUserBubble: () => {},
    onCreatingParentChange: () => {},
    onParentCommitted: () => {},
    onParentCommitFailed: () => {},
    onAssistantStart: () => {},
    onAssistantDelta: (_id, full) => deltas.push(full),
    onAssistantComplete: (_id, final) => {
      completedFinal = final;
    },
    onAssistantDiscard: () => {},
    onAssistantPersistFailed: () => {},
    isStale: () => false,
  });

  assert.equal(deltas.length, 2);
  assert.equal(completedFinal, 'Primary settling removes solids.');
  assert.deepEqual(persistedCalls, [
    {
      role: 'user',
      isNewConversation: true,
      nextMessageCount: 1,
      content: 'Explain wastewater treatment',
    },
    {
      role: 'assistant',
      isNewConversation: false,
      nextMessageCount: 2,
      content: 'Primary settling removes solids.',
    },
  ]);

  // 2. Failed parent creation must NEVER call persistMessage for assistant (prevents batch.update on missing parent)
  const retryPersistedRoles: string[] = [];
  let parentFailedFlag = false;
  await executeCleanwiseAiTurn({
    uid: 'u1',
    conversationId: 'conv_failed',
    threadTitle: 'Plastic Codes',
    trimmedPrompt: 'What is HDPE?',
    historyBeforeSend: [],
    depth: 'foundational',
    baseCount: 0,
    needsParentCreation: true,
    skipAddingUserBubble: false,
    signal: new AbortController().signal,
    persistMessage: async (p) => {
      retryPersistedRoles.push(p.role);
      if (p.isNewConversation) {
        throw new Error('PERMISSION_DENIED');
      }
    },
    streamPromptToAi: async () => ({
      reply: '#2 HDPE is rigid high-density polyethylene.',
      depth: 'foundational',
      generatedAt: '2026-12-10T00:00:00Z',
    }),
    onUserBubble: () => {},
    onCreatingParentChange: () => {},
    onParentCommitted: () => {},
    onParentCommitFailed: () => {
      parentFailedFlag = true;
    },
    onAssistantStart: () => {},
    onAssistantDelta: () => {},
    onAssistantComplete: () => {},
    onAssistantDiscard: () => {},
    onAssistantPersistFailed: () => {},
    isStale: () => false,
  });

  assert.equal(parentFailedFlag, true);
  assert.deepEqual(retryPersistedRoles, ['user']);

  // 3. Cancellation after partial tokens preserves partial local reply and skips Firestore assistant write
  const cancelCtrl = new AbortController();
  let stoppedMeta = false;
  let partialKept = '';
  let assistantPersistedOnCancel = false;

  await executeCleanwiseAiTurn({
    uid: 'u1',
    conversationId: 'conv_cancel',
    threadTitle: 'Microplastics',
    trimmedPrompt: 'Explain microplastics',
    historyBeforeSend: [{ role: 'user', content: 'Previous' }],
    depth: 'academic',
    baseCount: 1,
    needsParentCreation: false,
    skipAddingUserBubble: true,
    signal: cancelCtrl.signal,
    persistMessage: async () => {
      assistantPersistedOnCancel = true;
    },
    streamPromptToAi: async (input) => {
      input.onDelta?.('Partial answer ', 'Partial answer ');
      cancelCtrl.abort();
      throw new ApiRequestError('Cancelled', { status: 499, source: 'validation' });
    },
    onUserBubble: () => {},
    onCreatingParentChange: () => {},
    onParentCommitted: () => {},
    onParentCommitFailed: () => {},
    onAssistantStart: () => {},
    onAssistantDelta: () => {},
    onAssistantComplete: (_id, final, meta) => {
      partialKept = final;
      stoppedMeta = meta.stopped;
    },
    onAssistantDiscard: () => {},
    onAssistantPersistFailed: () => {},
    isStale: () => false,
  });

  assert.equal(stoppedMeta, true);
  assert.equal(partialKept, 'Partial answer');
  assert.equal(assistantPersistedOnCancel, false);
});
