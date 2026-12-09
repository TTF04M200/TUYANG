// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { arrayBufferToBase64, base64ToUint8Array } from '@core/base64';
import type {
  CaptureMode,
  CapturePayload,
  HostRpcApi,
  HttpProxyRequest,
  HttpProxyResponse,
  RectBounds,
} from '@core/types';
import { clamp, createCanvas, getContext, pngBase64 } from './canvas-utils';
import { previewMockColorFix } from './mock-colorfix';

const WIDTH = 900;
const HEIGHT = 1100;
const STORAGE_KEY = 'tuyang-phase1-config';
const HISTORY_STORAGE_KEY = 'tuyang-next-history-v1';
const selection: RectBounds = { left: 240, top: 260, right: 660, bottom: 820 };
const requests = new Map<string, AbortController>();
let nextLayerId = 100;

let portraitCanvas: HTMLCanvasElement | undefined;

function portrait(): HTMLCanvasElement {
  if (portraitCanvas) return portraitCanvas;
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = getContext(canvas);
  const background = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  background.addColorStop(0, '#b99883');
  background.addColorStop(0.55, '#8d6f64');
  background.addColorStop(1, '#594d4c');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const halo = ctx.createRadialGradient(450, 430, 40, 450, 430, 490);
  halo.addColorStop(0, 'rgba(255,224,193,0.40)');
  halo.addColorStop(1, 'rgba(255,224,193,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.fillStyle = '#302b2c';
  ctx.beginPath();
  ctx.ellipse(450, 1050, 360, 320, 0, Math.PI, 0);
  ctx.lineTo(810, HEIGHT);
  ctx.lineTo(90, HEIGHT);
  ctx.closePath();
  ctx.fill();

  const neck = ctx.createLinearGradient(0, 610, 0, 900);
  neck.addColorStop(0, '#af7b69');
  neck.addColorStop(1, '#d5a28a');
  ctx.fillStyle = neck;
  ctx.beginPath();
  ctx.moveTo(370, 600);
  ctx.lineTo(530, 600);
  ctx.lineTo(550, 820);
  ctx.lineTo(450, 890);
  ctx.lineTo(350, 820);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#423633';
  ctx.beginPath();
  ctx.ellipse(450, 393, 195, 270, 0, 0, Math.PI * 2);
  ctx.fill();

  const skin = ctx.createRadialGradient(390, 325, 20, 460, 430, 270);
  skin.addColorStop(0, '#f2c7a9');
  skin.addColorStop(0.48, '#dca98d');
  skin.addColorStop(0.82, '#bc8875');
  skin.addColorStop(1, '#8e6358');
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(450, 425, 162, 238, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,225,197,0.52)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.ellipse(450, 425, 168, 244, 0, -1.25, 0.75);
  ctx.stroke();

  ctx.fillStyle = 'rgba(77,49,44,0.65)';
  for (const x of [390, 510]) {
    ctx.beginPath();
    ctx.ellipse(x, 405, 24, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(120,70,66,0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(420, 530);
  ctx.quadraticCurveTo(450, 542, 480, 530);
  ctx.stroke();

  ctx.fillStyle = '#ddd0c5';
  ctx.beginPath();
  ctx.moveTo(350, 810);
  ctx.lineTo(450, 890);
  ctx.lineTo(388, 950);
  ctx.lineTo(300, 845);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(550, 810);
  ctx.lineTo(450, 890);
  ctx.lineTo(512, 950);
  ctx.lineTo(600, 845);
  ctx.closePath();
  ctx.fill();
  portraitCanvas = canvas;
  return canvas;
}

function paddedBounds(mode: CaptureMode, ratio: number): RectBounds {
  if (mode !== 'selection_padded') return { left: 0, top: 0, right: WIDTH, bottom: HEIGHT };
  const padX = (selection.right - selection.left) * ratio;
  const padY = (selection.bottom - selection.top) * ratio;
  return {
    left: Math.max(0, Math.floor(selection.left - padX)),
    top: Math.max(0, Math.floor(selection.top - padY)),
    right: Math.min(WIDTH, Math.ceil(selection.right + padX)),
    bottom: Math.min(HEIGHT, Math.ceil(selection.bottom + padY)),
  };
}

async function captureImage(
  mode: CaptureMode,
  paddingRatio = 0.2,
  maxEdge = 1024,
  includeMask = false,
): Promise<CapturePayload> {
  const ratio = Number.isFinite(paddingRatio) ? clamp(paddingRatio, 0, 1) : 0.2;
  const edge = Number.isFinite(maxEdge) ? Math.max(1, maxEdge) : 1024;
  const bounds = paddedBounds(mode, ratio);
  const sourceWidth = bounds.right - bounds.left;
  const sourceHeight = bounds.bottom - bounds.top;
  const scale = Math.min(1, edge / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = createCanvas(width, height);
  getContext(canvas).drawImage(
    portrait(), bounds.left, bounds.top, sourceWidth, sourceHeight, 0, 0, width, height,
  );
  const imageBase64 = pngBase64(canvas);
  let maskBase64: string | undefined;
  if (includeMask && mode === 'selection_padded') {
    const mask = createCanvas(width, height);
    const ctx = getContext(mask);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fff';
    const left = Math.round((selection.left - bounds.left) * width / sourceWidth);
    const top = Math.round((selection.top - bounds.top) * height / sourceHeight);
    const right = Math.round((selection.right - bounds.left) * width / sourceWidth);
    const bottom = Math.round((selection.bottom - bounds.top) * height / sourceHeight);
    ctx.fillRect(left, top, right - left, bottom - top);
    maskBase64 = pngBase64(mask);
  }
  return {
    ...(maskBase64 ? { maskBase64 } : {}),
    documentId: 1,
    documentName: '暖调人像 · 浏览器演示',
    documentWidth: WIDTH,
    documentHeight: HEIGHT,
    bitsPerChannel: 8,
    colorProfileName: 'sRGB IEC61966-2.1',
    mode,
    ...(mode === 'selection_padded' ? { selectionBounds: { ...selection } } : {}),
    paddedBounds: bounds,
    paddingRatio: mode === 'selection_padded' ? ratio : 0,
    capturedWidth: width,
    capturedHeight: height,
    imageBase64,
    previewBase64: imageBase64,
    mimeType: 'image/png',
    capturedAt: Date.now(),
  };
}

function exportFile(json: string): boolean {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'tuyang-phase1-config.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function importFile(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      void file.text().then(resolve, reject);
    }, { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

async function httpRequest(req: HttpProxyRequest): Promise<HttpProxyResponse> {
  if (requests.has(req.requestId)) throw new Error('HTTP 请求标识重复。');
  const controller = new AbortController();
  requests.set(req.requestId, controller);
  let timedOut = false;
  const timeoutMs = req.timeoutMs ?? 180_000;
  const timer = timeoutMs > 0
    ? setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs)
    : undefined;
  try {
    const body = req.bodyBase64 !== undefined
      ? base64ToUint8Array(req.bodyBase64).buffer as ArrayBuffer
      : req.bodyText;
    const response = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(body !== undefined ? { body } : {}),
      signal: controller.signal,
    });
    const common = {
      status: response.status,
      ok: response.ok,
      contentType: response.headers.get('content-type') ?? '',
    };
    if (req.responseType === 'base64') {
      return { ...common, bodyBase64: arrayBufferToBase64(await response.arrayBuffer()) };
    }
    return { ...common, bodyText: await response.text() };
  } catch (error) {
    if (timedOut) throw new Error('HTTP 请求超时。');
    throw error;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (requests.get(req.requestId) === controller) requests.delete(req.requestId);
  }
}

export const browserMockHost: HostRpcApi = {
  async ping() {
    return { ok: true, host: 'browser-mock', psVersion: 'Browser Mock 26.0', uxpVersion: 'Web Mock' };
  },
  async focusHostWindow() {
    if (typeof window !== 'undefined' && typeof window.focus === 'function') {
      window.focus();
    }
    return { focused: true, broughtToFront: false };
  },
  async getDocumentSummary() {
    return {
      id: 1,
      name: '暖调人像 · 浏览器演示',
      width: WIDTH,
      height: HEIGHT,
      hasSelection: true,
      selectionBounds: { ...selection },
      bitsPerChannel: 8,
      colorProfileName: 'sRGB IEC61966-2.1',
      colorMode: 'RGB',
      activeLayerName: '人像参考图层',
    };
  },
  captureImage,
  async getForegroundColor() {
    return '#ff9944';
  },
  async captureActiveLayerAsReference() {
    const canvas = portrait();
    const imageBase64 = pngBase64(canvas);
    return {
      imageBase64,
      previewBase64: imageBase64,
      width: canvas.width,
      height: canvas.height,
      layerName: '人像参考图层',
    };
  },
  previewColorFix: previewMockColorFix,
  async commitResultLayer(options) {
    const preview = options.enableColorFix
      ? await previewMockColorFix(options.capture, options.resultBase64)
      : null;
    return {
      layerId: ++nextLayerId,
      layerName: options.layerName,
      colorFixApplied: preview?.applied ?? false,
      colorFixReason: preview?.reason ?? '已关闭校色。',
      ...(preview ? {
        colorFixDeltaBefore: preview.deltaBefore,
        colorFixDeltaAfter: preview.deltaAfter,
      } : {}),
      maskApplied: Boolean(options.capture.selectionBounds),
      historyName: 'TuYang 回贴验证',
    };
  },
  httpRequest,
  async httpAbort(requestId) {
    requests.get(requestId)?.abort();
  },
  async readPluginJson(relativePath) {
    const res = await fetch(relativePath);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  },
  async loadConfig() {
    return localStorage.getItem(STORAGE_KEY);
  },
  async saveConfig(json) {
    localStorage.setItem(STORAGE_KEY, json);
  },
  async loadHistory() {
    return localStorage.getItem(HISTORY_STORAGE_KEY);
  },
  async saveHistory(json) {
    localStorage.setItem(HISTORY_STORAGE_KEY, json);
  },
  async exportConfigFile(json) {
    return exportFile(json);
  },
  importConfigFile: importFile,
};
