// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type {
  HostRpcApi,
  RpcMethodName,
  RpcResponseEnvelope,
} from '@core/types';
import photoshop from 'photoshop';
import uxp from 'uxp';
import { initHostE2eBridge } from './e2e-bridge';
import { createRpcDispatch, isRecord } from './rpc-validation';
import { focusHostWindow } from './focus';
import { abortHttpProxy, executeHttpProxy } from './http-proxy';
import {
  captureActiveLayerAsReference,
  captureImage,
  commitResultLayer,
  getDocumentSummary, getForegroundColor,
  previewColorFix,
  toFriendlyPsError,
} from './ps';
import {
  exportConfigJsonFile,
  importConfigJsonFile,
  loadConfigJson,
  loadHistoryJson,
  readPluginJsonFile,
  saveConfigJson,
  saveHistoryJson,
} from './storage';

interface HostWebview extends HTMLElement {
  postMessage(message: unknown, targetOrigin?: string): void;
}

const api: HostRpcApi = {
  async ping() {
    const ps = photoshop as unknown as { app?: { version?: unknown } };
    const runtime = uxp as unknown as {
      versions?: { uxp?: unknown };
      host?: { version?: unknown };
    };
    const psVersion = ps.app?.version ?? runtime.host?.version;
    return {
      ok: true,
      host: 'photoshop',
      psVersion: typeof psVersion === 'string' ? psVersion : '未知',
      uxpVersion: typeof runtime.versions?.uxp === 'string' ? runtime.versions.uxp : '未知',
    };
  },
  focusHostWindow: () => focusHostWindow(getWebview),
  getDocumentSummary,
  getForegroundColor,
  captureImage,
  captureActiveLayerAsReference,
  previewColorFix,
  commitResultLayer,
  httpRequest: executeHttpProxy,
  httpAbort: abortHttpProxy,
  readPluginJson: readPluginJsonFile,
  loadConfig: loadConfigJson,
  saveConfig: saveConfigJson,
  loadHistory: loadHistoryJson,
  saveHistory: saveHistoryJson,
  exportConfigFile: exportConfigJsonFile,
  importConfigFile: importConfigJsonFile,
};

const dispatch = createRpcDispatch(api);

function isMethod(value: unknown): value is RpcMethodName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(dispatch, value);
}

function readMessage(event: Event): unknown {
  const candidate = event as Event & { message?: unknown; data?: unknown };
  return candidate.message ?? candidate.data;
}

function sendResponse(webview: HostWebview, response: RpcResponseEnvelope): void {
  try {
    webview.postMessage(response, '*');
  } catch {
    try {
      webview.postMessage({
        channel: 'tuyang-rpc-v1',
        kind: 'response',
        id: response.id,
        ok: false,
        error: { code: 'RPC_SERIALIZATION_ERROR', message: '响应数据过大或无法序列化。' },
      } satisfies RpcResponseEnvelope, '*');
    } catch {
      // The WebView is no longer reachable.
    }
  }
}

const handledIds = new Set<string>();
const handledQueue: string[] = [];

function claimRequestId(id: string): boolean {
  if (handledIds.has(id)) return false;
  handledIds.add(id);
  handledQueue.push(id);
  if (handledQueue.length > 500) {
    const oldest = handledQueue.shift();
    if (oldest !== undefined) handledIds.delete(oldest);
  }
  return true;
}

function getWebview(): HostWebview | null {
  const element = document.getElementById('tuyang-webview');
  if (!element || typeof (element as Partial<HostWebview>).postMessage !== 'function') {
    return null;
  }
  return element as HostWebview;
}

let webviewBound = false;
let windowBound = false;
let bindRetries = 0;

function onHostMessage(event: Event): void {
  const request = readMessage(event);
  if (
    !isRecord(request) || request.channel !== 'tuyang-rpc-v1' ||
    request.kind !== 'request' || typeof request.id !== 'string' ||
    !isMethod(request.method) || !Array.isArray(request.params)
  ) return;

  if (!claimRequestId(request.id)) return;

  const webview = getWebview();
  if (!webview) return;

  const status = document.getElementById('host-status');
  const { id, method } = request;
  const params: unknown[] = request.params;
  void dispatch[method](params).then((data) => {
    if (method === 'ping' && status) {
      status.classList.add('hidden');
      status.style.display = 'none';
    }
    sendResponse(webview, {
      channel: 'tuyang-rpc-v1',
      kind: 'response',
      id,
      ok: true,
      data: data as Awaited<ReturnType<HostRpcApi[RpcMethodName]>>,
    });
  }).catch((error: unknown) => {
    const isPsMethod = method === 'getDocumentSummary' || method === 'captureImage' ||
      method === 'captureActiveLayerAsReference' || method === 'previewColorFix' ||
      method === 'commitResultLayer';
    let message = error instanceof Error ? error.message : '主机操作失败。';
    if (isPsMethod) {
      try {
        message = toFriendlyPsError(error, method).message;
      } catch {
        // Preserve the original error if conversion fails.
      }
    }
    sendResponse(webview, {
      channel: 'tuyang-rpc-v1',
      kind: 'response',
      id,
      ok: false,
      error: { code: 'HOST_ERROR', message },
    });
  });
}

function initialize(): void {
  try {
    if (!windowBound) {
      windowBound = true;
      window.addEventListener('message', onHostMessage);
    }
    const webview = getWebview();
    if (webview && !webviewBound) {
      webviewBound = true;
      webview.addEventListener('message', onHostMessage);
    }
    if (!webview && ++bindRetries < 80) {
      setTimeout(initialize, 150);
    }
  } catch (error: unknown) {
    const status = document.getElementById('host-status');
    if (status) {
      status.textContent = `TuYang Host 初始化失败：${error instanceof Error ? error.message : String(error)}`;
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize, { once: true });
} else {
  initialize();
}

if (__TUYANG_E2E__) {
  initHostE2eBridge((method, params) => dispatch[method](params), getWebview, api);
}
