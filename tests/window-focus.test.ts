import { describe, expect, it, vi } from 'vitest';
import type { HostFocusResult } from '../src/core/types';
import { installWindowFocusRecovery } from '../src/webview/core/window-focus';

interface FakeElement {
  tagName: string;
  type?: string;
  disabled?: boolean;
  isConnected: boolean;
  focusedCount: number;
  focus: ReturnType<typeof vi.fn>;
  getAttribute: (name: string) => string | null;
  closest: (selector: string) => FakeElement | null;
  control?: FakeElement | null;
}

function createFakeControl(
  tagName: string,
  opts: { type?: string; disabled?: boolean; contentEditable?: string; ariaControls?: string; control?: FakeElement | null } = {},
): FakeElement {
  const el: FakeElement = {
    tagName,
    type: opts.type,
    disabled: opts.disabled ?? false,
    isConnected: true,
    focusedCount: 0,
    focus: vi.fn(() => {
      el.focusedCount += 1;
    }),
    getAttribute(name: string) {
      if (name === 'aria-controls') return opts.ariaControls ?? null;
      if (name === 'contenteditable') return opts.contentEditable ?? null;
      return null;
    },
    closest(selector: string) {
      const upper = tagName.toUpperCase();
      if (selector === 'label') return upper === 'LABEL' ? el : null;
      if (upper === 'TEXTAREA' || upper === 'INPUT' || upper === 'SELECT' || opts.contentEditable === 'true' || opts.contentEditable === '') {
        return el;
      }
      return null;
    },
    control: opts.control ?? null,
  };
  return el;
}

function createFakeEnv(initialHasFocus: boolean) {
  let hasFocus = initialHasFocus;
  const winListeners = new Map<string, Set<(event: Event) => void>>();
  const docListeners = new Map<string, Set<(event: Event) => void>>();

  const win = {
    onpointerdown: null,
    focus: vi.fn(),
    addEventListener(type: string, fn: (event: Event) => void) {
      const set = winListeners.get(type) ?? new Set();
      set.add(fn);
      winListeners.set(type, set);
    },
    removeEventListener(type: string, fn: (event: Event) => void) {
      winListeners.get(type)?.delete(fn);
    },
    emit(type: string, event: Partial<Event> = {}) {
      for (const fn of winListeners.get(type) ?? []) fn(event as Event);
    },
  };

  const doc = {
    documentElement: new EventTarget(),
    hidden: false,
    activeElement: null as FakeElement | null,
    hasFocus: () => hasFocus,
    addEventListener(type: string, fn: (event: Event) => void) {
      const set = docListeners.get(type) ?? new Set();
      set.add(fn);
      docListeners.set(type, set);
    },
    removeEventListener(type: string, fn: (event: Event) => void) {
      docListeners.get(type)?.delete(fn);
    },
    setHasFocus(value: boolean) {
      hasFocus = value;
    },
    emit(type: string, event: Partial<Event> = {}) {
      for (const fn of docListeners.get(type) ?? []) fn(event as Event);
    },
  };

  return { win, doc };
}

