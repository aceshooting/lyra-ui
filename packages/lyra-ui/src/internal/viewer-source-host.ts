import { AnnouncementSinkController } from './announcer.js';
import { DeferredTeardown } from './deferred-teardown.js';
import { resolveViewerSourceError } from './viewer-failure-message.js';
import {
  ViewerSourceController,
  type ViewerSourceHost,
  type ViewerSourceOptions,
  type ViewerSourceToken,
} from './viewer-source-controller.js';

/** Normalized transport/load error passed to a remote viewer's `onError` callback. */
export interface ViewerSourceErrorPayload {
  /** Error instance to forward on `lr-render-error`. */
  readonly failure: unknown;
  /** Deferred localized message factory for the viewer's error state. */
  readonly message: () => string;
  /** Unnormalized error thrown by fetch, resource guards, or `load()`. */
  readonly rawError: unknown;
}

/** Minimal state shape accepted by {@link ViewerSourceHostController.announceLoad}. */
export interface ViewerLoadAnnouncementState {
  readonly kind: string;
  readonly message?: () => string;
}

export interface ViewerSourceHostOptions<TSource = unknown> {
  /** Localizes viewer error and loading status keys via the host's `localize()` method. */
  localize(key: string): string;
  /** Consumes an ok response. Read it through this controller so the byte ceiling applies. */
  load(response: Response, token: ViewerSourceToken): Promise<void>;
  /** Called for a current (not stale, not aborted, not superseded) failure. */
  onError(payload: ViewerSourceErrorPayload, token: ViewerSourceToken): void;
  /** Optional fallback message factory forwarded to `resolveViewerSourceError()`. */
  fallbackErrorMessage?: () => string;
  /** Initial value for `loadedSource` before the first `begin()`/`reload()` call. */
  initialSource?: TSource;
  /** Returns the host's current effective source when guarding against source supersession. */
  currentSource?: () => TSource;
  /** Additional supersession predicate (for example, inline content or config changes). */
  isSuperseded?: () => boolean;
  /** Teardown run a microtask after disconnect unless cancelled by a same-task DOM move.
   *  Defaults to cancelling the underlying transport. */
  onDetached?: () => void;
  /** Byte ceiling for `readArrayBuffer()`/`readText()`. Accepts a live reader for dynamic limits. */
  readonly maxBytes?: number | (() => number);
  /** Keeps the bytes of the loaded source so `reload()` needs no second request. */
  readonly keepSource?: boolean;
  /** Forwarded to `ViewerSourceControllerOptions.retainAcrossMove`. */
  readonly retainAcrossMove?: () => boolean;
}

/**
 * Shared fetch, deferred-teardown, live-region announcement, and source-supersession shell
 * for remote-source viewers. Composes only the four primitives every remote viewer already
 * uses: `ViewerSourceController`, `DeferredTeardown`, `AnnouncementSinkController`, and
 * `resolveViewerSourceError`.
 */
export class ViewerSourceHostController<TSource = unknown> {
  readonly transport: ViewerSourceController;
  readonly announcements: AnnouncementSinkController;
  readonly detached: DeferredTeardown;
  private _loadedSource: TSource | undefined;

  constructor(
    host: ViewerSourceHost,
    private readonly options: ViewerSourceHostOptions<TSource>,
  ) {
    this._loadedSource = options.initialSource;
    this.announcements = new AnnouncementSinkController(host, {
      register: false,
      eager: ['polite', 'assertive'],
    });
    const sourceOptions: ViewerSourceOptions = {
      load: (response, token) => options.load(response, token),
      onError: (error, token) => {
        if (this.isSuperseded(token)) return;
        const { failure, message } = resolveViewerSourceError(
          error,
          options.localize,
          options.fallbackErrorMessage,
        );
        options.onError({ failure, message, rawError: error }, token);
      },
      keepSource: options.keepSource,
      retainAcrossMove: options.retainAcrossMove,
      get maxBytes(): number | undefined {
        return typeof options.maxBytes === 'function' ? options.maxBytes() : options.maxBytes;
      },
    };
    this.transport = new ViewerSourceController(host, sourceOptions);
    this.detached = new DeferredTeardown(options.onDetached ?? (() => this.transport.cancel()));
  }

  /** The generation of the most recent `begin()`/`reload()`/`cancel()`. */
  get generation(): number {
    return this.transport.generation;
  }

  /** The source value recorded when the active load started (or cleared on detach). */
  get loadedSource(): TSource | undefined {
    return this._loadedSource;
  }

  set loadedSource(value: TSource | undefined) {
    this._loadedSource = value;
  }

  /** True while the host's effective source still matches `loadedSource` and is not superseded. */
  isSourceCurrent(): boolean {
    if (this.options.isSuperseded?.()) return false;
    if (this.options.currentSource && this.options.currentSource() !== this._loadedSource) return false;
    return true;
  }

  /** True once `token` is stale at the transport layer. */
  isStale(token: ViewerSourceToken): boolean {
    return this.transport.isStale(token);
  }

  /** True once `token` is stale or the host's effective source/configuration moved on. */
  isSuperseded(token: ViewerSourceToken): boolean {
    return this.transport.isStale(token) || !this.isSourceCurrent();
  }

  /** Invalidates and aborts any in-flight load without starting another. */
  cancel(): void {
    this.transport.cancel();
  }

  /** Records `loadedSource` and starts a load of local `data` or remote `src`. */
  begin(
    src: unknown,
    data?: Blob | ArrayBuffer | null,
    loadedSource: TSource = (data ?? src) as TSource,
  ): Promise<void> {
    this._loadedSource = loadedSource;
    return this.transport.begin(src, data);
  }

  /** Records `loadedSource` and re-runs `load` for `src` from kept bytes when available. */
  reload(src: unknown, loadedSource: TSource = src as TSource): Promise<void> {
    this._loadedSource = loadedSource;
    return this.transport.reload(src);
  }

  /** Reads the response body as an `ArrayBuffer` under the configured byte ceiling. */
  readArrayBuffer(response: Response, maxBytes?: number): Promise<ArrayBuffer> {
    return this.transport.readArrayBuffer(response, maxBytes);
  }

  /** Reads the response body as UTF-8 text under the configured byte ceiling. */
  readText(response: Response, maxBytes?: number): Promise<string> {
    return this.transport.readText(response, maxBytes);
  }

  /** Transitions the `'load'` live-region announcement for the viewer's fetch state. */
  announceLoad(
    state: ViewerLoadAnnouncementState,
    loadingKey: 'loadingDocument' | 'loading' = 'loadingDocument',
  ): void {
    this.announcements.transition(
      'load',
      state.kind,
      state.kind === 'error' && state.message
        ? state.message()
        : this.options.localize(loadingKey === 'loading' ? 'loading' : 'loadingDocument'),
    );
  }

  /** From `connectedCallback()`: mounts announcement sinks and returns whether this was a same-task move. */
  connect(): boolean {
    this.announcements.connect();
    return this.detached.cancel();
  }

  /** From `disconnectedCallback()` (before `super.disconnectedCallback()`): releases announcement sinks. */
  disconnect(): void {
    this.announcements.disconnect();
  }

  /** From `disconnectedCallback()` (after `super.disconnectedCallback()`): schedules deferred teardown. */
  scheduleDetach(): void {
    this.detached.schedule();
  }

  /** From `adoptedCallback()`: flushes pending teardown and re-targets announcement sinks. */
  adopted(): void {
    this.detached.flush();
    this.announcements.adopted();
  }
}
