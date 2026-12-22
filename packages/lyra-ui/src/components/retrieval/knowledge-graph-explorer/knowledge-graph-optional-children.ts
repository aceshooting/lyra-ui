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
  readonly localize: (key: string, fallback?: string, values?: Record<string, string>) => string;
  readonly announcePolite: (message: string) => void;
}

/** Lazily registers `<lr-path-strip>`, `<lr-entity-card>`, and `<lr-neighbor-list>` on first use
 *  and tracks `pathFailed` status for the path slot. */
export class KnowledgeGraphOptionalChildren implements ReactiveController {
  #request = '';
  #generation = 0;
  #pending?: Promise<void>;
  pathReady = false;
  detailsReady = false;
  pathFailed = false;

  constructor(
    private readonly host: KnowledgeGraphOptionalHost,
    private readonly hooks: KnowledgeGraphOptionalHooks,
  ) {
    host.addController(this);
  }

  hostConnected(): void {}

  ensure(path: boolean, details: boolean): void {
    const request = `${path}:${details}`;
    if (request === this.#request) return;
    this.#request = request;
    const generation = ++this.#generation;
    this.#pending = undefined;
    this.pathFailed = false;
    if ((!path || this.pathReady) && (!details || this.detailsReady)) return;
    if (this.host.hasUpdated) this.hooks.announcePolite(this.hooks.localize('loading'));
    const settled = (load: Promise<unknown>): Promise<boolean> => load.then(() => true, () => false);
    const pending = Promise.all([
      path && !this.pathReady ? settled(this.hooks.loadPath()) : true,
      details && !this.detailsReady
        ? settled(Promise.all([import('../../lr-entity-card.js'), import('../../lr-neighbor-list.js')]))
        : true,
    ])
      .then(([pathLoaded, detailsLoaded]) => {
        if (!this.host.isConnected || generation !== this.#generation) return;
        this.pathReady ||= path && pathLoaded;
        this.detailsReady ||= details && detailsLoaded;
        this.pathFailed = path && !pathLoaded;
        if (!pathLoaded || !detailsLoaded) this.hooks.announcePolite(this.hooks.localize('statusError'));
      })
      .then(() => {
        if (!this.host.isConnected || generation !== this.#generation) return;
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
    const children = this.host.renderRoot?.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>(selector);
    if (children && children.length > 0) {
      await Promise.all(Array.from(children).flatMap((child) => (child.updateComplete ? [child.updateComplete] : [])));
    }
    return complete;
  }

  reset(): void {
    ++this.#generation;
    this.#request = '';
    this.#pending = undefined;
  }
}
