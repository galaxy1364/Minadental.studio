import { triggerHaptic } from './haptics';

export interface AutoAdvanceStep {
  id: string;
  isFilled: boolean;
  /** Optional custom action to open a picker modal or focus a custom widget */
  onActivate?: () => void;
  /** Optional CSS selector or data-step-id to focus & highlight */
  stepSelector?: string;
}

/**
 * Smoothly scrolls a target element into view, briefly highlights it with a soft pulse ring,
 * and focuses it so the clinician/secretary immediately lands on the next required field.
 */
export function focusAndHighlightElement(el: HTMLElement | null): void {
  if (!el || typeof window === 'undefined') return;
  try {
    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  } catch {
    // ignore scroll errors in restricted viewports
  }
  const prevBoxShadow = el.style.boxShadow;
  const prevTransition = el.style.transition;
  el.style.transition = 'box-shadow 220ms ease';
  el.style.boxShadow = '0 0 0 3px rgba(99, 102, 241, 0.35)';
  window.setTimeout(() => {
    el.style.boxShadow = prevBoxShadow;
    el.style.transition = prevTransition;
  }, 750);

  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLButtonElement
  ) {
    el.focus({ preventScroll: true });
  } else {
    const focusable = el.querySelector<HTMLElement>(
      'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])'
    );
    focusable?.focus({ preventScroll: true });
  }
}

/**
 * Guided sequential step auto-advancer:
 * After the user selects a value in `currentStepId`, waits briefly for any closing modal/picker
 * transition and automatically moves to the NEXT unfilled required step in order.
 */
export function advanceToNextRequiredStep(
  steps: AutoAdvanceStep[],
  currentStepId: string,
  delayMs = 150
): void {
  if (typeof window === 'undefined') return;
  const currentIdx = steps.findIndex((s) => s.id === currentStepId);
  if (currentIdx === -1) return;

  const nextUnfilled = steps.slice(currentIdx + 1).find((s) => !s.isFilled);
  if (!nextUnfilled) return;

  window.setTimeout(() => {
    triggerHaptic('selection');
    if (nextUnfilled.onActivate) {
      nextUnfilled.onActivate();
      return;
    }
    if (nextUnfilled.stepSelector) {
      const target = document.querySelector<HTMLElement>(nextUnfilled.stepSelector);
      focusAndHighlightElement(target);
    }
  }, delayMs);
}

/**
 * Generic DOM-driven auto-advance for forms with native `<select>` / `<input>` / button fields.
 * Finds the next empty control inside the same form/sheet container after `currentTarget`
 * and smoothly scrolls, highlights, and focuses it.
 */
export function advanceToNextEmptyControl(
  currentTarget: HTMLElement | null,
  delayMs = 90
): void {
  if (!currentTarget || typeof window === 'undefined') return;
  const container =
    currentTarget.closest('form') ||
    currentTarget.closest('[data-auto-advance-scope]') ||
    currentTarget.closest('[role="dialog"]') ||
    currentTarget.parentElement?.parentElement;
  if (!container) return;

  const controls = Array.from(
    container.querySelectorAll<HTMLElement>(
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [data-required-trigger="true"]:not([disabled])'
    )
  ).filter((node) => {
    const style = window.getComputedStyle(node);
    return style.display !== 'none' && style.visibility !== 'hidden' && node.offsetParent !== null;
  });

  const idx = controls.indexOf(currentTarget);
  if (idx === -1) return;

  const isControlEmpty = (node: HTMLElement): boolean => {
    if (node.dataset.requiredFilled === 'false') return true;
    if (node.dataset.requiredFilled === 'true') return false;
    if (node instanceof HTMLSelectElement) return !node.value || node.value === '';
    if (node instanceof HTMLInputElement) {
      const v = node.value.trim();
      return v === '' || v === '0' || v === '۰';
    }
    if (node instanceof HTMLTextAreaElement) return node.value.trim() === '';
    return false;
  };

  // Prefer the next empty required control first; otherwise next empty control in form order
  const after = controls.slice(idx + 1);
  const nextTarget =
    after.find((c) => (c.hasAttribute('required') || c.dataset.requiredField === 'true') && isControlEmpty(c)) ||
    after.find((c) => isControlEmpty(c));

  if (!nextTarget) return;

  window.setTimeout(() => {
    triggerHaptic('selection');
    focusAndHighlightElement(nextTarget);
  }, delayMs);
}
