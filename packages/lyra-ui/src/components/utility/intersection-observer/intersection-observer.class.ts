import { declaredDefaultConverter } from '../../../internal/converters.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { PropertyValues, TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { observerWrapperStyles as styles } from '../../../internal/observer-wrapper.styles.js';
import { ownerObserverConstructor, SlottedObserverController } from '../../../internal/slotted-observer.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
} from '../../../internal/data-descriptors.js';

const MAX_OBSERVER_OPTION_VALUES = 10_000;

export interface LyraIntersectionObserverEventMap {
  'lr-intersection': CustomEvent<
    Readonly<{ entries: readonly IntersectionObserverEntry[] }>
  >;
  'lr-intersect': CustomEvent<{ entry: IntersectionObserverEntry }>;
}

function isElementNode(value: unknown): value is Element {
  if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return false;
  try {
    if (typeof Element === 'undefined') return false;
    // A native Element method brand-checks its receiver across realms without reading arbitrary
    // lookalike properties (which could be accessor-backed or proxy-trapped).
    Element.prototype.getAttribute.call(value, 'data-lr-brand-probe');
    return true;
  } catch {
    return false;
  }
}

/** Canonical bounded threshold list; invalid or empty input falls back to `[0]`. */
function normalizedThreshold(value: unknown): number[] {
  const accept = (candidate: unknown): candidate is number =>
    typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0 && candidate <= 1;
  if (typeof value === 'number') return [accept(value) ? value : 0];
  if (typeof value === 'string') {
    const values: number[] = [];
    for (const token of value.trim().split(/\s+/, MAX_OBSERVER_OPTION_VALUES)) {
      const candidate = token ? Number(token) : Number.NaN;
      if (accept(candidate)) values.push(candidate);
    }
    return values.length > 0 ? values : [0];
  }
  try {
    if (!Array.isArray(value)) return [0];
    const length = readOwnArrayLength(value);
    if (length === undefined) return [0];
    const values: number[] = [];
    for (let index = 0; index < Math.min(length, MAX_OBSERVER_OPTION_VALUES); index += 1) {
      const entry = getOwnDataDescriptor(value, String(index));
      if (entry === MISSING_OWN_DATA_DESCRIPTOR || entry === UNSAFE_OWN_DATA_DESCRIPTOR || !accept(entry.value))
        continue;
      values.push(entry.value);
    }
    return values.length > 0 ? values : [0];
  } catch {
    return [0];
  }
}

function sameThreshold(value: unknown, configured: readonly number[] | undefined): boolean {
  const next = normalizedThreshold(value);
  return next.length === configured?.length && next.every((entry, index) => entry === configured[index]);
}

