import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { readDocumentObjectUrl } from './document-object-url.js';
import {
  DEFAULT_MAX_RESOURCE_BYTES,
  LyraResourceLimitError,
  resolveMaxResourceBytes,
  readResponseArrayBuffer,
  readResponseText,
  resolveOwnerFetchTarget,
} from './resource-loader.js';

const localSnapshots = new WeakSet<Blob>();

/** Returns a File's native display name across realms. Other local source types have no name. */
export function localFileName(data: Blob | ArrayBuffer | null): string {
  if (data === null || typeof File === 'undefined') return '';
  try {
    return Reflect.get(File.prototype, 'name', data) as string;
  } catch {
    return '';
  }
}

/** Creates an immutable, size-checked body. Native getters accept cross-realm objects and
 * reject lookalikes before Blob's permissive constructor can coerce them into text. */
export function getLocalSourceBlob(data: Blob | ArrayBuffer, maxBytes = DEFAULT_MAX_RESOURCE_BYTES): Blob {
  const limit = resolveMaxResourceBytes(maxBytes);
  if (localSnapshots.has(data as Blob)) {
    const blob = data as Blob;
    if (blob.size > limit) throw new LyraResourceLimitError();
    return blob;
  }
  let blob: Blob;
  let length: number;
  try {
    length = Reflect.get(ArrayBuffer.prototype, 'byteLength', data) as number;
  } catch {
    const size = Reflect.get(Blob.prototype, 'size', data) as number;
    if (size > limit) throw new LyraResourceLimitError();
    const type = Reflect.get(Blob.prototype, 'type', data) as string;
    blob = Blob.prototype.slice.call(data, 0, size, type);
    localSnapshots.add(Object.freeze(blob));
    return blob;
  }
  if (length > limit) throw new LyraResourceLimitError();
  blob = new Blob([new Uint8Array(data as ArrayBuffer)]);
  localSnapshots.add(Object.freeze(blob));
  return blob;
}

/** The element a {@link ViewerSourceController} serves. */
export type ViewerSourceHost = HTMLElement & ReactiveControllerHost;

/** Identifies one `begin()` call; pass it to {@link ViewerSourceController.isStale} after every await. */
export interface ViewerSourceToken {
  readonly generation: number;
  /** Aborted when a newer load begins or the host disconnects; undefined without an owner window or
   * its `AbortController`. */
  readonly signal: AbortSignal | undefined;
  /** The browsing context that issued the request. */
  readonly view: Window & typeof globalThis;
}

/** `begin()` could not resolve the source through the shared URL gate (scheme, realm, connection). */
export class ViewerSourceUrlNotAllowedError extends Error {
  constructor() {
    super('The resource URL is not allowed.');
    this.name = 'ViewerSourceUrlNotAllowedError';
  }
}

/** @internal A non-2xx response; the body is cancelled before this is thrown. */
export class ViewerSourceHttpError extends Error {
  constructor(readonly status: number, readonly statusText: string) {
    super(`${status} ${statusText}`);
    this.name = 'ViewerSourceHttpError';
  }
}

export interface ViewerSourceOptions {
  /** Consumes an ok response. Read it through the controller (or `resource-loader`) so the byte
   * ceiling applies, and call `isStale(token)` after every `await` before writing state. */
  load(response: Response, token: ViewerSourceToken): Promise<void>;
  /** Called for a current (not stale, not aborted) failure of the URL gate, the fetch or `load`. */
  onError(error: unknown, token: ViewerSourceToken): void;
  /** Byte ceiling for {@link ViewerSourceController.readArrayBuffer}/`readText`. */
  readonly maxBytes?: number;
  /** Keeps the bytes of the loaded source so that `reload()` needs no second request. */
  readonly keepSource?: boolean;
  /** Read at disconnect: when true, the in-flight load survives a same-task re-insertion in the same
   * window and is cancelled a microtask later only if the host stayed detached. */
  readonly retainAcrossMove?: () => boolean;
}

/**
 * The fetch lifecycle every remote-source viewer repeats: gate the URL through the owner-realm
 * `safeFetchUrl` resolver, fetch with an abortable signal, cancel the response body on every early
 * exit (non-ok, stale, thrown), and expose one staleness predicate covering a newer generation, an
 * aborted signal, a disconnected host and a document move to another window.
 */
export class ViewerSourceController implements ReactiveController {
  private current = 0;
  private abortController: AbortController | undefined;
  private loadView: Window | null | undefined;
  private pendingDetach: object | undefined;
  private kept: { src: unknown; view: Window; body: Blob } | undefined;
  private loadingSrc: unknown;

  constructor(
    private readonly host: ViewerSourceHost,
    private readonly options: ViewerSourceOptions,
  ) {
    host.addController(this);
  }

  /** The generation of the most recent `begin()`/`cancel()`. */
  get generation(): number {
    return this.current;
  }