describe('WebView window focus recovery', () => {
  it.each(['focus before pointerdown', 'mouseleave without blur'] as const)(
    'activates Photoshop and restores input focus after %s',
    async (scenario) => {
      vi.useFakeTimers();
      const { win, doc } = createFakeEnv(true);
      const requestHostFocus = vi.fn(async (): Promise<HostFocusResult> => ({
        focused: true,
        broughtToFront: true,
      }));
      const cleanup = installWindowFocusRecovery({
        requestHostFocus,
        win: win as unknown as Window,
        doc: doc as unknown as Document,
      });

      try {
        const input = createFakeControl('TEXTAREA');
        if (scenario === 'focus before pointerdown') {
          doc.setHasFocus(false);
          win.emit('blur');
          doc.setHasFocus(true);
          win.emit('focus');
        } else {
          doc.documentElement.dispatchEvent(new Event('mouseleave'));
        }
        win.emit('pointerdown', { target: input as unknown as EventTarget });

        expect(requestHostFocus).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(50);
        expect(input.focus).toHaveBeenCalledWith({ preventScroll: true });
      } finally {
        cleanup();
        vi.useRealTimers();
      }
    },
  );

  it('activates host window and restores textarea focus after switching back from another app', async () => {
    vi.useFakeTimers();
    try {
      const { win, doc } = createFakeEnv(true);
      const requestHostFocus = vi.fn(async (): Promise<HostFocusResult> => {
        doc.setHasFocus(true);
        return { focused: true, broughtToFront: true };
      });
      const cleanup = installWindowFocusRecovery({
        requestHostFocus,
        win: win as unknown as Window,
        doc: doc as unknown as Document,
        cooldownMs: 100,
        retryDelayMs: 40,
      });

      const promptInput = createFakeControl('TEXTAREA');

      // Already focused: clicking input should not disrupt focus or call host RPC
      win.emit('pointerdown', { target: promptInput as unknown as EventTarget });
      expect(requestHostFocus).not.toHaveBeenCalled();

      // User switches to another app -> Photoshop & WebView lose focus
      doc.setHasFocus(false);
      win.emit('blur');

      // User clicks directly into the prompt textarea
      win.emit('pointerdown', { target: promptInput as unknown as EventTarget });
      expect(requestHostFocus).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(50);
      expect(win.focus).toHaveBeenCalled();
      expect(promptInput.focus).toHaveBeenCalledWith({ preventScroll: true });

      cleanup();
    } finally {
      vi.useRealTimers();
    }
  });

  it('activates host window when clicking non-input buttons while unfocused and resolves label controls', async () => {
    vi.useFakeTimers();
    try {
      const { win, doc } = createFakeEnv(false);
      const requestHostFocus = vi.fn(async (): Promise<HostFocusResult> => ({
        focused: true,
        broughtToFront: true,
      }));
      const cleanup = installWindowFocusRecovery({
        requestHostFocus,
        win: win as unknown as Window,
        doc: doc as unknown as Document,
        cooldownMs: 100,
        retryDelayMs: 30,
      });

      const button = createFakeControl('BUTTON');
      win.emit('pointerdown', { target: button as unknown as EventTarget });
      expect(requestHostFocus).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(120);
      expect(button.focus).not.toHaveBeenCalled();

      const linkedInput = createFakeControl('INPUT', { type: 'text' });
      const label = createFakeControl('LABEL', { control: linkedInput });
      win.emit('pointerdown', { target: label as unknown as EventTarget });
      expect(requestHostFocus).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(40);
      expect(linkedInput.focus).toHaveBeenCalledWith({ preventScroll: true });

      cleanup();
    } finally {
      vi.useRealTimers();
    }
  });

  it('restores keyboard focus and selection after focusout without a window blur', async () => {
    vi.useFakeTimers();
    try {
      const { win, doc } = createFakeEnv(true);
      const input = Object.assign(createFakeControl('INPUT', { type: 'text' }), {
        selectionStart: 2,
        selectionEnd: 5,
        blur() {
          doc.activeElement = null;
          input.selectionStart = input.selectionEnd = 0;
        },
        setSelectionRange(start: number, end: number) {
          input.selectionStart = start;
          input.selectionEnd = end;
        },
      });
      doc.activeElement = input;
      const bindKeyboard = vi.fn();
      input.focus.mockImplementation(() => {
        if (doc.activeElement === input) return;
        doc.activeElement = input;
        bindKeyboard();
      });
      const requestHostFocus = vi.fn(async (): Promise<HostFocusResult> => ({
        focused: true,
        broughtToFront: true,
      }));
      const cleanup = installWindowFocusRecovery({
        requestHostFocus,
        win: win as unknown as Window,
        doc: doc as unknown as Document,
      });

      doc.setHasFocus(false);
      doc.emit('focusout', { target: input as unknown as EventTarget });
      // WebView2 can report document focus again while the input still lacks keyboard focus.
      doc.setHasFocus(true);
      win.emit('pointerdown', { target: input as unknown as EventTarget });

      expect(requestHostFocus).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(50);
      expect(doc.activeElement).toBe(input);
      expect(bindKeyboard).toHaveBeenCalled();
      expect([input.selectionStart, input.selectionEnd]).toEqual([2, 5]);
      cleanup();
    } finally {
      vi.useRealTimers();
    }
  });

  it('restores focus without blurring an input that controls an open mention menu', async () => {
    vi.useFakeTimers();
    const { win, doc } = createFakeEnv(false);
    const input = Object.assign(createFakeControl('TEXTAREA', { ariaControls: 'mention-menu' }), {
      blur: vi.fn(),
    });
    doc.activeElement = input;
    const cleanup = installWindowFocusRecovery({
      requestHostFocus: async () => ({ focused: true, broughtToFront: true }),
      win: win as unknown as Window,
      doc: doc as unknown as Document,
    });

    try {
      win.emit('pointerdown', { target: input as unknown as EventTarget });
      doc.setHasFocus(true);
      await vi.advanceTimersByTimeAsync(50);

      expect(input.focus).toHaveBeenCalled();
      expect(input.blur).not.toHaveBeenCalled();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('coalesces overlapping clicks to the latest connected input and survives host errors', async () => {
    vi.useFakeTimers();
    try {
      const { win, doc } = createFakeEnv(false);
      let resolveFirst!: (val: HostFocusResult) => void;
      const requestHostFocus = vi.fn(
        () => new Promise<HostFocusResult>((resolve) => { resolveFirst = resolve; }),
      );
      const cleanup = installWindowFocusRecovery({
        requestHostFocus,
        win: win as unknown as Window,
        doc: doc as unknown as Document,
        cooldownMs: 100,
        retryDelayMs: 30,
      });

      const firstInput = createFakeControl('INPUT', { type: 'text' });
      const secondInput = createFakeControl('INPUT', { type: 'password' });

      win.emit('pointerdown', { target: firstInput as unknown as EventTarget });
      win.emit('pointerdown', { target: secondInput as unknown as EventTarget });
      expect(requestHostFocus).toHaveBeenCalledTimes(1);

      resolveFirst({ focused: true, broughtToFront: true });
      await vi.advanceTimersByTimeAsync(40);
      expect(firstInput.focus).not.toHaveBeenCalled();
      expect(secondInput.focus).toHaveBeenCalledWith({ preventScroll: true });

      // Disconnected input and rejected host RPC must not throw
      await vi.advanceTimersByTimeAsync(120);
      requestHostFocus.mockRejectedValueOnce(new Error('Modal active'));
      const detached = createFakeControl('TEXTAREA');
      detached.isConnected = false;
      win.emit('pointerdown', { target: detached as unknown as EventTarget });
      await vi.advanceTimersByTimeAsync(40);
      expect(detached.focus).not.toHaveBeenCalled();

      cleanup();
    } finally {
      vi.useRealTimers();
    }
  });
});
