import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type {
  CapturePayload,
  ColorFixPreviewResult,
  CommitResult,
  DocumentSummary,
  HostFocusResult,
  HostPingResult,
  ReferenceLayerCapture,
} from '../src/core/types';
import { arrayBufferToBase64, base64ToUint8Array, encodePngFromRgb } from '../src/host/ps/pixels';

interface PostedResponse {
  channel: string;
  kind: string;
  id: string;
  ok: boolean;
  data?: unknown;
  error?: { code: string; message: string };
}

function buildDeflatePng(w: number, h: number, rgb: Uint8Array): Uint8Array {
  const rowBytes = w * 3;
  const filtered = new Uint8Array((rowBytes + 1) * h);
  for (let y = 0; y < h; y++) {
    const outRow = y * (rowBytes + 1);
    filtered[outRow] = y % 2 === 0 ? 1 : 2;
    for (let x = 0; x < rowBytes; x++) {
      const cur = rgb[y * rowBytes + x] ?? 0;
      const ref = y % 2 === 0
        ? (x >= 3 ? (rgb[y * rowBytes + x - 3] ?? 0) : 0)
        : (y > 0 ? (rgb[(y - 1) * rowBytes + x] ?? 0) : 0);
      filtered[outRow + 1 + x] = (cur - ref) & 255;
    }
  }
  const compressed = zlibSync(filtered);
  const basePng = encodePngFromRgb(w, h, rgb, 3, false);
  const ihdr = basePng.subarray(0, 33);
  const iend = basePng.subarray(basePng.length - 12);
  const idat = new Uint8Array(compressed.length + 12);
  const dv = new DataView(idat.buffer);
  dv.setUint32(0, compressed.length, false);
  idat.set([73, 68, 65, 84], 4);
  idat.set(compressed, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < compressed.length + 8; i++) {
    crc ^= idat[i] ?? 0;
    for (let b = 0; b < 8; b++) crc = (crc & 1) !== 0 ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  }
  dv.setUint32(compressed.length + 8, (crc ^ 0xffffffff) >>> 0, false);
  const out = new Uint8Array(ihdr.length + idat.length + iend.length);
  out.set(ihdr, 0);
  out.set(idat, ihdr.length);
  out.set(iend, ihdr.length + idat.length);
  return out;
}

