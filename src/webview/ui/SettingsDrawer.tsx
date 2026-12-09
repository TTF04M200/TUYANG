// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { DEFAULT_COLOR_FIX_RESOLUTIONS } from '@core/defaults';
import type { EndpointProfile } from '@core/types';
import { isChatProviderProtocol, isImageProviderProtocol, isRunningHubProtocol } from '@core/model-registry';
import { useConfigStore } from '@webview/store/useConfigStore';
import { useWorkbenchStore } from '@webview/store/useWorkbenchStore';
import { EndpointForm } from './components/EndpointForm';
import { EndpointGroup } from './components/EndpointGroup';
import { SettingsAboutCard } from './components/SettingsAboutCard';
export type SettingsDrawerProps = Readonly<Record<string, never>>;
type EditingGroup = 'image' | 'chat' | 'runninghub';

type Editing = {
  key: string;
  group: EditingGroup;
  endpoint?: EndpointProfile;
};

const BTN_CLASS =
  'min-w-0 rounded-[2px] border border-line-subtle bg-surface-2 px-2 py-1 text-[10px] text-ink-secondary hover:border-line-strong hover:text-ink-primary disabled:opacity-40';
const FONT_STEP_BUTTON_CLASS =
  'bg-surface-0 px-2 py-1 hover:text-ink-primary disabled:opacity-40';

export function SettingsDrawer(_props: SettingsDrawerProps) {
  const settingsOpen = useWorkbenchStore((state) => state.settingsOpen);
  const setSettingsOpen = useWorkbenchStore((state) => state.setSettingsOpen);
  const editingState = useState<Editing | null>(null);
  const statusState = useState('');
  const transferState = useState(false);

  if (!settingsOpen) return null;
  return <SettingsDrawerContent {...{ setSettingsOpen, editingState, statusState, transferState }} />;
}

