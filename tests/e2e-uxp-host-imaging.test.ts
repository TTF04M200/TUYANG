import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { expect, it, vi } from 'vitest';
import type { BatchPlayDescriptor, ExecutionContext } from 'photoshop';
import type { CapturePayload, CommitOptions, CommitResult, RpcResponseEnvelope } from '../src/core/types';
import { executeHttpProxy } from '../src/host/http-proxy';
import { decodeImageBytesToRgb, encodePngFromRgb } from '../src/host/ps/pixels';

it('decodes streamed UTF-8 without a host decoder and enforces the byte limit', async () => {
  const ascii = 'a'.repeat(70_000);
  const bytes = Buffer.concat([Buffer.from('\uFEFF中文😀' + ascii), Buffer.from([0xe2, 0x82, 0x21, 0xff])]);
  const streamResponse = () => new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of [bytes.subarray(0, 4), bytes.subarray(4, 11), bytes.subarray(11)]) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  }));
  const fetch = vi.fn().mockResolvedValueOnce(streamResponse()).mockResolvedValueOnce(streamResponse());
  const request = {
    requestId: 'streamed-utf8', url: 'https://example.test/', method: 'GET', headers: {}, responseType: 'text',
  } as const;

  vi.stubGlobal('TextDecoder', undefined);
  vi.stubGlobal('fetch', fetch);
  try {
    await expect(executeHttpProxy({ ...request, maxResponseBytes: bytes.length }))
      .resolves.toMatchObject({ ok: true, bodyText: `中文😀${ascii}\uFFFD!\uFFFD` });
    const limit = bytes.length - 1;
    await expect(executeHttpProxy({ ...request, maxResponseBytes: limit }))
      .rejects.toThrow(`${limit} 字节上限`);
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([
  ['single JSON chunk', ['{"reply":"中文😀"}']],
  ['multiple chunks splitting UTF-8', ['{"reply":"', '中文😀', '"}']],
] as const)('preserves text and binary data from UXP ArrayBuffer streams (%s)', async (_label, parts) => {
  const expected = parts.join('');
  const bytes = Buffer.from(expected, 'utf8');
  // Split inside the first Chinese character to exercise decoding after reassembly.
  const split = Buffer.byteLength(parts[0]) + 1;
  const chunks = parts.length === 1 ? [bytes] : [bytes.subarray(0, split), bytes.subarray(split)];
  const fetch = vi.fn(async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    body: new ReadableStream<ArrayBuffer>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(Uint8Array.from(chunk).buffer);
        controller.close();
      },
    }),
  }));
  const request = { requestId: 'uxp-array-buffer', url: 'https://example.test/', method: 'GET', headers: {} } as const;

  vi.stubGlobal('fetch', fetch);
  try {
    await expect(executeHttpProxy({ ...request, responseType: 'text' }))
      .resolves.toMatchObject({ ok: true, bodyText: expected });
    await expect(executeHttpProxy({ ...request, responseType: 'base64' }))
      .resolves.toMatchObject({ ok: true, bodyBase64: bytes.toString('base64') });
  } finally {
    vi.unstubAllGlobals();
  }
});

const width = 672;
const height = 64;
const bounds = { left: 0, top: 0, right: width, bottom: height };

function fixturePng(warm: boolean): string {
  const data = new Uint8Array(width * height * 3);
  for (let i = 0; i < data.length; i += 3) {
    const shade = 86 + (i % 57);
    data[i] = shade + (warm ? 28 : 0);
    data[i + 1] = shade + (warm ? 8 : 0);
    data[i + 2] = shade - (warm ? 24 : 0);
  }
  return Buffer.from(encodePngFromRgb(width, height, data, 3, false)).toString('base64');
}

