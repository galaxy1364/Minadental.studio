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

/**
 * Tracks mobile soft-keyboard state and exact visualViewport dimensions across
 * iOS Safari/PWA (where innerHeight stays fixed while visualViewport shrinks) and
 * Android Chrome/WebView/APK.
 */
export function useMobileKeyboard(): MobileKeyboardState {
  const [state, setState] = useState<MobileKeyboardState>(() => {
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
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let baselineHeight = Math.max(window.innerHeight, window.visualViewport?.height ?? 0);
    let lastWidth = window.innerWidth;
    let blurTimer: number | null = null;
    let recheckTimer: number | null = null;
    let sawViewportShrinkDuringFocus = false;
    let lastEditableEl: Element | null = null;

    const ensureFocusedFieldVisible = (target: Element | null, vvHeight: number, vvTop: number) => {
      if (!(target instanceof HTMLElement) || !target.isConnected) return;
      if (!isEditableKeyboardElement(target)) return;
      try {
        const rect = target.getBoundingClientRect();
        const visibleTop = vvTop + 12;
        const visibleBottom = vvTop + vvHeight - 16;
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
          target.scrollIntoView({ block: 'center', behavior: 'auto' });
        }
      } catch {
        // ignore scroll errors on detached nodes
      }
    };

    const compute = () => {
      const w = window.innerWidth;
      const isMobile = w < 768;
      const vv = window.visualViewport;
      const vvHeight = Math.round(vv?.height ?? window.innerHeight);
      const vvTop = Math.round(vv?.offsetTop ?? 0);

      const rawActive = document.activeElement;
      const activeConnected = rawActive && rawActive.isConnected ? rawActive : null;
      const activeIsEditable = isEditableKeyboardElement(activeConnected);

      if (activeIsEditable) {
        lastEditableEl = activeConnected;
      } else {
        lastEditableEl = null;
      }

      // Reset baseline when orientation changes or width shifts substantially
      if (Math.abs(w - lastWidth) > 80) {
        lastWidth = w;
        baselineHeight = Math.max(window.innerHeight, vvHeight);
        sawViewportShrinkDuringFocus = false;
      } else if (!activeIsEditable) {
        baselineHeight = Math.max(baselineHeight, window.innerHeight, vvHeight);
        sawViewportShrinkDuringFocus = false;
      }

      const heightShrink = baselineHeight - vvHeight;

      if (activeIsEditable && heightShrink > 100) {
        sawViewportShrinkDuringFocus = true;
      }

      // If keyboard previously shrank the viewport and then restored (e.g. Android Back button),
      // treat keyboard as closed even if input still holds focus.
      const dismissedWhileFocused =
        activeIsEditable && sawViewportShrinkDuringFocus && heightShrink < 50;

      const keyboardOpen =
        isMobile &&
        !dismissedWhileFocused &&
        (heightShrink > 100 || activeIsEditable);

      document.documentElement.classList.toggle('keyboard-open', keyboardOpen);

      if (keyboardOpen && activeIsEditable && activeConnected) {
        ensureFocusedFieldVisible(activeConnected, vvHeight, vvTop);
      }

      setState((prev) => {
        if (
          prev.isMobile === isMobile &&
          prev.isKeyboardOpen === keyboardOpen &&
          prev.viewportHeight === vvHeight &&
          prev.viewportTop === vvTop
        ) {
          return prev;
        }
        return {
          isMobile,
          isKeyboardOpen: keyboardOpen,
          viewportHeight: vvHeight,
          viewportTop: vvTop,
        };
      });
    };

    const scheduleRecheck = (delayMs = 80) => {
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
      sawViewportShrinkDuringFocus = false;
      compute();
      const target = e.target;
      if (
        window.innerWidth < 768 &&
        target instanceof HTMLElement &&
        isEditableKeyboardElement(target)
      ) {
        const vvNow = window.visualViewport;
        ensureFocusedFieldVisible(target, Math.round(vvNow?.height ?? window.innerHeight), Math.round(vvNow?.offsetTop ?? 0));
        window.setTimeout(() => {
          const vvLater = window.visualViewport;
          ensureFocusedFieldVisible(target, Math.round(vvLater?.height ?? window.innerHeight), Math.round(vvLater?.offsetTop ?? 0));
        }, 180);
      }
    };

    const onFocusOut = () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        sawViewportShrinkDuringFocus = false;
        compute();
      }, 90);
    };

    const onPointerOrNavDismiss = () => {
      if (!isEditableKeyboardElement(document.activeElement)) {
        sawViewportShrinkDuringFocus = false;
        scheduleRecheck(60);
      }
    };

    const onOrientationChange = () => {
      window.setTimeout(() => {
        baselineHeight = Math.max(window.innerHeight, window.visualViewport?.height ?? 0);
        lastWidth = window.innerWidth;
        compute();
      }, 180);
    };

    // Browsers do NOT fire focusout when a focused input unmounts on route/sheet change.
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

    return () => {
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
    };
  }, []);

  return state;
}
