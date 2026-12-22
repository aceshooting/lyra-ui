import { finiteDuration } from './numbers.js';

const DEFAULT_REVOKE_DELAY_MS = 5000;

/**
 * Triggers a browser download of `href` (an object or data URL) as `filename` through a temporary
 * anchor in `ownerDocument`'s realm.
 */
export function downloadUrl(href: string, filename: string, ownerDocument: Document = document): void {
  if (!ownerDocument.defaultView) throw new Error('Cannot start a download without a browsing context.');
  const a = ownerDocument.createElement('a');
  a.href = href;
  a.download = filename;
  a.click();
}

/** What `downloadBlob` accepts: text, bytes, or a `Blob`/`File` the application already built. */
export type DownloadContent = string | ArrayBuffer | ArrayBufferView<ArrayBuffer> | Blob;

/**
 * Triggers a browser download of `content` as `filename` in `ownerDocument`'s realm. `mime` sets the
 * file type; for a `Blob` it may be omitted to keep the Blob's own type. `options.revokeDelayMs`
 * overrides the 5000 ms delay before revoking the temporary object URL (non-finite values fall back
 * to 5000 ms; finite values clamp to `[0, MAX_TIMEOUT_MS]`).
 */
export function downloadBlob(
  content: DownloadContent,
  filename: string,
  mime?: string,
  ownerDocument: Document = document,
  options?: { readonly revokeDelayMs?: number | undefined },
): void {
  const view = ownerDocument.defaultView;
  if (!view) throw new Error('Cannot start a download without a browsing context.');
  const own = typeof content === 'object' && 'size' in content && typeof content.type === 'string' ? content.type : '';
  const blob = new view.Blob([content], { type: mime ?? own });
  const url = view.URL.createObjectURL(blob);
  const revokeDelayMs = typeof options?.revokeDelayMs === 'number'
    ? finiteDuration(options.revokeDelayMs, DEFAULT_REVOKE_DELAY_MS)
    : DEFAULT_REVOKE_DELAY_MS;
  try {
    downloadUrl(url, filename, ownerDocument);
  } finally {
    // Deferred revoke: Safari can cancel the download if the URL is revoked immediately.
    view.setTimeout(() => view.URL.revokeObjectURL(url), revokeDelayMs);
  }
}
