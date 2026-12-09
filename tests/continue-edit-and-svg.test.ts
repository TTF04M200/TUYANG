import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APP_CONFIG } from '../src/core/defaults';
import type { CapturePayload, EndpointProfile, GenerationTask } from '../src/core/types';
import { executeImageEdit } from '../src/webview/core/providers';
import { hostRpc } from '../src/webview/core/rpc-client';
import { useConfigStore } from '../src/webview/store/useConfigStore';
import { useWorkbenchStore } from '../src/webview/store/useWorkbenchStore';
import { buildContinuationCapture } from '@webview/store/workbenchHelpers';

vi.mock('../src/webview/core/rpc-client', () => ({
  hostRpc: {
    captureImage: vi.fn(),
    captureActiveLayerAsReference: vi.fn(),
    previewColorFix: vi.fn(),
    commitResultLayer: vi.fn(),
    saveHistory: vi.fn().mockResolvedValue(undefined),
    saveConfig: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../src/webview/core/providers', () => ({
  executeImageEdit: vi.fn(),
}));

const captureImage = vi.mocked(hostRpc.captureImage);
const endpoint: EndpointProfile = {
  id: 'ep-cont',
  name: 'Continuation Endpoint',
  protocol: 'openai-image',
  baseUrl: 'https://relay.example/v1',
  apiKey: 'sk-test',
  modelId: 'gpt-image-1',
};

function makeCapture(imageBase64 = 'b3JpZ2luYWw='): CapturePayload {
  return {
    documentId: 42,
    documentName: 'portrait.psd',
    documentWidth: 2048,
    documentHeight: 1536,
    bitsPerChannel: 16,
    colorProfileName: 'Display P3',
    mode: 'selection_padded',
    selectionBounds: { left: 100, top: 80, right: 900, bottom: 720 },
    paddedBounds: { left: 20, top: 10, right: 980, bottom: 790 },
    paddingRatio: 0.2,
    capturedWidth: 960,
    capturedHeight: 780,
    imageBase64,
    previewBase64: 'cHJldmlldy1vbGQ=',
    mimeType: 'image/png',
    capturedAt: 1000,
  };
}

function makeTask(): GenerationTask {
  return {
    id: 'task-1',
    endpointId: endpoint.id,
    endpointName: endpoint.name,
    protocol: 'openai-image',
    modelTag: 'GPT-Img',
    prompt: '柔和日光',
    capture: makeCapture(),
    status: 'succeeded',
    createdAt: 2000,
    finishedAt: 2500,
    enableColorFix: true,
    preserveHighFreqTexture: false,
    result: {
      imageBase64: 'cmVzdWx0LW1haW4=',
      mimeType: 'image/jpeg',
      durationMs: 500,
      extraImages: [{ imageBase64: 'cmVzdWx0LWxheWVyMg==', mimeType: 'image/png' }],
    },
  };
}

describe('多轮续修', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    for (const task of useWorkbenchStore.getState().tasks) {
      useWorkbenchStore.getState().removeTask(task.id);
    }
    useWorkbenchStore.setState({
      captureMode: 'selection_padded',
      capture: null,
      continuationSource: null,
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
        autoCommitOnGenerate: false,
        enableColorFix: false,
        endpoints: [endpoint],
        activeEndpointId: endpoint.id,
      },
    });
  });

  it('buildContinuationCapture 保留原画布与选区坐标、替换底图并支持拆层', () => {
    const task = makeTask();
    const mainNext = buildContinuationCapture(task);
    expect(mainNext).toMatchObject({
      documentId: 42,
      documentName: 'portrait.psd',
      documentWidth: 2048,
      documentHeight: 1536,
      bitsPerChannel: 16,
      colorProfileName: 'Display P3',
      mode: 'selection_padded',
      selectionBounds: { left: 100, top: 80, right: 900, bottom: 720 },
      paddedBounds: { left: 20, top: 10, right: 980, bottom: 790 },
      paddingRatio: 0.2,
      capturedWidth: 960,
      capturedHeight: 780,
      imageBase64: 'cmVzdWx0LW1haW4=',
      mimeType: 'image/jpeg',
    });
    expect(mainNext?.previewBase64).toBeUndefined();

    const layerNext = buildContinuationCapture(task, 1);
    expect(layerNext?.imageBase64).toBe('cmVzdWx0LWxheWVyMg==');
    expect(layerNext?.mimeType).toBe('image/png');
  });

  it('startContinuationFromTask + submitGeneration 跳过重新采图并直接以候选图续修', async () => {
    captureImage.mockResolvedValueOnce(makeCapture('Zmlyc3QtY2FwdHVyZQ=='));
    vi.mocked(executeImageEdit)
      .mockResolvedValueOnce({ imageBase64: 'cm91bmQxLW91dA==', mimeType: 'image/png', durationMs: 30 })
      .mockResolvedValueOnce({ imageBase64: 'cm91bmQyLW91dA==', mimeType: 'image/png', durationMs: 40 });

    const store = useWorkbenchStore.getState();
    store.setPrompt('第一轮修图');
    await store.submitGeneration();
    await vi.waitFor(() => expect(useWorkbenchStore.getState().tasks[0]?.status).toBe('succeeded'));

    const firstTaskId = useWorkbenchStore.getState().tasks[0]!.id;
    useWorkbenchStore.getState().startContinuationFromTask(firstTaskId, '候选 #01');
    expect(useWorkbenchStore.getState().continuationSource?.label).toBe('候选 #01');
    expect(useWorkbenchStore.getState().logs.at(-1)?.message).toContain('已设为续修底图');

    useWorkbenchStore.getState().setPrompt('第二轮微调光影');
    await useWorkbenchStore.getState().submitGeneration();

    expect(captureImage).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(vi.mocked(executeImageEdit)).toHaveBeenCalledTimes(2));
    const secondCall = vi.mocked(executeImageEdit).mock.calls[1]?.[0];
    expect(secondCall?.baseImage.imageBase64).toBe('cm91bmQxLW91dA==');
    expect(secondCall?.baseImage.selectionBounds).toEqual({ left: 100, top: 80, right: 900, bottom: 720 });
  });
});
