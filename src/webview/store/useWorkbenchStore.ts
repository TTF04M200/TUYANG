// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { create } from 'zustand';
import { DEFAULT_COLOR_FIX_RESOLUTIONS } from '@core/defaults';
import type {
  CaptureMode, CapturePayload, CopilotAttachment, DocumentSummary, EndpointProfile,
  GenerationTask, HostPingResult, ImageProviderProtocol, PresetItem, ReferenceImageSlot, ResolutionTier, WorkbenchTabId,
} from '@core/types';
import { getModelCapability, isImageProviderProtocol } from '@core/model-registry';
import { runHostOp } from '@webview/core/host-op-queue';
import { hostRpc } from '@webview/core/rpc-client';
import { ImageTaskQueue } from '@webview/core/task-queue';
import { useConfigStore, type GenerationParams } from './useConfigStore';
import { usePresetStore } from './usePresetStore';
import { loadCachedLogs, trimLogs } from './workbenchPersistence';
import { createWorkbenchSubscriptions, generationParams, saveGenerationParams } from './workbenchSubscriptions';
import { BANANA3_DEFAULT_PROMPTS, createBanana3Controls, resolveBanana3Options, type Banana3ControlsState } from './banana3Options';
import { createWorkbenchCommits } from './workbenchCommits';
import { appendImageToken, moveReference } from './referenceEditing';
import {
  buildContinuationCapture, buildLightingHandoff, createClientId, enqueueGenerationBatch, fileToReferenceSlot,
  getReferenceLimit, isValidCaptureMode, mergeCopilotReferences,
  resolveHandoffEndpoint, type LightingHandoffPayload,
} from './workbenchHelpers';
export type LogLevel = 'info' | 'success' | 'warn' | 'error';
export interface LogEntry { id: string; level: LogLevel; message: string; timestamp: number }
export type BusyAction = 'init' | 'refresh' | 'capture' | 'reference' | 'commit' | null;
export interface CopilotHandoffPayload {
  prompt: string;
  capture?: CapturePayload;
  referenceAttachments?: ReadonlyArray<CopilotAttachment>;
  recommendedMode?: CaptureMode;
  recommendedProtocol?: ImageProviderProtocol;
  enableColorFix?: boolean;
  preserveHighFreqTexture?: boolean;
  autoGenerate?: boolean;
}
export interface WorkbenchState extends Banana3ControlsState {
  hostInfo: HostPingResult | null;
  docSummary: DocumentSummary | null;
  activeTab: WorkbenchTabId;
  settingsOpen: boolean;
  captureMode: CaptureMode;
  capture: CapturePayload | null;
  continuationSource: { taskId: string; label: string; capture: CapturePayload } | null;
  referenceSlots: ReferenceImageSlot[];
  prompt: string;
  statusMessage: string;
  aspectRatio: string;
  resolutionTier: ResolutionTier;
  candidateCount: number;
  tasks: GenerationTask[];
  compareTaskId: string | null;
  compareLayerIndex: number;
  busyAction: BusyAction;
  logs: LogEntry[];
  init(): Promise<void>;
  refreshDocument(): Promise<void>;
  setActiveTab(tab: WorkbenchTabId): void;
  setSettingsOpen(open: boolean): void;
  setCaptureMode(mode: CaptureMode): void;
  runCapture(): Promise<void>;
  startContinuationFromTask(taskId: string, label: string, layerIndex?: number): void;
  clearContinuationSource(): void;
  addReferenceFromLayer(): Promise<void>;
  addReferenceFromFile(file: File): Promise<void>;
  removeReference(id: string): void;
  reorderReferences(fromIndex: number, toIndex: number): void;
  appendPromptToken(token: string): void;
  setPrompt(text: string): void;
  applyPreset(preset: PresetItem): void;
  applyFromCopilot(payload: CopilotHandoffPayload): Promise<void>;
  applyFromLightingTool(payload: LightingHandoffPayload): void;
  setAspectRatio(ratio: string): void; setResolutionTier(tier: ResolutionTier): void; setCandidateCount(count: number): void;
  submitGeneration(): Promise<void>;
  submitOfflineMock(): Promise<void>;
  cancelTask(id: string): void;
  canRetryTask(id: string): boolean;
  retryTask(id: string): void;
  toggleTaskColorFix(id: string, enabled: boolean): void;
  toggleTaskHighFreq(id: string, enabled: boolean): void;
  commitTask(id: string, layerIndex?: number): Promise<void>;
  removeTask(id: string): void;
  clearCompletedTasks(): void;
  setCompareTaskId(id: string | null, layerIndex?: number): void;
  addLog(level: LogLevel, message: string): void;
  clearLogs(): void;
}
const queue = new ImageTaskQueue(useConfigStore.getState().config.maxConcurrency);
const previewed = new Set<string>();
const subscriptions = createWorkbenchSubscriptions(queue, previewed);
const activeEndpoint = (): EndpointProfile | undefined => {
  const { config } = useConfigStore.getState();
  return config.endpoints.find((endpoint) => endpoint.id === config.activeEndpointId);
};
export const useWorkbenchStore = create<WorkbenchState>((set, get) => {
  const persistGenerationParams = (patch: Partial<GenerationParams>) =>
    saveGenerationParams(patch, () => get().addLog('warn', '无法保存生图设置。'));
  const runBusy = async (action: BusyAction, label: string, work: () => Promise<void>): Promise<void> => {
    if (get().busyAction) {
      get().addLog('warn', '请等待当前操作完成。');
      return;
    }
    set({ busyAction: action });
    try {
      await work();
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : '未知错误';
      get().addLog('error', `${label}失败：${reason}`);
    } finally {
      set({ busyAction: null });
    }
  };
  const canAddReference = (): boolean => {
    const limit = getReferenceLimit(activeEndpoint());
    if (get().referenceSlots.length < limit) return true;
    get().addLog('warn', `当前模型最多支持 ${limit} 张参考图。`);
    return false;
  };
  const captureCurrentCanvas = async (includeMask = false): Promise<CapturePayload | undefined> => {
    let result: CapturePayload | undefined;
    await runBusy('capture', '采图', async () => {
      const paddingRatio = useConfigStore.getState().config.paddingRatio;
      const { captureMode } = get();
      const captured = await runHostOp(() => includeMask
        ? hostRpc.captureImage(captureMode, paddingRatio, undefined, true)
        : hostRpc.captureImage(captureMode, paddingRatio));
      set({ capture: captured });
      get().addLog('success', `采图完成：${captured.capturedWidth}×${captured.capturedHeight} px。`);
      result = captured;
    });
    return result;
  };
  const enqueue = async (offline: boolean, preCaptured?: CapturePayload): Promise<void> => {
    const state = get();
    const endpoint = activeEndpoint();
    const capability = !offline && endpoint && isImageProviderProtocol(endpoint.protocol)
      ? getModelCapability(endpoint.protocol, endpoint.modelId, endpoint.modelAliases?.[endpoint.modelId]) : undefined;
    const bananaOptions = resolveBanana3Options(state, capability);
    const preserveAlpha = Boolean(bananaOptions.transparentBackground);
    const disablePostProcess = preserveAlpha || bananaOptions.bananaTaskMode === 'perception_map';
    const trimmedPrompt = state.prompt.trim() || BANANA3_DEFAULT_PROMPTS[bananaOptions.bananaTaskMode ?? 'edit'];
    if (!offline && !trimmedPrompt) {
      state.addLog('warn', '请输入修改提示词或选择预设。');
      return;
    }
    if (!offline && (!endpoint || !isImageProviderProtocol(endpoint.protocol))) {
      state.addLog('warn', '请先在设置中选择有效的生图线路。');
      return;
    }
    if (!offline && endpoint && !endpoint.apiKey.trim()) {
      set({ settingsOpen: true });
      state.addLog('warn', '当前线路尚未配置 API Key，已打开设置抽屉。');
      return;
    }
    const includeMask = Boolean(bananaOptions.useNativeMask && state.captureMode === 'selection_padded');
    const capture = preCaptured ?? state.continuationSource?.capture ?? (await captureCurrentCanvas(includeMask));
    if (includeMask && capture?.mode === 'selection_padded' && !capture.maskBase64) {
      state.addLog('warn', '当前采图缺少硬蒙版，请重新采图后生成。');
      return;
    }
    if (!capture) return;
    const latest = get();
    const config = useConfigStore.getState().config;
    const count = enqueueGenerationBatch({
      queue,
      offline,
      endpoint,
      capture,
      referenceSlots: state.referenceSlots,
      bananaOptions: {
        ...bananaOptions,
        ...(bananaOptions.useNativeMask && {
          useNativeMask: capture.mode === 'selection_padded' && Boolean(capture.maskBase64),
        }),
      },
      preserveAlpha,
      promptText: trimmedPrompt || '离线模拟精修',
      aspectRatio: state.aspectRatio === 'Auto' ? undefined : state.aspectRatio,
      resolutionTier: state.resolutionTier,
      candidateCount: state.candidateCount,
      groupBatchCommits: config.groupBatchCommits !== false,
      enableColorFix: !disablePostProcess && config.enableColorFix && (config.colorFixResolutions ?? DEFAULT_COLOR_FIX_RESOLUTIONS).includes(state.resolutionTier),
      preserveHighFreqTexture: !disablePostProcess && config.preserveHighFreqTexture,
    });
    latest.addLog('info', offline ? '已加入离线 Mock 模拟任务。' : `已提交 ${count} 张候选生成任务。`);
  };
  return {
    ...createBanana3Controls(set),
    hostInfo: null, docSummary: null, activeTab: 'workbench', settingsOpen: false,
    captureMode: 'selection_padded', capture: null, continuationSource: null, referenceSlots: [], prompt: '', statusMessage: '',
    aspectRatio: 'Auto', resolutionTier: '2K', candidateCount: 1, tasks: [],
    compareTaskId: null, compareLayerIndex: 0, busyAction: null, logs: loadCachedLogs(),
    async init() {
      if (get().busyAction) return;
      await runBusy('init', '初始化工作台', async () => {
        const [hostInfo] = await Promise.all([
          hostRpc.ping(),
          useConfigStore.getState().hydrate().then(() => set(generationParams(useConfigStore.getState().config))),
          usePresetStore.getState().initManifest().then(() => {
            const presets = usePresetStore.getState();
            return presets.setCategory(presets.activeCategory);
          }).catch(() => get().addLog('warn', '预设索引加载失败，可稍后重试。')),
        ]);
        set({ hostInfo });
        get().addLog(
          'success',
          hostInfo.host === 'browser-mock' ? '已连接浏览器演示主机。' : `已连接 Photoshop ${hostInfo.psVersion}。`,
        );
      });
      scheduleHistoryHydration();
    },
    async refreshDocument() {
      await runBusy('refresh', '刷新文档', async () => {
        const docSummary = await hostRpc.getDocumentSummary();
        set({ docSummary });
        get().addLog('info', docSummary ? `已刷新文档：${docSummary.name}` : '当前没有打开的文档。');
      });
    },
    setActiveTab: (activeTab) => set({ activeTab, statusMessage: '' }),
    setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
    setCaptureMode: (captureMode) => set({ captureMode }),
    runCapture: async () => { await captureCurrentCanvas(); },
    startContinuationFromTask(taskId, label, layerIndex) {
      const task = get().tasks.find((item) => item.id === taskId);
      const nextCapture = task ? buildContinuationCapture(task, layerIndex) : null;
      if (!nextCapture) {
        get().addLog('warn', '该候选不可设为续修底图。');
        return;
      }
      set({ continuationSource: { taskId, label, capture: nextCapture } });
      get().addLog('info', '已设为续修底图（保留原画布/选区坐标），可直接输入新指令继续修图。');
    },
    clearContinuationSource: () => set({ continuationSource: null }),
    async addReferenceFromLayer() {
      if (!canAddReference()) return;
      await runBusy('reference', '抓取参考选区', async () => {
        const layer = await runHostOp(() => hostRpc.captureActiveLayerAsReference());
        if (!canAddReference()) return;
        set((state) => ({
          referenceSlots: [
            ...state.referenceSlots,
            {
              id: createClientId(), label: layer.layerName, imageBase64: layer.imageBase64,
              previewBase64: layer.previewBase64, mimeType: 'image/png',
              width: layer.width, height: layer.height,
            },
          ],
        }));
        get().addLog('success', `已添加选区参考图：${layer.layerName}。`);
      });
    },
    async addReferenceFromFile(file) {
      if (!canAddReference()) return;
      await runBusy('reference', '上传参考图', async () => {
        const slot = await fileToReferenceSlot(file);
        if (!canAddReference()) return;
        set((state) => ({ referenceSlots: [...state.referenceSlots, slot] }));
        get().addLog('success', `已添加参考图：${slot.label}。`);
      });
    },
    removeReference: (id) =>
      set((state) => ({ referenceSlots: state.referenceSlots.filter((slot) => slot.id !== id) })),
    reorderReferences: (from, to) =>
      set((state) => ({ referenceSlots: moveReference(state.referenceSlots, from, to) })),
    appendPromptToken: (token) => set((state) => ({ prompt: appendImageToken(state.prompt, token) })),
    setPrompt: (prompt) => set({ prompt }),
    applyPreset: (preset) => {
      set({ prompt: preset.prompt });
      get().addLog('info', `已应用预设「${preset.title}」。`);
    },
    async applyFromCopilot(payload) {
      const configStore = useConfigStore.getState();
      const current = activeEndpoint();
      const resolved = resolveHandoffEndpoint(
        configStore.config.endpoints, current, payload.recommendedProtocol,
      );
      if (resolved && resolved.id !== current?.id) await configStore.setActiveEndpointId(resolved.id);
      const chosen = activeEndpoint();
      const limit = getReferenceLimit(chosen);
      const mode = payload.recommendedMode;
      set((state) => ({
        prompt: payload.prompt.trim(),
        capture: payload.capture ?? state.capture,
        captureMode: isValidCaptureMode(mode) ? mode : state.captureMode,
        referenceSlots: mergeCopilotReferences(state.referenceSlots, payload.referenceAttachments ?? [], limit),
        activeTab: 'workbench',
      }));
      if (typeof payload.enableColorFix === 'boolean') await useConfigStore.getState().setEnableColorFix(payload.enableColorFix);
      get().addLog('success', chosen ? `已从 AI 副驾驶填入修图方案（当前生图线路：${chosen.name}）。` : '已从 AI 副驾驶填入修图方案与上下文。');
      if (payload.autoGenerate === true) {
        if (payload.capture) await enqueue(false, payload.capture);
        else await get().submitGeneration();
      }
    },
    applyFromLightingTool(payload) {
      const handoff = buildLightingHandoff(get(), payload, getReferenceLimit(activeEndpoint()));
      set({ ...handoff, activeTab: 'workbench' });
      if (handoff.statusMessage) get().addLog('warn', handoff.statusMessage);
    },
    setAspectRatio: (aspectRatio) => persistGenerationParams({ aspectRatio }),
    setResolutionTier: (resolutionTier) => persistGenerationParams({ resolutionTier }),
    setCandidateCount: (candidateCount) => persistGenerationParams({ candidateCount }),
    submitGeneration: () => enqueue(false),
    submitOfflineMock: () => enqueue(true),
    cancelTask(id) {
      queue.cancel(id);
      get().addLog('warn', '已请求取消任务。');
    },
    canRetryTask: (id) => queue.canRetry(id),
    retryTask(id) {
      if (!queue.canRetry(id)) return;
      previewed.delete(id);
      if (!queue.retry(id)) return;
      get().addLog('info', '已重新提交失败任务。');
    },
    toggleTaskColorFix: (id, enabled) => {
      if (!queue.getTasks().find((task) => task.id === id)?.preserveAlpha) queue.updateTask(id, { enableColorFix: enabled });
    },
    toggleTaskHighFreq: (id, enabled) => {
      if (!queue.getTasks().find((task) => task.id === id)?.preserveAlpha) queue.updateTask(id, { preserveHighFreqTexture: enabled });
    },
    commitTask: (id, layerIndex) => runBusy('commit', '无损回贴', () => commits.commit(id, false, undefined, layerIndex)),
    removeTask: (id) => queue.remove(id),
    clearCompletedTasks: () => {
      subscriptions.clearPendingHistory();
      queue.clearCompleted();
    },
    setCompareTaskId: (compareTaskId, layerIndex = 0) => set({ compareTaskId, compareLayerIndex: compareTaskId ? layerIndex : 0 }),
    addLog: (level, message) =>
      set((state) => ({
        logs: trimLogs([...state.logs, { id: createClientId(), level, message, timestamp: Date.now() }]),
      })),
    clearLogs: () => { subscriptions.clearLegacyLogs(); set({ logs: [] }); },
  };
});
const commits = createWorkbenchCommits(queue, (level, message) =>
  useWorkbenchStore.getState().addLog(level, message),
);
const scheduleHistoryHydration = subscriptions.connect(useWorkbenchStore, commits);
