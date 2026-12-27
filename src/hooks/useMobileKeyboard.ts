import { useEffect, useState } from 'react';

export interface MobileKeyboardState {
  isMobile: boolean;
  isKeyboardOpen: boolean;
  viewportHeight: number;
  viewportTop: number;
}

const NON_KEYBOARD_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'color',
  'range',
  'hidden',
]);

function isEditableKeyboardElement(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return false;
}

function getInitialState(): MobileKeyboardState {
  if (typeof window === 'undefined') {
    return { isMobile: false, isKeyboardOpen: false, viewportHeight: 800, viewportTop: 0 };
  }
  const vv = window.visualViewport;
  return {
    isMobile: window.innerWidth < 768,
    isKeyboardOpen: false,
    viewportHeight: Math.round(vv?.height ?? window.innerHeight),
    viewportTop: Math.round(vv?.offsetTop ?? 0),
  };
}

// Singleton manager so multiple stacked GlassBottomSheets share ONE listener set
// instead of fighting over document.documentElement classes and visualViewport events.
const subscribers = new Set<(next: MobileKeyboardState) => void>();
let currentState: MobileKeyboardState = getInitialState();
let teardownSingleton: (() => void) | null = null;

function notifySubscribers(next: MobileKeyboardState) {
  if (
    currentState.isMobile === next.isMobile &&
    currentState.isKeyboardOpen === next.isKeyboardOpen &&
    currentState.viewportHeight === next.viewportHeight &&
    currentState.viewportTop === next.viewportTop
  ) {
    return;
  }
  currentState = next;
  subscribers.forEach((cb) => cb(next));
}

