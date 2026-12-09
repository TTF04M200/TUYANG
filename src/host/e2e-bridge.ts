// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { HostRpcApi, RpcMethodName } from '@core/types';
import {
  closeActiveDocumentNoSave,
  createSyntheticDocument,
  listActiveLayers,
  probePhotoshop,
  setTestSelection,
  undoActiveDocument,
} from './e2e-ps-actions';

export interface E2eHostWebview extends HTMLElement {
  postMessage(message: unknown, targetOrigin?: string): void;
}

interface E2eCommandMessage {
  kind: 'cmd';
  id: string;
  action: string;
  payload?: Record<string, unknown>;
}

interface E2ePendingWebview {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

type UnknownRecord = Record<string, unknown>;

const E2E_CHANNEL = 'tuyang-e2e-v1';
const E2E_WS_URL = 'ws://127.0.0.1:9333';

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readEventMessage(event: Event): unknown {
  const candidate = event as Event & { message?: unknown; data?: unknown };
  return candidate.message ?? candidate.data;
}

function formatArgs(args: unknown[]): string {
  return args.map((item) => {
    if (item instanceof Error) return item.stack ?? item.message;
    if (typeof item === 'string') return item;
    try { return JSON.stringify(item); } catch { return String(item); }
  }).join(' ');
}

export function initHostE2eBridge(
  dispatchRpc: (method: RpcMethodName, params: unknown[]) => Promise<unknown>,
  getWebview: () => E2eHostWebview | null,
  api: HostRpcApi,
): void {
  if (typeof WebSocket === 'undefined') return;

  let socket: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  const webviewPending = new Map<string, E2ePendingWebview>();
  let wvSeq = 0;

  const sendWs = (payload: UnknownRecord): void => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    try { socket.send(JSON.stringify(payload)); } catch { /* ignore */ }
  };

  const originalError = console.error.bind(console);
  console.error = (...args: unknown[]): void => {
    originalError(...args);
    sendWs({ kind: 'log', source: 'host', level: 'error', message: formatArgs(args) });
  };

  window.addEventListener('error', (event: ErrorEvent) => {
    sendWs({ kind: 'log', source: 'host', level: 'error', message: event.message || 'Host window error' });
  });

  const handleWebviewBridgeEvent = (event: Event): void => {
    const msg = readEventMessage(event);
    if (!isRecord(msg) || msg.channel !== E2E_CHANNEL) return;
    if (msg.kind === 'log') {
      sendWs({
        kind: 'log',
        source: 'webview',
        level: typeof msg.level === 'string' ? msg.level : 'error',
        message: typeof msg.message === 'string' ? msg.message : 'WebView error',
      });
      return;
    }
    if (msg.kind === 'resp' && typeof msg.id === 'string') {
      const pending = webviewPending.get(msg.id);
      if (!pending) return;
      webviewPending.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.ok === true) pending.resolve(msg.data);
      else pending.reject(new Error(typeof msg.error === 'string' ? msg.error : 'WebView E2E command failed'));
    }
  };

  window.addEventListener('message', handleWebviewBridgeEvent);
  const attachWebviewListener = (attempt = 1): void => {
    const webview = getWebview();
    if (webview) webview.addEventListener('message', handleWebviewBridgeEvent);
    else if (attempt < 80) setTimeout(() => attachWebviewListener(attempt + 1), 250);
  };
  attachWebviewListener();

  const callWebview = (action: string, payload: UnknownRecord = {}, timeoutMs = 15_000): Promise<unknown> => {
    const webview = getWebview();
    if (!webview) return Promise.reject(new Error('WebView element is not mounted'));
    const id = `wv-${++wvSeq}`;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        webviewPending.delete(id);
        reject(new Error(`WebView E2E timeout: ${action}`));
      }, timeoutMs);
      webviewPending.set(id, { resolve, reject, timer });
      webview.postMessage({ channel: E2E_CHANNEL, kind: 'cmd', id, action, payload }, '*');
    });
  };

  const executeCommand = async (cmd: E2eCommandMessage): Promise<unknown> => {
    const p = cmd.payload ?? {};
    switch (cmd.action) {
      case 'ps.setSelection': return setTestSelection(p);
      case 'ps.probe': return probePhotoshop();
      case 'ping': {
        const hostPing = await api.ping();
        return { ...hostPing, webviewMounted: getWebview() !== null };
      }
      case 'rpc': {
        const method = p.method as RpcMethodName;
        const params = Array.isArray(p.params) ? p.params : [];
        return dispatchRpc(method, params);
      }
      case 'ps.createTestDoc': return createSyntheticDocument(p);
      case 'ps.getLayers':
        return { layers: listActiveLayers() };
      case 'ps.undo':
        return undoActiveDocument();
      case 'ps.closeDoc':
        return closeActiveDocumentNoSave();
      case 'webview.cmd': {
        const subAction = typeof p.action === 'string' ? p.action : 'ping';
        const subPayload = isRecord(p.payload) ? p.payload : p;
        const timeoutMs = p.timeoutMs;
        const subTimeoutMs =
          typeof timeoutMs === 'number' &&
          Number.isFinite(timeoutMs) &&
          timeoutMs > 0 &&
          timeoutMs <= 60_000
            ? timeoutMs
            : 15_000;
        return callWebview(subAction, subPayload, subTimeoutMs);
      }
      default:
        throw new Error(`Unknown E2E command: ${cmd.action}`);
    }
  };

  const scheduleReconnect = (): void => {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, 1500);
  };

  const connect = (): void => {
    try {
      const ws = new WebSocket(E2E_WS_URL);
      socket = ws;
      ws.onopen = () => {
        sendWs({ kind: 'hello', client: 'tuyang-host-e2e' });
      };
      ws.onmessage = (event: MessageEvent) => {
        let parsed: unknown;
        try { parsed = JSON.parse(String(event.data)); } catch { return; }
        if (!isRecord(parsed) || parsed.kind !== 'cmd' || typeof parsed.id !== 'string' || typeof parsed.action !== 'string') {
          return;
        }
        const cmd: E2eCommandMessage = {
          kind: 'cmd',
          id: parsed.id,
          action: parsed.action,
          payload: isRecord(parsed.payload) ? parsed.payload : undefined,
        };
        void executeCommand(cmd)
          .then((data) => sendWs({ kind: 'resp', id: cmd.id, ok: true, data }))
          .catch((error: unknown) => sendWs({
            kind: 'resp',
            id: cmd.id,
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          }));
      };
      ws.onclose = () => {
        if (socket === ws) socket = null;
        scheduleReconnect();
      };
      ws.onerror = () => {
        try { ws.close(); } catch { /* ignore */ }
      };
    } catch {
      scheduleReconnect();
    }
  };

  connect();
}