function bootCompiledHostInStrictUxpVm() {
  const code = readFileSync(resolve(process.cwd(), 'dist/host.js'), 'utf8');
  const state = {
    hasDoc: true,
    docWidth: 400,
    docHeight: 300,
    hasSelection: true,
    modalCalls: 0,
    suspendCalls: 0,
    resumeCommitted: [] as boolean[],
    savedConfig: null as string | null,
    bringToFrontCalls: 0,
    webviewFocusCalls: 0,
  };
  const listeners = { win: [] as Array<(e: unknown) => void>, wv: [] as Array<(e: unknown) => void> };
  const pending = new Map<string, (res: PostedResponse) => void>();
  let inModal = false;

  const wvEl = {
    postMessage(msg: PostedResponse) {
      const fn = pending.get(msg.id);
      if (fn) { pending.delete(msg.id); fn(msg); }
    },
    addEventListener(ev: string, fn: (e: unknown) => void) {
      if (ev === 'message') listeners.wv.push(fn);
    },
    focus() {
      state.webviewFocusCalls += 1;
    },
  };
  const statusEl = { classList: { add() {} }, style: {} as Record<string, string>, textContent: '' };

  const makeDoc = () => ({
    id: 42,
    name: 'COS_16bit_RAW.psd',
    width: state.docWidth,
    height: state.docHeight,
    bitsPerChannel: 'sixteenBits',
    mode: 'RGBColor',
    selection: {
      get bounds() {
        return state.hasSelection ? { left: 100, top: 80, right: 220, bottom: 180 } : null;
      },
    },
    activeLayers: [{ id: 7, name: 'Cosplay Subject', visible: true, boundsNoEffects: { left: 40, top: 20, right: 160, bottom: 140 } }],
    layers: [{ id: 7, name: 'Cosplay Subject' }],
  });

  const psProto = {
    app: {
      version: '26.2.0',
      bringToFront() {
        if (!inModal) throw new Error('Event bringToFront may modify the document');
        state.bringToFrontCalls += 1;
      },
      get activeDocument() { return state.hasDoc ? makeDoc() : null; },
      get documents() { return state.hasDoc ? [makeDoc()] : []; },
    },
    action: {
      async batchPlay(commands: Array<Record<string, unknown>>, options?: unknown) {
        if (typeof options !== 'object' || options === null) {
          throw new TypeError(`Argument 2 has an invalid type. Expected type: object actual type: ${typeof options}`);
        }
        return commands.map((cmd) => {
          const op = String(cmd._obj ?? '');
          if (op === 'get') {
            const target = Array.isArray(cmd._target) ? (cmd._target as Array<Record<string, unknown>>) : [];
            const prop = String(target[0]?._property ?? '');
            const ref = String(target[1]?._ref ?? '');
            if (prop === 'colorProfileName') return { colorProfileName: 'Adobe RGB (1998)' };
            if (prop === 'mode') return { mode: { _value: 'RGBColor' } };
            if (prop === 'depth') return { depth: 16 };
            if (prop === 'selection') return {};
            if (prop === 'bounds' && ref === 'channel') return {};
            if (prop === 'boundsNoEffects' || prop === 'bounds') {
              return { [prop]: { left: { _value: 20 }, top: { _value: 20 }, right: { _value: 188 }, bottom: { _value: 160 } } };
            }
            if (prop === 'layerID') return { layerID: 99 };
          }
          return { _obj: op };
        });
      },
    },
    core: {
      async executeAsModal<T>(fn: (ctx: unknown) => Promise<T>) {
        state.modalCalls += 1;
        inModal = true;
        try {
          return await fn({
            hostControl: {
              async suspendHistory() { state.suspendCalls += 1; return 'susp-1'; },
              async resumeHistory(_id: unknown, commit = true) { state.resumeCommitted.push(commit); },
            },
          });
        } finally {
          inModal = false;
        }
      },
    },
    imaging: {
      async getPixels(opts: { sourceBounds: { left: number; top: number; right: number; bottom: number }; targetSize?: { width: number; height: number } }) {
        const w = opts.targetSize?.width ?? (opts.sourceBounds.right - opts.sourceBounds.left);
        const h = opts.targetSize?.height ?? (opts.sourceBounds.bottom - opts.sourceBounds.top);
        const raw16 = new Uint16Array(w * h * 3);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 3;
            raw16[i] = Math.round(((150 + (x % 60)) / 255) * 32768);
            raw16[i + 1] = Math.round(((120 + (y % 50)) / 255) * 32768);
            raw16[i + 2] = Math.round(((105 + ((x + y) % 45)) / 255) * 32768);
          }
        }
        return {
          imageData: {
            width: w, height: h, components: 3, componentSize: 16,
            async getData() { return raw16; },
            dispose() {},
          },
        };
      },
    },
  };

  const uxpProto = {
    versions: { uxp: '8.1.0' },
    host: { version: '26.2.0' },
    storage: {
      formats: { binary: 'binary', utf8: 'utf8' },
      localFileSystem: {
        async getTemporaryFolder() {
          return {
            async createFile(name: string) {
              return {
                name,
                async write(buf: ArrayBuffer) {
                  if (!(buf instanceof ArrayBuffer)) throw new Error('Expected ArrayBuffer');
                },
                async delete() {},
              };
            },
          };
        },
        async getDataFolder() {
          return {
            async getEntry() {
              if (state.savedConfig === null) throw new Error('ENOENT');
              return { async read() { return state.savedConfig; } };
            },
            async createFile() {
              return { async write(text: string) { state.savedConfig = text; } };
            },
          };
        },
        async createSessionToken(file: { name: string }) { return `token://${file.name}`; },
      },
    },
  };

  const ctx: Record<string, unknown> = {
    console, setTimeout, clearTimeout,
    Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array,
    DataView, ArrayBuffer, Map, Set, Promise, Error, TypeError, RangeError, Object, Array, Math, Date, JSON, Number, String, RegExp,
    require(id: string) {
      if (id === 'photoshop') return Object.create(psProto);
      if (id === 'uxp') return Object.create(uxpProto);
      throw new Error(`Unexpected require: ${id}`);
    },
    document: {
      readyState: 'complete',
      getElementById(id: string) { return id === 'tuyang-webview' ? wvEl : id === 'host-status' ? statusEl : null; },
      addEventListener() {},
    },
    window: { addEventListener(ev: string, fn: (e: unknown) => void) { if (ev === 'message') listeners.win.push(fn); } },
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(code, ctx);

  let seq = 0;
  function rpc<T>(method: string, params: unknown[] = []): Promise<T> {
    const id = `req-${++seq}`;
    return new Promise<T>((res, rej) => {
      pending.set(id, (reply) => (reply.ok ? res(reply.data as T) : rej(new Error(`${reply.error?.code}: ${reply.error?.message}`))));
      const event = { data: { channel: 'tuyang-rpc-v1', kind: 'request', id, method, params } };
      listeners.win.forEach((fn) => fn(event));
      listeners.wv.forEach((fn) => fn(event));
    });
  }

  return { rpc, state };
}

