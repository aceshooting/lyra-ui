import { activeElementIn, deepActiveElementIn } from './active-element.js';
import {
  LitElement,
  type CSSResultGroup,
  type CSSResultOrNative,
  type PropertyValues,
  type ReactiveController,
} from 'lit';
import { property } from 'lit/decorators.js';
import { hostTokens } from './host-tokens.styles.js';
import { ensureLyraTokens, lyraTokenLayerPending, primeLyraTokens } from './document-tokens.js';
import { DOCUMENT_TOKEN_SCOPE_ATTRIBUTES, DOCUMENT_TOKEN_SCOPE_SELECTOR } from './document-tokens.generated.js';
import { getPlainNumberFormat, resolveIntlLocale } from './intl-cache.js';
import { finiteNumber } from './numbers.js';
import { claimDocumentRuntime } from './runtime-diagnostics.js';
import { DEV_DIAGNOSTICS, devWarnOnce, warnThemeScopeUsage, warnUnknownAttributes } from './dev-mode-attribute-warning.js';
import type { LyraDeprecatedAliases } from './deprecated-alias-types.js';
import { createLyraEvent } from './lyra-event.js';

type DeprecatedAliasSyncHook = (host: LyraElement<any>, name: PropertyKey | undefined, oldValue: unknown) => void;
type DeprecatedAliasAttributeHook = (host: LyraElement<any>, attribute: string) => (() => void) | undefined;
/** Reads and writes of a server-rendered root's native controls, held until the hydrating update ends. */
export interface HeldServerControls {
  /** Releases the controls. After a completed update (`rendered`) it also replays the visitor's edits. */
  release(rendered: boolean): void;
}
let serverControlsHook: ((root: ShadowRoot) => HeldServerControls | undefined) | undefined;

/** @internal Installed by components that render native form controls; see `server-control-edits.ts`. */
export function registerServerControlSupport(hold: (root: ShadowRoot) => HeldServerControls | undefined): void {
  serverControlsHook = hold;
}

let deprecatedAliasSyncHook: DeprecatedAliasSyncHook | undefined;
let deprecatedAliasAttributeHook: DeprecatedAliasAttributeHook | undefined;

/** @internal Installed only by classes that declare deprecated alias tables. */
export function registerDeprecatedAliasSupport(
  sync: DeprecatedAliasSyncHook,
  attribute: DeprecatedAliasAttributeHook,
): void {
  deprecatedAliasSyncHook = sync;
  deprecatedAliasAttributeHook = attribute;
}

// `LyraElement<any>`, not the generic-defaulted `LyraElement`: the hook is invoked from inside the
// class's own constructor/attachInternals(), where `this` is `LyraElement<Events>` for whatever
// `Events` map the concrete subclass declares -- not assignable to a fixed `LyraElement<LyraEventMap>`
// parameter type (contravariance on `emit()`'s event-name parameter). The hook implementations are
// structural only (HTMLElement + ReactiveControllerHost members) and never touch `Events`.
type FormInternalsHook = (host: LyraElement<any>, internals: ElementInternals) => void;
type ExternalLabelFactory = (host: LyraElement<any>) => ReactiveController;

/** @internal Per-constructor override for controls with a deliberately lean label bridge. */
export const FORM_CONTROL_LABEL_FACTORY = Symbol('lr-form-control-label-factory');
interface FormControlLabelFactoryConstructor {
  [FORM_CONTROL_LABEL_FACTORY]?: ExternalLabelFactory;
}

let formInternalsHook: FormInternalsHook | undefined;
let externalLabelFactory: ExternalLabelFactory | undefined;

/**
 * Registers the external-label bridge and form-internals capture that a form-associated component
 * needs, without `LyraElement` itself statically importing `form-control-labels.js` -- a module a
 * purely presentational component (e.g. `lr-flag`, `lr-popover`) can never reach but would otherwise pay for anyway (every component extends `LyraElement`, and the base class's own
 * constructor/`attachInternals()` referenced both symbols unconditionally).
 *
 * Installed idempotently through an explicit function call from the `FormAssociated` mixin
 * (covering every mixin-based control), or from each hand-rolled form-associated component that
 * does not use the mixin. A component that never requests installation (because it is not
 * form-associated) simply never registers the hook, which is the same no-op outcome
 * `formAssociated` being unset already produced.
 *
 * An omitted factory updates only internals capture and deliberately preserves any generic factory
 * installed earlier; this is the import-order-safe lean path for a constructor that supplies its
 * own `FORM_CONTROL_LABEL_FACTORY`.
 *
 * @internal Called only by the installers in `form-control-labels.ts`.
 */
export function registerFormControlLabelSupport(
  hook: FormInternalsHook,
  factory?: ExternalLabelFactory,
): void {
  formInternalsHook = hook;
  if (factory) externalLabelFactory = factory;
}

import {
  directionStyleSignature,
  observeInheritedContext,
  observedInheritedChannels,
  beginInheritedContextUpdate,
  finishInheritedContextUpdate,
  markInheritedContextUpdateRendered,
  queueInheritedDirectionChange,
  recordInheritedDirectionRead,
  recordInheritedLocaleRead,
} from './inherited-context-observer.js';
import { LYRA_CONTEXT_UPDATE, requestContextUpdate } from './context-update.js';
import {
  enableLyraLocaleCache,
  invalidateLyraLocaleCache,
  lyraLocaleCatalogVersion,
  peekLyraLocale,
  recordLyraOwnerDocumentConnection,
  resolveLyraDirection,
  resolveLyraLocaleWithHostOverride,
  resolveLyraServerLocale,
  resolveLyraStringWithLocale,
  resolveLyraLocale,
  snapshotLyraLocaleStrings,
  subscribeLyraLocaleForHost,
  trustedLyraDefaultStrings,
} from './localization-runtime.js';
import {
  discardServerMarkup,
  drainHydrationSeeds,
  enrollDeferredLocaleHost,
  hasHydratedLitAncestor,
  hasNonDefaultLocaleAncestor,
  hasPrecedingLitNodeMarker,
  hasServerlessDataValue,
  isDefaultLocaleRegistryIdle,
  refocusReplacedServerNode,
  removeDeferredLocaleHost,
  scheduleOwnerRealmTask,
} from './lyra-element-hydration.js';
import { ownerView } from './composed-tree.js';
import type { LyraLocaleStrings } from './localization.js';
import { trackInputModality } from './focus-modality.js';

const EMPTY_LOCALE_STRINGS: LyraLocaleStrings = Object.freeze(
  Object.create(null) as LyraLocaleStrings,
);

/** Depth of parent `LyraElement.update()` calls currently executing Lit shadow hydration. */
let hydratingParentDepth = 0;

/** Internal opt-in contract; implementations live outside the base dependency graph. */
export interface LyraCollectionSupport {
  installProperties(ctor: typeof LyraElement): void;
  snapshotEvent(host: LyraElement<any>, name: string, detail: unknown): unknown;
}

const collectionSupportByPrototype = new WeakMap<object, LyraCollectionSupport | null>();

/** Read policy from real prototype constructors; an own `constructor` value is caller data. The
 * answer belongs to the instance's class, so it is resolved once per prototype, not per `emit()`. */
function collectionSupportFor(host: object): LyraCollectionSupport | undefined {
  const start = Object.getPrototypeOf(host) as object;
  const known = collectionSupportByPrototype.get(start);
  if (known !== undefined) return known ?? undefined;
  let found: LyraCollectionSupport | null = null;
  for (let prototype: object | null = start; prototype && prototype !== LitElement.prototype;) {
    const constructor = Object.getOwnPropertyDescriptor(prototype, 'constructor')?.value as unknown;
    if (typeof constructor === 'function') {
      const support = (constructor as { collectionSupport?: LyraCollectionSupport }).collectionSupport;
      if (support) {
        found = support;
        break;
      }
    }
    prototype = Object.getPrototypeOf(prototype);
  }
  collectionSupportByPrototype.set(start, found);
  return found ?? undefined;
}

export interface LyraEmitOptions {
  /** Set only for events whose listener may veto an operation before it runs. */
  cancelable?: boolean | undefined;
}

export type LyraEventMap = Record<string, Event>;

type InstanceListener<Host, E> = ((this: Host, event: E) => unknown) | { handleEvent(event: E): void };

/**
 * Public event-detail view: collection paths and their containing records are recursively readonly.
 * Components may construct a mutable local value before `emit()`; listeners always receive the
 * detached, frozen runtime snapshot represented by this type.
 */
export type LyraEventDetailSnapshot<Value> = Value extends (
  ...args: never[]
) => unknown
  ? Value
  : Value extends Element | Blob | AbortSignal | Error
  ? Value
  : Value extends DOMRectReadOnly
  ? Readonly<{
      x: number;
      y: number;
      width: number;
      height: number;
      top: number;
      right: number;
      bottom: number;
      left: number;
    }>
  : Value extends ReadonlyMap<infer Key, infer Entry>
  ? ReadonlyMap<
      LyraEventDetailSnapshot<Key>,
      LyraEventDetailSnapshot<Entry>
    >
  : Value extends ReadonlySet<infer Entry>
  ? ReadonlySet<LyraEventDetailSnapshot<Entry>>
  : Value extends readonly unknown[]
  ? { readonly [Key in keyof Value]: LyraEventDetailSnapshot<Value[Key]> }
  : Value extends object
  ? { readonly [Key in keyof Value]: LyraEventDetailSnapshot<Value[Key]> }
  : Value;

