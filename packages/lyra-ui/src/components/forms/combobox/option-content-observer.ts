import { registerOptionContentBatcher } from '../../../internal/option-catalog-host.js';
import { parentNodeOf } from '../../../internal/safe-dom-read.js';

/** An option whose light DOM holds text only, watched through its field's shared observer. */
export interface ObservedOption extends Element {
  /** Records arrived: a cached label must not be read again. */
  [OPTION_CONTENT_STALE](): void;
  /** The records of one batch that concern this option. */
  [OPTION_CONTENT_CHANGED](records: MutationRecord[]): void;
}

export const OPTION_CONTENT_STALE: unique symbol = Symbol('lr-option-content-stale');
export const OPTION_CONTENT_CHANGED: unique symbol = Symbol('lr-option-content-changed');

/** What can change a text-only option besides its text: its availability and its slot. */
const OPTION_ATTRIBUTES = ['aria-disabled', 'aria-hidden', 'hidden', 'inert', 'slot'];

const observers = /* @__PURE__ */ new WeakMap<Element, OptionContentObserver>();

/** One mutation observer for all text-only options of a field, instead of one for each option. */
export class OptionContentObserver {
  readonly #options = new Set<ObservedOption>();
  readonly #realm: typeof MutationObserver | undefined;
  readonly #observer?: MutationObserver;
  #pending = new Map<ObservedOption, MutationRecord[]>();
  #batchDepth = 0;

  private constructor(private readonly field: Element, realm: typeof MutationObserver | undefined) {
    this.#realm = realm;
    if (!realm) return;
    this.#observer = new realm((records) => {
      this.#collect(records);
      this.#deliver();
    });
    this.#observer.observe(field, {
      attributes: true, attributeFilter: OPTION_ATTRIBUTES, childList: true, characterData: true, subtree: true,
    });
    registerOptionContentBatcher(field, <T>(fn: () => T): T => {
      if (this.#batchDepth === 0) this.flush();
      this.#batchDepth += 1;
      try {
        return fn();
      } finally {
        this.#batchDepth -= 1;
      }
    });
  }

  /** Adds `option` to the observer of `field`, in the realm of the option's current document. */
  static join(field: Element, option: ObservedOption): OptionContentObserver {
    const realm = option.ownerDocument.defaultView?.MutationObserver;
    let shared = observers.get(field);
    // Adoption moves options one by one: the first one opens the observer of the new realm.
    if (!shared || shared.#realm !== realm) observers.set(field, (shared = new OptionContentObserver(field, realm)));
    shared.#options.add(option);
    return shared;
  }

  leave(option: ObservedOption): void {
    this.#options.delete(option);
    this.#pending.delete(option);
    if (this.#options.size) return;
    this.#observer?.disconnect();
    if (observers.get(this.field) === this) {
      observers.delete(this.field);
      registerOptionContentBatcher(this.field, undefined);
    }
  }

  /** Takes undelivered records into account now, for a synchronous label read, and delivers them
   *  in the next microtask. */
  flush(): void {
    if (this.#batchDepth > 0) return;
    const records = this.#observer?.takeRecords();
    if (!records?.length) return;
    this.#collect(records);
    queueMicrotask(() => this.#deliver());
  }

  #collect(records: MutationRecord[]): void {
    for (const record of records) {
      let node: Node | null = record.target;
      while (node && node !== this.field) {
        const parent: Node | null = parentNodeOf(node);
        if (parent === this.field) break;
        node = parent;
      }
      const option = node as ObservedOption;
      if (!node || !this.#options.has(option)) continue;
      const own = this.#pending.get(option);
      if (own) own.push(record);
      else this.#pending.set(option, [record]);
      option[OPTION_CONTENT_STALE]();
    }
  }

  #deliver(): void {
    const pending = this.#pending;
    if (!pending.size) return;
    this.#pending = new Map();
    for (const [option, records] of pending) {
      if (this.#options.has(option)) option[OPTION_CONTENT_CHANGED](records);
    }
  }
}
