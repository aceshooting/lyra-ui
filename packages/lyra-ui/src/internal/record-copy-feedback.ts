import type { ReactiveController, ReactiveControllerHost } from 'lit';
import {
  clipboardWriteFailure,
  clipboardWriteSuccess,
  writeClipboardText,
  type LyraClipboardWriteOutcome,
  type LyraCopyErrorReason,
} from './clipboard.js';

/** @internal Milliseconds a copy control shows its copied/failed feedback before resetting. */
export const COPY_FEEDBACK_MS = 1500;

/** @internal Symbol invoked by enclosing components when their copy source changes to reset copy-button feedback. */
export const COPY_BUTTON_RESET = Symbol('lyra-copy-button-reset');

/** @internal Internal contract implemented by `<lr-copy-button>` for source-change feedback reset. */
export interface ResettableCopyButton {
  [COPY_BUTTON_RESET](): void;
}

type CopyStatus = 'rest' | 'success' | 'error';

interface CopyRequest {
  owner: Window;
  source: string | number;
  timer?: number;
}

/** Clipboard feedback owned by a displayed record and its browsing context. */
export class RecordCopyFeedback implements ReactiveController {
  status: CopyStatus = 'rest';
  private current?: CopyRequest;

  constructor(
    private readonly host: HTMLElement & Partial<ReactiveControllerHost>,
    private readonly source: () => string | number,
    private readonly settled: (outcome: LyraClipboardWriteOutcome) => void,
    private readonly statusChanged?: (status: CopyStatus) => void,
    private readonly durationMs: number = COPY_FEEDBACK_MS,
  ) {
    host.addController?.(this);
  }

  hostUpdate(): void {
    if (this.current && this.current.source !== this.source()) this.reset();
  }

  hostDisconnected(): void {
    this.reset();
  }

  cancelTimer(): void {
    const current = this.current;
    if (current?.timer !== undefined) {
      current.owner.clearTimeout(current.timer);
      delete current.timer;
    }
  }

  reset(): void {
    this.cancelTimer();
    this.current = undefined;
    this.setStatus('rest');
  }

  private setStatus(status: CopyStatus): void {
    this.statusChanged?.(status);
    if (this.status === status) return;
    this.status = status;
    this.host.requestUpdate?.();
  }

  async write(text: string, onResult?: (outcome: LyraClipboardWriteOutcome) => void): Promise<void> {
    this.reset();
    const owner = this.host.ownerDocument.defaultView;
    if (!owner || !this.host.isConnected) return;
    const request: CopyRequest = { owner, source: this.source() };
    this.current = request;
    const outcome = await writeClipboardText(owner, text);
    if (this.current !== request || !this.host.isConnected || this.host.ownerDocument.defaultView !== owner ||
      this.source() !== request.source) return;
    this.setStatus(outcome.ok ? 'success' : 'error');
    request.timer = owner.setTimeout(() => {
      if (this.current === request) this.reset();
    }, this.durationMs);
    onResult?.(outcome);
    this.settled(outcome);
  }
}

/** The settled outcome of one clipboard write, as emitted in `lr-copy` / `lr-copy-error`. */
export type CopyOutcome = LyraClipboardWriteOutcome;

/** Builds a frozen copy outcome for a write a component performed itself (for example a lazily built payload). */
export function copyOutcome(kind: 'success', detail: { text: string }): CopyOutcome;
export function copyOutcome(
  kind: 'failure',
  detail: { text: string; reason?: LyraCopyErrorReason; error?: unknown },
): CopyOutcome;
export function copyOutcome(
  kind: 'success' | 'failure',
  detail: { text: string; reason?: LyraCopyErrorReason; error?: unknown },
): CopyOutcome {
  if (kind === 'success') return clipboardWriteSuccess(detail.text);
  return clipboardWriteFailure(detail.text, detail.error ?? new Error('The text could not be copied.'), detail.reason ?? 'failed');
}

/**
 * Announces and emits one copy outcome: `lr-copy` with the outcome on success, otherwise
 * `lr-copy-error` with it. A component that mirrors an upstream copy control sets
 * `genericError` to emit that control's detail-less `lr-error` first. Every step re-checks
 * `current()` because a listener may disconnect or retarget the host between steps.
 */
export function reportCopyOutcome(
  host: {
    emit: (name: 'lr-copy' | 'lr-error' | 'lr-copy-error', detail?: CopyOutcome) => unknown;
    announce: (ok: boolean) => void;
    readonly genericError?: boolean;
  },
  outcome: CopyOutcome,
  current: () => boolean = () => true,
): void {
  if (!current()) return;
  host.announce(outcome.ok);
  if (!current()) return;
  if (outcome.ok) {
    host.emit('lr-copy', outcome);
    return;
  }
  if (host.genericError) {
    host.emit('lr-error');
    if (!current()) return;
  }
  host.emit('lr-copy-error', outcome);
}

export interface KeyedCopyFeedbackOptions {
  /** Duration in milliseconds before feedback clears (defaults to `COPY_FEEDBACK_MS`). */
  readonly durationMs?: number;
  /** Skip clearing in `hostDisconnected()` so a host using deferred teardown can preserve feedback across same-task DOM moves. */
  readonly deferDisconnect?: boolean;
}

/** Per-key copy feedback (one control per row/node); showing a key replaces any earlier one. */
export class KeyedCopyFeedback implements ReactiveController {
  /** The key currently showing feedback, and whether its copy succeeded. */
  state: { readonly key: string; readonly ok: boolean } | null = null;
  private timer?: { owner: Window; handle: number };
  private readonly durationMs: number;
  private readonly deferDisconnect: boolean;

  constructor(
    private readonly host: HTMLElement & Partial<ReactiveControllerHost>,
    durationOrOptions: number | KeyedCopyFeedbackOptions = COPY_FEEDBACK_MS,
  ) {
    if (typeof durationOrOptions === 'number') {
      this.durationMs = durationOrOptions;
      this.deferDisconnect = false;
    } else {
      this.durationMs = durationOrOptions.durationMs ?? COPY_FEEDBACK_MS;
      this.deferDisconnect = durationOrOptions.deferDisconnect ?? false;
    }
    host.addController?.(this);
  }

  hostDisconnected(): void {
    if (!this.deferDisconnect) this.clear();
  }

  /** The feedback for `key`, or null when another key (or none) is showing. */
  for(key: string): { readonly ok: boolean } | null {
    return this.state?.key === key ? this.state : null;
  }

  clear(): void {
    const timer = this.timer;
    if (timer) timer.owner.clearTimeout(timer.handle);
    this.timer = undefined;
    if (this.state === null) return;
    this.state = null;
    this.host.requestUpdate?.();
  }

  show(key: string, ok: boolean): void {
    const owner = this.host.ownerDocument.defaultView;
    if (!owner || !this.host.isConnected) return;
    this.clear();
    const state = { key, ok };
    this.state = state;
    this.timer = {
      owner,
      handle: owner.setTimeout(() => {
        if (this.state === state) this.clear();
      }, this.durationMs),
    };
    this.host.requestUpdate?.();
  }
}