/**
 * The trailing `emit()` arguments for one entry of a component's event map.
 *
 * The map entry is the single source of truth: `CustomEvent<{ id: string }>` makes `detail`
 * **required** and typed, while `CustomEvent<null>` (or an optional detail) makes it omittable.
 * The runtime normalizes an omitted detail to the platform's canonical `null`. Entries that are
 * not `CustomEvent` at all — the native re-emits some components list
 * as `input: Event` / `load: Event` — keep the permissive shape, since there is no declared detail
 * to check against.
 *
 * The tuple wrappers (`[Events[K]] extends [CustomEvent<…>]`) stop the conditional from
 * distributing over a union-typed map entry, which would otherwise turn one required `detail` into
 * a union of argument lists that no call site can satisfy.
 */
export type LyraEmitArgs<Events, K extends keyof Events & string> = [
  Events[K]
] extends [CustomEvent<infer Detail>]
  ? null extends Detail
    ? [detail?: Detail, options?: LyraEmitOptions]
    : undefined extends Detail
    ? [detail?: Detail, options?: LyraEmitOptions]
    : [detail: Detail, options?: LyraEmitOptions]
  : [detail?: unknown, options?: LyraEmitOptions];

/** The `CustomEvent` `emit()` returns for one entry of a component's event map. */
export type LyraEmittedEvent<Events, K extends keyof Events & string> = [
  Events[K]
] extends [CustomEvent<infer Detail>]
  ? CustomEvent<Detail>
  : CustomEvent<unknown>;

/**
 * Internal controller seam for browser-derived state that must not change a hydrating element's
 * first render. A symbol keeps the hook out of the component API while allowing shared reactive
 * controllers to use the same hydration decision as their host.
 */
export const SEED_FIRST_RENDER_STATE = Symbol('lr-seed-first-render-state');
/** Internal query used by slot-presence controllers while SSR light DOM is unknowable. */
export const SLOT_PRESENCE_UNRESOLVED = Symbol('lr-slot-presence-unresolved');
/** A deferred seed with no state of its own: queuing it only requests the post-hydration render. */
const rerenderAfterHydration = (): void => {};

const REACTIVE_HOST_ATTRIBUTES: ReadonlySet<string> = new Set([
  'aria-label',
  'aria-describedby',
  'aria-labelledby',
  'lang',
  'dir',
]);
const DIRECTION_HOST_ATTRIBUTES: ReadonlySet<string> = new Set(['class', 'style', 'slot']);
/** Relationship attributes whose element-reflection form (`ariaDescribedByElements`, ...) leaves an
 *  empty attribute: assigning a different element array re-sets `''` to `''`, which no reactive
 *  property sees as a change. */
const ELEMENT_REFERENCE_HOST_ATTRIBUTES: ReadonlySet<string> = new Set([
  'aria-describedby',
  'aria-controls',
  'aria-labelledby',
]);

// Dedicated zero-Map/zero-Set slots for `aria-describedby` and `aria-labelledby`, upgrading to a
// Set only when multiple listeners attach to the same host.
const describedByObservers = new WeakMap<LyraElement<any>, (() => void) | Set<() => void>>();
const labelledByObservers = new WeakMap<LyraElement<any>, (() => void) | Set<() => void>>();
const otherHostAttributeObservers = new WeakMap<LyraElement<any>, Map<string, Set<() => void>>>();

function observeSingleSlotHostAttribute(
  map: WeakMap<LyraElement<any>, (() => void) | Set<() => void>>,
  host: LyraElement<any>,
  callback: () => void,
): () => void {
  const existing = map.get(host);
  if (!existing) {
    map.set(host, callback);
  } else if (typeof existing === 'function') {
    if (existing !== callback) map.set(host, new Set([existing, callback]));
  } else {
    existing.add(callback);
  }
  return () => {
    const current = map.get(host);
    if (!current) return;
    if (current === callback) {
      map.delete(host);
      return;
    }
    if (typeof current !== 'function') {
      current.delete(callback);
      if (current.size === 1) map.set(host, current.values().next().value!);
    }
  };
}

function notifyHostAttributeCallbacks(
  callbacks: (() => void) | Set<() => void> | undefined,
): void {
  if (!callbacks) return;
  if (typeof callbacks === 'function') {
    callbacks();
    return;
  }
  const errors: unknown[] = [];
  for (const callback of [...callbacks]) {
    try {
      callback();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, 'Host attribute observers failed');
}

/**
 * @internal Subscribes to `attributeChangedCallback` notifications on a {@link LyraElement} host
 * for an attribute `LyraElement.observedAttributes` already observes (such as `'aria-describedby'`
 * or `'aria-labelledby'`), avoiding a per-instance `MutationObserver`. Returns a release callback,
 * or `undefined` when `host` is not a `LyraElement` or `attribute` is not centrally observed.
 */
export function observeLyraHostAttribute(
  host: Element,
  attribute: string,
  callback: () => void,
): (() => void) | undefined {
  if (!(host instanceof LyraElement) || !REACTIVE_HOST_ATTRIBUTES.has(attribute)) return undefined;
  if (attribute === 'aria-describedby') {
    return observeSingleSlotHostAttribute(describedByObservers, host, callback);
  }
  if (attribute === 'aria-labelledby') {
    return observeSingleSlotHostAttribute(labelledByObservers, host, callback);
  }
  let byAttribute = otherHostAttributeObservers.get(host);
  if (!byAttribute) otherHostAttributeObservers.set(host, (byAttribute = new Map()));
  let callbacks = byAttribute.get(attribute);
  if (!callbacks) byAttribute.set(attribute, (callbacks = new Set()));
  callbacks.add(callback);
  return () => {
    const currentByAttribute = otherHostAttributeObservers.get(host);
    const currentCallbacks = currentByAttribute?.get(attribute);
    if (!currentCallbacks) return;
    currentCallbacks.delete(callback);
    if (currentCallbacks.size === 0) currentByAttribute!.delete(attribute);
    if (currentByAttribute!.size === 0) otherHostAttributeObservers.delete(host);
  };
}
/** The shared global attributes observed centrally on every LyraElement host. */
const HOST_OBSERVED_ATTRIBUTES: readonly string[] = [
  ...new Set([
    ...REACTIVE_HOST_ATTRIBUTES,
    ...DIRECTION_HOST_ATTRIBUTES,
    ...DOCUMENT_TOKEN_SCOPE_ATTRIBUTES,
  ]),
];
const SCOPE_HOST_ATTRIBUTE_SET: ReadonlySet<string> = new Set(DOCUMENT_TOKEN_SCOPE_ATTRIBUTES);
const HOST_INTEREST_ATTRIBUTES: ReadonlySet<string> = new Set([
  ...HOST_OBSERVED_ATTRIBUTES,
  ...ELEMENT_REFERENCE_HOST_ATTRIBUTES,
]);
const EMPTY_ARRAY: readonly never[] = Object.freeze([]);
const EMPTY_OBJECT: Readonly<Record<string, never>> = Object.freeze({});
/** Lazily extracted class names that make an element a theme scope, read from the generated selector. */
let scopeClasses: readonly string[] | undefined;

/** Only a class list that names a theme-scope class can turn the host into a scope. */
function namesScopeClass(value: string | null): boolean {
  if (!value || (!value.includes('light') && !value.includes('dark'))) return false;
  scopeClasses ??= Array.from(
    DOCUMENT_TOKEN_SCOPE_SELECTOR.matchAll(/\.([\w-]+)/g),
    (match) => match[1]!,
  );
  for (const name of scopeClasses) {
    if (value.includes(name) && value.split(/[\t\n\f\r ]+/).includes(name)) return true;
  }
  return false;
}

const cssRulesText = (sheet: CSSStyleSheet): string =>
  Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
const ownerSheetCtor = (owner: Document | null | undefined) =>
  (owner?.defaultView as (Window & typeof globalThis) | null)?.CSSStyleSheet;

/** A `locale` override is set when it carries more than whitespace. */
function hasLocaleOverride(locale: unknown): boolean {
  return typeof locale === 'string' && locale.trim() !== '';
}

/** A removed `locale` attribute restores the empty default; an empty value stays unreflected. */
const localeAttributeConverter = {
  fromAttribute: (value: string | null): string => value ?? '',
  toAttribute: (value: string): string | null => value || null,
};

/**
 * The instance-level `blur` installed while a focus is queued. A module-level function keeps its
 * identity stable, so removal never depends on a function name a minifier may rewrite.
 */
function cancelDeferredFocusThenBlur(this: LyraElement): void {
  (this as unknown as { cancelDeferredFocus(): void }).cancelDeferredFocus();
  (Object.getPrototypeOf(this) as HTMLElement).blur.call(this);
}

// Constructed sheets belong to a document. Share replacement sheets only within that document;
// weak keys let discarded iframe documents and component classes be collected.
const adoptedComponentSheets = new WeakMap<Document, WeakMap<object, CSSStyleSheet>>();

/** The `adoptedStyleSheets` setter rejects a sheet constructed in another document. The exception
 *  is raised in the shadow root's own realm, so it is matched by name rather than by prototype. */
function isCrossDocumentStyleSheetRejection(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'NotAllowedError'
  );
}

/**
 * True when some prototype between `host`'s own class and `HTMLElement.prototype` already declares
 * its own `autofocus` accessor -- i.e. the component already manages the attribute itself (a
 * `@property() override autofocus` forwarded onto an internal native control, or a bespoke
 * scheduling mechanism such as `<lr-slider>`'s) rather than relying on {@link LyraElement}'s
 * central handling. Walking the chain, instead of a fixed list of component classes, means a
 * future component that adds its own handling is recognized automatically with no change here.
 */