  hostConnected(): void {
    this.pendingDetach = undefined;
    // Disconnect reactions run after adoption, so only the load's own view can detect a move away.
    if (this.loadView !== undefined && this.loadView !== this.host.ownerDocument.defaultView) this.cancel();
  }

  hostDisconnected(): void {
    if (this.options.retainAcrossMove?.() !== true) {
      this.cancel();
      return;
    }
    const pending = {};
    this.pendingDetach = pending;
    queueMicrotask(() => {
      if (this.pendingDetach !== pending) return;
      this.pendingDetach = undefined;
      this.cancel();
    });
  }

  /** Invalidates and aborts any in-flight load without starting another. */
  cancel(): void {
    this.kept = undefined;
    this.supersede();
  }

  private supersede(): void {
    this.current += 1;
    this.abortController?.abort();
    this.abortController = undefined;
    this.loadView = undefined;
  }

  /** True once `token` was superseded, aborted, or its host disconnected or moved to another window. */
  isStale(token: ViewerSourceToken): boolean {
    return (
      token.generation !== this.current ||
      token.signal?.aborted === true ||
      !this.host.isConnected ||
      this.host.ownerDocument.defaultView !== token.view
    );
  }

  /** Reads the body under the byte ceiling; never uses the raw `arrayBuffer()`. */
  async readArrayBuffer(response: Response, maxBytes = this.options.maxBytes): Promise<ArrayBuffer> {
    const generation = this.current;
    const buffer = await readResponseArrayBuffer(response, maxBytes);
    if (this.options.keepSource && generation === this.current && this.loadView) {
      const type = response.headers?.get('content-type') ?? '';
      this.kept = { src: this.loadingSrc, view: this.loadView, body: new Blob([buffer], { type }) };
    }
    return buffer;
  }

  /** Reads the body as text under the byte ceiling. */
  async readText(response: Response, maxBytes = this.options.maxBytes): Promise<string> {
    if (!this.options.keepSource) return readResponseText(response, maxBytes);
    return new TextDecoder().decode(await this.readArrayBuffer(response, maxBytes));
  }

  /** Runs `load` again for `src`, from the kept bytes when that source was read completely. */
  reload(src: unknown): Promise<void> {
    const { kept } = this;
    if (!kept || kept.src !== src || kept.view !== this.host.ownerDocument.defaultView) return this.begin(src);
    this.supersede();
    return this.run(src, null, kept.body);
  }

  /**
   * Starts a load of local `data` or the fallback `src`, superseding the previous one. With neither
   * source, this only cancels. Resolves
   * after `load`/`onError` settle; a stale or aborted load never calls `onError`.
   */
  async begin(src: unknown, data?: Blob | ArrayBuffer | null): Promise<void> {
    this.cancel();
    if (data == null && (src === undefined || src === null || src === '')) return;
    await this.run(src, data);
  }

  private async run(src: unknown, data?: Blob | ArrayBuffer | null, kept?: Blob): Promise<void> {
    const view = this.host.ownerDocument.defaultView;
    const generation = this.current;
    const controller = typeof view?.AbortController === 'function' ? new view.AbortController() : undefined;
    this.abortController = controller;
    this.loadView = view;
    this.loadingSrc = src;
    const token: ViewerSourceToken = {
      generation,
      signal: controller?.signal,
      view: view as Window & typeof globalThis,
    };
    let response: Response | undefined;
    try {
      if (data != null) {
        // Local bytes never fall back to `src`: without a browsing context there is nothing to read them into.
        if (!view) throw new ViewerSourceUrlNotAllowedError();
        const blob = getLocalSourceBlob(data, this.options.maxBytes);
        response = new view.Response(blob, { headers: { 'content-length': String(blob.size) } });
      } else if (kept) {
        response = new view!.Response(kept, { headers: { 'content-length': String(kept.size), 'content-type': kept.type } });
      } else {
        response = readDocumentObjectUrl(this.host.isConnected ? view : null, src);
        if (!response) {
          const target = resolveOwnerFetchTarget(this.host, src);
          if (!target) {
            // The gate also refuses a disconnected host; a stale load never reports.
            if (!this.isStale(token)) this.options.onError(new ViewerSourceUrlNotAllowedError(), token);
            return;
          }
          response = await target.view.fetch(target.url, token.signal ? { signal: token.signal } : undefined);
        }
      }
      if (this.isStale(token)) return;
      if (!response.ok) throw new ViewerSourceHttpError(response.status, response.statusText);
      await this.options.load(response, token);
    } catch (error) {
      if (this.isStale(token)) return;
      this.options.onError(error, token);
    } finally {
      discardBody(response);
    }
  }
}

/** Cancels an unread body so the connection is released; a consumed or absent body is a no-op. */
export function discardBody(response: Response | undefined): void {
  if (!response?.body || response.bodyUsed) return;
  try {
    void response.body.cancel().catch(() => undefined);
  } catch {
    // A locked stream is already owned by a reader.
  }
}
