import React, { useEffect, useState } from 'react';
import { Check, Clock, Copy } from 'lucide-react';
import { CleanwiseMark } from '../CleanwiseLogo';
import type { WiseAiMessageRecord } from '../../types';

interface CleanwiseAiMessageBubbleProps {
  message: WiseAiMessageRecord;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong
          key={idx}
          className="font-semibold text-[#0B192C] dark:text-white"
        >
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

function CleanwiseFormattedContent({
  content,
  isStreaming,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: Array<{ ordered: boolean; text: string }> = [];
  let listType: 'ul' | 'ol' | null = null;
  let inCodeBlock = false;
  let codeLanguage = '';
  let codeLines: string[] = [];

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

  const flushCodeBlock = (keyPrefix: string) => {
    if (!inCodeBlock && codeLines.length === 0) return;
    blocks.push(
      <div
        key={keyPrefix}
        className="my-2 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700/80 bg-slate-900 text-slate-100"
      >
        {codeLanguage && (
          <div className="px-3 py-1 bg-slate-800/90 border-b border-slate-700/70 text-[10.5px] font-mono uppercase tracking-wider text-emerald-300">
            {codeLanguage}
          </div>
        )}
        <pre className="p-3 overflow-x-auto text-[12px] font-mono leading-relaxed">
          <code>{codeLines.join('\n')}</code>
        </pre>
      </div>
    );
    inCodeBlock = false;
    codeLanguage = '';
    codeLines = [];
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      flushList(`list-${index}`);
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLanguage = trimmed.slice(3).trim();
        codeLines = [];
      } else {
        flushCodeBlock(`code-${index}`);
      }
      return;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      return;
    }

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
      <p
        key={`p-${index}`}
        className="my-1.5 first:mt-0 last:mb-0 leading-relaxed text-slate-800 dark:text-slate-100"
      >
        {renderInlineFormatting(trimmed)}
      </p>
    );
  });

  flushList('list-end');
  if (inCodeBlock) {
    flushCodeBlock('code-end');
  }

  return (
    <div className="text-[13.5px] leading-relaxed">
      {blocks}
      {isStreaming && (
        <span
          aria-hidden="true"
          className="inline-block w-1.5 h-3.5 align-middle ml-1 rounded-xs bg-emerald-600 dark:bg-emerald-400 animate-pulse motion-reduce:animate-none"
        />
      )}
    </div>
  );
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

export function CleanwiseAiMessageBubble({
  message,
}: CleanwiseAiMessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';
  const isStreaming = Boolean(message.pending);
  const timeStr = formatMessageTime(message.createdAtMs);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopy = async () => {
    if (!message.content.trim()) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-400/35 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5">
          <CleanwiseMark variant="outline" className="w-4 h-4" />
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
            {message.content}
          </p>
        ) : (
          <CleanwiseFormattedContent
            content={message.content}
            isStreaming={isStreaming}
          />
        )}

        {(timeStr || (!isUser && !isStreaming)) && (
          <div
            className={`mt-1.5 flex items-center gap-2 text-[10px] font-mono tabular-nums ${
              isUser
                ? 'justify-end text-emerald-300/90 dark:text-emerald-300/75'
                : 'justify-between text-slate-500 dark:text-slate-400'
            }`}
          >
            {timeStr ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-2.5 h-2.5" />
                <span>{timeStr}</span>
              </span>
            ) : (
              <span />
            )}

            {!isUser && !isStreaming && message.content.trim() && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                aria-label={copied ? 'Response copied' : 'Copy response'}
                className="inline-flex items-center gap-1 text-[10px] font-sans text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