function hasOwnAutofocusAccessor(host: HTMLElement): boolean {
  let prototype: object | null = Object.getPrototypeOf(host);
  while (prototype && prototype !== HTMLElement.prototype) {
    if (Object.getOwnPropertyDescriptor(prototype, 'autofocus')) return true;
    prototype = Object.getPrototypeOf(prototype);
  }
  return false;
}

/**
 * Shared base for every Lyra component. On connect it adopts the document token layer (the shared
 * `--lr-*` outputs, resolved from `--lr-theme-*` inputs at `:root` and at every theme scope) into
 * its document, and into an application shadow root where a scope inside that root needs it. Its
 * own styles carry only the host-local remainder and the preference arms.
 * RTL is handled by components using CSS logical properties rather than a forced `dir`.
 */
export class LyraElement<Events = LyraEventMap> extends LitElement {
  // The host remainder of the token layer. The shared outputs are declared once per document by
  // `ensureLyraTokens()`, not here: one shared sheet, but resolved per scope instead of per host.
  static override styles: CSSResultGroup = [hostTokens];

  /** Optional immutable collection boundary, imported only by components that need it. */
  protected static collectionSupport?: LyraCollectionSupport;

  /** Alias-to-canonical property pairs this element keeps in step while an old name remains
   *  supported; see {@link LyraDeprecatedAliases}. Subclass tables add to their ancestors'. */
  protected static deprecatedAliases?: LyraDeprecatedAliases;

  /**
   * Reactive public properties whose array/tuple assignments cross the shared immutable ownership
   * boundary. Subclasses list only their own collection properties; the descriptor consults the
   * concrete constructor at assignment time, after static initialization has completed.
   */
  protected static readonly ownedCollectionProperties: readonly PropertyKey[] = EMPTY_ARRAY;

  /**
   * Explicit exceptions whose item identity is itself part of the public contract (for example a
   * generic virtual-list row or a command object returned to an imperative callback). The array
   * sequence is still bounded, detached, and frozen; only its item references are retained.
   * Assigning the same array again (or the getter's snapshot) is a no-op: publish a change by
   * assigning a new array.
   */
  protected static readonly identityCollectionProperties: readonly PropertyKey[] = EMPTY_ARRAY;

  /** Exact opaque-object exceptions; unlike item-identity lists, no sequence claim is made. */
  protected static readonly identityCollectionObjectProperties: readonly PropertyKey[] = EMPTY_ARRAY;

  /** Events whose collection-bearing detail is detached and recursively frozen before dispatch. */
  protected static readonly immutableEventDetails: readonly string[] = EMPTY_ARRAY;

  /** Explicit root detail fields whose object identity is part of an enrolled event contract. */
  protected static readonly identityEventDetailProperties: Readonly<
    Record<string, readonly PropertyKey[]>
  > = EMPTY_OBJECT;

  /** Root event arrays whose sequence is owned while each generic/platform item retains identity. */
  protected static readonly identityEventDetailCollectionItems: Readonly<
    Record<string, readonly PropertyKey[]>
  > = EMPTY_OBJECT;

  /** @internal English fallbacks owned by this class hierarchy and generated per component. */
  protected static readonly defaultStrings: Readonly<LyraLocaleStrings> = EMPTY_OBJECT;

  /**
   * Components commonly forward ARIA host attributes to an internal role and derive localization
   * from `lang`/`dir`. These global attributes are not reactive Lit properties, so observe them
   * centrally to keep post-render attribute changes in sync.
   *
   * `super.observedAttributes` is also what finalizes the class (Lit documents this getter as the
   * finalization trigger), so it is the first moment every reactive accessor exists — and the one
   * `customElements.define()` guarantees. The immutable-collection boundary is therefore installed
   * here, right after finalization and before any instance can exist.
   * Collection support is imported explicitly by classes that enroll owned properties.
   */
  static override get observedAttributes(): string[] {
    const attributes = [
      ...new Set([
        ...super.observedAttributes,
        ...HOST_OBSERVED_ATTRIBUTES,
      ]),
    ];
    this.collectionSupport?.installProperties(this);
    // Registration time, not import time: class modules stay free of side effects.
    primeLyraTokens();
    if (DEV_DIAGNOSTICS && Object.hasOwn(this, 'deprecatedAliases') && this.deprecatedAliases && !deprecatedAliasSyncHook) {
      devWarnOnce(`lyra-deprecated-alias-installer:${this.name}`,
        `${this.name} declares deprecatedAliases; call installDeprecatedAliases() in a static block.`);
    }
    return attributes;
  }

  /** Optional locale override. Otherwise the nearest `locale`/`lang` ancestor is used. */
  @property({ reflect: true, useDefault: true, converter: localeAttributeConverter }) locale = '';

  private stringsValue?: LyraLocaleStrings;
  /** The source last assigned to `strings`, tracked weakly for objects so caller bags can be collected. */
  private stringsSource?: WeakRef<object> | { readonly primitive: unknown };
  private stringsWriteGeneration = 0;
  private stringsSnapshotting = false;

  private matchesStringsSource(value: unknown): boolean {
    const source = this.stringsSource;
    if (!source) return value === undefined;
    return 'primitive' in source
      ? Object.is(value, source.primitive)
      : value !== undefined && Object.is(value, source.deref());
  }

  /**
   * Immutable, bounded per-instance message overrides, useful for application-specific wording.
   * Assignment snapshots own data-string/plural entries; malformed/accessor entries are omitted
   * and later caller mutation cannot alter rendered copy without a new assignment.
   */
  @property({ attribute: false })
  get strings(): LyraLocaleStrings {
    return this.stringsValue ?? EMPTY_LOCALE_STRINGS;
  }
  set strings(value: LyraLocaleStrings) {
    // A declarative `.strings=${overrides}` binding re-commits the same object on every parent
    // render; re-snapshotting it would turn each of those into a full update of this element.
    if (this.matchesStringsSource(value)) return;
    const current = this.stringsValue ?? EMPTY_LOCALE_STRINGS;
    if (!this.stringsSnapshotting && Object.is(value, current)) return;
    const previous = current;
    const generation = ++this.stringsWriteGeneration;
    this.stringsSource =
      (typeof value === 'object' && value !== null) || typeof value === 'function'
        ? new WeakRef(value as object)
        : { primitive: value };
    const wasSnapshotting = this.stringsSnapshotting;
    this.stringsSnapshotting = true;
    let snapshot: LyraLocaleStrings;
    try {
      snapshot = snapshotLyraLocaleStrings(value);
    } finally {
      this.stringsSnapshotting = wasSnapshotting;
    }
    // A proxy trap read while snapshotting may have published a newer assignment; keep that winner.
    if (generation !== this.stringsWriteGeneration) return;
    this.stringsValue = snapshot;
    this.requestUpdate('strings', previous);
  }

  private stopLocaleSubscription?: () => void;
  private deferredLocaleSubscribed = false;
  private localeSubscriptionNeeded = false;
  private localeCacheActive = false;
  private lastLocalizedCatalogVersion?: string;
  /** Locale of the last `localize()`; its catalog version is captured when it can next matter. */
  private lastLocalizedLocale?: string;
  private pendingLoadController?: AbortController;
  private pendingLoadInterrupted = false;
  /** Callbacks scheduled during the current update cycle, keyed so that two callers with
   *  *different* purposes each keep a slot. */
  private afterUpdateCallbacks?: Map<string, () => void>;
  /** Callbacks that came due while detached, replayed on reconnect. */
  private deferredAfterUpdate?: Map<string, () => void>;
  /** Options of a `focus()` call queued by `deferFocusUntilRendered()`, until the first render. */
  private pendingFocusOptions?: FocusOptions;
  /** `document.activeElement` when the queued `focus()` was last requested. */
  private queuedFocusOrigin?: Element | null;
  private replayingFocus = false;
  private stopInheritedContextObservation?: () => void;
  private inheritedContextObservationNeeded = false;
  private inPerformUpdate = false;
  private currentUpdateRendered = false;
  /** `undefined` until the first connect decides it, then true only between that connect and the
   *  first update of an element whose shadow DOM a server already rendered. See
   *  {@link seedFirstRenderState}. */
  private hydratingServerShadow?: boolean;
  /** Count of leading server shadow nodes an unpatched Lit would duplicate; removed on first update.
   *  Once set, even to 0, the root holds Lit's own nodes and is never cleared as server markup. */
  private staleServerNodes?: number;
  /** An object property write arrived next to a `<!--lit-node-->` marker before any ancestor
   *  finished `hydrate()`, resolved at `update()` time once `hydrate()` has either run or not. */
  private pendingLitNodeDataWrite = false;
  /** An object the server never saw was assigned before the hydrating update. */
  private assignedServerlessData = false;
  /** Native controls whose visitor edits outlive the hydrating update. */
  private heldServerControls?: HeldServerControls;
  /** Refocuses the counterpart of a focused server node that a client render replaced. */
  private refocusReplacedNode?: () => void;
  /** Browser-only first-render reads coalesced behind one completed hydration update. */
  private deferredFirstRenderSeeds?: Set<() => void>;
  /** Cancels a pending post-hydration release timer in the realm that scheduled it. */
  private cancelHydrationTimer?: () => void;
  /** Whether a post-hydration drain/release has been queued for the current hydration cycle. */
  private hydrationDrainScheduled = false;
  /** Monotonic token invalidating stale post-hydration callbacks across disconnect/reconnect. */
  private hydrationDrainGeneration = 0;
  /**
   * Upgrade-replay guard; see {@link requestUpdate}. `'tracking'` from the first connect until the
   * first update starts, `'replaying'` from then until `shouldUpdate()`, `undefined` otherwise.
   */
  private preUpdateWindow?: 'tracking' | 'replaying';
  /** Single pending pre-update write stored inline; upgrades to a Map only on a second distinct key. */
  private preUpdateSingleKey?: PropertyKey;
  private preUpdateSingleValue?: unknown;
  /** Reactive properties assigned while tracking, then the value each held as the first update began. */
  private preUpdateWrites?: Map<PropertyKey, unknown>;

