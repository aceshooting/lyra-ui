import { downloadBlob } from '../../../internal/download.js';
import { DEFAULT_MAX_RESOURCE_BYTES, MAX_RESOURCE_STREAM_CHUNKS } from '../../../internal/resource-loader.js';
import { isBinaryMedia, mediaEssence } from './openapi-request.js';

/** Default bytes of response text shown, and the most `max-response-bytes` allows. */
export const DEFAULT_MAX_RESPONSE_BYTES = 65_536;
export const MAX_RESPONSE_BYTES_CEILING = 16 * 1024 * 1024;
const MAX_HEADERS = 64;
const MAX_HEADER_LENGTH = 2048;
const MAX_FILE_NAME_LENGTH = 128;
const SNIFFED_BYTES = 1024;

/** What an execution shows. Never markup: text goes to a code view, anything else to a file. */
export interface OperationAnswer {
  readonly status: number;
  readonly headers: readonly (readonly [name: string, value: string])[];
  /** Undefined for a binary body. */
  readonly text: string | undefined;
  /** Whether `text` stops before the end of the body. */
  readonly truncated: boolean;
  /** Bytes received. */
  readonly size: number;
  /** The whole body, when it is binary, cut on screen or sent as an attachment. */
  readonly file?: { readonly content: Blob; readonly name: string };
}

const EXTENSIONS: Readonly<Record<string, string>> = {
  'application/json': 'json', 'application/pdf': 'pdf', 'application/xml': 'xml', 'application/zip': 'zip',
  'audio/mpeg': 'mp3', 'image/gif': 'gif', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/svg+xml': 'svg',
  'image/webp': 'webp', 'text/csv': 'csv', 'text/html': 'html', 'text/plain': 'txt', 'text/xml': 'xml', 'video/mp4': 'mp4',
};

/** A plain file name: the last path segment, without control or direction-changing characters. */
function fileName(disposition: string, type: string): string {
  const named = /;\s*filename\s*=\s*(?:\x22([^\x22]*)\x22|([^;\s]+))/i.exec(disposition);
  const name = (named?.[1] ?? named?.[2] ?? '')
    .split(/[/\\]/).at(-1)!
    .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/^[.\s]+/, '')
    .slice(0, MAX_FILE_NAME_LENGTH);
  return name || 'response.' + (Object.hasOwn(EXTENSIONS, type) ? EXTENSIONS[type]! : 'bin');
}

function textDecoder(contentType: string): TextDecoder {
  const charset = /;\s*charset\s*=\s*\x22?([\w.:-]+)/i.exec(contentType)?.[1];
  try { return new TextDecoder(charset ?? 'utf-8'); } catch { return new TextDecoder(); }
}

/** For a type that names neither text nor a known binary format: NUL or invalid UTF-8 is binary. */
function looksBinary(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, SNIFFED_BYTES);
  if (head.includes(0)) return true;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true });
    return false;
  } catch { return true; }
}

const TEXT_TYPE = /^text\/|^application\/(?:[\w.-]+\+)?(?:json|xml|yaml|javascript)$|^image\/svg\+xml$/;

function joinChunks(chunks: readonly Uint8Array<ArrayBuffer>[], size: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

interface ReadOptions {
  /** Bytes of text to show. */
  readonly limit: number;
  readonly signal: AbortSignal;
  /** Receives the text so far of an event stream. */
  readonly onProgress: (answer: OperationAnswer) => void;
}

/**
 * Reads a response within fixed bounds. Text past `limit` is cut, not refused. A body that is
 * binary or cut is kept for saving up to 25 MiB (or `limit`, when higher); past that the read
 * stops. An event stream reports its text as it arrives and stops at `limit`.
 */
export async function readAnswer(response: Response, status: number, options: ReadOptions): Promise<OperationAnswer> {
  const { limit, signal, onProgress } = options;
  const source = (response as { headers?: Headers }).headers;
  const headers: [string, string][] = [];
  source?.forEach((value, name) => {
    if (headers.length < MAX_HEADERS) headers.push([name, value.slice(0, MAX_HEADER_LENGTH)]);
  });
  const contentType = source?.get('content-type') ?? '';
  const disposition = source?.get('content-disposition') ?? '';
  const type = mediaEssence(contentType);
  const streaming = type === 'text/event-stream';
  const keepLimit = streaming ? limit : Math.max(limit, DEFAULT_MAX_RESOURCE_BYTES);
  const decoder = textDecoder(contentType);

  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  let reads = 0;
  let overflow = false;
  let streamed = '';
  const take = (chunk: Uint8Array): void => {
    const kept = Math.min(chunk.byteLength, keepLimit - size);
    overflow = kept < chunk.byteLength || ++reads >= MAX_RESOURCE_STREAM_CHUNKS;
    size += kept;
    if (streaming) {
      streamed += decoder.decode(chunk.subarray(0, kept), { stream: true });
      onProgress({ status, headers, text: streamed, truncated: overflow, size });
    } else if (kept > 0) {
      // Copied: a producer may reuse its buffer once the read settles.
      chunks.push(chunk.slice(0, kept) as Uint8Array<ArrayBuffer>);
    }
  };

  if (response.body) {
    const reader = response.body.getReader();
    const cancel = (): void => { void reader.cancel().catch(() => undefined); };
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    try {
      while (!overflow) {
        const { done, value } = await reader.read();
        if (done) break;
        take(value);
      }
    } finally {
      signal.removeEventListener('abort', cancel);
      // A finished body ignores this; an abandoned one releases its connection.
      cancel();
    }
  } else {
    const whole = response as { arrayBuffer?: () => Promise<ArrayBuffer>; text?: () => Promise<string> };
    take(whole.arrayBuffer
      ? new Uint8Array(await whole.arrayBuffer())
      : new TextEncoder().encode(await whole.text?.() ?? ''));
  }
  if (streaming) return { status, headers, text: streamed + (overflow ? '' : decoder.decode()), truncated: overflow, size };

  const bytes = joinChunks(chunks, size);
  const binary = size > 0 && !TEXT_TYPE.test(type) && (isBinaryMedia(type) || looksBinary(bytes));
  const truncated = overflow || (!binary && size > limit);
  const text = binary ? undefined : decoder.decode(bytes.subarray(0, limit), { stream: truncated });
  const offered = !overflow && size > 0 && (binary || truncated || /^\s*attachment\b/i.test(disposition));
  return {
    status, headers, text, truncated, size,
    // A neutral type: a browser that opens the file instead of saving it must not run it as a page.
    ...(offered ? { file: { content: new Blob([bytes], { type: 'application/octet-stream' }), name: fileName(disposition, type) } } : {}),
  };
}

/** Saves the retained body. The object URL exists only for the download. */
export function saveAnswer(answer: OperationAnswer, ownerDocument: Document): void {
  if (answer.file) downloadBlob(answer.file.content, answer.file.name, undefined, ownerDocument);
}