function options(): CommitOptions {
  const capture: CapturePayload = {
    documentId: 42, documentWidth: width, documentHeight: height, documentName: 'Portrait.psd',
    bitsPerChannel: 16, colorProfileName: 'Adobe RGB (1998)', mode: 'selection_padded',
    selectionBounds: { left: 16, top: 16, right: width - 16, bottom: height - 16 },
    paddedBounds: bounds, paddingRatio: 0.2, capturedWidth: width, capturedHeight: height,
    imageBase64: fixturePng(false), mimeType: 'image/png', capturedAt: Date.now(),
  };
  return {
    capture, resultBase64: fixturePng(true), enableColorFix: true, includeColorFixPreview: true,
    preserveHighFreqTexture: false, layerName: 'Retouch', maskFeatherPx: 2,
  };
}

function boot(change?: 'close' | 'resize' | 'zeroBounds') {
  const doc = { id: 42, width, height, layers: [{ id: 1 }], activeLayers: [{ id: 1 }] };
  let open = true;
  let inModal = false;
  let inHistory = false;
  let historyDepth = 0;
  let placeAttempts = 0;
  let invalidTransform = false;
  let written: Uint8Array | undefined;
  let listen: (event: unknown) => void;
  let sequence = 0;
  const pending = new Map<string, (reply: RpcResponseEnvelope) => void>();
  const fetch = vi.fn(async () => { throw new Error('Unexpected network call'); });
  const webview = {
    addEventListener() {},
    postMessage(reply: RpcResponseEnvelope) { pending.get(reply.id)?.(reply); },
  };
  const ps = {
    app: {
      get documents() { return open ? [doc] : []; },
      get activeDocument() { return open ? doc : null; },
    },
    core: {
      async executeAsModal<T>(task: (ctx: ExecutionContext) => Promise<T>): Promise<T> {
        if (change === 'close') open = false;
        if (change === 'resize') doc.width += 1;
        inModal = true;
        const priorLayers = doc.layers.slice();
        try {
          return await task({
            hostControl: {
              async suspendHistory({ documentID }) {
                if (!open || doc.id !== documentID) throw new Error('原始文档已关闭');
                inHistory = true;
                return 1;
              },
              async resumeHistory(_id, commit) {
                if (commit) historyDepth += 1;
                else doc.layers = priorLayers;
                inHistory = false;
              },
            },
          });
        } finally {
          inModal = false;
        }
      },
    },
    action: {
      async batchPlay(commands: BatchPlayDescriptor[], batchOptions: unknown) {
        if (!inModal || !inHistory || !batchOptions || typeof batchOptions !== 'object') {
          throw new Error('Photoshop command outside the history transaction');
        }
        return commands.map((command) => {
          if (command._obj === 'placeEvent') {
            placeAttempts += 1;
            doc.layers.push({ id: 2 });
          }
          if (command._obj === 'transform') {
            const width = command.width as { _value?: number };
            const height = command.height as { _value?: number };
            invalidTransform ||= !Number.isFinite(width._value) || !Number.isFinite(height._value);
            if (invalidTransform) throw new Error('Non-finite Photoshop transform');
          }
          if (command._obj !== 'get') return {};
          const target = command._target as BatchPlayDescriptor[];
          const key = String(target[0]?._property);
          if (key === 'layerID') return { layerID: 2 };
          if (key === 'bounds' || key === 'boundsNoEffects') {
            return { [key]: change === 'zeroBounds' ? { ...bounds, right: 0 } : bounds };
          }
          throw new Error('Unexpected Photoshop property ' + key);
        });
      },
    },
  };
  const uxp = {
    storage: {
      formats: { binary: 'binary' },
      localFileSystem: {
        async getTemporaryFolder() {
          return {
            async createFile() {
              return {
                async write(data: ArrayBuffer, options: { format: string }) {
                  if (!(data instanceof ArrayBuffer) || options.format !== 'binary') {
                    throw new TypeError('UXP expected a binary ArrayBuffer');
                  }
                  written = new Uint8Array(data).slice();
                },
                async delete() {},
              };
            },
          };
        },
        async createSessionToken() { return 'fixture-token'; },
      },
    },
  };
  const context = vm.createContext({
    console, ArrayBuffer, Uint8Array, Error, AbortController, fetch, setTimeout, clearTimeout,
    require(id: string) {
      if (id === 'photoshop') return Object.create(ps);
      if (id === 'uxp') return Object.create(uxp);
      throw new Error('Unexpected host module ' + id);
    },
    document: {
      readyState: 'complete',
      getElementById: (id: string) => id === 'tuyang-webview' ? webview : null,
    },
    window: {
      addEventListener(event: string, handler: (message: unknown) => void) {
        if (event === 'message') listen = handler;
      },
    },
    TextDecoder: class extends TextDecoder {
      constructor(label?: string) {
        if (label !== undefined && label.toLowerCase() !== 'utf-8') throw new RangeError('UXP supports UTF-8 only');
        super(label);
      }
    },
  });
  const bundle = readFileSync('dist/host.js', 'utf8');
  vm.runInContext(bundle, context, { filename: 'dist/host.js', timeout: 1_000 });

  async function rpc<T>(method: string, params: unknown[]): Promise<T> {
    const id = String(++sequence);
    try {
      const reply = await new Promise<RpcResponseEnvelope>((resolve) => {
        pending.set(id, resolve);
        listen({ data: { channel: 'tuyang-rpc-v1', kind: 'request', id, method, params } });
      });
      if (!reply.ok) throw new Error(reply.error.message);
      return reply.data as T;
    } finally {
      pending.delete(id);
    }
  }

  return {
    rpc, fetch,
    get written() { return written; },
    get layers() { return doc.layers.map(({ id }) => id); },
    get historyDepth() { return historyDepth; },
    get placeAttempts() { return placeAttempts; },
    get invalidTransform() { return invalidTransform; },
  };
}