  constructor() {
    super();
    // The external-label bridge is a property of being form-associated, not of any one component,
    // so it is installed here rather than repeated in every form-associated control that would
    // otherwise have to remember it (and would each be a silent a11y gap when they did not). It
    // costs one controller on a form-associated element and nothing at all on every other -- and,
    // via `externalLabelFactory`, nothing in the *bundle* of a component that never imports
    // `form-control-labels.js` either. See `registerFormControlLabelSupport()`'s own doc.
    if ((this.constructor as { formAssociated?: boolean }).formAssociated) {
      const localFactory = (this.constructor as FormControlLabelFactoryConstructor)[
        FORM_CONTROL_LABEL_FACTORY
      ];
      const controller = (localFactory ?? externalLabelFactory)?.(this);
      if (controller) this.addController(controller);
    }
  }

  /**
   * Records the internals a form-associated component attaches, so shared infrastructure can read
   * the platform-owned form relationships (`labels`, `form`) without every component having to
   * expose its own `internals` field publicly. Components attach through several different
   * spellings — the `FormAssociated` mixin, `attachInternalsSafely()`, a direct call — but all of
   * them bottom out in `host.attachInternals()`, which makes
   * this the one place that sees every case. Behaviour is otherwise unchanged, including the throw
   * a second attachment is required to produce.
   *
   * @internal
   */
  override attachInternals(): ElementInternals {
    const internals = super.attachInternals();
    formInternalsHook?.(this, internals);
    return internals;
  }

  private componentStylesAreInline = false;
  private installedComponentSheets?: readonly CSSStyleSheet[];

