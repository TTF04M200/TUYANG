import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { createDefaultConfig } from '../src/core/defaults';
import type { CapturePayload, EndpointProfile } from '../src/core/types';
import { parseAndMigrateConfig } from '../src/webview/core/config-migration';
import { downloadImageAsBase64, type HttpTransport } from '../src/webview/core/providers/base';
import { createGeminiBananaProvider } from '../src/webview/core/providers/gemini-banana';
import { hostRpc } from '../src/webview/core/rpc-client';
import { useConfigStore } from '../src/webview/store/useConfigStore';
import { useCopilotStore } from '../src/webview/store/useCopilotStore';
import { ImageCompareDialog } from '../src/webview/ui/components/CompareModal';

const endpoint: EndpointProfile = {
  id: 'image-endpoint', name: 'Image endpoint', protocol: 'gemini-image',
  baseUrl: 'https://images.example', modelId: 'gemini-2.5-flash-image', apiKey: 'fixture-image-key',
};
const capture: CapturePayload = {
  documentId: 1, documentName: 'Canvas', documentWidth: 900, documentHeight: 600,
  bitsPerChannel: 8, colorProfileName: 'sRGB', mode: 'full_canvas', paddingRatio: 0,
  paddedBounds: { left: 0, top: 0, right: 900, bottom: 600 },
  capturedWidth: 900, capturedHeight: 600, capturedAt: 100,
  imageBase64: `${'A'.repeat(32)}YWJj${'A'.repeat(32)}`, mimeType: 'image/png',
};
const webp = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';

afterEach(() => {
  vi.restoreAllMocks();
  useConfigStore.setState(useConfigStore.getInitialState());
  useCopilotStore.setState(useCopilotStore.getInitialState());
});

it('renders both sides of a wide comparison before the matching thumbnail is available', () => {
  const markup = renderToStaticMarkup(createElement(ImageCompareDialog, {
    label: 'ColorFix', capture, after: { imageBase64: 'iVBORw0KGgo=', mimeType: 'image/png' },
    matchColorFixPreview: true, onClose() {},
  }));
  expect(markup).toContain('aspect-ratio:1.5');
  expect(markup).toContain(`src="data:image/png;base64,${capture.imageBase64}"`);
  expect(markup).toContain('src="data:image/png;base64,iVBORw0KGgo="');
});

it('shows the edited canvas when consecutive captures share a timestamp and dimensions', async () => {
  const edited = { ...capture, imageBase64: capture.imageBase64.replace('YWJj', 'ZGVm') };
  const chat: EndpointProfile = { ...endpoint, protocol: 'openai-chat', modelId: 'chat-model' };
  useConfigStore.setState({ config: { ...createDefaultConfig(), endpoints: [chat] } });
  vi.spyOn(hostRpc, 'getDocumentSummary').mockResolvedValue(null);
  vi.spyOn(hostRpc, 'captureImage').mockResolvedValueOnce(capture).mockResolvedValueOnce(edited);
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
    '{"choices":[{"message":{"content":"Try softer lighting."}}]}',
    { headers: { 'Content-Type': 'application/json' } },
  ));
  await useCopilotStore.getState().captureCanvasToCopilot();
  await useCopilotStore.getState().sendMessage();
  const firstTurnImage = useCopilotStore.getState().messages[0]?.attachments?.[0];
  expect(firstTurnImage?.imageBase64).toBe(capture.imageBase64);
  if (!firstTurnImage) throw new Error('Expected the sent canvas attachment');
  useCopilotStore.getState().removeAttachment(firstTurnImage.id);
  await useCopilotStore.getState().captureCanvasToCopilot();
  expect(useCopilotStore.getState().draftAttachments[0]).toMatchObject({
    imageBase64: edited.imageBase64,
    previewBase64: edited.imageBase64,
    capture: { imageBase64: edited.imageBase64 },
  });
});

