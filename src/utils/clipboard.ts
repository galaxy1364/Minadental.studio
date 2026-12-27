/**
 * Safe cross-platform clipboard copy helper for browsers, PWAs,
 * Android WebView, and iOS WKWebView where navigator.clipboard may be blocked.
 * Never throws and never fakes success when copy actually fails.
 */
export async function copyTextSafely(text: string): Promise<boolean> {
  const value = String(text ?? '');
  if (!value) return false;

  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to legacy textarea execCommand fallback
    }
  }

  if (typeof document === 'undefined' || !document.body) return false;
  let ta: HTMLTextAreaElement | null = null;
  try {
    ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, value.length);
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    return Boolean(ok);
  } catch {
    return false;
  } finally {
    if (ta && ta.parentNode) {
      ta.parentNode.removeChild(ta);
    }
  }
}