describe('Compiled dist/host.js full Phase 1 E2E in strict UXP VM', () => {
  it('completes ping -> config -> 16-bit large capture -> deflate PNG ColorFix -> single-step commit', async () => {
    const { rpc, state } = bootCompiledHostInStrictUxpVm();

    expect(await rpc<HostPingResult>('ping')).toEqual({ ok: true, host: 'photoshop', psVersion: '26.2.0', uxpVersion: '8.1.0' });
    const focusRes = await rpc<HostFocusResult>('focusHostWindow');
    expect(focusRes).toEqual({ focused: true, broughtToFront: true });
    expect(state.bringToFrontCalls).toBe(1);
    expect(state.webviewFocusCalls).toBeGreaterThanOrEqual(1);
    await rpc<void>('saveConfig', ['{"theme":"pure-dark"}']);
    expect(await rpc<string | null>('loadConfig')).toBe('{"theme":"pure-dark"}');

    const summary = await rpc<DocumentSummary | null>('getDocumentSummary');
    expect(summary?.bitsPerChannel).toBe(16);
    expect(summary?.colorProfileName).toBe('Adobe RGB (1998)');

    const capture = await rpc<CapturePayload>('captureImage', ['selection_padded', 0.2, null]);
    expect(capture.capturedWidth).toBe(168);
    expect(capture.capturedHeight).toBe(140);

    const ref = await rpc<ReferenceLayerCapture>('captureActiveLayerAsReference');
    expect(ref.width).toBe(120);
    expect(ref.height).toBe(100);

    const mockRaw = new Uint8Array(168 * 140 * 3);
    for (let y = 0; y < 140; y++) {
      for (let x = 0; x < 168; x++) {
        const i = (y * 168 + x) * 3;
        mockRaw[i] = Math.min(255, 150 + (x % 60) + 24);
        mockRaw[i + 1] = Math.min(255, 120 + (y % 50) + 14);
        mockRaw[i + 2] = Math.max(0, 105 + ((x + y) % 45) - 20);
      }
    }
    const deflateMockBase64 = arrayBufferToBase64(buildDeflatePng(168, 140, mockRaw));

    const preview = await rpc<ColorFixPreviewResult>('previewColorFix', [capture, deflateMockBase64]);
    expect(preview.applied).toBe(true);
    expect(preview.deltaBefore).toBeGreaterThan(10);
    expect(preview.deltaAfter).toBeLessThan(3);
    expect(base64ToUint8Array(preview.correctedBase64).subarray(0, 4)).toEqual(new Uint8Array([137, 80, 78, 71]));

    state.modalCalls = 0;
    state.suspendCalls = 0;
    const commit = await rpc<CommitResult>('commitResultLayer', [{
      capture,
      resultBase64: deflateMockBase64,
      layerName: '[Mock] 局部回贴 20:35',
      enableColorFix: true,
      preserveHighFreqTexture: false,
      maskFeatherPx: 12,
    }]);

    expect(commit.layerId).toBe(99);
    expect(commit.colorFixApplied).toBe(true);
    expect(commit.maskApplied).toBe(true);
    expect(state.modalCalls).toBe(1);
    expect(state.suspendCalls).toBe(1);
    expect(state.resumeCommitted).toEqual([true]);

    // Also verify full_canvas mode & friendly error paths
    state.hasSelection = false;
    await expect(rpc('captureActiveLayerAsReference')).rejects.toThrow(/选区/);
    await expect(rpc('captureImage', ['selection_padded', 0.2])).rejects.toThrow(/选区/);
    const fullCapture = await rpc<CapturePayload>('captureImage', ['full_canvas']);
    expect(fullCapture.capturedWidth).toBe(400);
    expect(fullCapture.selectionBounds).toBeUndefined();
    const fullCommit = await rpc<CommitResult>('commitResultLayer', [{
      capture: fullCapture,
      resultBase64: fullCapture.imageBase64,
      layerName: '[Mock] 整图回贴',
      enableColorFix: true,
      preserveHighFreqTexture: false,
      maskFeatherPx: 0,
    }]);
    expect(fullCommit.maskApplied).toBe(false);
    expect(fullCommit.colorFixApplied).toBe(false);

    state.hasDoc = false;
    await expect(rpc('captureImage', ['full_canvas'])).rejects.toThrow(/文档/);
  }, 20000);
});
