// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { create } from 'zustand';
import { DEFAULT_MOCK_CONFIG } from '@core/defaults';
import { isRunningHubProtocol } from '@core/model-registry';
import type {
  CapturePayload, CloudFlowJob, EndpointProfile, GenerationTask,
  ReferenceImageSlot, RunningHubRunResult, RunningHubTemplate,
} from '@core/types';
import { runHostOp } from '@webview/core/host-op-queue';
import { ensureHostCompatibleImage } from '@webview/core/image-transcode';
import { generateMockResultBase64 } from '@webview/core/mock-generator';
import { cancelRunningHubTask, loadRunningHubTemplates, runRunningHubFlow } from '@webview/core/providers';
import { hostRpc } from '@webview/core/rpc-client';
import { useConfigStore } from './useConfigStore';
import { useLightingStore } from './useLightingStore';
import { useWorkbenchStore } from './useWorkbenchStore';
import { createClientId, fileToReferenceSlot, formatCommitLayerName, sanitizeErrorMessage } from './workbenchHelpers';

type SourceMime = 'image/png' | 'image/jpeg' | 'image/webp';
type BusyAction = 'capture' | 'reference' | 'commit' | null;

interface CloudFlowState {
  templates: RunningHubTemplate[];
  templatesLoaded: boolean;
  templatesLoading: boolean;
  templatesError: string | null;
  selectedTemplateId: string | null;
  webappIdOverrides: Record<string, string>;
  paramValues: Record<string, string | number>;
  sourceCapture: CapturePayload | null;
  sourceImageBase64: string;
  sourceMimeType: SourceMime;
  sourceLabel: string;
  relayTag: string | null;
  referenceSlot: ReferenceImageSlot | null;
  jobs: CloudFlowJob[];
  busyAction: BusyAction;
  initTemplates(): Promise<void>;
  selectTemplate(id: string): void;
  setWebappIdOverride(templateId: string, webappId: string): void;
  setParamValue(key: string, value: string | number): void;
  captureSourceFromCanvas(): Promise<void>;
  captureReferenceFromLayer(): Promise<void>;
  setReferenceFromFile(file: File): Promise<void>;
  clearReference(): void;
  relayFromWorkbenchCandidate(task: GenerationTask, badgeLabel: string): void;
  submitCloudFlow(): void;
  submitDemoCloudFlow(): void;
  cancelJob(jobId: string): void;
  removeJob(jobId: string): void;
  clearFinishedJobs(): void;
  toggleJobColorFix(jobId: string, enabled: boolean): void;
  toggleJobHighFreq(jobId: string, enabled: boolean): void;
  commitJob(jobId: string): Promise<void>;
}

const controllers = new Map<string, AbortController>();
const jobEndpoints = new Map<string, EndpointProfile>();
const PREFERRED_TEMPLATE_ID = 'upscale-real-skin';
const MAX_CLOUD_FLOW_JOBS = 20;

const paramDefaults = (template: RunningHubTemplate): Record<string, string | number> =>
  Object.fromEntries(template.params.map((param) => [param.key, param.defaultValue]));

const isFinished = (job: CloudFlowJob): boolean =>
  job.stage === 'succeeded' || job.stage === 'failed' || job.stage === 'cancelled';