/** A root id with the optional leading `#` removed; empty means the viewport. */
function normalizedRootId(value: string): string {
  return value.trim().replace(/^#/, '');
}

function observerEntries(entries: readonly IntersectionObserverEntry[]): readonly {
  entry: IntersectionObserverEntry;
  isIntersecting: boolean;
  target: Element;
}[] {
  const projected: { entry: IntersectionObserverEntry; isIntersecting: boolean; target: Element }[] = [];
  try {
    for (const entry of entries) {
      try {
        const target = entry.target;
        if (!isElementNode(target)) continue;
        projected.push({ entry, target, isIntersecting: entry.isIntersecting === true });
      } catch {
        // A malformed callback entry must not strand later native entries.
      }
    }
  } catch {
    return Object.freeze(projected);
  }
  return Object.freeze(projected);
}

/**
 * `<lr-intersection-observer>` — observes slotted targets entering or
 * leaving a viewport and emits the native intersection entries without adding
 * layout or requiring consumers to manage observer lifecycle.
 *
 * @customElement lr-intersection-observer
 * @slot - Elements to observe.
 * @event lr-intersect - Emitted once per accepted native entry with `detail: { entry }`.
 * @event lr-intersection - Compatibility batch event emitted once per callback with
 * frozen `detail: { entries: readonly IntersectionObserverEntry[] }`; the detached bounded
 * sequence retains native entry identities.
 * @csspart base - The non-layout wrapper around the observed slot.
 * @status stable
 * @since 4.0.0
 */
export class LyraIntersectionObserver extends LyraElement<LyraIntersectionObserverEventMap> {
  static override styles = [LyraElement.styles, styles];
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-intersection',
  ]);

  protected static override readonly identityEventDetailCollectionItems =
    Object.freeze({ 'lr-intersection': Object.freeze(['entries']) });

  /** Stops observing and removes any applied `intersect-class` tokens while set. Reflects to the `disabled` attribute. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Margin around the root used to grow or shrink the intersection area (attribute `root-margin`), in CSS margin syntax. Defaults to `'0px'`. */
  @property({ attribute: 'root-margin', converter: declaredDefaultConverter('0px') }) rootMargin = '0px';
  /** Visibility ratio or ratios (0 to 1) at which an intersection is reported: a number, an array, or a whitespace-separated string. Invalid input falls back to `0`. */
  @property({ converter: declaredDefaultConverter('0') })
  threshold: number | number[] | string = '0';
  /** Element root or mapped element-ID string, resolved in the host's tree before the document. */
  @property() root: Element | string | null = null;
  /** Space-separated class tokens (attribute `intersect-class`) toggled on each observed target while it intersects the root. */
  @property({ attribute: 'intersect-class', converter: declaredDefaultConverter('') }) intersectClass = '';
  /** Stops observing each target after its first intersection. Later entries for that target are
   * ignored even within the same batch. Consumed targets stay consumed across observer rebuilds
   * and reconnects; setting `once` to false resets them. */
  @property({ type: Boolean, reflect: true }) once = false;

  /** The thresholds in use. The caller may have changed its own array since, so that one is no reference. */
  private configuredThreshold?: readonly number[];

  private readonly pendingRoot = new OwnedMutationObserver(this, () => {
    if (this.resolveRoot()) this.slotted.rebuild();
  });

  private resolveRoot(): Element | null {
    const value = this.root;
    if (typeof value !== 'string') return isElementNode(value) ? value : null;
    const id = normalizedRootId(value);
    if (!id) return null;
    return (this.getRootNode() as Document | ShadowRoot).getElementById?.(id) ?? this.ownerDocument.getElementById(id);
  }

  private onceIntersectedTargets = new WeakSet<Element>();
  // Weakly held so a consumed (`once`) or removed target can be collected; the WeakRef set keeps
  // live targets enumerable for cleanup when options change.
  private appliedClasses = new WeakMap<Element, Set<string>>();
  private appliedTargets = new Map<WeakRef<Element>, Set<string>>();
  private appliedRefs = new WeakMap<Element, WeakRef<Element>>();

  private recordAppliedClass(target: Element, token: string, applied: boolean): void {
    let tokens = this.appliedClasses.get(target);
    if (!applied) {
      if (!tokens) return;
      tokens.delete(token);
      if (tokens.size === 0) {
        this.appliedClasses.delete(target);
        const ref = this.appliedRefs.get(target);
        if (ref) this.appliedTargets.delete(ref);
        this.appliedRefs.delete(target);
      }
      return;
    }
    if (!tokens) {
      tokens = new Set<string>();
      const ref = new WeakRef(target);
      this.appliedClasses.set(target, tokens);
      this.appliedRefs.set(target, ref);
      this.appliedTargets.set(ref, tokens);
    }
    tokens.add(token);
  }

  /** Removes intersect-class tokens this element applied that the current options no longer ask for. */
  private pruneAppliedClasses(keep: readonly string[]): void {
    for (const [ref, tokens] of this.appliedTargets) {
      const target = ref.deref();
      if (!target) {
        this.appliedTargets.delete(ref);
        continue;
      }
      for (const token of tokens) {
        if (keep.includes(token)) continue;
        try {
          target.classList.remove(token);
        } catch {
          // A custom element's class-list boundary cannot block the remaining cleanup.
        }
        tokens.delete(token);
      }
      if (tokens.size === 0) {
        this.appliedTargets.delete(ref);
        this.appliedClasses.delete(target);
        this.appliedRefs.delete(target);
      }
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.slotted.retire();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('once') && this.once !== true) {
      // Turning the one-shot behavior off is the explicit reset boundary. Observer option
      // rebuilds and disconnect/reconnect cycles must otherwise retain consumed targets.
      this.onceIntersectedTargets = new WeakSet<Element>();
    }
    // Routed through the base class's connection-aware scheduler rather than
    // a bare queueMicrotask: Lit still runs a scheduled update (and this
    // method) even for an element that disconnects before that update's own
    // microtask fires, and a plain queueMicrotask has no way to notice that
    // and would still spin up a new, now-unreachable IntersectionObserver that
    // disconnectedCallback has already run and won't run again to clean up.
    if (
      changed.has('disabled') ||
      changed.has('rootMargin') ||
      (changed.has('threshold') && !sameThreshold(this.threshold, this.configuredThreshold)) ||
      changed.has('root') ||
      changed.has('intersectClass') ||
      changed.has('once')
    ) this.slotted.schedule();
  }

  // @renderController SlottedObserverController
  private readonly slotted: SlottedObserverController<IntersectionObserver> = new SlottedObserverController(this, {
    schedule: (rebuild) => this.scheduleAfterUpdate(rebuild),
    retired: () => this.pendingRoot.clear(),
    configure: (ownerDocument) => {
      const IntersectionObserverCtor = ownerObserverConstructor(ownerDocument, 'IntersectionObserver');
      const disabled = this.disabled === true;
      const once = this.once === true;
      const rootMarginValue = this.rootMargin;
      const rootMargin = typeof rootMarginValue === 'string' ? rootMarginValue : '0px';
      const threshold = normalizedThreshold(this.threshold);
      this.configuredThreshold = threshold;
      const classValue = this.intersectClass;
      const classes = typeof classValue === 'string'
        ? Object.freeze(classValue.trim().split(/\s+/).filter(Boolean))
        : Object.freeze([]);
      this.pruneAppliedClasses(disabled ? [] : classes);
      if (disabled || !IntersectionObserverCtor) return undefined;
      let root: Element | null = null;
      return {
        ready: () => {
          root = this.resolveRoot();
          if (root || typeof this.root !== 'string' || !normalizedRootId(this.root)) return true;
          const options = { subtree: true, childList: true, attributes: true, attributeFilter: ['id'] };
          const tree = this.getRootNode();
          this.pendingRoot.observe(tree, options);
          if (tree !== ownerDocument) this.pendingRoot.observe(ownerDocument, options);
          return false;
        },
        accept: (target) => !once || !this.onceIntersectedTargets.has(target),
        create: (session) => {
          let observer: IntersectionObserver;
          const callback: IntersectionObserverCallback = (entries) => {
            if (!session.current()) return;
            const delivered: IntersectionObserverEntry[] = [];
            for (const { entry, target, isIntersecting } of observerEntries(entries)) {
              if (!session.current()) return;
              if (once && this.onceIntersectedTargets.has(target)) continue;
              if (once && isIntersecting) this.onceIntersectedTargets.add(target);
              for (const token of classes) {
                try {
                  target.classList.toggle(token, isIntersecting);
                  this.recordAppliedClass(target, token, isIntersecting);
                } catch {
                  // A custom element's class-list boundary cannot prevent later entries from emitting.
                }
              }
              delivered.push(entry);
              this.emit('lr-intersect', { entry });
              // An item listener may synchronously disconnect or adopt the wrapper. Stop the remainder
              // of the native batch instead of unobserving through, or emitting from, a retired owner.
              if (!session.current()) return;
              if (once && isIntersecting) {
                try {
                  observer.unobserve(target);
                } catch {
                  // A failed native cleanup is contained by the next observer rebuild/disconnect.
                }
              }
            }
            if (delivered.length && session.current()) this.emit('lr-intersection', { entries: delivered });
          };
          try {
            observer = new IntersectionObserverCtor(callback, { root, rootMargin, threshold });
          } catch {
            // Native parsing owns the root-margin grammar. A hostile constructor or invalid public
            // options retry once with safe default options instead of escaping the component boundary.
            observer = new IntersectionObserverCtor(callback, { root: null, rootMargin: '0px', threshold: 0 });
          }
          return observer;
        },
        observe: (observer, target) => observer.observe(target),
      };
    },
  });

  override render(): TemplateResult {
    return this.slotted.renderSlot();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-intersection-observer': LyraIntersectionObserver;
  }
}
