// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { HostFocusResult } from '@core/types';

export interface WindowFocusRecoveryOptions {
  requestHostFocus: () => Promise<HostFocusResult>;
  win?: Window;
  doc?: Document;
  cooldownMs?: number;
  retryDelayMs?: number;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'hidden',
  'button',
  'submit',
  'reset',
  'image',
  'checkbox',
  'radio',
  'range',
  'file',
  'color',
]);

const EDITABLE_SELECTOR = 'textarea, input, select, [contenteditable="true"], [contenteditable=""]';

function isDisabledElement(el: HTMLElement): boolean {
  return 'disabled' in el && Boolean((el as HTMLInputElement).disabled);
}

function isEditableControl(el: Element | null): el is HTMLElement {
  if (!el || typeof (el as HTMLElement).focus !== 'function') return false;
  const htmlEl = el as HTMLElement;
  if (isDisabledElement(htmlEl)) return false;
  const tag = htmlEl.tagName.toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((htmlEl as HTMLInputElement).type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  const contentEditable = htmlEl.getAttribute('contenteditable');
  return contentEditable === '' || contentEditable === 'true';
}

export function findEditableTarget(target: EventTarget | null): HTMLElement | null {
  if (!target || typeof target !== 'object') return null;
  let element: Element | null = null;
  if ('closest' in target && typeof (target as Element).closest === 'function') {
    element = target as Element;
  } else if ('parentElement' in target) {
    element = (target as Node).parentElement;
  }
  if (!element) return null;

  const direct = element.closest(EDITABLE_SELECTOR);
  if (isEditableControl(direct)) return direct;

  const label = element.closest('label');
  if (label && 'control' in label) {
    const control = (label as HTMLLabelElement).control;
    if (isEditableControl(control)) return control;
  }
  return null;
}

export function installWindowFocusRecovery(options: WindowFocusRecoveryOptions): () => void {
  const win = options.win ?? (typeof window !== 'undefined' ? window : undefined);
  const doc = options.doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!win || !doc) return () => {};

  const cooldownMs = options.cooldownMs ?? 120;
  const retryDelayMs = options.retryDelayMs ?? 45;

  let nativeFocusLost = typeof doc.hasFocus === 'function' ? !doc.hasFocus() : false;
  let pointerLeftPanel = false;
  let inFlight: Promise<HostFocusResult> | null = null;
  let lastRequestAt = -Infinity;
  let interactionSeq = 0;
  let pendingTarget: HTMLElement | null = null;
  let rebindPendingTarget = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const clearRetryTimer = (): void => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const focusWindowSafely = (): void => {
    if (typeof win.focus === 'function') {
      try { win.focus(); } catch { /* ignore */ }
    }
  };

  const applyPendingFocus = (seq: number): void => {
    const target = pendingTarget;
    if (seq !== interactionSeq || !target) return;
    if (!target.isConnected || isDisabledElement(target)) {
      pendingTarget = null;
      return;
    }
    const control = target as HTMLInputElement | HTMLTextAreaElement;
    let selectionStart: number | null = null;
    let selectionEnd: number | null = null;
    let selectionDirection: 'forward' | 'backward' | 'none' | null = null;
    const shouldRebind = rebindPendingTarget;
    rebindPendingTarget = false;
    if (shouldRebind && doc.activeElement === target && typeof target.blur === 'function' &&
        target.getAttribute('aria-controls') === null) {
      // WebView2 can retain the DOM focus without routing keyboard input to the control.
      try {
        selectionStart = control.selectionStart;
        selectionEnd = control.selectionEnd;
        selectionDirection = control.selectionDirection;
      } catch { /* Selection is unavailable on some controls. */ }
      try { target.blur(); } catch { /* Attempt to focus even if blur fails. */ }
    }
    try {
      target.focus({ preventScroll: true });
    } catch {
      try { target.focus(); } catch { /* ignore */ }
    }
    if (typeof selectionStart === 'number' && typeof selectionEnd === 'number') {
      try { control.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined); } catch { /* ignore */ }
    }
  };

  const scheduleFocusRestore = (seq: number, target: HTMLElement | null, shouldRebind: boolean): void => {
    if (seq !== interactionSeq) return;
    focusWindowSafely();
    if (!target) return;
    pendingTarget = target;
    rebindPendingTarget = shouldRebind;
    applyPendingFocus(seq);
    clearRetryTimer();
    retryTimer = setTimeout(() => {
      retryTimer = null;
      focusWindowSafely();
      applyPendingFocus(seq);
      if (seq === interactionSeq) pendingTarget = null;
    }, retryDelayMs);
  };

  const onBlur = (): void => {
    nativeFocusLost = true;
  };

  const onFocusOut = (): void => {
    if (!inFlight && typeof doc.hasFocus === 'function' && !doc.hasFocus()) {
      nativeFocusLost = true;
    }
  };

  const onFocus = (): void => {
    // WebView2 can report focus before the click that reactivates Photoshop.
    if (pendingTarget) applyPendingFocus(interactionSeq);
  };

  const onVisibilityChange = (): void => {
    if (doc.hidden) nativeFocusLost = true;
  };

  const onMouseLeave = (): void => {
    pointerLeftPanel = true;
  };

  const onPointerDown = (event: Event): void => {
    interactionSeq += 1;
    const seq = interactionSeq;
    clearRetryTimer();
    pendingTarget = null;

    const docHasFocus = typeof doc.hasFocus === 'function' ? doc.hasFocus() : !nativeFocusLost;
    const needsFocus = nativeFocusLost || pointerLeftPanel || !docHasFocus;
    if (!needsFocus) return;

    const editable = findEditableTarget(event.target);
    const shouldRebind = nativeFocusLost || !docHasFocus;
    const restoreFocus = (): void => scheduleFocusRestore(seq, editable, shouldRebind);

    const now = Date.now();
    if (inFlight) {
      void inFlight.then(restoreFocus);
      return;
    }
    if (now - lastRequestAt < cooldownMs) {
      restoreFocus();
      return;
    }

    lastRequestAt = now;
    let request: Promise<HostFocusResult>;
    try {
      request = options.requestHostFocus();
    } catch (error) {
      request = Promise.reject(error);
    }
    const req = request
      .catch((): HostFocusResult => ({ focused: false, broughtToFront: false }))
      .then((result) => {
        if (result.focused || result.broughtToFront) {
          nativeFocusLost = false;
          pointerLeftPanel = false;
        }
        return result;
      })
      .finally(() => {
        if (inFlight === req) inFlight = null;
      });
    inFlight = req;
    void req.then(restoreFocus);
  };

  const pointerEventName = 'onpointerdown' in win ? 'pointerdown' : 'mousedown';
  const panel = doc.documentElement;
  win.addEventListener('blur', onBlur);
  win.addEventListener('focus', onFocus);
  doc.addEventListener('focusout', onFocusOut, true);
  doc.addEventListener('visibilitychange', onVisibilityChange);
  panel?.addEventListener('mouseleave', onMouseLeave);
  win.addEventListener(pointerEventName, onPointerDown, true);

  return () => {
    interactionSeq += 1;
    clearRetryTimer();
    pendingTarget = null;
    win.removeEventListener('blur', onBlur);
    win.removeEventListener('focus', onFocus);
    doc.removeEventListener('focusout', onFocusOut, true);
    doc.removeEventListener('visibilitychange', onVisibilityChange);
    panel?.removeEventListener('mouseleave', onMouseLeave);
    win.removeEventListener(pointerEventName, onPointerDown, true);
  };
}
