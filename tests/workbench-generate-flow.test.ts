import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APP_CONFIG } from '../src/core/defaults';
import type { CapturePayload, EndpointProfile, GenerationTask } from '../src/core/types';
import { executeImageEdit } from '../src/webview/core/providers';
import { hostRpc } from '../src/webview/core/rpc-client';
import { useConfigStore } from '../src/webview/store/useConfigStore';
import { useWorkbenchStore, type LogEntry } from '../src/webview/store/useWorkbenchStore';
import { trimLogs, trimTasksForHistory } from '../src/webview/store/workbenchPersistence';
import { applyMentionSelection, findActiveMention } from '../src/webview/ui/components/ImageMentionMenu';

vi.mock('../src/webview/core/rpc-client', () => ({
  hostRpc: {
    captureImage: vi.fn(),
    captureActiveLayerAsReference: vi.fn(),
    previewColorFix: vi.fn(),
    commitResultLayer: vi.fn(),
    saveConfig: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../src/webview/core/providers', () => ({
  executeImageEdit: vi.fn(),
}));

const captureImage = vi.mocked(hostRpc.captureImage);
const configuredEndpoint: EndpointProfile = {
  id: 'test-img', name: 'Test Image', protocol: 'openai-image',
  baseUrl: 'https://relay.example/v1', apiKey: 'sk-test-key', modelId: 'gpt-image-1',
};

function makeCapture(mode: CapturePayload['mode'], imageBase64: string): CapturePayload {
  return {
    documentId: 1, documentName: 'test.psd', documentWidth: 1000, documentHeight: 800,
    bitsPerChannel: 8, colorProfileName: 'sRGB', mode,
    paddedBounds: { left: 0, top: 0, right: 400, bottom: 300 }, paddingRatio: 0.2,
    capturedWidth: 400, capturedHeight: 300, imageBase64, mimeType: 'image/png', capturedAt: 1,
  };
}

describe('修图台历史保留', () => {
  it('保留最近 100 条日志，按原顺序显示', () => {
    const logs: LogEntry[] = Array.from({ length: 105 }, (_, timestamp) => ({
      id: String(timestamp), level: 'info', message: `第 ${timestamp} 条日志`, timestamp,
    }));

    expect(trimLogs(logs).map(({ timestamp }) => timestamp)).toEqual(
      Array.from({ length: 100 }, (_, index) => index + 5),
    );
  });

  it('仅保留最新 20 条已结束的候选任务，跳过仍在处理的任务', () => {
    const capture = makeCapture('selection_padded', 'Y2FudmFz');
    const tasks: GenerationTask[] = Array.from({ length: 24 }, (_, createdAt) => ({
      id: String(createdAt), createdAt, status: 'succeeded',
      endpointId: configuredEndpoint.id, endpointName: configuredEndpoint.name,
      modelTag: configuredEndpoint.modelId, protocol: 'openai-image',
      prompt: '提亮画面', capture, enableColorFix: false, preserveHighFreqTexture: false,
      result: { imageBase64: 'Y2FudmFz', mimeType: 'image/png', durationMs: 10 },
    }));
    const [first] = tasks;
    if (!first) throw new Error('缺少历史候选');
    tasks.push({ ...first, id: 'running', createdAt: 24, status: 'running', result: undefined });
    tasks.push({ ...first, id: 'queued', createdAt: 25, status: 'queued', result: undefined });

    expect(trimTasksForHistory(tasks).map(({ id }) => id)).toEqual(
      Array.from({ length: 20 }, (_, index) => String(23 - index)),
    );
  });
});

describe('修图台：点击生成时自动采集画布', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(executeImageEdit).mockRejectedValue(new Error('测试线路未联网'));

    for (const task of useWorkbenchStore.getState().tasks) {
      useWorkbenchStore.getState().removeTask(task.id);
    }

    useWorkbenchStore.setState({
      captureMode: 'selection_padded',
      capture: null,
      referenceSlots: [],
      prompt: '',
      settingsOpen: false,
      busyAction: null,
      logs: [],
      candidateCount: 1,
    });
    useConfigStore.setState({
      config: {
        ...DEFAULT_APP_CONFIG,
        enableColorFix: false,
        endpoints: [configuredEndpoint],
        activeEndpointId: configuredEndpoint.id,
      },
    });
  });

  it('副驾驶建议全画布时，无选区也能采图并自动生图', async () => {
    captureImage.mockImplementation(async (mode) => {
      if (mode !== 'full_canvas') throw new Error('当前没有有效选区');
      return makeCapture(mode, 'Y2FudmFz');
    });
    vi.mocked(executeImageEdit).mockResolvedValueOnce({
      imageBase64: 'Z2VuZXJhdGVk', mimeType: 'image/png', durationMs: 10,
    });
    useConfigStore.setState(({ config }) => ({ config: { ...config, autoCommitOnGenerate: false } }));

    await useWorkbenchStore.getState().applyFromCopilot({
      prompt: '提亮整张画布', recommendedMode: 'full_canvas', autoGenerate: true,
    });

    expect(useWorkbenchStore.getState().captureMode).toBe('full_canvas');
    expect(captureImage).toHaveBeenCalledWith('full_canvas', useConfigStore.getState().config.paddingRatio);
    await vi.waitFor(() => {
      expect(useWorkbenchStore.getState().tasks[0]).toMatchObject({
        status: 'succeeded', capture: { mode: 'full_canvas' },
      });
    });
  });

  it('自动回贴直接保存校色预览，跳过独立预览请求', async () => {
    const capture = makeCapture('selection_padded', 'Y2FudmFz');
    capture.selectionBounds = { left: 10, top: 10, right: 300, bottom: 200 };
    captureImage.mockResolvedValueOnce(capture);
    vi.mocked(executeImageEdit).mockResolvedValueOnce({
      imageBase64: 'Z2VuZXJhdGVk', mimeType: 'image/png', durationMs: 10,
    });
    vi.mocked(hostRpc.commitResultLayer).mockResolvedValueOnce({
      layerId: 55, layerName: 'TuYang', colorFixApplied: true, colorFixReason: '',
      colorFixPreviewBase64: 'Y29ycmVjdGVk', highFreqBlendApplied: false, maskApplied: true, historyName: 'TuYang',
    });
    useConfigStore.setState(({ config }) => ({
      config: { ...config, autoCommitOnGenerate: true, enableColorFix: true, colorFixResolutions: ['2K'] },
    }));
    const workbench = useWorkbenchStore.getState();
    workbench.setPrompt('校正选区色彩');
    await workbench.submitGeneration();

    await vi.waitFor(() => {
      expect(useWorkbenchStore.getState().tasks[0]).toMatchObject({
        committedLayerId: 55, colorFixPreview: { correctedBase64: 'Y29ycmVjdGVk', applied: true },
      });
    });
    expect(hostRpc.commitResultLayer).toHaveBeenCalledWith(expect.objectContaining({
      enableColorFix: true, includeColorFixPreview: true,
    }));
    expect(hostRpc.previewColorFix).not.toHaveBeenCalled();
  });

  it('同批两张候选依次自动回贴到同一组', async () => {
    const commit = vi.mocked(hostRpc.commitResultLayer);
    let finishFirst = () => {};
    const firstCommit = new Promise<void>((resolve) => { finishFirst = resolve; });
    let nextLayerId = 0;
    commit.mockImplementation(async ({ layerName }) => {
      const layerId = ++nextLayerId;
      if (layerId === 1) await firstCommit;
      return {
        layerId, layerName, colorFixApplied: false, colorFixReason: '',
        highFreqBlendApplied: false, maskApplied: false, historyName: 'TuYang',
      };
    });
    captureImage.mockResolvedValueOnce(makeCapture('selection_padded', 'Y2FudmFz'));
    vi.mocked(executeImageEdit)
      .mockResolvedValueOnce({ imageBase64: 'Zmlyc3Q=', mimeType: 'image/png', durationMs: 10 })
      .mockResolvedValueOnce({ imageBase64: 'c2Vjb25k', mimeType: 'image/png', durationMs: 10 });
    useConfigStore.setState(({ config }) => ({
      config: { ...config, autoCommitOnGenerate: true, groupBatchCommits: true },
    }));
    const workbench = useWorkbenchStore.getState();
    workbench.setPrompt('提亮画面');
    workbench.setCandidateCount(2);
    await workbench.submitGeneration();

    try {
      await vi.waitFor(() => {
        expect(useWorkbenchStore.getState().tasks.map(({ status }) => status)).toEqual(['succeeded', 'succeeded']);
        expect(commit).toHaveBeenCalledTimes(1);
      });
    } finally {
      finishFirst();
    }
    await vi.waitFor(() => {
      const layerIds = useWorkbenchStore.getState().tasks.map(({ committedLayerId }) => committedLayerId);
      expect(layerIds).toEqual(expect.arrayContaining([1, 2]));
    });
    expect(commit).toHaveBeenCalledTimes(2);
    const groupNames = commit.mock.calls.map(([options]) => options.groupName);
    expect(groupNames[0]).toBeTruthy();
    expect(groupNames[1]).toBe(groupNames[0]);
  });

  it('无需手动采图；切换范围后再次生成会使用按新范围采到的画布', async () => {
    const selection = makeCapture('selection_padded', 'Zmlyc3Q=');
    const activeLayer = makeCapture('active_layer', 'c2Vjb25k');
    captureImage.mockResolvedValueOnce(selection).mockResolvedValueOnce(activeLayer);
    useWorkbenchStore.setState({ prompt: '让画面更明亮' });

    await useWorkbenchStore.getState().submitGeneration();

    expect(captureImage.mock.calls.map(([mode]) => mode)).toEqual([
      'selection_padded',
    ]);
    const firstTasks = useWorkbenchStore.getState().tasks;
    expect(firstTasks).toHaveLength(1);
    expect(firstTasks[0]).toMatchObject({ capture: selection });

    useWorkbenchStore.getState().setCaptureMode('active_layer');
    await useWorkbenchStore.getState().submitGeneration();

    expect(captureImage.mock.calls.map(([mode]) => mode)).toEqual([
      'selection_padded',
      'active_layer',
    ]);
    const tasks = useWorkbenchStore.getState().tasks;
    expect(tasks).toHaveLength(2);
    expect(tasks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ capture: selection }),
        expect.objectContaining({ capture: activeLayer }),
      ]),
    );
  });

  it('提示词为空或线路无 API Key 时不采图，无 Key 时打开设置', async () => {
    useWorkbenchStore.setState({ prompt: '   ' });

    await useWorkbenchStore.getState().submitGeneration();

    expect(captureImage).not.toHaveBeenCalled();
    expect(useWorkbenchStore.getState().tasks).toHaveLength(0);
    expect(JSON.stringify(useWorkbenchStore.getState().logs)).toContain(
      '请输入修改提示词或选择预设。',
    );

    useWorkbenchStore.setState({ prompt: '让画面更明亮' });
    useConfigStore.setState(({ config }) => ({
      config: {
        ...config,
        endpoints: [{ ...configuredEndpoint, apiKey: '' }],
      },
    }));

    await useWorkbenchStore.getState().submitGeneration();

    expect(captureImage).not.toHaveBeenCalled();
    expect(useWorkbenchStore.getState().tasks).toHaveLength(0);
    expect(useWorkbenchStore.getState().settingsOpen).toBe(true);
  });

  it('自动采图失败时记录中文错误，不使用上次的采图创建任务', async () => {
    useWorkbenchStore.setState({
      prompt: '让画面更明亮',
      capture: makeCapture('selection_padded', 'b2xk'),
    });
    captureImage.mockRejectedValueOnce(new Error('当前没有有效选区'));

    await useWorkbenchStore.getState().submitGeneration();

    expect(captureImage).toHaveBeenCalledTimes(1);
    expect(useWorkbenchStore.getState().tasks).toHaveLength(0);
    expect(JSON.stringify(useWorkbenchStore.getState().logs)).toContain(
      '当前没有有效选区',
    );
  });

  it('参考图重排后按新顺序发给生图服务', async () => {
    const first = { layerName: '服装', imageBase64: 'Zmlyc3Q=', previewBase64: 'cHJldmlldzE=', width: 64, height: 64 };
    const second = { layerName: '灯光', imageBase64: 'c2Vjb25k', previewBase64: 'cHJldmlldzI=', width: 64, height: 64 };
    vi.mocked(hostRpc.captureActiveLayerAsReference).mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    captureImage.mockResolvedValueOnce(makeCapture('selection_padded', 'Y2FudmFz'));
    const workbench = useWorkbenchStore.getState();
    await workbench.addReferenceFromLayer();
    await workbench.addReferenceFromLayer();
    workbench.setPrompt('采用图2的灯光和图3的服装');
    workbench.reorderReferences(0, 1);

    await workbench.submitGeneration();

    await vi.waitFor(() => expect(executeImageEdit).toHaveBeenCalledTimes(1));
    expect(vi.mocked(executeImageEdit).mock.calls[0]?.[0].referenceImages).toEqual([
      { base64: second.imageBase64, mimeType: 'image/png' },
      { base64: first.imageBase64, mimeType: 'image/png' },
    ]);
  });

  it('空提示词可拆层，支持全层回贴与仅贴单层', async () => {
    const capture = { ...makeCapture('selection_padded', 'YmFzZQ=='), maskBase64: 'bWFzaw==' };
    captureImage.mockResolvedValueOnce(capture);
    const commit = vi.mocked(hostRpc.commitResultLayer).mockImplementation(async ({ layerName }) => ({
      layerId: 1, layerName, colorFixApplied: false, colorFixReason: '',
      highFreqBlendApplied: false, maskApplied: false, historyName: '拆层',
    }));
    vi.mocked(executeImageEdit).mockResolvedValueOnce({
      imageBase64: 'YmFja2dyb3VuZA==', mimeType: 'image/png', durationMs: 1,
      extraImages: [
        { imageBase64: 'Zm9yZWdyb3VuZA==', mimeType: 'image/png' },
        { imageBase64: 'b3ZlcmxheQ==', mimeType: 'image/png' },
      ],
    });
    useConfigStore.setState(({ config }) => ({ config: {
      ...config, autoCommitOnGenerate: false, groupBatchCommits: false,
      enableColorFix: true, preserveHighFreqTexture: true,
      endpoints: [{ ...configuredEndpoint, protocol: 'gemini-image', modelId: 'gemini-nano-banana-3' }],
    } }));
    useWorkbenchStore.setState({ prompt: '提取透明背景多图', transparentBackground: true, useNativeMask: true, resolutionTier: '8K' });
    await useWorkbenchStore.getState().submitGeneration();
    await vi.waitFor(() => expect(useWorkbenchStore.getState().tasks[0]?.status).toBe('succeeded'));
    const taskId = useWorkbenchStore.getState().tasks[0]!.id;
    expect(vi.mocked(executeImageEdit).mock.calls[0]?.[0]).toMatchObject({
      prompt: '提取透明背景多图', transparentBackground: true, useNativeMask: true, resolutionTier: '8K',
    });
    await useWorkbenchStore.getState().commitTask(taskId);
    expect(commit.mock.calls[0]?.[0]).toMatchObject({
      groupName: expect.stringContaining('拆层'), preserveAlpha: true,
      enableColorFix: false, preserveHighFreqTexture: false, resultBase64: 'YmFja2dyb3VuZA==',
      extraLayers: [
        { layerName: '层2', resultBase64: 'Zm9yZWdyb3VuZA==' },
        { layerName: '层3', resultBase64: 'b3ZlcmxheQ==' },
      ],
    });
    await useWorkbenchStore.getState().commitTask(taskId, 1);
    expect(commit.mock.calls[1]?.[0]).toMatchObject({
      resultBase64: 'Zm9yZWdyb3VuZA==', layerName: expect.stringContaining('层2'),
      preserveAlpha: true, enableColorFix: false, preserveHighFreqTexture: false,
    });
    expect(commit.mock.calls[1]?.[0].extraLayers).toBeUndefined();
    expect(useWorkbenchStore.getState().logs.at(-1)?.message).toContain('已回贴第 2 层');
  });

  it('从 @ 浮层选择图2后保留提示词其余部分，光标落在图号之后', () => {
    const text = '参考@ 的光线';
    const range = findActiveMention(text, '参考@'.length);
    expect(range).toMatchObject({ query: '' });
    if (!range) throw new Error('Missing active mention');
    expect(applyMentionSelection(text, range, '图2')).toEqual({
      nextText: '参考图2 的光线',
      nextCaret: '参考图2'.length,
    });
  });
});
