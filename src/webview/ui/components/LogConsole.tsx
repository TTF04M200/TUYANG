// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useState } from 'react';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import type { LogEntry, LogLevel } from '@webview/store/useWorkbenchStore';

export type LogConsoleProps = Readonly<{ open: boolean; onClose: () => void }>;
type LogFilter = 'all' | 'ai';

const LEVEL_COLORS: Readonly<Record<LogLevel, string>> = {
  info: 'text-ink-muted',
  success: 'text-[#4ea86d]',
  warn: 'text-accent',
  error: 'text-[#d95c5c]',
};

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false });
}

function isAiRunLog(entry: LogEntry): boolean {
  return /^\[AI(?:生图|对话|云流)\]/.test(entry.message);
}

export function LogConsole({ open, onClose }: LogConsoleProps) {
  const logs = useWorkbenchStore((state) => state.logs);
  const clearLogs = useWorkbenchStore((state) => state.clearLogs);
  const [filter, setFilter] = useState<LogFilter>('all');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const aiLogs = logs.filter(isAiRunLog);
  const visibleLogs = filter === 'ai' ? aiLogs : logs;

  const copyLogs = (): void => {
    const text = visibleLogs.map((entry) => `[${formatTime(entry.timestamp)}] ${entry.message}`).join('\n');
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => undefined);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-3 py-[60px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="ty-panel-card flex h-full w-full flex-col overflow-hidden bg-surface-1"
        role="dialog"
        aria-modal="true"
        aria-label="日志"
      >
        <header className="flex flex-none items-center justify-between gap-2 border-b border-line-subtle px-2.5 py-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 className="ty-num shrink-0 text-xs font-semibold">日志</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-pressed={filter === 'all'}
                onClick={() => setFilter('all')}
                className={`ty-num rounded-[2px] border px-1.5 py-0.5 text-[10px] ${
                  filter === 'all'
                    ? 'border-accent bg-accent-dim text-accent'
                    : 'border-line-subtle bg-surface-0 text-ink-secondary hover:text-ink-primary'
                }`}
              >
                全部 ({logs.length})
              </button>
              <button
                type="button"
                aria-pressed={filter === 'ai'}
                onClick={() => setFilter('ai')}
                className={`ty-num rounded-[2px] border px-1.5 py-0.5 text-[10px] ${
                  filter === 'ai'
                    ? 'border-accent bg-accent-dim text-accent'
                    : 'border-line-subtle bg-surface-0 text-ink-secondary hover:text-ink-primary'
                }`}
              >
                AI 记录 ({aiLogs.length})
              </button>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={copyLogs}
              disabled={visibleLogs.length === 0}
              className="text-[10px] text-ink-secondary hover:text-ink-primary disabled:opacity-35"
            >
              {copied ? '已复制' : '复制'}
            </button>
            <button
              type="button"
              onClick={clearLogs}
              disabled={logs.length === 0}
              className="text-[10px] text-ink-secondary hover:text-ink-primary disabled:opacity-35"
            >
              清空
            </button>
            <button
              type="button"
              aria-label="关闭日志"
              onClick={onClose}
              className="rounded-[2px] px-1.5 text-sm text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
            >
              ×
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overflow-x-hidden p-2.5">
          {visibleLogs.length === 0 ? (
            <p className="grid min-h-full place-items-center text-[10px] text-ink-muted">
              {filter === 'ai' ? '暂无 AI 运行记录' : '暂无日志'}
            </p>
          ) : (
            visibleLogs.map((entry) => (
              <p
                key={entry.id}
                className={`ty-num break-words whitespace-pre-wrap text-[10px] leading-snug ${LEVEL_COLORS[entry.level]}`}
              >
                [{formatTime(entry.timestamp)}] {entry.message}
              </p>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
