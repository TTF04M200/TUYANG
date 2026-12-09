// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
interface UxpHostBridge {
  postMessage(message: unknown): void;
}

type BridgeWindow = Window & { uxpHost?: UxpHostBridge };
type UnknownRecord = Record<string, unknown>;

const E2E_CHANNEL = 'tuyang-e2e-v1';

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readMessage(event: MessageEvent): unknown {
  const candidate = event as MessageEvent & { message?: unknown };
  return candidate.message ?? event.data;
}

function postToHost(payload: UnknownRecord): void {
  const bridge = (window as BridgeWindow).uxpHost;
  if (!bridge || typeof bridge.postMessage !== 'function') return;
  try {
    bridge.postMessage({ channel: E2E_CHANNEL, ...payload });
  } catch {
    // Host bridge unavailable.
  }
}

function formatArgs(args: unknown[]): string {
  return args.map((item) => {
    if (item instanceof Error) return item.stack ?? item.message;
    if (typeof item === 'string') return item;
    try { return JSON.stringify(item); } catch { return String(item); }
  }).join(' ');
}

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = element instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) descriptor.set.call(element, value);
  else element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

function findTarget(selector?: string, text?: string): HTMLElement | null {
  if (selector) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) return el;
  }
  if (text) {
    const candidates = Array.from(document.querySelectorAll<HTMLElement>('button, [role="tab"], a, label'));
    const match = candidates.find((el) => (el.textContent ?? '').trim().includes(text));
    if (match) return match;
  }
  return null;
}

function handleAction(action: string, payload: UnknownRecord): unknown {
  switch (action) {
    case 'ping':
      return {
        ready: true,
        title: document.title,
        theme: document.documentElement.dataset.theme ?? '',
        viewport: { width: window.innerWidth, height: window.innerHeight },
        rootTextLength: (document.body.innerText ?? '').trim().length,
      };
    case 'snapshot': {
      const buttons = Array.from(document.querySelectorAll<HTMLElement>('button, [role="tab"]'))
        .map((el) => (el.textContent ?? '').trim())
        .filter((t) => t.length > 0)
        .slice(0, 40);
      return {
        theme: document.documentElement.dataset.theme ?? '',
        viewport: { width: window.innerWidth, height: window.innerHeight },
        scrollOverflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
        buttons,
        textPreview: (document.body.innerText ?? '').trim().slice(0, 400),
      };
    }
    case 'query': {
      const selector = typeof payload.selector === 'string' ? payload.selector : '';
      const nodes = selector ? Array.from(document.querySelectorAll<HTMLElement>(selector)) : [];
      return {
        exists: nodes.length > 0,
        count: nodes.length,
        texts: nodes.map((n) => (n.textContent ?? '').trim()).slice(0, 20),
      };
    }
    case 'click': {
      const selector = typeof payload.selector === 'string' ? payload.selector : undefined;
      const text = typeof payload.text === 'string' ? payload.text : undefined;
      const target = findTarget(selector, text);
      if (!target) throw new Error(`Element not found for click: ${selector ?? text ?? '(empty)'}`);
      target.click();
      return { clicked: true, text: (target.textContent ?? '').trim() };
    }
    case 'fill': {
      const selector = typeof payload.selector === 'string' ? payload.selector : '';
      const value = typeof payload.value === 'string' ? payload.value : '';
      const target = selector ? document.querySelector<HTMLElement>(selector) : null;
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
        throw new Error(`Input/textarea not found for fill: ${selector}`);
      }
      setNativeValue(target, value);
      return { filled: true, value: target.value };
    }
    default:
      throw new Error(`Unknown WebView E2E action: ${action}`);
  }
}

export function initWebviewE2eBridge(): void {
  if (typeof window === 'undefined') return;

  const originalError = console.error.bind(console);
  console.error = (...args: unknown[]): void => {
    originalError(...args);
    postToHost({ kind: 'log', level: 'error', message: formatArgs(args) });
  };

  window.addEventListener('error', (event: ErrorEvent) => {
    postToHost({ kind: 'log', level: 'error', message: event.message || 'WebView window error' });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
    postToHost({ kind: 'log', level: 'error', message: `Unhandled rejection: ${reason}` });
  });

  window.addEventListener('message', (event: MessageEvent) => {
    const msg = readMessage(event);
    if (!isRecord(msg) || msg.channel !== E2E_CHANNEL || msg.kind !== 'cmd' || typeof msg.id !== 'string') {
      return;
    }
    const action = typeof msg.action === 'string' ? msg.action : '';
    const payload = isRecord(msg.payload) ? msg.payload : {};
    try {
      const data = handleAction(action, payload);
      postToHost({ kind: 'resp', id: msg.id, ok: true, data });
    } catch (error: unknown) {
      postToHost({
        kind: 'resp',
        id: msg.id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
}
