import React, { useEffect } from 'react';
import { ArrowUp, Square } from 'lucide-react';

interface CleanwiseAiComposerProps {
  value: string;
  isGenerating: boolean;
  isOpen: boolean;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (nextValue: string) => void;
  onSubmit: () => void;
  onStop: () => void;
}

export function CleanwiseAiComposer({
  value,
  isGenerating,
  isOpen,
  textareaRef,
  onChange,
  onSubmit,
  onStop,
}: CleanwiseAiComposerProps) {
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(140, Math.max(44, el.scrollHeight))}px`;
  }, [value, isOpen, textareaRef]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  const handleTextareaKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className="p-3 bg-slate-50 dark:bg-[#0B192C]/95 border-t border-slate-200 dark:border-slate-800/90 shrink-0"
    >
      <div className="rounded-xl bg-white dark:bg-[#07111F] border border-slate-300 dark:border-slate-700/80 focus-within:border-emerald-600 dark:focus-within:border-emerald-400/70 focus-within:shadow-[0_0_16px_rgba(16,185,129,0.12)] dark:focus-within:shadow-[0_0_18px_rgba(16,185,129,0.16)] transition-all p-2 flex items-end gap-2">
        <textarea
          ref={textareaRef}
          rows={1}
          maxLength={4000}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleTextareaKeyDown}
          placeholder="Ask about waste sorting, sewage treatment, ecosystems…"
          aria-label="Ask CLEANWISE AI a question"
          className="flex-1 bg-transparent text-[13.5px] text-[#0B192C] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-none outline-none px-1.5 py-1.5 max-h-[140px] leading-relaxed"
        />

        {isGenerating ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop generating response"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shrink-0 transition-colors cursor-pointer min-h-[38px]"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={!value.trim()}
            aria-label="Send message to CLEANWISE AI"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-500 dark:hover:bg-emerald-400 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500 text-white dark:text-[#07111F] font-semibold shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUp className="w-4 h-4 stroke-[2.5]" />
          </button>
        )}
      </div>

      <div className="mt-1.5 px-1 flex items-center justify-between text-[10.5px] text-slate-500">
        <span>Enter to send · Shift+Enter for new line</span>
        {value.length > 2800 && (
          <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {value.length}/4000
          </span>
        )}
      </div>
    </form>
  );
}
