// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useState } from 'react';

const AUTHOR_NAME = '三千繁华';
const AUTHOR_QQ = '3083713610';
const GITHUB_URL = 'https://github.com/TTF04M200/TUYANG';

const COPY_BTN_CLASS =
  'shrink-0 rounded-[2px] border border-line-subtle bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary';

export function SettingsAboutCard() {
  const [copiedKey, setCopiedKey] = useState<'qq' | 'github' | null>(null);

  const copyValue = async (key: 'qq' | 'github', value: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1500);
    } catch {
      // Clipboard API may be unavailable in restricted webview contexts.
    }
  };

  return (
    <section className="ty-panel-card min-w-0 space-y-1.5 p-2.5 text-[11px] text-ink-secondary">
      <h3 className="text-[11px] font-semibold text-ink-primary">关于与作者</h3>
      <div className="flex items-center justify-between gap-2">
        <span>作者</span>
        <span className="font-medium text-ink-primary">{AUTHOR_NAME}</span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span>QQ</span>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="ty-num select-all text-ink-primary">{AUTHOR_QQ}</span>
          <button
            type="button"
            className={COPY_BTN_CLASS}
            onClick={() => void copyValue('qq', AUTHOR_QQ)}
          >
            {copiedKey === 'qq' ? '已复制' : '复制'}
          </button>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="shrink-0">GitHub</span>
        <div className="flex min-w-0 items-center gap-1.5">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 truncate text-accent hover:underline"
            title={GITHUB_URL}
          >
            {GITHUB_URL}
          </a>
          <button
            type="button"
            className={COPY_BTN_CLASS}
            onClick={() => void copyValue('github', GITHUB_URL)}
          >
            {copiedKey === 'github' ? '已复制' : '复制'}
          </button>
        </div>
      </div>
    </section>
  );
}