function startSingleton() {
  if (teardownSingleton || typeof window === 'undefined') return;

  let baselineHeight = Math.max(window.innerHeight, window.visualViewport?.height ?? 0);
  let lastWidth = window.innerWidth;
  let blurTimer: number | null = null;
  let recheckTimer: number | null = null;
  let sawViewportShrinkDuringFocus = false;
  let lastEditableEl: Element | null = null;

  const ensureFocusedFieldVisible = (target: Element | null, vvHeight: number, vvTop: number) => {
    if (!(target instanceof HTMLElement) || !target.isConnected) return;
    if (!isEditableKeyboardElement(target)) return;
    // Never scroll a background sheet when a stacked sheet is open above it
    const activeTopSheet = document.querySelector('[data-glass-sheet-topmost="true"]');
    if (activeTopSheet && !activeTopSheet.contains(target)) {
      return;
    }
    try {
      const rect = target.getBoundingClientRect();
      const visibleTop = vvTop + 16;
      const visibleBottom = vvTop + vvHeight - 20;
      if (rect.bottom > visibleBottom || rect.top < visibleTop) {
        let scrollParent: HTMLElement | null = target.parentElement;
        while (scrollParent && scrollParent !== document.documentElement) {
          const st = window.getComputedStyle(scrollParent);
          const canScrollY =
            (st.overflowY === 'auto' || st.overflowY === 'scroll') &&
            scrollParent.scrollHeight > scrollParent.clientHeight + 4;
          if (canScrollY) {
            const targetCenter = rect.top + rect.height / 2;
            const desiredCenter = vvTop + vvHeight * 0.42;
            scrollParent.scrollTop += targetCenter - desiredCenter;
            break;
          }
          scrollParent = scrollParent.parentElement;
        }
      }
    } catch {
      // ignore scroll errors on detached nodes
    }
  };

  const compute = () => {
    const w = window.innerWidth;
    const isMobile = w < 768;
    const vv = window.visualViewport;
    const rawVvHeight = Math.round(vv?.height ?? window.innerHeight);
    const rawVvTop = Math.round(vv?.offsetTop ?? 0);

    const rawActive = document.activeElement;
    const activeConnected = rawActive && rawActive.isConnected ? rawActive : null;
    const activeIsEditable = isEditableKeyboardElement(activeConnected);

    if (activeIsEditable) {
      lastEditableEl = activeConnected;
    } else {
      lastEditableEl = null;
    }

    if (Math.abs(w - lastWidth) > 80) {
      lastWidth = w;
      baselineHeight = Math.max(window.innerHeight, rawVvHeight);
      sawViewportShrinkDuringFocus = false;
    } else if (!activeIsEditable) {
      baselineHeight = Math.max(baselineHeight, window.innerHeight, rawVvHeight);
      sawViewportShrinkDuringFocus = false;
    }

    const heightShrink = baselineHeight - rawVvHeight;

    if (activeIsEditable && heightShrink > 110) {
      sawViewportShrinkDuringFocus = true;
    }

    const dismissedWhileFocused =
      activeIsEditable && sawViewportShrinkDuringFocus && heightShrink < 55;

    const keyboardOpen =
      isMobile &&
      !dismissedWhileFocused &&
      (heightShrink > 110 || activeIsEditable);

    document.documentElement.classList.toggle('keyboard-open', keyboardOpen);

    if (keyboardOpen && activeIsEditable && activeConnected) {
      ensureFocusedFieldVisible(activeConnected, rawVvHeight, rawVvTop);
    }

    // Prevent Android Chrome URL bar / native <select> jitter when keyboard is closed:
    // ignore sub-24px viewport wobble when keyboard is NOT open.
    const nextViewportHeight =
      !keyboardOpen && Math.abs(currentState.viewportHeight - rawVvHeight) < 24
        ? currentState.viewportHeight
        : rawVvHeight;
    const nextViewportTop = keyboardOpen ? rawVvTop : 0;

    notifySubscribers({
      isMobile,
      isKeyboardOpen: keyboardOpen,
      viewportHeight: nextViewportHeight,
      viewportTop: nextViewportTop,
    });
  };

  const scheduleRecheck = (delayMs = 90) => {
    if (recheckTimer !== null) window.clearTimeout(recheckTimer);
    recheckTimer = window.setTimeout(() => {
      recheckTimer = null;
      compute();
    }, delayMs);
  };

  const onFocusIn = (e: FocusEvent) => {
    if (blurTimer !== null) {
      window.clearTimeout(blurTimer);
      blurTimer = null;
    }
    const target = e.target;
    const targetEditable = target instanceof Element && isEditableKeyboardElement(target);
    if (!targetEditable) {
      // Focus moved from an input to a non-editable control (e.g. Save button during mousedown).
      // Defer keyboard-close recompute so mouseup/click completes on a stationary layout.
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        sawViewportShrinkDuringFocus = false;
        compute();
      }, 120);
      return;
    }
    sawViewportShrinkDuringFocus = false;
    compute();
    if (window.innerWidth < 768 && target instanceof HTMLElement) {
      const vvNow = window.visualViewport;
      ensureFocusedFieldVisible(
        target,
        Math.round(vvNow?.height ?? window.innerHeight),
        Math.round(vvNow?.offsetTop ?? 0)
      );
      window.setTimeout(() => {
        const vvLater = window.visualViewport;
        ensureFocusedFieldVisible(
          target,
          Math.round(vvLater?.height ?? window.innerHeight),
          Math.round(vvLater?.offsetTop ?? 0)
        );
      }, 200);
    }
  };

  const onFocusOut = () => {
    if (blurTimer !== null) window.clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => {
      blurTimer = null;
      sawViewportShrinkDuringFocus = false;
      compute();
    }, 100);
  };

  const onPointerOrNavDismiss = () => {
    if (!isEditableKeyboardElement(document.activeElement)) {
      sawViewportShrinkDuringFocus = false;
      scheduleRecheck(70);
    }
  };

  const onOrientationChange = () => {
    window.setTimeout(() => {
      baselineHeight = Math.max(window.innerHeight, window.visualViewport?.height ?? 0);
      lastWidth = window.innerWidth;
      compute();
    }, 200);
  };

  const observer =
    typeof MutationObserver !== 'undefined' && document.body
      ? new MutationObserver(() => {
          if (lastEditableEl && !lastEditableEl.isConnected) {
            lastEditableEl = null;
            sawViewportShrinkDuringFocus = false;
            compute();
          }
        })
      : null;

  if (observer && document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  compute();
  window.addEventListener('resize', compute);
  window.addEventListener('orientationchange', onOrientationChange);
  window.addEventListener('popstate', onPointerOrNavDismiss);
  window.visualViewport?.addEventListener('resize', compute);
  window.visualViewport?.addEventListener('scroll', compute);
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('focusout', onFocusOut);
  document.addEventListener('pointerup', onPointerOrNavDismiss, true);

  teardownSingleton = () => {
    if (blurTimer !== null) window.clearTimeout(blurTimer);
    if (recheckTimer !== null) window.clearTimeout(recheckTimer);
    observer?.disconnect();
    document.documentElement.classList.remove('keyboard-open');
    window.removeEventListener('resize', compute);
    window.removeEventListener('orientationchange', onOrientationChange);
    window.removeEventListener('popstate', onPointerOrNavDismiss);
    window.visualViewport?.removeEventListener('resize', compute);
    window.visualViewport?.removeEventListener('scroll', compute);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('focusout', onFocusOut);
    document.removeEventListener('pointerup', onPointerOrNavDismiss, true);
    teardownSingleton = null;
  };
}

/**
 * Singleton mobile keyboard & visualViewport tracker.
 * Prevents multiple stacked bottom sheets from attaching competing listeners
 * or fighting over viewport height/top on Android Chrome and iOS Safari.
 */
export function useMobileKeyboard(): MobileKeyboardState {
  const [state, setState] = useState<MobileKeyboardState>(() => currentState);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    startSingleton();
    subscribers.add(setState);
    setState(currentState);
    return () => {
      subscribers.delete(setState);
      if (subscribers.size === 0 && teardownSingleton) {
        teardownSingleton();
      }
    };
  }, []);

  return state;
}
