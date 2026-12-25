import { fetchDocumentBytes, type DocumentLocation, type RemoteFetchOptions } from '../shared/remote-source.js';
import { XLSX_LIMITS } from './limits.js';
import type { XlsxKind, XlsxResult } from './types.js';

/** Media types for a saved file, by package kind. */
export const XLSX_MEDIA_TYPES: Readonly<Record<XlsxKind, string>> = Object.freeze({
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  xltx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.template',
  xltm: 'application/vnd.ms-excel.template.macroEnabled.12',
});
/** Bounds of `fetchXlsxBytes()`. The byte ceiling is the one for opening. */
export const XLSX_REMOTE_LIMITS: Readonly<{ bytes: number; chunks: number }> = Object.freeze({ bytes: XLSX_LIMITS.bytes, chunks: 65_536 });
export type XlsxFetchOptions = RemoteFetchOptions;

/**
 * Fetch workbook bytes for `open()`: only allowed URL schemes, checked before and after resolution, a byte
 * ceiling enforced while streaming, same-origin credentials, and cancellation. Failures are `invalid-option`
 * (unsafe URL or options), `aborted`, `resource-limit` or `fetch-failed`.
 */
export function fetchXlsxBytes(url: string, options: XlsxFetchOptions = {}): Promise<XlsxResult<Uint8Array>> {
  return fetchXlsxBytesIn(url, options, (globalThis as { location?: DocumentLocation }).location);
}
/** `fetchXlsxBytes()` for a requesting realm, whose `location` is `place`. Component-internal. */
export function fetchXlsxBytesIn(
  url: string, options: XlsxFetchOptions, place: DocumentLocation | null | undefined, maxBytes = XLSX_REMOTE_LIMITS.bytes,
): Promise<XlsxResult<Uint8Array>> {
  const limits = maxBytes === XLSX_REMOTE_LIMITS.bytes ? XLSX_REMOTE_LIMITS : { ...XLSX_REMOTE_LIMITS, bytes: maxBytes };
  return fetchDocumentBytes(url, options, place, limits);
}
