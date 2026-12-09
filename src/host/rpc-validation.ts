// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { CaptureMode, CapturePayload, CommitOptions, HostRpcApi, HttpProxyRequest, RpcMethodName } from '@core/types';

type UnknownRecord = Record<string, unknown>;
type Dispatcher = (params: unknown[]) => Promise<unknown>;

export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCaptureMode(value: unknown): value is CaptureMode {
  return value === 'selection_padded' || value === 'full_canvas' || value === 'active_layer';
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isBounds(value: unknown): boolean {
  return isRecord(value) &&
    isFiniteNumber(value.left) &&
    isFiniteNumber(value.top) &&
    isFiniteNumber(value.right) &&
    isFiniteNumber(value.bottom) &&
    value.right > value.left &&
    value.bottom > value.top;
}

function isCapture(value: unknown): value is CapturePayload {
  if (!isRecord(value)) return false;
  return isFiniteNumber(value.documentId) &&
    typeof value.documentName === 'string' &&
    isFiniteNumber(value.documentWidth) &&
    isFiniteNumber(value.documentHeight) &&
    (value.bitsPerChannel === 8 || value.bitsPerChannel === 16 || value.bitsPerChannel === 32) &&
    typeof value.colorProfileName === 'string' &&
    isCaptureMode(value.mode) &&
    (value.selectionBounds == null || isBounds(value.selectionBounds)) &&
    isBounds(value.paddedBounds) &&
    isFiniteNumber(value.paddingRatio) &&
    isFiniteNumber(value.capturedWidth) &&
    isFiniteNumber(value.capturedHeight) &&
    typeof value.imageBase64 === 'string' &&
    (value.previewBase64 == null || typeof value.previewBase64 === 'string') &&
    (value.maskBase64 == null || typeof value.maskBase64 === 'string') &&
    (value.mimeType === 'image/png' || value.mimeType === 'image/jpeg') &&
    isFiniteNumber(value.capturedAt);
}

function isCommitOptions(value: unknown): value is CommitOptions {
  return isRecord(value) &&
    isCapture(value.capture) &&
    typeof value.resultBase64 === 'string' &&
    (value.extraLayers === undefined || (Array.isArray(value.extraLayers) && value.extraLayers.every(
      (layer: unknown) => isRecord(layer) && typeof layer.resultBase64 === 'string' && typeof layer.layerName === 'string',
    ))) &&
    (value.preserveAlpha === undefined || typeof value.preserveAlpha === 'boolean') &&
    typeof value.layerName === 'string' &&
    (value.groupName === undefined || typeof value.groupName === 'string') &&
    typeof value.enableColorFix === 'boolean' &&
    typeof value.preserveHighFreqTexture === 'boolean' &&
    isFiniteNumber(value.maskFeatherPx) &&
    (value.includeColorFixPreview === undefined || typeof value.includeColorFixPreview === 'boolean');
}

function isHttpProxyRequest(value: unknown): value is HttpProxyRequest {
  return isRecord(value) &&
    typeof value.requestId === 'string' && value.requestId.trim().length > 0 &&
    typeof value.url === 'string' && /^https?:\/\//i.test(value.url) &&
    (value.method === 'GET' || value.method === 'POST') &&
    isRecord(value.headers) && Object.values(value.headers).every((item) => typeof item === 'string') &&
    (value.bodyText === undefined || typeof value.bodyText === 'string') &&
    (value.bodyBase64 === undefined || typeof value.bodyBase64 === 'string') &&
    (value.responseType === undefined || value.responseType === 'text' || value.responseType === 'base64') &&
    (value.timeoutMs === undefined ||
      (isFiniteNumber(value.timeoutMs) && value.timeoutMs >= 0 && value.timeoutMs <= 2147483647)) &&
    (value.maxResponseBytes === undefined ||
      (isFiniteNumber(value.maxResponseBytes) && Number.isSafeInteger(value.maxResponseBytes) &&
        value.maxResponseBytes > 0));
}

function invalidParams(): never {
  throw new Error('请求参数无效。');
}

export function createRpcDispatch(api: HostRpcApi): Record<RpcMethodName, Dispatcher> {
  return {
    ping: async (params) => { if (params.length !== 0) invalidParams(); return api.ping(); },
    focusHostWindow: async (params) => { if (params.length !== 0) invalidParams(); return api.focusHostWindow(); },
    getDocumentSummary: async (params) => { if (params.length !== 0) invalidParams(); return api.getDocumentSummary(); },
    getForegroundColor: async (params) => { if (params.length !== 0) invalidParams(); return api.getForegroundColor(); },
    captureImage: async (params) => {
      const [mode, rawPaddingRatio, rawMaxEdge, rawIncludeMask] = params;
      const paddingRatio = rawPaddingRatio == null ? undefined : rawPaddingRatio;
      const maxEdge = rawMaxEdge == null ? undefined : rawMaxEdge;
      if (
        params.length < 1 || params.length > 4 || !isCaptureMode(mode) ||
        (paddingRatio !== undefined && !isFiniteNumber(paddingRatio)) ||
        (maxEdge !== undefined && !isFiniteNumber(maxEdge)) ||
        (rawIncludeMask != null && typeof rawIncludeMask !== 'boolean')
      ) invalidParams();
      return rawIncludeMask == null
        ? api.captureImage(mode, paddingRatio, maxEdge)
        : api.captureImage(mode, paddingRatio, maxEdge, rawIncludeMask);
    },
    captureActiveLayerAsReference: async (params) => {
      if (params.length !== 0) invalidParams();
      return api.captureActiveLayerAsReference();
    },
    previewColorFix: async (params) => {
      const [capture, result] = params;
      if (params.length !== 2 || !isCapture(capture) || typeof result !== 'string') invalidParams();
      return api.previewColorFix(capture, result);
    },
    commitResultLayer: async (params) => {
      const [options] = params;
      if (params.length !== 1 || !isCommitOptions(options)) invalidParams();
      return api.commitResultLayer(options);
    },
    httpRequest: async (params) => {
      const [request] = params;
      if (params.length !== 1 || !isHttpProxyRequest(request)) invalidParams();
      return api.httpRequest(request);
    },
    httpAbort: async (params) => {
      const [requestId] = params;
      if (params.length !== 1 || typeof requestId !== 'string' || !requestId.trim()) invalidParams();
      return api.httpAbort(requestId);
    },
    readPluginJson: async (params) => {
      const [relativePath] = params;
      if (params.length !== 1 || typeof relativePath !== 'string' || !relativePath.trim()) invalidParams();
      return api.readPluginJson(relativePath);
    },
    loadConfig: async (params) => {
      if (params.length !== 0) invalidParams();
      return api.loadConfig();
    },
    saveConfig: async (params) => {
      const [json] = params;
      if (params.length !== 1 || typeof json !== 'string') invalidParams();
      return api.saveConfig(json);
    },
    loadHistory: async (params) => {
      if (params.length !== 0) invalidParams();
      return api.loadHistory();
    },
    saveHistory: async ([json, ...rest]) => {
      if (typeof json !== 'string' || rest.length !== 0) invalidParams();
      return api.saveHistory(json);
    },
    exportConfigFile: async (params) => {
      const [json] = params;
      if (params.length !== 1 || typeof json !== 'string') invalidParams();
      return api.exportConfigFile(json);
    },
    importConfigFile: async (params) => {
      if (params.length !== 0) invalidParams();
      return api.importConfigFile();
    },
  };
}
