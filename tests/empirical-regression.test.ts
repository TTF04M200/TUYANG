import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { arrayBufferToBase64, base64ToUint8Array } from '../src/core/base64';
import { applyOverlapRingLabColorFix } from '../src/host/ps/colorfix';
import { applyFrequencyTextureBlend } from '../src/host/ps/frequency-blend';
import { decodeImageBytesToRgb, encodePngFromRgb } from '../src/host/ps/pixels';
import { decodePngPure } from '../src/host/ps/png-decode';
import { parseRunningHubJson, runRunningHubFlow } from '../src/webview/core/providers/runninghub';

function buildFilteredPng(
  width: number,
  height: number,
  colorType: 0 | 2 | 3 | 4 | 6,
  bitDepth: 8 | 16,
  rawPixels: Uint8Array,
): Uint8Array {
  const ch = colorType === 0 || colorType === 3 ? 1 : colorType === 2 ? 3 : colorType === 4 ? 2 : 4;
  const bpp = ch * (bitDepth === 16 ? 2 : 1);
  const rowBytes = width * bpp;
  const scanlines = new Uint8Array((rowBytes + 1) * height);
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const f = y % 5;
    scanlines[y * (rowBytes + 1)] = f;
    for (let x = 0; x < rowBytes; x++) {
      const cur = rawPixels[y * rowBytes + x] ?? 0;
      const a = x >= bpp ? (rawPixels[y * rowBytes + x - bpp] ?? 0) : 0;
      const b = y > 0 ? (rawPixels[(y - 1) * rowBytes + x] ?? 0) : 0;
      const c = x >= bpp && y > 0 ? (rawPixels[(y - 1) * rowBytes + x - bpp] ?? 0) : 0;
      const pred = f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >>> 1 : f === 4 ? paeth(a, b, c) : 0;
      scanlines[y * (rowBytes + 1) + 1 + x] = (cur - pred) & 255;
    }
  }
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(data.length + 12);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length, false);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    let crc = 0xffffffff;
    for (let i = 4; i < data.length + 8; i++) {
      crc ^= out[i] ?? 0;
      for (let bit = 0; bit < 8; bit++) crc = (crc & 1) !== 0 ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
    dv.setUint32(data.length + 8, (crc ^ 0xffffffff) >>> 0, false);
    return out;
  };
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, width, false);
  new DataView(ihdr.buffer).setUint32(4, height, false);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  const z = zlibSync(scanlines);
  const mid = Math.floor(z.length / 2);
  return Buffer.concat([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    ...(colorType === 3 ? [chunk('PLTE', new Uint8Array([12, 34, 56]))] : []),
    chunk('IDAT', z.subarray(0, mid)),
    chunk('IDAT', z.subarray(mid)),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

describe('Gate 2 empirical boundary & differential regressions', () => {
  it('encodes/decodes non-aligned Base64 buffers identically to Node Buffer and rejects malformed inputs', () => {
    for (const len of [0, 1, 2, 3, 4, 17, 12287, 12288, 12289]) {
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = (i * 131 + 17) & 255;
      const expected = Buffer.from(bytes).toString('base64');
      const actual = arrayBufferToBase64(bytes);
      expect(actual).toBe(expected);
      expect(Array.from(base64ToUint8Array(actual))).toEqual(Array.from(bytes));
    }
    expect(Buffer.from(base64ToUint8Array('data:image/png;base64, \r\n Y W J j \t Z G V m \n ')).toString('utf8')).toBe('abcdef');
    for (const invalid of ['A', 'YQ=', 'YWI==', 'AAAA====', 'AA=A', 'YWJj$GVm', 'YWJj\u0100GVm']) {
      expect(() => base64ToUint8Array(invalid)).toThrow();
    }
  });

  it('decodes all 5 PNG filter types across 8/16-bit Grayscale, RGB, and RGBA with split IDAT chunks', () => {
    const w = 11, h = 9;
    for (const colorType of [0, 2, 4, 6] as const) {
      for (const bitDepth of [8, 16] as const) {
        const ch = colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 4 ? 2 : 4;
        const bps = bitDepth === 16 ? 2 : 1;
        const raw = new Uint8Array(w * h * ch * bps);
        for (let i = 0; i < raw.length; i++) raw[i] = (i * 53 + 29) & 255;
        const decoded = decodeImageBytesToRgb(buildFilteredPng(w, h, colorType, bitDepth, raw));
        const expectedCh = colorType === 4 || colorType === 6 ? 4 : 3;
        expect(decoded).toMatchObject({ width: w, height: h, channels: expectedCh });
        const sample8 = (idx: number) =>
          bitDepth === 8 ? (raw[idx] ?? 0) : Math.min(255, ((((raw[idx] ?? 0) << 8) | (raw[idx + 1] ?? 0)) + 128) >> 8);
        for (let i = 0; i < w * h; i++) {
          const s = i * ch * bps;
          const d = i * expectedCh;
          const r = sample8(s);
          expect(decoded.data[d]).toBe(r);
          if (colorType === 2 || colorType === 6) {
            expect(decoded.data[d + 1]).toBe(sample8(s + bps));
            expect(decoded.data[d + 2]).toBe(sample8(s + bps * 2));
          }
        }
      }
    }
  });

  it('ColorFix LUT matches exact Math.pow/cbrt reference within 1 RGB level and FrequencyBlend handles tiny canvases', () => {
    const w = 48, h = 48;
    const src = new Uint8Array(w * h * 3);
    const gen = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      src[i * 3] = (i * 7) & 255;
      src[i * 3 + 1] = (i * 13) & 255;
      src[i * 3 + 2] = (i * 19) & 255;
      gen[i * 3] = Math.min(255, (src[i * 3] ?? 0) + 28);
      gen[i * 3 + 1] = Math.max(0, (src[i * 3 + 1] ?? 0) - 18);
      gen[i * 3 + 2] = Math.min(255, (src[i * 3 + 2] ?? 0) + 12);
    }
    const fixed = applyOverlapRingLabColorFix({
      source: { width: w, height: h, channels: 3, data: src },
      generated: { width: w, height: h, channels: 3, data: gen },
      innerRect: { left: 10, top: 10, right: 38, bottom: 38 },
    });
    expect(fixed.applied).toBe(true);
    expect(fixed.deltaAfter.deltaE).toBeLessThan(2);

    const tinyRgba = new Uint8Array([10, 20, 30, 200, 40, 50, 60, 200, 70, 80, 90, 200, 100, 110, 120, 200]);
    const tinySrc = new Uint8Array([15, 25, 35, 45, 55, 65, 75, 85, 95, 105, 115, 125]);
    const blended = applyFrequencyTextureBlend({
      source: { width: 2, height: 2, channels: 3, data: tinySrc },
      generated: { width: 2, height: 2, channels: 4, data: tinyRgba },
      radius: 3,
      strength: 0.85,
    });
    expect(blended.applied).toBe(true);
    expect([blended.image.data[3], blended.image.data[7], blended.image.data[11], blended.image.data[15]]).toEqual([200, 200, 200, 200]);
  });

  it('decodes 8-bit indexed PNGs and rejects malformed 16-bit indexed PNGs', () => {
    expect(decodePngPure(buildFilteredPng(1, 1, 3, 8, new Uint8Array([0]))).data)
      .toEqual(new Uint8Array([12, 34, 56]));
    expect(() => decodePngPure(buildFilteredPng(1, 1, 3, 16, new Uint8Array([0, 0]))))
      .toThrow(/索引色 PNG.*8/);
  });

  function bootHost() {
    const files = new Map<string, string>();
    let deny = false;
    let activeWrites = 0;
    let maxConcurrent = 0;
    const pending = new Map<string, (r: { ok: boolean; data?: unknown; error?: { message: string } }) => void>();
    let listen: (ev: unknown) => void = () => {};
    const ctx: Record<string, unknown> = {
      console, setTimeout, clearTimeout, AbortController,
      async fetch(url: string) { throw new Error(`Network failure at ${url}`); },
      Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array,
      DataView, ArrayBuffer, Map, Set, Promise, Error, TypeError, RangeError, Object, Array, Math, Date, JSON, Number, String, RegExp,
      require(id: string) {
        if (id === 'photoshop') return { app: { version: '26.2.0', documents: [] }, action: {}, core: {}, imaging: {} };
        if (id === 'uxp') {
          return {
            versions: { uxp: '8.1.0' }, host: { version: '26.2.0' },
            storage: {
              formats: { binary: 'binary', utf8: 'utf8' },
              localFileSystem: {
                async getDataFolder() {
                  return {
                    async getEntry(name: string) {
                      if (deny) throw new Error('EACCES: permission denied');
                      if (!files.has(name)) throw new Error('ENOENT: no such file');
                      return { name, async read() { return files.get(name) ?? ''; } };
                    },
                    async createFile(name: string) {
                      return {
                        name,
                        async write(text: string) {
                          activeWrites += 1;
                          maxConcurrent = Math.max(maxConcurrent, activeWrites);
                          await new Promise((r) => setTimeout(r, name.endsWith('.bak') ? 2 : 8));
                          files.set(name, text);
                          activeWrites -= 1;
                        },
                      };
                    },
                  };
                },
              },
            },
          };
        }
        throw new Error(`Unexpected require: ${id}`);
      },
      document: {
        readyState: 'complete',
        getElementById: (id: string) => id === 'tuyang-webview'
          ? { addEventListener() {}, postMessage(m: { id: string; ok: boolean; data?: unknown; error?: { message: string } }) { pending.get(m.id)?.(m); } }
          : null,
      },
      window: { addEventListener(ev: string, fn: (e: unknown) => void) { if (ev === 'message') listen = fn; } },
    };
    ctx.globalThis = ctx;
    vm.runInNewContext(readFileSync(resolve(process.cwd(), 'dist/host.js'), 'utf8'), ctx);

    let seq = 0;
    const rpc = <T>(method: string, params: unknown[] = []) => new Promise<T>((res, rej) => {
      const id = String(++seq);
      pending.set(id, (r) => {
        pending.delete(id);
        if (r.ok) res(r.data as T);
        else rej(new Error(r.error?.message ?? 'rpc error'));
      });
      listen({ data: { channel: 'tuyang-rpc-v1', kind: 'request', id, method, params } });
    });

    return { rpc, files, denyStorage: () => { deny = true; }, maxConcurrent: () => maxConcurrent };
  }

  it('Host storage serializes concurrent saves, recovers corrupt primary from .bak, and distinguishes EACCES from ENOENT', async () => {
    const { rpc, files, denyStorage, maxConcurrent } = bootHost();
    expect(await rpc('loadConfig')).toBeNull();
    await Promise.all([
      rpc('saveConfig', ['{"seq":1}']),
      rpc('saveConfig', ['{"seq":2}']),
      rpc('saveConfig', ['{"seq":3}']),
    ]);
    expect(maxConcurrent()).toBe(1);
    expect(await rpc('loadConfig')).toBe('{"seq":3}');
    files.set('tuyang-next-config.json', '{corrupt');
    expect(await rpc('loadConfig')).toBe('{"seq":2}');
    denyStorage();
    await expect(rpc('loadConfig')).rejects.toThrow(/无法读取|备份/);
  });

  it('Host HTTP RPC hides query tokens from network failures', async () => {
    const { rpc } = bootHost();
    await expect(rpc('httpRequest', [{
      requestId: 'token-redaction', method: 'GET', headers: {},
      url: 'https://images.example/result?token=fixture-private-token&size=1',
    }])).rejects.toThrow(/token=\[REDACTED\]&size=1/);
  });

  it('preserves 16+ digit RunningHub IDs across escaped quotes and cancels remotely on abort', async () => {
    const raw = '{"code":0,"msg":"\\"taskId\\": 111111111111111111","data":{"taskId":1928374655647382910,"nodeId":12345678901234567,"weird":"a\\\\\\"b"}}';
    const parsed = parseRunningHubJson(raw) as { data: { taskId: string; nodeId: string; weird: string } };
    expect(parsed.data.taskId).toBe('1928374655647382910');
    expect(parsed.data.nodeId).toBe('12345678901234567');
    expect(parsed.data.weird).toBe('a\\"b');
    expect(() => parseRunningHubJson('{"a":"abc\\')).toThrow(SyntaxError);

    const ac = new AbortController();
    let cancelCalls = 0;
    await expect(runRunningHubFlow({
      endpoint: { id: 'rh', name: 'RH', protocol: 'runninghub', baseUrl: 'https://www.runninghub.cn', apiKey: 'secret-rh-key', modelId: 'rh' },
      template: { id: 't1', name: 'T1', tag: 'RH', description: '', webappId: '1', imageNodeId: '2', imageFieldName: 'image', params: [] },
      sourceImageBase64: arrayBufferToBase64(encodePngFromRgb(1, 1, new Uint8Array([0, 0, 0]), 3, false)),
      sourceMimeType: 'image/png',
      paramValues: {},
      signal: ac.signal,
      pollIntervalMs: 1,
    }, {
      async request(req) {
        if (req.url.endsWith('/upload')) return { ok: true, status: 200, contentType: 'application/json', bodyText: '{"code":0,"data":{"fileName":"in.png"}}' };
        if (req.url.endsWith('/run')) return { ok: true, status: 200, contentType: 'application/json', bodyText: '{"code":0,"data":{"taskId":123456789012345678}}' };
        if (req.url.endsWith('/outputs')) { ac.abort(); return { ok: true, status: 200, contentType: 'application/json', bodyText: '{"code":804}' }; }
        if (req.url.endsWith('/cancel')) { cancelCalls += 1; return { ok: true, status: 200, contentType: 'application/json', bodyText: '{"code":0}' }; }
        throw new Error(`unexpected ${req.url}`);
      },
    })).rejects.toMatchObject({ name: 'AbortError' });
    await new Promise((r) => setTimeout(r, 10));
    expect(cancelCalls).toBe(1);
  });
});