it('returns a decodable ColorFix PNG preview while placing the full-resolution image', async () => {
  const host = boot();
  const result = await host.rpc<CommitResult>('commitResultLayer', [options()]);
  expect(result.colorFixApplied).toBe(true);
  expect(result.colorFixDeltaAfter).toBeLessThan(result.colorFixDeltaBefore ?? 0);
  const preview = Buffer.from(result.colorFixPreviewBase64 ?? '', 'base64');
  expect(preview.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(decodeImageBytesToRgb(preview).width).toBe(640);
  expect(decodeImageBytesToRgb(host.written ?? new Uint8Array()).width).toBe(width);
  expect(host.layers).toEqual([1, 2]);
  expect(host.historyDepth).toBe(1);
});

it.each([
  ['close', /文档.*关闭/],
  ['resize', /文档尺寸/],
] as const)('rejects a document change at modal entry (%s) without placing pixels', async (change, error) => {
  const host = boot(change);
  await expect(host.rpc('commitResultLayer', [options()])).rejects.toThrow(error);
  expect(host.placeAttempts).toBe(0);
  expect(host.historyDepth).toBe(0);
});

it('rolls back an empty placement without sending a non-finite transform', async () => {
  const host = boot('zeroBounds');
  await expect(host.rpc('commitResultLayer', [options()])).rejects.toThrow(/边界|宽高/);
  expect(host.invalidTransform).toBe(false);
  expect(host.layers).toEqual([1]);
  expect(host.historyDepth).toBe(0);
});

it('cancels an HTTP request before fetch when its abort RPC arrives first', async () => {
  const host = boot();
  const requestId = 'cancel-before-request';
  await host.rpc('httpAbort', [requestId]);
  await expect(host.rpc('httpRequest', [{
    requestId, url: 'https://example.test/image', method: 'GET', headers: {}, maxResponseBytes: 1024,
  }])).rejects.toThrow(/取消/);
  expect(host.fetch).not.toHaveBeenCalled();
});
