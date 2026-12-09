// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import type { LogLevel } from '@webview/store/useWorkbenchStore';

export type TopBarProps = Readonly<{ onOpenLogs: () => void }>;

const LOG_LED_CLASSES: Readonly<Record<LogLevel, string>> = {
  info: 'ty-led',
  success: 'ty-led ty-led-ok',
  warn: 'ty-led ty-led-warn',
  error: 'ty-led ty-led-err',
};

export function TopBar({ onOpenLogs }: TopBarProps) {
  const hostInfo = useWorkbenchStore((state) => state.hostInfo);
  const activeTab = useWorkbenchStore((state) => state.activeTab);
  const setActiveTab = useWorkbenchStore((state) => state.setActiveTab);
  const setSettingsOpen = useWorkbenchStore((state) => state.setSettingsOpen);
  const latestLogLevel = useWorkbenchStore((state) => state.logs[state.logs.length - 1]?.level);

  const ledClass =
    hostInfo?.host === 'photoshop'
      ? 'ty-led ty-led-ok'
      : hostInfo?.host === 'browser-mock'
        ? 'ty-led ty-led-warn'
        : 'ty-led';

  const statusText =
    hostInfo?.host === 'photoshop'
      ? `PS ${hostInfo.psVersion}`
      : hostInfo?.host === 'browser-mock'
        ? 'Mock'
        : '连接中';

  const tabClass = (selected: boolean): string =>
    `flex min-w-0 flex-1 items-center justify-center gap-1 border-b-2 px-1 py-1.5 text-[11px] font-medium transition-colors ${
      selected
        ? 'border-accent text-ink-primary'
        : 'border-transparent text-ink-muted hover:text-ink-secondary'
    }`;

  return (
    <header className="sticky top-0 z-20 min-w-0 flex-none border-b border-line-subtle bg-surface-1">
      <div className="flex h-9 min-w-0 items-center justify-between gap-2 px-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <h1 className="ty-display-title shrink-0 text-[13px] leading-none text-ink-primary">
            TUYANG
          </h1>
          <span className="flex min-w-0 items-center gap-1 text-[10px] text-ink-secondary">
            <span className={ledClass} aria-hidden="true" />
            <span className="ty-num truncate" title={statusText}>
              {statusText}
            </span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onOpenLogs}
            aria-haspopup="dialog"
            className="flex items-center gap-1 rounded-[2px] px-1.5 py-1 text-[10px] text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
          >
            <span className={LOG_LED_CLASSES[latestLogLevel ?? 'info']} aria-hidden="true" />
            日志
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="打开工作台设置"
            title="工作台设置"
            className="rounded-[2px] p-1 text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <path d="M10 2h4l.5 2.2a8.2 8.2 0 0 1 1.7.7l1.9-1.2 2.8 2.8-1.2 1.9c.3.5.5 1.1.7 1.7L22 10v4l-2.2.5a8.2 8.2 0 0 1-.7 1.7l1.2 1.9-2.8 2.8-1.9-1.2a8.2 8.2 0 0 1-1.7.7L14 22h-4l-.5-2.2a8.2 8.2 0 0 1-1.7-.7l-1.9 1.2-2.8-2.8 1.2-1.9a8.2 8.2 0 0 1-.7-1.7L2 14v-4l2.2-.5c.2-.6.4-1.2.7-1.7L3.7 5.9l2.8-2.8 1.9 1.2c.5-.3 1.1-.5 1.7-.7L10 2Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
        </div>
      </div>

      <nav className="flex min-w-0 border-t border-line-subtle bg-surface-0 px-2" aria-label="主导航">
        <button
          type="button"
          className={tabClass(activeTab === 'workbench')}
          onClick={() => setActiveTab('workbench')}
        >
          生成
        </button>
        <button
          type="button"
          className={tabClass(activeTab === 'copilot')}
          onClick={() => setActiveTab('copilot')}
        >
          对话
        </button>
        <button
          type="button"
          className={tabClass(activeTab === 'cloudflows')}
          onClick={() => setActiveTab('cloudflows')}
        >
          工具
        </button>
      </nav>
    </header>
  );
}
