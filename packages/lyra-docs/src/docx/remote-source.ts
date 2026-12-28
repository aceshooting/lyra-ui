import { fetchDocumentBytes, safeDocumentFetchUrl, type DocumentLocation, type RemoteFetchOptions } from '../shared/remote-source.js';
import { DOCX_LIMITS } from './docx-limits.js';
import type { DocxResult } from './types.js';

/**
 * Remote document bounds. The byte ceiling equals the DOCX input ceiling, so every accepted
 * response can still be refused only by admission. The chunk ceiling bounds per-read work for a
 * hostile stream of tiny chunks.
 */
export const DOCX_REMOTE_LIMITS: Readonly<{ bytes: number; chunks: number }> = Object.freeze({
  bytes: DOCX_LIMITS.inputBytes, chunks: 65_536,
});

/** Options for {@link fetchDocxBytes}. */
export interface DocxFetchOptions extends RemoteFetchOptions {}
export type DocxDocumentLocation = DocumentLocation;

/**
 * Fetch DOCX bytes for `open()` under the shared remote-content rules: a scheme allowlist checked
 * before and after resolution, a 16 MiB byte ceiling enforced from Content-Length and while
 * streaming, a chunk ceiling, and cancellation. Only `fetch()` is used, with same-origin
 * credentials; the bytes still pass DOCX admission when opened. Results never carry server or
 * network messages: failures are `invalid-option` (unsafe URL or options), `aborted`,
 * `resource-limit`, or `fetch-failed` (network, non-OK status, or malformed response).
 */
export function fetchDocxBytes(url: string, options: DocxFetchOptions = {}): Promise<DocxResult<Uint8Array>> {
  return fetchDocxBytesIn(url, options, (globalThis as { location?: DocxDocumentLocation }).location);
}

/** `fetchDocxBytes()` for a requesting realm, whose `location` is `place`. Component-internal. */
export function fetchDocxBytesIn(url: string, options: DocxFetchOptions, place: DocxDocumentLocation | null | undefined): Promise<DocxResult<Uint8Array>> {
  return fetchDocumentBytes(url, options, place, DOCX_REMOTE_LIMITS);
}

/** Validate a DOCX fetch URL before cancelling any active source. Component-internal. */
export function isSafeDocxUrlIn(url: unknown, baseUrl: string | undefined, place: DocxDocumentLocation | null | undefined): boolean {
  let base: unknown = baseUrl;
  try { base ??= place?.href; }
  catch { base = undefined; }
  return safeDocumentFetchUrl(url, typeof base === 'string' ? base : undefined, place) !== null;
}