it('persists a theme changed during startup together with the saved endpoint and key', async () => {
  let finishLoad!: (json: string) => void;
  vi.spyOn(hostRpc, 'loadConfig').mockReturnValue(new Promise((resolve) => { finishLoad = resolve; }));
  const save = vi.spyOn(hostRpc, 'saveConfig').mockResolvedValue(undefined);
  const hydration = useConfigStore.getState().hydrate();
  const update = useConfigStore.getState().setTheme('pure-dark');
  expect(useConfigStore.getState().config.theme).toBe('pure-dark');
  await Promise.resolve();
  expect(save).not.toHaveBeenCalled();
  finishLoad(JSON.stringify({ ...createDefaultConfig(), endpoints: [endpoint] }));
  await Promise.all([hydration, update]);
  const expected = { theme: 'pure-dark', endpoints: [endpoint] };
  expect(useConfigStore.getState()).toMatchObject({ loaded: true, config: expected });
  expect(save.mock.calls.map(([json]) => JSON.parse(json))).toEqual([expect.objectContaining(expected)]);
});

it('keeps an explicit import and later edits when an older startup load finishes', async () => {
  let finishLoad!: (json: string) => void;
  vi.spyOn(hostRpc, 'loadConfig').mockReturnValue(new Promise((resolve) => { finishLoad = resolve; }));
  const imported = { ...endpoint, id: 'imported' };
  vi.spyOn(hostRpc, 'importConfigFile').mockResolvedValue(JSON.stringify({ endpoints: [imported] }));
  const save = vi.spyOn(hostRpc, 'saveConfig').mockResolvedValue(undefined);
  const hydration = useConfigStore.getState().hydrate();
  const earlierEdit = useConfigStore.getState().setFontScale(1.2);
  await expect(useConfigStore.getState().importConfig()).resolves.toMatchObject({ ok: true });
  const laterEdit = useConfigStore.getState().setTheme('pure-dark');
  finishLoad(JSON.stringify({ endpoints: [endpoint] }));
  await Promise.all([hydration, earlierEdit, laterEdit]);
  const expected = { endpoints: [imported], theme: 'pure-dark', fontScale: 1 };
  expect(useConfigStore.getState().config).toMatchObject(expected);
  expect(JSON.parse(save.mock.lastCall?.[0] ?? '{}')).toMatchObject(expected);
});

it('keeps saved endpoints and keys when optional settings are invalid', () => {
  const defaults = createDefaultConfig();
  const { activeChatEndpointId: _c, activeRunningHubEndpointId: _r, ...expectedDefaults } = defaults;
  const parsed = parseAndMigrateConfig(JSON.stringify({
    ...defaults, endpoints: [endpoint], theme: 'future-theme', enableColorFix: 'on',
    preserveHighFreqTexture: 1, paddingRatio: false, maskFeatherPx: {}, maxConcurrency: 'many',
    activeEndpointId: [], activeChatEndpointId: 1, activeRunningHubEndpointId: {},
  }));
  expect(parsed).toMatchObject({
    ok: true, config: { ...expectedDefaults, endpoints: [endpoint], activeEndpointId: endpoint.id },
  });
  expect(parsed.ok && parsed.config.activeChatEndpointId).toBeUndefined();
  expect(parsed.ok && parsed.config.activeRunningHubEndpointId).toBeUndefined();
});

it('identifies mislabeled WebP images returned inline by Gemini', async () => {
  const provider = createGeminiBananaProvider({
    async request() {
      return {
        ok: true, status: 200, contentType: 'application/json',
        bodyText: JSON.stringify({
          candidates: [{ content: { parts: [{ inlineData: {
            mimeType: 'image/png', data: `data:image/png;base64,${webp}`,
          } }] } }],
        }),
      };
    },
  });
  await expect(provider.editImage({ endpoint, baseImage: capture, prompt: 'Adjust the lighting' }))
    .resolves.toMatchObject({ mimeType: 'image/webp', imageBase64: webp });
});

it('identifies downloaded WebP images even when the response header says PNG', async () => {
  const transport: HttpTransport = {
    async request() {
      return { ok: true, status: 200, contentType: 'image/png', bodyBase64: webp };
    },
  };
  await expect(downloadImageAsBase64('https://images.example/result', transport))
    .resolves.toEqual({ mimeType: 'image/webp', imageBase64: webp });
});

it('hides query tokens in provider errors while preserving diagnostic context', async () => {
  const transport: HttpTransport = {
    async request() {
      return {
        ok: false, status: 403, contentType: 'text/plain',
        bodyText: 'Denied https://images.example/result?token=fixture-private-token&size=1',
      };
    },
  };
  await expect(downloadImageAsBase64('https://images.example/result', transport))
    .rejects.toThrow(/token=\[已隐藏\]&size=1/);
});