const resolveRunningHubEndpoint = (): EndpointProfile | undefined => {
  const { endpoints, activeRunningHubEndpointId } = useConfigStore.getState().config;
  return (
    endpoints.find((item) => item.id === activeRunningHubEndpointId && isRunningHubProtocol(item.protocol)) ??
    endpoints.find((item) => isRunningHubProtocol(item.protocol))
  );
};

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('已取消任务', 'AbortError')); return; }
    const onAbort = () => { window.clearTimeout(timer); reject(new DOMException('已取消任务', 'AbortError')); };
    const timer = window.setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export const useCloudFlowStore = create<CloudFlowState>((set, get) => {
  const log = (level: 'info' | 'success' | 'warn' | 'error', message: string) =>
    useWorkbenchStore.getState().addLog(level, message);

  const updateJob = (id: string, patch: Partial<CloudFlowJob>) =>
    set((state) => {
      const jobs = state.jobs.map((job) => job.id === id ? { ...job, ...patch } : job);
      let finished = 0;
      return { jobs: jobs.filter((job) => !isFinished(job) || ++finished <= MAX_CLOUD_FLOW_JOBS) };
    });

  const runBusy = async (action: Exclude<BusyAction, null>, label: string, work: () => Promise<void>) => {
    if (get().busyAction) { log('warn', '请等待当前云端流操作完成。'); return; }
    set({ busyAction: action });
    try { await work(); }
    catch (error: unknown) { log('error', `${label}失败：${sanitizeErrorMessage(error)}`); }
    finally { set({ busyAction: null }); }
  };

  const submit = (demo: boolean): void => {
    const state = get();
    const template = state.templates.find((item) => item.id === state.selectedTemplateId);
    if (!template) { log('warn', '请先选择云端模板。'); return; }
    const { sourceCapture: capture, sourceImageBase64, sourceMimeType } = state;
    if (!capture || !sourceImageBase64) { log('warn', '请先抓取画布或从修图台送入候选图。'); return; }

    const config = useConfigStore.getState().config;
    const endpoint = resolveRunningHubEndpoint();
    if (!demo && (!endpoint || !endpoint.apiKey.trim())) {
      log('warn', endpoint ? '当前 RunningHub 线路尚未配置 API Key。' : '请先在设置中配置 RunningHub 线路。');
      useWorkbenchStore.getState().setSettingsOpen(true);
      return;
    }
    const webappId = (state.webappIdOverrides[template.id] ?? template.webappId).trim();
    if (!demo && !webappId) { log('warn', '请填写模板的 WebApp ID。'); return; }

    const id = createClientId();
    const startedAt = Date.now();
    const controller = new AbortController();
    const job: CloudFlowJob = {
      id, templateId: template.id, templateName: template.name, webappId,
      endpointName: demo ? '离线演示' : (endpoint?.name ?? ''), capture, sourceImageBase64,
      stage: 'uploading', statusText: demo ? '准备离线演示' : '准备上传', createdAt: startedAt, startedAt,
      enableColorFix: template.defaultEnableColorFix ?? config.enableColorFix,
      preserveHighFreqTexture: template.defaultPreserveHighFreq ?? config.preserveHighFreqTexture,
      isDemo: demo,
    };
    controllers.set(id, controller);
    if (endpoint && !demo) jobEndpoints.set(id, { ...endpoint });
    set((current) => ({ jobs: [job, ...current.jobs] }));
    log('info', demo ? `[AI云流] 开始离线演示 · ${template.name}` : `[AI云流] 开始 · ${template.name}`);

    void (async () => {
      try {
        let result: RunningHubRunResult;
        if (demo) {
          await delay(280, controller.signal);
          updateJob(id, { stage: 'running', statusText: '离线演示处理中' });
          const demoCapture =
            sourceMimeType === 'image/png' || sourceMimeType === 'image/jpeg'
              ? { ...capture, imageBase64: sourceImageBase64, mimeType: sourceMimeType }
              : capture;
          const imageBase64 = await generateMockResultBase64(demoCapture, DEFAULT_MOCK_CONFIG);
          if (controller.signal.aborted) throw new DOMException('已取消任务', 'AbortError');
          await delay(280, controller.signal);
          result = { taskId: `demo-${id}`, imageBase64, mimeType: 'image/png', durationMs: Date.now() - startedAt };
        } else {
          if (!endpoint) return;
          const ref = state.referenceSlot;
          const hasRef = Boolean(template.refImageNodeId && template.refImageFieldName && ref);
          result = await runRunningHubFlow({
            endpoint, template, webappIdOverride: webappId, sourceImageBase64, sourceMimeType,
            ...(hasRef && ref ? { referenceImageBase64: ref.imageBase64, referenceMimeType: ref.mimeType } : {}),
            paramValues: { ...state.paramValues }, signal: controller.signal,
            onProgress: (p) => {
              if (controller.signal.aborted) return;
              updateJob(id, { stage: p.stage, statusText: p.message, ...(p.taskId ? { taskId: p.taskId } : {}) });
            },
          });
          if (controller.signal.aborted) return;
          result = { ...result, ...await ensureHostCompatibleImage(result.imageBase64, result.mimeType) };
        }
        if (controller.signal.aborted) return;
        updateJob(id, { stage: 'succeeded', statusText: '已完成', taskId: result.taskId, result, finishedAt: Date.now() });
        log('success', `[AI云流] 完成 · ${template.name} · 耗时 ${(result.durationMs / 1000).toFixed(1)}s`);
      } catch (error: unknown) {
        if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
          updateJob(id, { stage: 'cancelled', statusText: '已取消', finishedAt: Date.now() });
          log('warn', `[AI云流] 已取消 · ${template.name}`);
        } else {
          const message = sanitizeErrorMessage(error, endpoint?.apiKey);
          updateJob(id, { stage: 'failed', statusText: '任务失败', error: message, finishedAt: Date.now() });
          log('error', `[AI云流] 失败 · ${template.name} · ${message}`);
        }
      } finally {
        controllers.delete(id);
        jobEndpoints.delete(id);
      }
    })();
  };

  return {
    templates: [], templatesLoaded: false, templatesLoading: false, templatesError: null,
    selectedTemplateId: null, webappIdOverrides: {}, paramValues: {},
    sourceCapture: null, sourceImageBase64: '', sourceMimeType: 'image/png',
    sourceLabel: '', relayTag: null, referenceSlot: null, jobs: [], busyAction: null,

    async initTemplates() {
      if (get().templatesLoaded || get().templatesLoading) return;
      set({ templatesLoading: true, templatesError: null });
      try {
        const templates = await loadRunningHubTemplates();
        const requested = get().selectedTemplateId;
        const selected = templates.find((item) => item.id === requested) ??
          templates.find((item) => item.id === PREFERRED_TEMPLATE_ID) ?? templates[0];
        set({
          templates, templatesLoaded: true,
          selectedTemplateId: selected?.id ?? null,
          paramValues: selected ? paramDefaults(selected) : {},
        });
      } catch (error: unknown) {
        const message = sanitizeErrorMessage(error);
        set({ templatesError: message });
        log('error', `加载云端模板失败：${message}`);
      } finally { set({ templatesLoading: false }); }
    },
    selectTemplate(id) {
      const template = get().templates.find((item) => item.id === id);
      if (template) set({ selectedTemplateId: id, paramValues: paramDefaults(template) });
    },
    setWebappIdOverride: (id, webappId) =>
      set((state) => ({ webappIdOverrides: { ...state.webappIdOverrides, [id]: webappId } })),
    setParamValue: (key, value) =>
      set((state) => ({ paramValues: { ...state.paramValues, [key]: value } })),
    async captureSourceFromCanvas() {
      await runBusy('capture', '采图', async () => {
        const { captureMode } = useWorkbenchStore.getState();
        const { paddingRatio } = useConfigStore.getState().config;
        const capture = await runHostOp(() => hostRpc.captureImage(captureMode, paddingRatio));
        set({
          sourceCapture: capture, sourceImageBase64: capture.imageBase64,
          sourceMimeType: capture.mimeType, sourceLabel: capture.documentName, relayTag: null,
        });
        log('success', `已采集画布：${capture.capturedWidth}×${capture.capturedHeight} px。`);
      });
    },
    async captureReferenceFromLayer() {
      await runBusy('reference', '抓取参考图层', async () => {
        const layer = await runHostOp(() => hostRpc.captureActiveLayerAsReference());
        set({
          referenceSlot: {
            id: createClientId(), label: layer.layerName, imageBase64: layer.imageBase64,
            previewBase64: layer.previewBase64, mimeType: 'image/png', width: layer.width, height: layer.height,
          },
        });
        log('success', `已添加参考图层：${layer.layerName}。`);
      });
    },
    async setReferenceFromFile(file) {
      await runBusy('reference', '上传参考图', async () => {
        const referenceSlot = await fileToReferenceSlot(file);
        set({ referenceSlot });
        log('success', `已添加参考图：${referenceSlot.label}。`);
      });
    },
    clearReference: () => set({ referenceSlot: null }),
    relayFromWorkbenchCandidate(task, badgeLabel) {
      if (task.status !== 'succeeded' || !task.result) { log('warn', '该候选暂无可用结果。'); return; }
      const template = get().templates.find((item) => item.id === PREFERRED_TEMPLATE_ID);
      set({
        sourceCapture: task.capture, sourceImageBase64: task.result.imageBase64,
        sourceMimeType: task.result.mimeType, sourceLabel: task.capture.documentName,
        relayTag: `来自修图台候选 ${badgeLabel}`, selectedTemplateId: PREFERRED_TEMPLATE_ID,
        ...(template ? { paramValues: paramDefaults(template) } : {}),
      });
      if (!get().templatesLoaded) void get().initTemplates();
      else if (!template) {
        const fallback = get().templates[0];
        set({ selectedTemplateId: fallback?.id ?? null, paramValues: fallback ? paramDefaults(fallback) : {} });
      }
      useLightingStore.getState().setActiveTool('cloud-flows');
      useWorkbenchStore.getState().setActiveTab('cloudflows');
      log('success', `已将修图台候选 ${badgeLabel} 送入云端流。`);
    },
    submitCloudFlow: () => submit(false),
    submitDemoCloudFlow: () => submit(true),
    cancelJob(id) {
      const job = get().jobs.find((item) => item.id === id);
      if (!job || isFinished(job)) return;
      controllers.get(id)?.abort();
      updateJob(id, { stage: 'cancelled', statusText: '已取消', finishedAt: Date.now() });
      const endpoint = jobEndpoints.get(id);
      if (!job.isDemo && job.taskId && endpoint?.apiKey.trim()) {
        void cancelRunningHubTask(endpoint, job.taskId).catch(() => undefined);
      }
      log('warn', '已请求取消云端任务。');
    },
    removeJob: (id) =>
      set((state) => ({ jobs: state.jobs.filter((job) => !(job.id === id && isFinished(job))) })),
    clearFinishedJobs: () => set((state) => ({ jobs: state.jobs.filter((job) => !isFinished(job)) })),
    toggleJobColorFix: (id, enabled) => updateJob(id, { enableColorFix: enabled }),
    toggleJobHighFreq: (id, enabled) => updateJob(id, { preserveHighFreqTexture: enabled }),
    async commitJob(id) {
      const job = get().jobs.find((item) => item.id === id);
      if (!job?.result || job.stage !== 'succeeded') { log('warn', '该任务暂无可回贴的结果。'); return; }
      const resultBase64 = job.result.imageBase64;
      await runBusy('commit', '无损回贴', async () => {
        const committed = await runHostOp(() => hostRpc.commitResultLayer({
          capture: job.capture, resultBase64, layerName: formatCommitLayerName('RH', job.templateName),
          enableColorFix: job.enableColorFix, preserveHighFreqTexture: job.preserveHighFreqTexture,
          maskFeatherPx: useConfigStore.getState().config.maskFeatherPx,
        }));
        updateJob(id, { committedLayerId: committed.layerId });
        log('success', `已回贴图层「${committed.layerName}」，支持 Ctrl/Cmd + Z 单步撤回。`);
      });
    },
  };
});
