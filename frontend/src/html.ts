export function escapeHtml(value: string) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function query<T extends Element>(selector: string) {
  const node = document.querySelector<T>(selector);
  if (!node) {
    throw new Error(`Missing required node: ${selector}`);
  }
  return node;
}

export type CancelableFn = (() => void) & { cancel: () => void };

export function debounce(callback: () => void | Promise<void>, delayMs: number): CancelableFn {
  let timeoutId: number | null = null;
  const scheduled = (() => {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }

    timeoutId = window.setTimeout(() => {
      timeoutId = null;
      void callback();
    }, delayMs);
  }) as CancelableFn;

  scheduled.cancel = () => {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
      timeoutId = null;
    }
  };

  return scheduled;
}

export function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

export function installCoverImageFallback() {
  document.addEventListener(
    "error",
    (event) => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement) || !image.dataset.coverFallback) {
        return;
      }
      const fallback = document.createElement("div");
      fallback.className = image.dataset.coverFallback;
      const text = image.dataset.coverFallbackText ?? "";
      if (text) {
        fallback.textContent = text;
      } else {
        fallback.setAttribute("aria-hidden", "true");
      }
      image.replaceWith(fallback);
    },
    true,
  );
}

const DEFAULT_EXTERNAL_PROTOCOLS: ReadonlySet<string> = new Set(["https:", "http:"]);

export function safeExternalUrl(
  value: string | null | undefined,
  allowedProtocols: ReadonlySet<string> = DEFAULT_EXTERNAL_PROTOCOLS,
) {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);
    return allowedProtocols.has(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}