  /**
   * Lit caches one constructed `CSSStyleSheet` per class, built in this realm's global document.
   * A shadow root created in another document (an element adopted into an iframe, or a child an
   * adopted element renders later) cannot adopt those sheets: the engine rejects the assignment
   * with `NotAllowedError`. When the owner document has a live `CSSStyleSheet` constructor, clone
   * and share owner-realm constructed sheets per `(document, sheet)` so strict `style-src` CSPs
   * hold; fall back to inline `<style>` elements only for viewless/inert documents or when
   * owner-realm constructed sheet adoption fails. Every other root keeps the shared sheets.
   */
  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    // Runs once, on the first connect. `@lit-labs/ssr-client`'s hydrate support patches LitElement
    // only if it evaluated before Lit (a bundler can move Lit into a shared chunk that evaluates
    // first); unpatched, Lit renders a second template copy in front of a server-rendered shadow
    // root. Only the patch defines an own `observedAttributes` on LitElement. Those server nodes
    // stay readable for server-state seeding until the first update removes them.
    if (this.shadowRoot && !Object.hasOwn(LitElement, 'observedAttributes')) {
      this.staleServerNodes = this.shadowRoot.childNodes.length;
    }
    // From here on the component can write into the server's native controls.
    if (this.shadowRoot && !this.hasUpdated) this.heldServerControls = serverControlsHook?.(this.shadowRoot);
    try {
      return super.createRenderRoot();
    } catch (error) {
      if (!isCrossDocumentStyleSheetRejection(error)) throw error;
      const constructor = this.constructor as typeof LyraElement;
      // The superclass attached the shadow root before the stylesheet assignment was rejected.
      const renderRoot = this.shadowRoot!;
      const owner = this.ownerDocument;
      if (this.adoptOwnerComponentStyles(renderRoot, owner)) {
        this.renderOptions.renderBefore ??= renderRoot.firstChild;
        return renderRoot;
      }
      for (const style of constructor.elementStyles as readonly CSSResultOrNative[]) {
        // policy-allow(inline-style): fallback only for viewless/inert documents or when
        // owner-realm constructed stylesheet adoption fails.
        const element = owner.createElement('style');
        element.textContent = 'cssRules' in style ? cssRulesText(style) : style.cssText;
        renderRoot.appendChild(element);
      }
      this.componentStylesAreInline = true;
      this.renderOptions.renderBefore ??= renderRoot.firstChild;
      return renderRoot;
    }
  }

  private resolveComponentSheets(): CSSStyleSheet[] | undefined {
    const styles = (this.constructor as typeof LyraElement).elementStyles;
    const originals = styles.map((style) => ('cssRules' in style ? style : style.styleSheet));
    return originals.some((sheet) => !sheet) ? undefined : (originals as CSSStyleSheet[]);
  }

  private adoptOwnerComponentStyles(
    root: ShadowRoot,
    owner: Document,
    retained: readonly CSSStyleSheet[] = [],
  ): boolean {
    const Sheet = ownerSheetCtor(owner);
    if (!Sheet || !('adoptedStyleSheets' in root)) return false;
    const componentSheets = this.resolveComponentSheets();
    if (!componentSheets) return false;
    try {
      let cache = adoptedComponentSheets.get(owner);
      if (!cache) adoptedComponentSheets.set(owner, (cache = new WeakMap()));
      const cloneForOwner = (original: CSSStyleSheet): CSSStyleSheet => {
        if ((original as unknown) instanceof Sheet) return original;
        let sheet = cache.get(original);
        if (!sheet) {
          sheet = new Sheet({ disabled: original.disabled, media: original.media.mediaText });
          sheet.replaceSync(cssRulesText(original));
          cache.set(original, sheet);
        }
        return sheet;
      };
      const replacements = componentSheets.map(cloneForOwner);
      const retainedReplacements: CSSStyleSheet[] = [];
      for (const sheet of retained) {
        try {
          retainedReplacements.push(cloneForOwner(sheet));
        } catch {
          // An unreadable caller sheet cannot abort restoring component styles.
        }
      }
      root.adoptedStyleSheets = [...replacements, ...retainedReplacements];
      this.installedComponentSheets = replacements;
      return true;
    } catch {
      return false;
    }
  }

  private restoreAdoptedComponentStyles(): void {
    const root = this.renderRoot as ShadowRoot | undefined;
    const owner = this.ownerDocument;
    // Inline fallbacks move with their root. Inert/SSR documents have no rendering realm;
    // a later adoption into a live document restores constructed sheets there.
    const Sheet = ownerSheetCtor(owner);
    if (!root || this.componentStylesAreInline || !Sheet || !('adoptedStyleSheets' in root)) return;
    const componentSheets = this.resolveComponentSheets();
    if (!componentSheets) return;
    const retained = root.adoptedStyleSheets.filter((sheet) =>
      !componentSheets.includes(sheet) && !this.installedComponentSheets?.includes(sheet));
    try {
      root.adoptedStyleSheets = [...componentSheets, ...retained];
      this.installedComponentSheets = componentSheets;
    } catch (error) {
      if (!isCrossDocumentStyleSheetRejection(error)) throw error;
      this.adoptOwnerComponentStyles(root, owner, retained);
    }
  }

  override connectedCallback(): void {
    if (DEV_DIAGNOSTICS) claimDocumentRuntime(this.ownerDocument);
    // Read before `super`, which creates the render root: on the very first connect a shadow root
    // can only already exist because the parser built it from server-rendered declarative markup,
    // which is exactly when the first browser render has to reproduce that markup rather than
    // whatever the browser alone can see. The SSR generation pass itself never seeds at all (see
    // SEED_FIRST_RENDER_STATE): the server renderer does not even call connectedCallback.
    if (this.hydratingServerShadow === undefined) {
      this.hydratingServerShadow = !this.hasUpdated && this.shadowRoot !== null;
    }
    if (!this.hasUpdated) this.preUpdateWindow ??= 'tracking';
    // Before Lit's first update, so a component never paints without its tokens. Every connect
    // re-checks, which restores a layer an application removed by replacing adoptedStyleSheets.
    ensureLyraTokens(this);
    super.connectedCallback();
    if (DEV_DIAGNOSTICS) {
      warnUnknownAttributes(this);
      warnThemeScopeUsage(this);
    }
    trackInputModality(this.ownerDocument);
    recordLyraOwnerDocumentConnection(this);
    // A reconnected element may sit under a different `lang`/`dir` ancestor,
    // and Lit schedules no update for a pure DOM move — the memo from the
    // previous tree must not carry over.
    if (this.localeCacheActive) invalidateLyraLocaleCache(this);
    this.stopInheritedContextObservation?.();
    this.stopInheritedContextObservation = undefined;
    if (this.inheritedContextObservationNeeded) this.ensureInheritedContextObservation();
    if (this.localeSubscriptionNeeded) this.ensureLocaleSubscription();
    if (this.lastLocalizedCatalogVersion !== undefined) {
      if (this.lastLocalizedCatalogVersion === '' && isDefaultLocaleRegistryIdle() && !hasNonDefaultLocaleAncestor(this)) {
        this.enrollDeferredLocaleSubscription();
      } else {
        this.ensureLocaleCache();
        const currentCatalogVersion = lyraLocaleCatalogVersion(
          resolveLyraLocale(this)
        );
        if (currentCatalogVersion !== this.lastLocalizedCatalogVersion)
          requestContextUpdate(this);
      }
    }
    const deferred = this.deferredAfterUpdate;
    if (deferred) {
      this.deferredAfterUpdate = undefined;
      for (const [key, callback] of deferred)
        this.scheduleAfterUpdate(callback, key);
    }
    if (this.pendingLoadInterrupted) {
      this.pendingLoadInterrupted = false;
      this.resumeInterruptedLoad();
    }
    if (this.hasUpdated && this.hydratingServerShadow === true) this.scheduleHydrationDrain();
  }

  /**
   * Holds the first update while this copy's fallback token sheet waits for the layer text (no
   * `theme.css` or `tokens-root.css` on the page), so a component never paints without its tokens.
   * Beside a static provider nothing is pending and the update runs synchronously, as before.
   */
  protected override scheduleUpdate(): void | Promise<unknown> {
    const pending = this.hasUpdated ? undefined : lyraTokenLayerPending();
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  override disconnectedCallback(): void {
    // A focus queued before the first render belongs to this connection only.
    this.cancelDeferredFocus();
    this.cancelHydrationDrain();
    // Seeds still queued after the hydrating update survive a move (a disconnect and reconnect in
    // one task): the reconnect reschedules their drain and the corrective render. With nothing
    // queued, a hydrated element has nothing left to correct.
    if (this.hasUpdated && !this.deferredFirstRenderSeeds) this.hydratingServerShadow = false;
    const previous = this.pendingLoadController;
    this.pendingLoadController = undefined;
    if (previous) {
      this.pendingLoadInterrupted = true;
      previous.abort();
    }
    // While connected the locale subscription re-renders on catalog changes; from here on only a
    // reconnect can notice one, against the catalogs this element last rendered with.
    if (this.deferredLocaleSubscribed) {
      this.deferredLocaleSubscribed = false;
      removeDeferredLocaleHost(this);
      this.lastLocalizedCatalogVersion = '';
    } else if (this.lastLocalizedLocale !== undefined) {
      this.lastLocalizedCatalogVersion = lyraLocaleCatalogVersion(this.lastLocalizedLocale);
    }
    this.stopLocaleSubscription?.();
    this.stopLocaleSubscription = undefined;
    this.stopInheritedContextObservation?.();
    this.stopInheritedContextObservation = undefined;
    if (this.localeCacheActive) invalidateLyraLocaleCache(this);
    super.disconnectedCallback();
  }

  /**
   * Shared adoption hook for components that retain owner-realm resources. Subclasses override
   * this callback and call `super.adoptedCallback()` just as they do for connect/disconnect; the
   * base invalidation prevents locale or direction state resolved in the former document from
   * surviving until an unrelated update.
   */
  adoptedCallback(): void {
    this.restoreAdoptedComponentStyles();
    if (this.deferredLocaleSubscribed) {
      this.deferredLocaleSubscribed = false;
      removeDeferredLocaleHost(this);
    }
    this.stopLocaleSubscription?.();
    this.stopLocaleSubscription = undefined;
    if (this.localeCacheActive) invalidateLyraLocaleCache(this);
    if (this.isConnected && this.localeSubscriptionNeeded)
      this.ensureLocaleSubscription();
  }

  /**
   * Honors the native `autofocus` attribute/property once, after the first render, for every
   * component whose own `override focus()` already forwards to an internal target. `LyraElement`
   * never sets `shadowRootOptions.delegatesFocus`, so the custom-element host itself is never a
   * native autofocus candidate and the browser's autofocus processing model silently skips it --
   * a component's existing `focus()` forwarding (written for programmatic and label-driven focus)
   * never runs either, because nothing ever calls it. Centralizing that one call here means no
   * individual component has to repeat `<lr-otp-input>`'s own equivalent `firstUpdated()` block.
   *
   * Deliberately skipped for a component that already declares its own `autofocus` accessor
   * somewhere between its prototype and `HTMLElement.prototype` (`<lr-input>`, `<lr-textarea>`,
   * `<lr-select>`, `<lr-slider>`, `<lr-otp-input>`) -- those forward `?autofocus` onto their own
   * internal native control (or, for `<lr-slider>`, schedule their own focus themselves), so the
   * browser's native autofocus algorithm -- or the component's own bespoke handling -- already
   * covers it; nothing here should race a mechanism that already works.
   */
  protected override firstUpdated(changedProperties: PropertyValues): void {
    super.firstUpdated(changedProperties);
    if (typeof Node === 'undefined') return; // pure SSR string generation: no browser focus concept
    // A detached first update keeps its queued seeds; the next connect schedules their drain.
    if (this.hydratingServerShadow === true && !this.hydrationDrainScheduled && this.isConnected)
      this.scheduleHydrationDrain();
    if (!this.autofocus) return;
    if (this.focus === HTMLElement.prototype.focus) return; // no component-owned forwarding target
    if (hasOwnAutofocusAccessor(this)) return;
    // Deferred exactly like `<lr-otp-input>`'s own identical block: focusing synchronously here
    // relays the native `focus` event and changes reactive `focused` state, which Lit correctly
    // diagnoses as an update scheduled from inside the update that just completed.
    this.scheduleAfterUpdate(() => this.focus(), 'lr-global-autofocus');
  }

  /**
   * Queues a `focus()` call that arrives before the first render, when the internal element a
   * component's `focus()` override delegates to does not exist yet.
   *
   * Call it first in such an override: `if (this.deferFocusUntilRendered(options)) return;`. While
   * the element is connected and has not rendered, it records `options` and returns `true`; once
   * the first update completes it calls `focus(options)` again, so the override's own disabled
   * and target checks run against the rendered state. Repeated calls before that collapse to one
   * focus with the latest options, and disconnecting before the first render drops it. After the
   * first render (or while disconnected) it returns `false` and the override proceeds as before.
   * Server-rendered shadow content is already focusable, so hydration never queues.
   */
  protected deferFocusUntilRendered(options?: FocusOptions): boolean {
    if (this.hasUpdated || !this.isConnected || this.hydratingServerShadow || this.replayingFocus) return false;
    const queued = this.pendingFocusOptions !== undefined;
    this.pendingFocusOptions = options ?? {};
    this.queuedFocusOrigin = deepActiveElementIn(this.ownerDocument);
    if (!queued) {
      this.interceptBlurWhileFocusPending();
      const replay = (): void => {
        const pending = this.pendingFocusOptions;
        const origin = this.queuedFocusOrigin;
        this.cancelDeferredFocus();
        if (!pending) return;
        // Focus that moved elsewhere after the request is a newer intent; never steal it back.
        const active = deepActiveElementIn(this.ownerDocument);
        if (active !== origin && active !== null && active !== this.ownerDocument.body) return;
        // Replayed once: an update that never renders (`shouldUpdate()` false) must not requeue.
        this.replayingFocus = true;
        try {
          this.focus(pending);
        } finally {
          this.replayingFocus = false;
        }
      };
      // A failed first update has already reported its own error; drop the queued focus quietly.
      // A throwing `focus()` override is reported like any task error, never as a stray rejection.
      this.updateComplete.then(replay, () => this.cancelDeferredFocus()).catch((error: unknown) => {
        if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
      });
    }
    return true;
  }

  /**
   * `blur()` overrides forward to an internal element that does not exist before the first render,
   * so while a focus is queued an instance-level `blur` cancels it first, then runs the class's own
   * `blur()`. Removed again as soon as the queue settles.
   */
  private interceptBlurWhileFocusPending(): void {
    if (Object.prototype.hasOwnProperty.call(this, 'blur')) return;
    Object.defineProperty(this, 'blur', { configurable: true, writable: true, value: cancelDeferredFocusThenBlur });
  }

  private cancelDeferredFocus(): void {
    this.pendingFocusOptions = undefined;
    this.queuedFocusOrigin = undefined;
    const own = Object.getOwnPropertyDescriptor(this, 'blur');
    if (own?.value === cancelDeferredFocusThenBlur) {
      delete (this as { blur?: unknown }).blur;
    }
  }


  /**
   * Invalidates memoized locale/direction when an update can observe a different context. While
   * connected with inherited-context observation active for a channel, unrelated reactive property
   * writes retain that channel's memo so re-renders do not trigger redundant `getComputedStyle()`
   * or ancestor walks; explicit context updates (`name === undefined`), `locale`/`lang`/`dir`
   * changes, reconnects, adoptions, and observed ancestor mutations still invalidate immediately.
   */
  override requestUpdate(...args: Parameters<LitElement['requestUpdate']>): void {
    if (this.localeCacheActive) {
      const name = args[0];
      if (
        name === undefined ||
        name === LYRA_CONTEXT_UPDATE ||
        name === 'locale' ||
        name === 'lang' ||
        name === 'dir' ||
        !this.isConnected ||
        !this.stopInheritedContextObservation
      ) {
        invalidateLyraLocaleCache(this);
      } else {
        const channels = observedInheritedChannels(this);
        const keepLocale =
          (channels & 1) !== 0 &&
          (this.stopLocaleSubscription !== undefined || this.deferredLocaleSubscribed);
        const keepDirection = (channels & 2) !== 0;
        if (!keepLocale || !keepDirection) {
          invalidateLyraLocaleCache(this, !keepLocale, !keepDirection);
        }
      }
    }
    // Forward every argument: standard (TC39) decorators pass `useNewValue`/`newValue` because a
    // private `accessor` cannot be read back through `this[name]`.
    super.requestUpdate(...args);
    deprecatedAliasSyncHook?.(this, args[0], args[1]);
    // Property writes pass the old value; a bare `requestUpdate(name)` is not an assignment.
    if (this.preUpdateWindow !== undefined && args.length >= 2) this.guardPreUpdateWrite(args[0]);
    if (
      !this.hasUpdated &&
      this.shadowRoot !== null &&
      args.length >= 2 &&
      (this.hydratingServerShadow !== undefined || !this.isConnected)
    ) {
      this.noteServerlessData(args[0]);
    }
  }

  /**
   * Records an object or a filled collection assigned to a property without an attribute. Markup
   * cannot carry it, so unless a Lit template bound it on the server, the server rendered without it.
   */
  private noteServerlessData(name: PropertyKey | undefined): void {
    if (this.assignedServerlessData || name === undefined || hydratingParentDepth > 0) return;
    const options = (this.constructor as typeof LitElement).elementProperties.get(name);
    if (options?.attribute !== false || options.state) return;
    if (!hasServerlessDataValue(() => (this as unknown as Record<PropertyKey, unknown>)[name])) return;
    if (
      this.isConnected &&
      !this.hasAttribute('defer-hydration') &&
      hasPrecedingLitNodeMarker(this) &&
      !hasHydratedLitAncestor(this)
    ) {
      this.pendingLitNodeDataWrite = true;
    } else {
      this.assignedServerlessData = true;
    }
  }

  /**
   * Keeps assignments made after an upgrade from being undone by the values the element held
   * before it. A property assigned to a not-yet-defined element is an own instance property; on
   * upgrade Lit removes it so the reactive accessor works, then assigns the saved value at the
   * start of the first update. A newer assignment in between (a host template that re-rendered
   * while this child's first update was still queued, as happens when a lazily registered child
   * upgrades) is otherwise overwritten by that stale value, and the host never assigns again
   * because its own binding did not change. Writes are recorded from the first connect, which an
   * upgrade runs only after every class-field initializer, so initial values still yield to the
   * pre-upgrade ones; the replay of a recorded property is then followed by the newer value.
   */
  private guardPreUpdateWrite(name: PropertyKey | undefined): void {
    if (name === undefined || !(this.constructor as typeof LitElement).elementProperties.has(name)) return;
    const writes = this.preUpdateWrites;
    if (this.preUpdateWindow === 'tracking') {
      if (writes) {
        writes.set(name, undefined);
      } else if (this.preUpdateSingleKey === undefined || this.preUpdateSingleKey === name) {
        this.preUpdateSingleKey = name;
      } else {
        const map = new Map<PropertyKey, unknown>();
        map.set(this.preUpdateSingleKey, undefined);
        map.set(name, undefined);
        this.preUpdateSingleKey = undefined;
        this.preUpdateWrites = map;
      }
    } else if (this.preUpdateSingleKey !== undefined && this.preUpdateSingleKey === name) {
      const newer = this.preUpdateSingleValue;
      this.preUpdateSingleKey = undefined;
      this.preUpdateSingleValue = undefined;
      (this as unknown as Record<PropertyKey, unknown>)[name] = newer;
    } else if (writes?.has(name)) {
      const newer = writes.get(name);
      // Each property is replayed once; deleting first keeps this restoring write untracked.
      writes.delete(name);
      (this as unknown as Record<PropertyKey, unknown>)[name] = newer;
    }
  }

  protected override performUpdate(): void {
    if (this.preUpdateWindow === 'tracking' && this.isUpdatePending) {
      const writes = this.preUpdateWrites;
      if (writes) {
        const self = this as unknown as Record<PropertyKey, unknown>;
        for (const name of writes.keys()) writes.set(name, self[name]);
        this.preUpdateWindow = 'replaying';
      } else if (this.preUpdateSingleKey !== undefined) {
        this.preUpdateSingleValue = (this as unknown as Record<PropertyKey, unknown>)[this.preUpdateSingleKey];
        this.preUpdateWindow = 'replaying';
      } else {
        this.preUpdateWindow = undefined;
      }
    }
    this.inPerformUpdate = true;
    this.currentUpdateRendered = false;
    let queueRelease: HeldServerControls | undefined;
    if (this.inheritedContextObservationNeeded) beginInheritedContextUpdate(this);
    try {
      super.performUpdate();
    } finally {
      if (this.heldServerControls && (this.hasUpdated || !this.isUpdatePending)) {
        // Outside Lit's update, so the replayed events may change state like any later user edit.
        queueRelease = this.heldServerControls;
        this.heldServerControls = undefined;
      }
      this.inPerformUpdate = false;
      this.currentUpdateRendered = false;
      this.endPreUpdateWindow();
      if (this.inheritedContextObservationNeeded) finishInheritedContextUpdate(this);
      const refocus = this.refocusReplacedNode;
      this.refocusReplacedNode = undefined;
      if (this.hasUpdated) refocus?.();
      queueRelease?.release(this.hasUpdated);
    }
  }

  /** Lit replays pre-upgrade values before calling this; later writes are ordinary ones. */
  protected override shouldUpdate(changedProperties: PropertyValues): boolean {
    this.endPreUpdateWindow();
    return super.shouldUpdate(changedProperties);
  }

  private endPreUpdateWindow(): void {
    if (this.preUpdateWindow !== 'replaying') return;
    this.preUpdateWindow = undefined;
    this.preUpdateSingleKey = undefined;
    this.preUpdateSingleValue = undefined;
    this.preUpdateWrites = undefined;
  }

  protected override update(changedProperties: PropertyValues): void {
    let stale = this.staleServerNodes;
    if (stale) {
      // The server render an unpatched Lit cannot hydrate is replaced by this first client render.
      this.staleServerNodes = 0;
      if (DEV_DIAGNOSTICS) {
        devWarnOnce('lyra-hydration:unpatched', `<${this.localName}>: Lit loaded before @aceshooting/lyra-ui/hydration.js, so server markup was re-rendered, not hydrated.`);
      }
      const root = this.renderRoot as ShadowRoot;
      const activeStale = activeElementIn(root);
      if (activeStale) this.refocusReplacedNode = () => refocusReplacedServerNode(root, activeStale);
      // The server's nodes come first; LitElement pointed `renderBefore` at the first of them.
      while (stale--) root.firstChild?.remove();
      this.renderOptions.renderBefore = root.firstChild;
      // As the hydrate support does, drop the ARIA the server's ElementInternals shim reflected.
      for (const name of this.getAttributeNames()) {
        if (name.startsWith('hydrate-internals-')) {
          this.removeAttribute(name.slice(18));
          this.removeAttribute(name);
        }
      }
    }
    const hydrating = this.hydratingRender && this.staleServerNodes === undefined;
    const active = hydrating ? activeElementIn(this.renderRoot as ShadowRoot) : null;
    if (hydrating && this.pendingLitNodeDataWrite && !hasHydratedLitAncestor(this)) {
      this.assignedServerlessData = true;
    }
    this.pendingLitNodeDataWrite = false;
    if (hydrating && this.assignedServerlessData) {
      // Data the server never had: an unmatched closing marker makes Lit's hydration give up before
      // it adopts anything. Adopting could silently keep stale text and attributes.
      discardServerMarkup(this.renderRoot);
      this.renderRoot.appendChild(this.ownerDocument.createComment('/lit-part'));
    }
    let holdingHydrateDepth = hydrating;
    if (holdingHydrateDepth) hydratingParentDepth += 1;
    try {
      super.update(changedProperties);
    } catch (error) {
      if (holdingHydrateDepth) {
        hydratingParentDepth -= 1;
        holdingHydrateDepth = false;
      }
      // Lit clears the pending flag between `render()` and hydration, so a component's own
      // `render()` failure still surfaces unchanged.
      if (!hydrating || this.isUpdatePending) throw error;
      this.abandonHydration(error, active);
      super.update(changedProperties);
    } finally {
      if (holdingHydrateDepth) hydratingParentDepth -= 1;
    }
    this.currentUpdateRendered = true;
    if (this.inheritedContextObservationNeeded) markInheritedContextUpdateRendered(this);
  }

  /** Clears a server render that `error` proved unusable, so a client render can take its place. */
  private abandonHydration(error: unknown, active: Element | null): void {
    if (DEV_DIAGNOSTICS && !this.assignedServerlessData) {
      devWarnOnce(`lyra-hydration:mismatch:${this.localName}`, `<${this.localName}>: the first browser render does not match the server markup, so it was re-rendered, not hydrated. Give the server and the browser the same initial data. (${String(error)})`);
    }
    this.staleServerNodes = 0;
    discardServerMarkup(this.renderRoot);
    if (active) {
      const root = this.renderRoot as ShadowRoot;
      this.refocusReplacedNode = () => refocusReplacedServerNode(root, active);
    }
  }

  private ensureLocaleCache(): void {
    if (this.localeCacheActive) return;
    this.localeCacheActive = true;
    enableLyraLocaleCache(this);
  }

  private ensureInheritedContextObservation(): void {
    this.inheritedContextObservationNeeded = true;
    if (!this.isConnected || this.stopInheritedContextObservation) return;
    this.stopInheritedContextObservation = observeInheritedContext(this);
    if (this.inPerformUpdate) {
      beginInheritedContextUpdate(this);
      if (this.currentUpdateRendered) markInheritedContextUpdateRendered(this);
    }
  }

  private ensureLocaleSubscription(): void {
    this.localeSubscriptionNeeded = true;
    if (!this.isConnected || this.stopLocaleSubscription) return;
    this.stopLocaleSubscription = subscribeLyraLocaleForHost(this);
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null
  ): void {
    const changed = oldValue !== value;
    const interested = HOST_INTEREST_ATTRIBUTES.has(name);
    let directionHostAttribute = false;
    if (interested) {
      directionHostAttribute =
        changed &&
        DIRECTION_HOST_ATTRIBUTES.has(name) &&
        (name !== 'style' || directionStyleSignature(oldValue) !== directionStyleSignature(value));
      if (directionHostAttribute && this.inheritedContextObservationNeeded) {
        queueInheritedDirectionChange(this, name === 'slot');
      }
      if (
        changed &&
        this.isConnected &&
        (name === 'class' ? namesScopeClass(value) : SCOPE_HOST_ATTRIBUTE_SET.has(name))
      )
        ensureLyraTokens(this);
    }
    const finishAliasWarning = changed ? deprecatedAliasAttributeHook?.(this, name) : undefined;
    super.attributeChangedCallback(name, oldValue, value);
    finishAliasWarning?.();
    if (!interested) return;
    if (
      changed
        ? REACTIVE_HOST_ATTRIBUTES.has(name)
        : value === '' && ELEMENT_REFERENCE_HOST_ATTRIBUTES.has(name)
    ) {
      requestContextUpdate(this);
      if (name === 'aria-describedby') {
        notifyHostAttributeCallbacks(describedByObservers.get(this));
      } else if (name === 'aria-labelledby') {
        notifyHostAttributeCallbacks(labelledByObservers.get(this));
      } else {
        notifyHostAttributeCallbacks(otherHostAttributeObservers.get(this)?.get(name));
      }
    } else if (directionHostAttribute && this.localeCacheActive) {
      // Capture happened before invalidation, so a same-task getter cannot replace the rendered
      // baseline before the coalesced observer comparison runs.
      invalidateLyraLocaleCache(this);
    }
  }

  /** Runs `seed` before first render, or immediately after hydration when adopting a server shadow root. */
  protected seedFirstRenderState(seed: () => void): void {
    if (this.hasUpdated) return;
    this[SEED_FIRST_RENDER_STATE](seed);
  }

  /** @internal */
  [SEED_FIRST_RENDER_STATE](seed: () => void): void {
    if (typeof Node === 'undefined') return;
    if (!this.hydratingServerShadow) {
      seed();
      return;
    }
    (this.deferredFirstRenderSeeds ??= new Set()).add(seed);
    this.scheduleHydrationDrain();
  }

  private cancelHydrationDrain(): void {
    this.hydrationDrainGeneration += 1;
    this.hydrationDrainScheduled = false;
    this.cancelHydrationTimer?.();
    this.cancelHydrationTimer = undefined;
  }

  private scheduleHydrationDrain(): void {
    if (this.hydrationDrainScheduled) return;
    this.hydrationDrainScheduled = true;
    const generation = this.hydrationDrainGeneration;
    void this.updateComplete.then(
      () => {
        if (generation !== this.hydrationDrainGeneration) return;
        if (!this.isConnected) {
          this.hydrationDrainScheduled = false;
          return;
        }
        this.cancelHydrationTimer = scheduleOwnerRealmTask(this, () => {
          this.cancelHydrationTimer = undefined;
          if (generation !== this.hydrationDrainGeneration || !this.isConnected) return;
          this.hydrationDrainScheduled = false;
          this.hydratingServerShadow = false;
          const seeds = this.deferredFirstRenderSeeds;
          this.deferredFirstRenderSeeds = undefined;
          if (!seeds) return;
          drainHydrationSeeds(seeds);
          requestContextUpdate(this);
        });
      },
      () => {
        if (generation !== this.hydrationDrainGeneration) return;
        this.hydrationDrainScheduled = false;
        this.hydratingServerShadow = false;
        this.deferredFirstRenderSeeds = undefined;
      }
    );
  }

  /**
   * Applies browser-derived state immediately, except during a server-shadow hydration's first
   * update. Unlike {@link seedFirstRenderState}, this remains active after the initial mount and
   * is therefore suitable for `slotchange` and observer callbacks that can arrive while Lit is
   * completing hydration.
   */
  protected updateBrowserDerivedState(update: () => void): void {
    this[SEED_FIRST_RENDER_STATE](update);
  }

  /** Whether this render adopts server markup: the first render of a server-rendered element. */
  protected get hydratingRender(): boolean {
    return this.hydratingServerShadow === true && !this.hasUpdated;
  }

  /** Keeps authored slot content visible in SSR/no-JS output until a browser can resolve it. */
  protected renderSlotPresence(present: boolean): boolean {
    return present || this[SLOT_PRESENCE_UNRESOLVED]();
  }

  /** @internal */
  [SLOT_PRESENCE_UNRESOLVED](): boolean {
    return typeof Node === 'undefined' || this.hydratingServerShadow === true;
  }

  /**
   * Called on reconnect when a disconnect aborted a load that had not yet been settled with
   * `endAbortableLoad()`. Override to restart that load; the default does nothing.
   */
  protected resumeInterruptedLoad(): void {}

  /** Marks the load behind `signal` as finished so a later disconnect does not count it as interrupted. */
  protected endAbortableLoad(signal: AbortSignal | undefined): void {
    if (signal && this.pendingLoadController?.signal === signal) this.pendingLoadController = undefined;
  }

  /** Starts a component-owned cancellable load and aborts the previous one. */
  protected beginAbortableLoad(): AbortSignal | undefined {
    this.pendingLoadInterrupted = false;
    // An abort listener may start a load reentrantly; this call supersedes that one too, so abort
    // until no controller is left rather than orphaning a live one behind the new assignment.
    for (let previous = this.pendingLoadController; previous; previous = this.pendingLoadController) {
      this.pendingLoadController = undefined;
      previous.abort();
    }
    const AbortControllerCtor = this.ownerDocument?.defaultView?.AbortController;
    if (!AbortControllerCtor) return undefined;
    this.pendingLoadController = new AbortControllerCtor();
    return this.pendingLoadController.signal;
  }

  /**
   * Runs callbacks once, after the current update completes, coalesced **per `key`**.
   *
   * Repeated schedules under the same key collapse to the first one — that is the whole point for
   * the default `'load'` key, where several property writes in one cycle must produce one fetch
   * rather than one per write. But callers with *different* purposes need their own slot: several
   * viewers schedule a `load()` and a locale-driven search recompute from the same `updated()`.
   * Pass a distinct `key` for distinct work.
   *
   * Lit still runs the update cycle while detached, so callbacks that come due then are held and
   * replayed on reconnect rather than dropped.
   */
  protected scheduleAfterUpdate(callback: () => void, key = 'load'): void {
    const pending = (this.afterUpdateCallbacks ??= new Map());
    if (pending.has(key)) return;
    pending.set(key, callback);
    // Only the first key of a cycle queues the drain; later keys join the same microtask.
    if (pending.size > 1) return;
    queueMicrotask(() => {
      const due = this.afterUpdateCallbacks!;
      this.afterUpdateCallbacks = undefined;
      // One failing callback must not drop the others: the keyed slots exist precisely so that
      // unrelated work (a load, a locale-driven search refresh, autofocus) all runs.
      const errors: unknown[] = [];
      let held: Map<string, () => void> | undefined;
      for (const [dueKey, dueCallback] of due) {
        if (!this.isConnected) {
          held ??= (this.deferredAfterUpdate ??= new Map());
          if (!held.has(dueKey)) held.set(dueKey, dueCallback);
          continue;
        }
        try {
          dueCallback();
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1)
        throw new AggregateError(errors, `${errors.length} after-update callbacks failed.`);
    });
  }

  private enrollDeferredLocaleSubscription(): void {
    if (this.deferredLocaleSubscribed || this.stopLocaleSubscription) return;
    this.deferredLocaleSubscribed = true;
    enrollDeferredLocaleHost(this);
  }

  /** @internal Upgrades a deferred default-English subscription on the first locale/catalog change. */
  upgradeDeferredLocaleSubscription(fromActiveLocale: boolean): void {
    this.deferredLocaleSubscribed = false;
    if (!this.isConnected || ownerView(this) === null) return;
    this.ensureLocaleCache();
    this.ensureLocaleSubscription();
    this.ensureInheritedContextObservation();
    const resolved = resolveLyraLocaleWithHostOverride(this, this.locale);
    recordInheritedLocaleRead(this, resolved);
    this.lastLocalizedLocale = resolved;
    if ((fromActiveLocale && resolved !== 'en') || lyraLocaleCatalogVersion(resolved) !== '') {
      requestContextUpdate(this);
    }
  }

  /** Resolve a localized message using this component's overrides and locale. */
  protected localize(
    key: string,
    fallback?: string,
    values?: Record<string, string | number>
  ): string {
    const trustedDefaults = trustedLyraDefaultStrings((this.constructor as typeof LyraElement).defaultStrings);
    if (
      !this.stringsValue &&
      fallback === undefined &&
      values === undefined &&
      !hasLocaleOverride(this.locale) &&
      isDefaultLocaleRegistryIdle()
    ) {
      const direct = (trustedDefaults as Record<string, unknown>)[key];
      if (typeof direct === 'string' && !hasNonDefaultLocaleAncestor(this)) {
        this.lastLocalizedLocale = 'en';
        if (this.isConnected) this.enrollDeferredLocaleSubscription();
        else this.lastLocalizedCatalogVersion = '';
        return direct;
      }
    }
    this.ensureLocaleCache();
    let effectiveLocale: string | undefined;
    const resolveLocale = () => (effectiveLocale ??= this.effectiveMessageLocale);
    const message = resolveLyraStringWithLocale(
      () => this.hydratingRenderLocale(resolveLocale()),
      key,
      this.stringsValue,
      fallback,
      values,
      trustedDefaults
    );
    const locale = effectiveLocale ?? peekLyraLocale(this);
    // effectiveMessageLocale already recorded an inherited (non-overridden) locale it resolved.
    if ((effectiveLocale === undefined || hasLocaleOverride(this.locale)) && locale !== undefined) {
      this.ensureInheritedContextObservation();
      recordInheritedLocaleRead(this, locale);
    }
    if (locale !== undefined) {
      this.lastLocalizedLocale = locale;
      // A detached update has no subscription to rely on, so capture its catalogs right away.
      if (!this.isConnected) this.lastLocalizedCatalogVersion = lyraLocaleCatalogVersion(locale);
      this.ensureLocaleSubscription();
    }
    return message;
  }

  /** The canonical public locale used for message-catalog lookup and propagation to child controls. */
  protected get effectiveMessageLocale(): string {
    this.ensureLocaleCache();
    const locale = resolveLyraLocaleWithHostOverride(this, this.locale);
    if (hasLocaleOverride(this.locale)) return locale;
    this.ensureInheritedContextObservation();
    recordInheritedLocaleRead(this, locale);
    this.ensureLocaleSubscription();
    return locale;
  }

  /** The message locale to hand a composed child control while rendering: during a hydrating
   * first render it is the locale the server rendered with, so the child's adopted text matches. */
  protected get renderMessageLocale(): string {
    return this.hydratingRenderLocale(this.effectiveMessageLocale);
  }

  /** The canonical, structurally valid locale used for locale-sensitive platform APIs. */
  protected get effectiveLocale(): string {
    return resolveIntlLocale(this.hydratingRenderLocale(this.effectiveMessageLocale));
  }

  /**
   * Hydration adopts server text and attributes without re-checking them, so a hydrating first
   * render resolves messages and formats in the locale the server resolved. The server never sees
   * an ancestor `lang`, only the host's own `locale`/`lang` and its active locale; when the
   * inherited locale differs, the post-hydration render commits it instead of leaving the server
   * text stale.
   */
  private hydratingRenderLocale(locale: string): string {
    if (this.hydratingServerShadow !== true || this.hasUpdated || hasLocaleOverride(this.locale)) return locale;
    const server = resolveLyraServerLocale(this);
    if (server !== locale) this[SEED_FIRST_RENDER_STATE](rerenderAfterHydration);
    return server;
  }

  /** Formats `value` in the effective locale through the shared formatter cache; non-finite prints as 0.
   *  `options` is a plain literal; pass a caller-owned bag to `getNumberFormat()` instead. */
  protected formatLocaleNumber(value: number, options?: Intl.NumberFormatOptions): string {
    return getPlainNumberFormat(this.effectiveLocale, options).format(finiteNumber(value, 0) + 0);
  }

  /** Explicit alias for helpers whose locale role would otherwise be ambiguous. */
  protected get effectiveIntlLocale(): string {
    return this.effectiveLocale;
  }

  /** The effective text direction, including inherited CSS direction. */
  protected get effectiveDirection(): 'ltr' | 'rtl' {
    this.ensureLocaleCache();
    const direction = resolveLyraDirection(this);
    this.ensureInheritedContextObservation();
    recordInheritedDirectionRead(this, direction);
    return direction;
  }

  /** Registers a callback or listener object for a known native event on a broad event map.
   * @ignore The component callback overload documents the listener in the element manifest.
   */
  override addEventListener<K extends keyof HTMLElementEventMap>(
    type: string extends keyof Events ? K : never,
    listener: InstanceListener<this, HTMLElementEventMap[K]>,
    options?: boolean | AddEventListenerOptions
  ): void;
  /** Registers a listener, typed against this component's own event map as well as the native
   *  `HTMLElement` events. Runtime behavior is the native `addEventListener()`. */
  override addEventListener<K extends keyof Events & string>(
    type: K,
    listener: (this: this, event: Events[K]) => unknown,
    options?: boolean | AddEventListenerOptions
  ): void;
  /** Registers a listener, typed against this component's own event map as well as the native
   *  `HTMLElement` events. Runtime behavior is the native `addEventListener()`. */
  override addEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: this, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions
  ): void;
  /** Registers a callback or listener object using the component's event type. */
  override addEventListener<K extends keyof Events & string>(
    type: K,
    listener: InstanceListener<this, Events[K]>,
    options?: boolean | AddEventListenerOptions
  ): void;
  /** Registers a callback or listener object using the native HTML event type. */
  override addEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: InstanceListener<this, HTMLElementEventMap[K]>,
    options?: boolean | AddEventListenerOptions
  ): void;
  /** Registers a listener for any event name. Native registration accepts a null listener. */
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void;
  /** Registers a native listener for any event name. */
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ): void;
  /** Registers a listener, typed against this component's own event map as well as the native
   *  `HTMLElement` events. Runtime behavior is the native `addEventListener()`. */
  override addEventListener(
    type: string,
    listener: unknown,
    options?: boolean | AddEventListenerOptions
  ): void {
    super.addEventListener(
      type,
      listener as EventListenerOrEventListenerObject,
      options
    );
  }

  /** Removes a callback or listener object for a known native event on a broad event map.
   * @ignore The component callback overload documents the listener in the element manifest.
   */
  override removeEventListener<K extends keyof HTMLElementEventMap>(
    type: string extends keyof Events ? K : never,
    listener: InstanceListener<this, HTMLElementEventMap[K]>,
    options?: boolean | EventListenerOptions
  ): void;
  /** Removes a listener registered with `addEventListener()`; runtime behavior is the native
   *  `removeEventListener()`. */
  override removeEventListener<K extends keyof Events & string>(
    type: K,
    listener: (this: this, event: Events[K]) => unknown,
    options?: boolean | EventListenerOptions
  ): void;
  /** Removes a listener registered with `addEventListener()`; runtime behavior is the native
   *  `removeEventListener()`. */
  override removeEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: this, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions
  ): void;
  /** Removes a callback or listener object using the component's event type. */
  override removeEventListener<K extends keyof Events & string>(
    type: K,
    listener: InstanceListener<this, Events[K]>,
    options?: boolean | EventListenerOptions
  ): void;
  /** Removes a callback or listener object using the native HTML event type. */
  override removeEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: InstanceListener<this, HTMLElementEventMap[K]>,
    options?: boolean | EventListenerOptions
  ): void;
  /** Removes a listener for any event name. Native removal accepts a null listener. */
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void;
  /** Removes a native listener for any event name. */
  override removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions
  ): void;
  /** Removes a listener registered with `addEventListener()`; runtime behavior is the native
   *  `removeEventListener()`. */
  override removeEventListener(
    type: string,
    listener: unknown,
    options?: boolean | EventListenerOptions
  ): void {
    super.removeEventListener(
      type,
      listener as EventListenerOrEventListenerObject,
      options
    );
  }

  /**
   * Dispatch a composed, bubbling custom event; notifications are not veto points by default.
   *
   * `name` and `detail` are both checked against the component's own `Events` map — the same map
   * that types {@link addEventListener}. A misspelled event name, or a detail whose shape does not
   * match the one the map (and therefore the JSDoc, the manifest and the docs) advertises, is a
   * compile error rather than a silently-dispatched event nobody listens for. Components that do
   * not declare an event map keep the permissive `LyraEventMap` default.
   */
  protected emit<K extends keyof Events & string>(
    name: K,
    ...args: LyraEmitArgs<Events, K>
  ): LyraEmittedEvent<Events, K> {
    const [detail, options] = args as [unknown, LyraEmitOptions | undefined];
    // Events belong to the element's current document realm. This matters after iframe adoption:
    // consumers legitimately use the owner window's constructor for identity checks, and an
    // event created by the embedding window fails that contract even though dispatch succeeds.
    // Inert documents have no `defaultView` but still retain their creator realm. A probe created
    // by that document exposes the correct constructor; the global fallback exists only for
    // incomplete DOM shims whose `createEvent()` is absent or throws.
    const ownerDocument = (this as unknown as { ownerDocument?: Document })
      .ownerDocument;
    let CustomEventCtor = ownerDocument?.defaultView?.CustomEvent;
    if (!CustomEventCtor && ownerDocument) {
      try {
        const candidate = ownerDocument.createEvent('CustomEvent').constructor;
        if (typeof candidate === 'function') {
          CustomEventCtor = candidate as typeof CustomEvent;
        }
      } catch {
        // Fall through to the compatibility constructor below.
      }
    }
    CustomEventCtor ??= globalThis.CustomEvent;
    const support = collectionSupportFor(this);
    const event = createLyraEvent(
      CustomEventCtor,
      name,
      detail === undefined ? null : support ? support.snapshotEvent(this, name, detail) : detail,
      options,
    );
    this.dispatchEvent(event);
    return event as LyraEmittedEvent<Events, K>;
  }
}
