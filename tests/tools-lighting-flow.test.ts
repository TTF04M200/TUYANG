import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APP_CONFIG } from '../src/core/defaults';
import { LIGHTING_PRESETS } from '../src/core/lighting/presets';
import type { CapturePayload, EndpointProfile, GenerationTask, ReferenceImageSlot } from '../src/core/types';
import { useCloudFlowStore } from '../src/webview/store/useCloudFlowStore';
import { useConfigStore } from '../src/webview/store/useConfigStore';
import { useLightingStore } from '../src/webview/store/useLightingStore';
import { useWorkbenchStore } from '../src/webview/store/useWorkbenchStore';

const endpoint: EndpointProfile = {
  id: 'image', name: 'Image', protocol: 'openai-image', modelId: 'gpt-image-1',
  baseUrl: 'https://relay.example/v1', apiKey: 'test-key',
};
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const capture: CapturePayload = {
  documentId: 3, documentName: 'portrait.psd', documentWidth: 400, documentHeight: 300,
  bitsPerChannel: 8, colorProfileName: 'sRGB', mode: 'active_layer', paddingRatio: 0.2,
  paddedBounds: { left: 0, top: 0, right: 400, bottom: 300 },
  capturedWidth: 400, capturedHeight: 300, imageBase64: 'b3JpZ2luYWw=', mimeType: 'image/png', capturedAt: 1,
};
const result = { imageBase64: 'cmVsaWdodA==', mimeType: 'image/png', durationMs: 100 } as const;
const slot = (id: string): ReferenceImageSlot => ({
  id, label: id, width: 130, height: 130,
  mimeType: 'image/png', imageBase64: 'cmVm', previewBase64: 'cmVm',
});

