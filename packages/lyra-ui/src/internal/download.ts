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

/** Triggers a browser download of `content` as `filename` in `ownerDocument`'s realm. */
export function downloadBlob(
  content: string | ArrayBuffer,
  filename: string,
  mime: string,
  ownerDocument: Document = document,
): void {
  const view = ownerDocument.defaultView;
  if (!view) throw new Error('Cannot start a download without a browsing context.');
  const blob = new view.Blob([content], { type: mime });
  const url = view.URL.createObjectURL(blob);
  try {
    downloadUrl(url, filename, ownerDocument);
  } finally {
    // Deferred revoke: Safari can cancel the download if the URL is revoked immediately.
    view.setTimeout(() => view.URL.revokeObjectURL(url), 5000);
  }
}
