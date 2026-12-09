// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type {
  HostRpcApi,
  HttpProxyRequest,
  RpcMethodName,
  RpcMethodParams,
  RpcMethodResult,
} from '@core/types';
import { browserMockHost } from './browser-mock-host';

interface UxpHostBridge {
  postMessage(message: unknown): void;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer?: ReturnType<typeof setTimeout>;
}

type BridgeWindow = Window & { uxpHost?: UxpHostBridge };
type UnknownRecord = Record<string, unknown>;

const pending = new Map<string, PendingRequest>();
let sequence = 0;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readResponse(event: MessageEvent): unknown {
  const uxpEvent = event as MessageEvent & { message?: unknown };
  return uxpEvent.message ?? event.data;
}

export function isUxpHostConnected(): boolean {
  return typeof window !== 'undefined' &&
    typeof (window as BridgeWindow).uxpHost?.postMessage === 'function';
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event: MessageEvent) => {
    const response = readResponse(event);
    if (
      !isRecord(response) || response.channel !== 'tuyang-rpc-v1' ||
      response.kind !== 'response' || typeof response.id !== 'string'
    ) return;

    const request = pending.get(response.id);
    if (!request) return;
    pending.delete(response.id);
    if (request.timer !== undefined) clearTimeout(request.timer);

    if (response.ok === true) {
      request.resolve(response.data);
    } else if (
      response.ok === false && isRecord(response.error) &&
      typeof response.error.message === 'string' && typeof response.error.code === 'string'
    ) {
      request.reject(new Error(`主机错误：${response.error.message}（${response.error.code}）`));
    } else {
      request.reject(new Error('收到无效的主机响应。'));
    }
  });
}

function trimTrailingUndefined(values: unknown[]): unknown[] {
  let end = values.length;
  while (end > 0 && values[end - 1] === undefined) end -= 1;
  return values.slice(0, end);
}

function callHost<M extends RpcMethodName>(
  method: M,
  timeoutMs: number,
  ...params: RpcMethodParams<M>
): Promise<RpcMethodResult<M>> {
  const bridge = typeof window === 'undefined'
    ? undefined
    : (window as BridgeWindow).uxpHost;
  if (!bridge || typeof bridge.postMessage !== 'function') {
    return Promise.reject(new Error('Photoshop 主机连接不可用。'));
  }

  const id = `${Date.now().toString(36)}-${(++sequence).toString(36)}-${Math.random().toString(36).slice(2)}`;
  return new Promise<RpcMethodResult<M>>((resolve, reject) => {
    const timer = timeoutMs > 0
      ? setTimeout(() => {
        pending.delete(id);
        reject(new Error(`主机请求超时：${method}，请检查 Photoshop 是否仍在响应。`));
      }, timeoutMs)
      : undefined;

    pending.set(id, {
      resolve: (value) => resolve(value as RpcMethodResult<M>),
      reject,
      ...(timer !== undefined ? { timer } : {}),
    });

    try {
      bridge.postMessage({
        channel: 'tuyang-rpc-v1',
        kind: 'request',
        id,
        method,
        params: trimTrailingUndefined(params),
      });
    } catch {
      if (timer !== undefined) clearTimeout(timer);
      pending.delete(id);
      reject(new Error(`无法发送主机请求：${method}。`));
    }
  });
}

function httpTimeout(req: HttpProxyRequest): number {
  if (req.timeoutMs === 0) return 0;
  return Math.max(30_000, (req.timeoutMs ?? 180_000) + 10_000);
}

const bridgeApi: HostRpcApi = {
  ping: () => callHost('ping', 30_000),
  focusHostWindow: () => callHost('focusHostWindow', 5_000),
  getDocumentSummary: () => callHost('getDocumentSummary', 30_000),
  getForegroundColor: () => callHost('getForegroundColor', 5_000),
  captureImage: (mode, paddingRatio, maxEdge, includeMask) =>
    includeMask === undefined
      ? callHost('captureImage', 120_000, mode, paddingRatio, maxEdge)
      : callHost('captureImage', 120_000, mode, paddingRatio, maxEdge, includeMask),
  captureActiveLayerAsReference: () => callHost('captureActiveLayerAsReference', 120_000),
  previewColorFix: (capture, result) => callHost('previewColorFix', 120_000, capture, result),
  commitResultLayer: (options) => callHost('commitResultLayer', 120_000, options),
  httpRequest: (req) => callHost('httpRequest', httpTimeout(req), req),
  httpAbort: (requestId) => callHost('httpAbort', 30_000, requestId),
  readPluginJson: (relativePath) => callHost('readPluginJson', 30_000, relativePath),
  loadConfig: () => callHost('loadConfig', 30_000),
  saveConfig: (json) => callHost('saveConfig', 30_000, json),
  loadHistory: () => callHost('loadHistory', 30_000),
  saveHistory: (json) => callHost('saveHistory', 30_000, json),
  exportConfigFile: (json) => callHost('exportConfigFile', 30_000, json),
  importConfigFile: () => callHost('importConfigFile', 30_000),
};

export const hostRpc: HostRpcApi =
  typeof window !== 'undefined' && isUxpHostConnected() ? bridgeApi : browserMockHost;
