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
  const a = ownerDocument.createElement('a');
  a.href = url;
  a.download = filename;
  try {
    a.click();
  } finally {
    // Deferred revoke: Safari can cancel the download if the URL is revoked immediately.
    view.setTimeout(() => view.URL.revokeObjectURL(url), 5000);
  }
}