type LocalState<T> = [T, Dispatch<SetStateAction<T>>];
function SettingsDrawerContent({
  setSettingsOpen, editingState: [editing, setEditing],
  statusState: [status, setStatus], transferState: [transferBusy, setTransferBusy],
}: {
  setSettingsOpen: (open: boolean) => void;
  editingState: LocalState<Editing | null>;
  statusState: LocalState<string>;
  transferState: LocalState<boolean>;
}) {
  const addLog = useWorkbenchStore((state) => state.addLog);
  const config = useConfigStore((state) => state.config);
  const setTheme = useConfigStore((state) => state.setTheme);
  const setFontScale = useConfigStore((state) => state.setFontScale);
  const fontPercent = Math.round((config.fontScale ?? 1) * 100);
  const setActiveEndpointId = useConfigStore((state) => state.setActiveEndpointId);
  const setActiveChatEndpointId = useConfigStore((state) => state.setActiveChatEndpointId);
  const setActiveRunningHubEndpointId = useConfigStore((state) => state.setActiveRunningHubEndpointId);
  const upsertEndpoint = useConfigStore((state) => state.upsertEndpoint);
  const deleteEndpoint = useConfigStore((state) => state.deleteEndpoint);
  const setPaddingRatio = useConfigStore((state) => state.setPaddingRatio);
  const setMaskFeatherPx = useConfigStore((state) => state.setMaskFeatherPx);
  const setEnableColorFix = useConfigStore((state) => state.setEnableColorFix);
  const toggleColorFixResolution = useConfigStore((state) => state.toggleColorFixResolution);
  const setPreserveHighFreqTexture = useConfigStore((state) => state.setPreserveHighFreqTexture);
  const setAutoCommitOnGenerate = useConfigStore((state) => state.setAutoCommitOnGenerate);
  const setGroupBatchCommits = useConfigStore((state) => state.setGroupBatchCommits);
  const setMaxConcurrency = useConfigStore((state) => state.setMaxConcurrency);
  const exportConfig = useConfigStore((state) => state.exportConfig);
  const importConfig = useConfigStore((state) => state.importConfig);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setSettingsOpen]);

  const imageEndpoints = config.endpoints.filter(({ protocol }) => isImageProviderProtocol(protocol));
  const chatEndpoints = config.endpoints.filter(({ protocol }) => isChatProviderProtocol(protocol));
  const runningHubEndpoints = config.endpoints.filter(({ protocol }) => isRunningHubProtocol(protocol));

  const handleSaveEndpoint = (profile: EndpointProfile): void => {
    void upsertEndpoint(profile);
    addLog('success', `已保存线路「${profile.name}」。`);
    setEditing(null);
  };

  const transfer = async (kind: 'import' | 'export'): Promise<void> => {
    setTransferBusy(true);
    try {
      if (kind === 'export') {
        const ok = await exportConfig();
        const message = ok ? '配置 JSON 已导出。' : '已取消或未完成导出。';
        setStatus(message);
        addLog(ok ? 'success' : 'warn', message);
      } else {
        const result = await importConfig();
        setStatus(result.message);
        addLog(result.ok ? 'success' : 'warn', result.message);
      }
    } catch {
      const message = kind === 'export' ? '配置导出失败。' : '配置导入失败。';
      setStatus(message);
      addLog('error', message);
    } finally {
      setTransferBusy(false);
    }
  };

  const renderForm = (group: EditingGroup) =>
    editing && editing.group === group ? (
      <EndpointForm
        key={editing.key}
        group={editing.group}
        initialEndpoint={editing.endpoint}
        onSave={handleSaveEndpoint}
        onCancel={() => setEditing(null)}
      />
    ) : null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-3 py-[60px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) setSettingsOpen(false);
      }}
    >
      <div
        className="ty-panel-card flex h-full w-full min-w-0 flex-col overflow-hidden bg-surface-0"
        role="dialog"
        aria-modal="true"
        aria-label="工作台设置"
      >
        <header className="flex h-9 flex-none items-center justify-between border-b border-line-subtle bg-surface-1 px-2.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 className="text-xs font-semibold text-ink-primary">工作台设置</h2>
          </div>
          <button
            type="button"
            aria-label="关闭设置"
            onClick={() => setSettingsOpen(false)}
            className="rounded-[2px] px-1.5 text-sm text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
          >
            ×
          </button>
        </header>

        <div className="min-h-0 min-w-0 flex-1 space-y-2.5 overflow-y-auto overflow-x-hidden p-2.5">
          <section className="ty-panel-card min-w-0 space-y-3 p-2.5">
            <h3 className="text-[11px] font-semibold text-ink-primary">API 调用方式配置</h3>
            <EndpointGroup
              title="生图 API"
              activeLabel="当前生图"
              addLabel="+ 新增生图 API"
              endpoints={imageEndpoints}
              activeId={config.activeEndpointId}
              onAdd={() => setEditing({ key: `new-image-${Date.now()}`, group: 'image' })}
              onEdit={(endpoint) => setEditing({ key: endpoint.id, group: 'image', endpoint })}
              onActivate={(id) => void setActiveEndpointId(id)}
              onDelete={(id) => void deleteEndpoint(id)}
            />
            {renderForm('image')}
            <EndpointGroup
              title="对话 API"
              activeLabel="当前对话"
              addLabel="+ 新增对话 API"
              endpoints={chatEndpoints}
              activeId={config.activeChatEndpointId}
              onAdd={() => setEditing({ key: `new-chat-${Date.now()}`, group: 'chat' })}
              onEdit={(endpoint) => setEditing({ key: endpoint.id, group: 'chat', endpoint })}
              onActivate={(id) => void setActiveChatEndpointId(id)}
              onDelete={(id) => void deleteEndpoint(id)}
            />
            {renderForm('chat')}
            <EndpointGroup
              title="RunningHub 云端流 API"
              activeLabel="当前云端流"
              addLabel="+ 新增云端流"
              endpoints={runningHubEndpoints}
              activeId={config.activeRunningHubEndpointId}
              onAdd={() => setEditing({ key: `new-rh-${Date.now()}`, group: 'runninghub' })}
              onEdit={(endpoint) => setEditing({ key: endpoint.id, group: 'runninghub', endpoint })}
              onActivate={(id) => void setActiveRunningHubEndpointId(id)}
              onDelete={(id) => void deleteEndpoint(id)}
            />
            {renderForm('runninghub')}
          </section>

          <section className="ty-panel-card min-w-0 space-y-2 p-2.5">
            <h3 className="text-[11px] font-semibold text-ink-primary">界面视觉主题</h3>
            <div className="grid grid-cols-2 gap-1 rounded-[2px] border border-line-subtle bg-surface-0 p-0.5">
              {(['industrial', 'pure-dark'] as const).map((theme) => (
                <button
                  key={theme}
                  type="button"
                  aria-pressed={config.theme === theme}
                  onClick={() => void setTheme(theme)}
                  className={`min-w-0 rounded-[2px] py-1 text-[11px] transition-colors ${
                    config.theme === theme
                      ? 'bg-surface-3 font-medium text-ink-primary'
                      : 'text-ink-muted hover:text-ink-secondary'
                  }`}
                >
                  {theme === 'industrial' ? '轻工业' : '纯净暗灰'}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary">
              <span>界面字体大小</span>
              <div
                className="flex shrink-0 items-center overflow-hidden rounded-[2px] border border-line-subtle bg-surface-2"
                role="group"
                aria-label="界面字体大小"
              >
                <button
                  type="button"
                  aria-label="减小界面字体"
                  className={`${FONT_STEP_BUTTON_CLASS} border-r border-line-subtle`}
                  disabled={fontPercent <= 85}
                  onClick={() => void setFontScale((fontPercent - 5) / 100)}
                >
                  −
                </button>
                <span className="ty-num mx-1.5 w-[4ch] text-center text-ink-primary" aria-live="polite">
                  {fontPercent}%
                </span>
                <button
                  type="button"
                  aria-label="增大界面字体"
                  className={`${FONT_STEP_BUTTON_CLASS} border-l border-line-subtle`}
                  disabled={fontPercent >= 130}
                  onClick={() => void setFontScale((fontPercent + 5) / 100)}
                >
                  +
                </button>
              </div>
            </div>
          </section>

          <section className="ty-panel-card min-w-0 space-y-2 p-2.5 text-[11px] text-ink-secondary">
            <h3 className="text-[11px] font-semibold text-ink-primary">队列与回贴默认参数</h3>
            <label className="flex items-center justify-between gap-2">
              <span>最大并发数</span>
              <select
                className="ty-num w-16 rounded-[2px] border border-line-subtle bg-surface-0 px-1.5 py-0.5 text-[11px] text-ink-primary"
                value={config.maxConcurrency}
                onChange={(event) => void setMaxConcurrency(Number(event.currentTarget.value))}
              >
                {[1, 2, 3, 4].map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.enableColorFix}
                onChange={(event) => void setEnableColorFix(event.currentTarget.checked)}
              />
              <span>开启自动校色 ColorFix</span>
            </label>
            {config.enableColorFix && (
              <div role="group" aria-label="ColorFix 分辨率" className="flex items-center gap-2">
                {(['1K', '2K', '4K', '8K'] as const).map((tier) => {
                  const selected = (config.colorFixResolutions ?? DEFAULT_COLOR_FIX_RESOLUTIONS).includes(tier);
                  return (
                    <button key={tier} type="button" aria-pressed={selected} onClick={() => void toggleColorFixResolution(tier)}
                      className={`rounded border px-3 py-1 focus-visible:outline focus-visible:outline-accent ${selected
                        ? 'border-accent bg-accent-dim text-accent' : 'border-line-subtle bg-surface-0 text-ink-muted'}`}>
                      {tier}
                    </button>
                  );
                })}
              </div>
            )}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.preserveHighFreqTexture}
                onChange={(event) => void setPreserveHighFreqTexture(event.currentTarget.checked)}
              />
              <span>开启保留高频纹理</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.autoCommitOnGenerate !== false}
                onChange={(event) => void setAutoCommitOnGenerate(event.currentTarget.checked)}
              />
              <span>生成完成后自动回贴</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.groupBatchCommits !== false}
                onChange={(event) => void setGroupBatchCommits(event.currentTarget.checked)}
              />
              <span>多张生成自动打组</span>
            </label>
            <label className="block space-y-1">
              <span className="flex justify-between gap-2">
                <span>默认蒙版羽化</span>
                <span className="ty-num text-ink-primary">{config.maskFeatherPx} px</span>
              </span>
              <input
                className="w-full"
                type="range"
                min={0}
                max={40}
                step={1}
                value={config.maskFeatherPx}
                onChange={(event) => void setMaskFeatherPx(Number(event.currentTarget.value))}
              />
            </label>
            <label className="block space-y-1">
              <span className="flex justify-between gap-2">
                <span>默认外扩留白</span>
                <span className="ty-num text-ink-primary">{Math.round(config.paddingRatio * 100)}%</span>
              </span>
              <input
                className="w-full"
                type="range"
                min={0}
                max={30}
                step={5}
                value={Math.round(config.paddingRatio * 100)}
                onChange={(event) => void setPaddingRatio(Number(event.currentTarget.value) / 100)}
              />
            </label>
          </section>

          <section className="ty-panel-card min-w-0 space-y-2 p-2.5">
            <h3 className="text-[11px] font-semibold text-ink-primary">配置导入与导出</h3>
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" disabled={transferBusy} className={BTN_CLASS} onClick={() => void transfer('export')}>
                导出配置 JSON
              </button>
              <button type="button" disabled={transferBusy} className={BTN_CLASS} onClick={() => void transfer('import')}>
                导入配置 JSON
              </button>
            </div>
            {status && (
              <p role="status" className="break-words rounded-[2px] border border-line-subtle bg-surface-0 px-2 py-1 text-[10px] text-ink-secondary">
                {status}
              </p>
            )}
          </section>
          <SettingsAboutCard />
        </div>
      </div>
    </div>
  );
}
