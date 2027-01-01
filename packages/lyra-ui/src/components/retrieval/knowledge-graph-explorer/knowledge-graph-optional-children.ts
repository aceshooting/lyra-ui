import type { ReactiveController } from 'lit';
import { tag } from '../../../internal/prefix.js';

export interface KnowledgeGraphOptionalHost extends HTMLElement {
  readonly hasUpdated: boolean;
  readonly renderRoot: HTMLElement | DocumentFragment;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
  addController(controller: ReactiveController): void;
}

export interface KnowledgeGraphOptionalHooks {
  readonly loadPath: () => Promise<void>;
  readonly loadDetails: () => Promise<void>;
  readonly localize: (key: string, fallback?: string, values?: Record<string, string>) => string;
  readonly announcePolite: (message: string) => void;
}

/** Lazily registers `<lr-path-strip>`, `<lr-entity-card>`, and `<lr-neighbor-list>` on first use
 *  and tracks what failed to load, so the explorer can say so and a later use tries again. */
export class KnowledgeGraphOptionalChildren implements ReactiveController {
  #request = '';
  #attempt: readonly unknown[] = [];
  #generation = 0;
  #pending?: Promise<void>;
  pathReady = false;
  detailsReady = false;
  pathFailed = false;
  detailsFailed = false;

  get pending(): Promise<void> | undefined {
    return this.#pending;
  }

  constructor(
    private readonly host: KnowledgeGraphOptionalHost,
    private readonly hooks: KnowledgeGraphOptionalHooks,
  ) {
    host.addController(this);
  }

  hostConnected(): void {}

  /** `attempt` holds the shown path and node: after a failure, another one asks for the code again.
   *  A detached explorer asks for nothing; its update after the next connect does. */
  ensure(path: boolean, details: boolean, attempt: readonly unknown[]): void {
    if (!this.host.isConnected) return;
    const request = `${path}:${details}`;
    const retry = (this.pathFailed || this.detailsFailed) && attempt.some((value, index) => value !== this.#attempt[index]);
    this.#attempt = attempt;
    if (request === this.#request && !retry) return;
    this.#request = request;
    const generation = ++this.#generation;
    this.#pending = undefined;
    this.pathFailed = false;
    this.detailsFailed = false;
    if ((!path || this.pathReady) && (!details || this.detailsReady)) return;
    if (this.host.hasUpdated) this.hooks.announcePolite(this.hooks.localize('loading'));
    const settled = (load: Promise<unknown>): Promise<boolean> => load.then(() => true, () => false);
    const pending = Promise.all([
      path && !this.pathReady ? settled(this.hooks.loadPath()) : true,
      details && !this.detailsReady ? settled(this.hooks.loadDetails()) : true,
    ])
      .then(([pathLoaded, detailsLoaded]) => {
        if (generation !== this.#generation) return;
        this.pathReady ||= path && pathLoaded;
        this.detailsReady ||= details && detailsLoaded;
        this.pathFailed = path && !pathLoaded;
        this.detailsFailed = details && !detailsLoaded;
        if (!pathLoaded || !detailsLoaded) this.hooks.announcePolite(this.hooks.localize('statusError'));
      })
      .then(() => {
        if (generation !== this.#generation) return;
        this.#pending = undefined;
        this.host.requestUpdate('optionalChildren', false);
      });
    this.#pending = pending;
  }

  async awaitUpdateComplete(baseComplete: Promise<boolean>, recurse: () => Promise<boolean>): Promise<boolean> {
    const complete = await baseComplete;
    const pending = this.#pending;
    if (pending) {
      await pending;
      return recurse();
    }
    const selector = `${tag('path-strip')}, ${tag('entity-card')}, ${tag('neighbor-list')}`;
    const children = this.host.renderRoot?.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown>; hasUpdated?: boolean }>(selector);
    if (children && children.length > 0) {
      // A child created while the explorer is detached first updates after the next connect.
      await Promise.all(Array.from(children).flatMap((child) =>
        (child.updateComplete && (child.hasUpdated || child.isConnected) ? [child.updateComplete] : [])));
    }
    return complete;
  }

  reset(): void {
    ++this.#generation;
    this.#request = '';
    this.#pending = undefined;
  }
}
