// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useLightingStore } from '@webview/store/useLightingStore';
import { toolRegistry } from '../tools/toolRegistry';

export function ToolsTab() {
  const activeTool = useLightingStore((state) => state.activeTool);
  const setActiveTool = useLightingStore((state) => state.setActiveTool);
  const Component = toolRegistry.find(({ id }) => id === activeTool)?.Component;
  return (
    <div className="min-w-0 space-y-2">
      <div role="group" aria-label="工具分类" className="grid grid-cols-2 gap-0.5 rounded-[2px] border border-line-subtle bg-surface-0 p-0.5">
        {toolRegistry.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={activeTool === id} onClick={() => setActiveTool(id)}
            className={`min-h-8 min-w-0 rounded-[2px] px-1 text-xs ${activeTool === id ? 'bg-surface-3 text-accent' : 'bg-surface-1 text-ink-secondary hover:bg-surface-2'}`}>
            {label}
          </button>
        ))}
      </div>
      {Component && <Component />}
    </div>
  );
}