describe('工具入口与光球带入工作台', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useLightingStore.setState(useLightingStore.getInitialState(), true);
    useCloudFlowStore.setState({ templatesLoaded: true, templates: [] });
    useWorkbenchStore.setState({
      activeTab: 'cloudflows', settingsOpen: false, prompt: '保留衣服上的花纹',
      referenceSlots: [], captureMode: 'active_layer', statusMessage: '',
    });
    useConfigStore.setState({
      config: { ...DEFAULT_APP_CONFIG, endpoints: [endpoint], activeEndpointId: endpoint.id },
    });
    vi.stubGlobal('document', {
      createElement: () => ({
        toDataURL: () => `data:image/png;base64,${png}`,
        getContext: () => ({
          createImageData: (width: number, height: number) => ({
            width, height, data: new Uint8ClampedArray(width * height * 4),
          }),
          putImageData: () => undefined,
        }),
      }),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('候选图从修图台送入云工作流后可作为输入图', () => {
    const task: GenerationTask = {
      id: 'candidate', createdAt: 1, status: 'succeeded', endpointId: endpoint.id,
      endpointName: endpoint.name, modelTag: endpoint.modelId, protocol: 'openai-image',
      prompt: '调整画面', capture, result, enableColorFix: false, preserveHighFreqTexture: true,
    };
    useCloudFlowStore.getState().relayFromWorkbenchCandidate(task, '2');
    expect(useWorkbenchStore.getState().activeTab).toBe('cloudflows');
    expect(useLightingStore.getState().activeTool).toBe('cloud-flows');
    expect(useCloudFlowStore.getState().sourceImageBase64).toBe(result.imageBase64);
  });

  it('满额时带入图2并保留用户文案，重复带入会更新原位和同一个光影区块', () => {
    useWorkbenchStore.setState({ referenceSlots: ['A', 'B', 'C', 'D'].map(slot) });
    useLightingStore.getState().sendToWorkbench();
    const first = useWorkbenchStore.getState();
    expect(first.activeTab).toBe('workbench');
    expect(first.referenceSlots.map(({ id }) => id)).toEqual(['lighting-sphere', 'A', 'B', 'C']);
    expect(first.referenceSlots[0]).toMatchObject({ label: '重打光参考', mimeType: 'image/png', width: 512, height: 512 });
    expect(first.referenceSlots[0]?.imageBase64).toMatch(/^iVBORw0KGgo[A-Za-z0-9+/=]+$/);
    expect(first.statusMessage).toContain('参考图已满');
    expect(first.prompt).toContain('仅复刻图2灰球');
    first.reorderReferences(0, 1);

    useLightingStore.getState().setRig({ mode: 'add' });
    useLightingStore.getState().sendToWorkbench();
    const next = useWorkbenchStore.getState();
    expect(next.referenceSlots.map(({ id }) => id)).toEqual(['A', 'lighting-sphere', 'B', 'C']);
    expect(next.prompt).toContain('保留衣服上的花纹');
    expect(next.prompt).toContain('保留原有布光');
    expect(next.prompt).toContain('仅复刻图3灰球');
    expect(next.prompt.match(/\[光影设定\]/g)).toHaveLength(1);
  });

  it('内置仅保留电影冷暖与低调轮廓预设，支持用户新增、应用与删除自定义灯光预设', () => {
    expect(LIGHTING_PRESETS.map(({ label }) => label)).toEqual(['电影冷暖', '低调轮廓']);
    const store = useLightingStore.getState();
    store.setLight('key', { azimuthDeg: 55, kelvin: 2900, intensity: 1.5 });
    store.setRig({ mode: 'add', ambientTintHex: '#33aaff', strength: 'dramatic', customNote: '保留高光质感' });
    store.saveCustomPreset('夕阳侧逆光');

    const saved = useLightingStore.getState().customPresets;
    expect(saved).toHaveLength(1);
    const savedId = saved[0]?.id ?? '';
    expect(saved[0]?.label).toBe('夕阳侧逆光');

    useLightingStore.getState().applyPreset('low_key_rim');
    expect(useLightingStore.getState().rig.lights.key.azimuthDeg).not.toBe(55);
    expect(useLightingStore.getState().rig.ambientTintHex).toBeUndefined();
    expect(useLightingStore.getState().rig.strength).toBeUndefined();

    useLightingStore.getState().applyCustomPreset(savedId);
    const restored = useLightingStore.getState().rig;
    expect(restored.lights.key).toMatchObject({ azimuthDeg: 55, kelvin: 2900, intensity: 1.5 });
    expect(restored.mode).toBe('add');
    expect(restored.ambientTintHex).toBe('#33aaff');
    expect(restored.strength).toBe('dramatic');
    expect(restored.customNote).toBe('保留高光质感');

    useLightingStore.getState().deleteCustomPreset(savedId);
    expect(useLightingStore.getState().customPresets).toHaveLength(0);
  });

  it('当前生图模型为 Banana 3 时，带入工作台自动切至编辑模式并开启深度思考', () => {
    const banana3: EndpointProfile = {
      id: 'banana3', name: 'Banana 3', protocol: 'gemini-image', modelId: 'nano-banana-3',
      baseUrl: 'https://relay.example/v1', apiKey: 'test-key',
    };
    useConfigStore.setState({
      config: { ...DEFAULT_APP_CONFIG, endpoints: [banana3], activeEndpointId: banana3.id },
    });
    useWorkbenchStore.setState({ bananaTaskMode: 'upscale', thinkingLevel: '', logs: [] });

    useLightingStore.getState().sendToWorkbench();
    const afterAuto = useWorkbenchStore.getState();
    expect(afterAuto.bananaTaskMode).toBe('edit');
    expect(afterAuto.thinkingLevel).toBe('high');
    expect(afterAuto.logs.some((log) => log.message.includes('已自动开启 Banana 3 深度思考'))).toBe(true);

    // 若用户已手动指定思考等级，不覆盖原值
    useWorkbenchStore.setState({ thinkingLevel: 'minimal', logs: [] });
    useLightingStore.getState().sendToWorkbench();
    const afterManual = useWorkbenchStore.getState();
    expect(afterManual.thinkingLevel).toBe('minimal');
    expect(afterManual.logs.some((log) => log.message.includes('已自动开启 Banana 3 深度思考'))).toBe(false);
  });
});
