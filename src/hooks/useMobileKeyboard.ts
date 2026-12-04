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
    let sawViewportShrinkDuringFocus = false;

    const compute = () => {
      const w = window.innerWidth;
      const isMobile = w < 768;
      const vv = window.visualViewport;
      const vvHeight = Math.round(vv?.height ?? window.innerHeight);
      const vvTop = Math.round(vv?.offsetTop ?? 0);

      // Reset baseline when orientation changes or width shifts substantially
      if (Math.abs(w - lastWidth) > 80) {
        lastWidth = w;
        baselineHeight = Math.max(window.innerHeight, vvHeight);
        sawViewportShrinkDuringFocus = false;
      } else if (!isEditableKeyboardElement(document.activeElement)) {
        baselineHeight = Math.max(baselineHeight, window.innerHeight, vvHeight);
        sawViewportShrinkDuringFocus = false;
      }

      const activeIsEditable = isEditableKeyboardElement(document.activeElement);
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
        window.setTimeout(() => {
          try {
            target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          } catch {
            // ignore scrollIntoView errors on detached elements
          }
        }, 220);
      }
    };

    const onFocusOut = () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        sawViewportShrinkDuringFocus = false;
        compute();
      }, 120);
    };

    const onOrientationChange = () => {
      window.setTimeout(() => {
        baselineHeight = Math.max(window.innerHeight, window.visualViewport?.height ?? 0);
        lastWidth = window.innerWidth;
        compute();
      }, 180);
    };

    compute();
    window.addEventListener('resize', compute);
    window.addEventListener('orientationchange', onOrientationChange);
    window.visualViewport?.addEventListener('resize', compute);
    window.visualViewport?.addEventListener('scroll', compute);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      document.documentElement.classList.remove('keyboard-open');
      window.removeEventListener('resize', compute);
      window.removeEventListener('orientationchange', onOrientationChange);
      window.visualViewport?.removeEventListener('resize', compute);
      window.visualViewport?.removeEventListener('scroll', compute);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  return state;
}
