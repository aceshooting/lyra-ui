import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { discardBody } from '../../../internal/viewer-source-controller.js';
import type { OpenapiOperationFetcher, OpenapiOperationRequest } from './openapi-request.js';
import { readAnswer, type OperationAnswer } from './openapi-response.js';

export interface ExecutionOutcome {
  readonly pending?: boolean;
  readonly failed?: boolean;
  /** Complete once settled; the text so far while an event stream is pending. */
  readonly answer?: OperationAnswer;
}

/** Least time between two renders of a growing event stream. */
const STREAM_RENDER_MS = 100;

/** Runs one host-handled request at a time and holds what it shows. */
export class OperationExecution {
  outcome: ExecutionOutcome | undefined;
  /** Counts executions, so that a repeated result is still announced. */
  attempt = 0;
  private controller: AbortController | undefined;
  private readonly timer: OwnedTimeout;

  constructor(host: Element, private readonly changed: () => void) {
    this.timer = new OwnedTimeout(host);
  }

  get running(): boolean {
    return this.controller !== undefined;
  }

  private set(outcome: ExecutionOutcome | undefined): void {
    this.timer.cancel();
    if (this.outcome === outcome) return;
    this.outcome = outcome;
    this.changed();
  }

  /** Aborts the request and clears its outcome. */
  cancel(): void {
    this.controller?.abort();
    this.controller = undefined;
    this.set(undefined);
  }

  /** Aborts the request on the user's behalf, keeping event-stream text that already arrived. */
  stop(): void {
    const answer = this.outcome?.answer;
    this.cancel();
    if (answer) this.set({ answer });
  }

  /** `current` reports whether the result still belongs to what the viewer shows. */
  async run(
    handler: OpenapiOperationFetcher,
    build: (signal: AbortSignal) => OpenapiOperationRequest,
    controller: AbortController,
    limit: number,
    current: () => boolean,
  ): Promise<void> {
    this.controller = controller;
    this.attempt++;
    this.set({ pending: true });
    const live = (): boolean => this.controller === controller && current();
    let response: Response | undefined;
    try {
      response = await handler(build(controller.signal));
      if (!live()) return;
      const status: unknown = response.status;
      // Only an integer HTTP status can be shown; anything else is a failed execution.
      if (typeof status !== 'number' || !Number.isSafeInteger(status) || status < 0 || status > 999) {
        this.set({ failed: true });
        return;
      }
      const answer = await readAnswer(response, status, {
        limit,
        signal: controller.signal,
        onProgress: partial => { if (live()) this.progress(partial); },
      });
      if (live()) this.set({ answer });
    } catch {
      if (live()) this.set({ failed: true, ...(this.outcome?.answer ? { answer: this.outcome.answer } : {}) });
    } finally {
      discardBody(response);
      if (this.controller === controller) this.controller = undefined;
    }
  }

  private progress(answer: OperationAnswer): void {
    this.outcome = { pending: true, answer };
    if (!this.timer.pending) {
      this.timer.schedule(STREAM_RENDER_MS, () => {
        this.changed();
      });
    }
  }
}
