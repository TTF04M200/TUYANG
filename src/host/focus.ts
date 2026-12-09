// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import type { HostFocusResult } from '@core/types';
import photoshop from 'photoshop';

export interface FocusableHostWebview extends HTMLElement {
  postMessage(message: unknown, targetOrigin?: string): void;
}

const FOLLOW_UP_FOCUS_DELAYS_MS = [35, 120];

let inFlight: Promise<HostFocusResult> | null = null;
let followUpTimers: ReturnType<typeof setTimeout>[] = [];

function focusElementSafely(target: { focus?: () => void } | null | undefined): boolean {
  if (!target || typeof target.focus !== 'function') return false;
  try {
    target.focus();
    return true;
  } catch {
    return false;
  }
}

export function focusHostWindow(
  getWebview: () => FocusableHostWebview | null,
): Promise<HostFocusResult> {
  inFlight ??= activateHostWindow(getWebview).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function activateHostWindow(
  getWebview: () => FocusableHostWebview | null,
): Promise<HostFocusResult> {
  for (const timer of followUpTimers) clearTimeout(timer);
  followUpTimers = [];

  let broughtToFront = false;
  const psApp = photoshop.app as { bringToFront?: () => void | Promise<void> } | undefined;

  if (psApp && typeof psApp.bringToFront === 'function') {
    try {
      if (typeof photoshop.core?.executeAsModal === 'function') {
        await photoshop.core.executeAsModal(async () => psApp.bringToFront?.(), {
          commandName: '激活 Photoshop',
        });
      } else {
        await psApp.bringToFront();
      }
      broughtToFront = true;
    } catch {
      // Ignore modal or host-state rejections so UI interactions never fail.
    }
  }

  const hostWindowFocused =
    typeof window !== 'undefined' && focusElementSafely(window as unknown as { focus?: () => void });
  const webviewFocused = focusElementSafely(getWebview());

  // Windows can finish WM_ACTIVATE after bringToFront() returns.
  followUpTimers = FOLLOW_UP_FOCUS_DELAYS_MS.map((delay) =>
    setTimeout(() => focusElementSafely(getWebview()), delay),
  );

  return {
    focused: webviewFocused || hostWindowFocused || broughtToFront,
    broughtToFront,
  };
}
