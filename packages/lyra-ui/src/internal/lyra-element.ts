import { deepActiveElementIn, hasOwnAutofocusAccessor } from './active-element.js';
import {
  LitElement,
  type CSSResultGroup,
  type PropertyValues,
  type ReactiveController,
} from 'lit';
import { property } from 'lit/decorators.js';
import { hostTokens } from './host-tokens.styles.js';
import {
  disconnectHostPreferenceTokens,
  ensureHostPreferenceTokens,
  hostPreferencePending,
  isHostPreferenceSheet,
} from './host-preference-tokens.js';
import { ensureLyraTokens, lyraTokenLayerPending, primeLyraTokens } from './document-tokens.js';
import { DOCUMENT_TOKEN_SCOPE_ATTRIBUTES, DOCUMENT_TOKEN_SCOPE_SELECTOR } from './document-tokens.generated.js';
import { getPlainNumberFormat, resolveIntlLocale } from './intl-cache.js';
import { finiteNumber } from './numbers.js';
import { claimDocumentRuntime } from './runtime-diagnostics.js';
import { DEV_DIAGNOSTICS, devWarnOnce, warnRetiredListener, warnThemeScopeUsage, warnUnknownAttributes, watchRetiredProperties } from './dev-mode-attribute-warning.js';
import type { LyraDeprecatedAliases } from './deprecated-alias-types.js';
import { createLyraEvent } from './lyra-event.js';
import { LYRA_CONTEXT_UPDATE, requestContextUpdate } from './context-update.js';
import {
  enableLyraLocaleCache,
  invalidateLyraLocaleCache,
  lyraLocaleCatalogVersion,
  peekLyraLocale,
  recordLyraOwnerDocumentConnection,
  resolveLyraDirection,
  resolveLyraLocaleWithHostOverride,
  resolveLyraStringWithLocale,
  resolveLyraLocale,
  snapshotLyraLocaleStrings,
  subscribeLyraLocaleForHost,
  trustedLyraDefaultStrings,
} from './localization-runtime.js';
import {
  enrollDeferredLocaleHost,
  hasLocaleOverride,
  hasNonDefaultLocaleAncestor,
  isDefaultLocaleRegistryIdle,
  removeDeferredLocaleHost,
} from './lyra-element-deferred-locale.js';
import {
  adoptProvisionalStyles,
  discardServerMarkup,
  drainHydrationSeeds,
  dropProvisionalStyles,
  hasHydratedLitAncestor,
  loadWhileNeeded,
  replaceServerRender,
} from './lyra-element-chunk-fallback.js';
import type { CrossDocumentStyleHost } from './lyra-cross-document-styles.js';
import type { HydratingUpdateContext, HydrationHost, PendingServerDataWrite } from './lyra-element-hydration.js';
import { ownerView } from './composed-tree.js';
import type { LyraLocaleStrings } from './localization.js';

type DeprecatedAliasSyncHook = (
  host: LyraElement<any>,
  name: PropertyKey | undefined,
  oldValue: unknown,
  constructed: boolean,
) => void;
type DeprecatedAliasAttributeHook = (
  host: LyraElement<any>,
  attribute: string,
  value: string | null,
  reflecting: boolean,
) => void;
type DeprecatedAliasFinishConstructHook = (host: LyraElement<any>) => void;
/** Reads and writes of a server-rendered root's native controls, held until the hydrating update ends. */
export interface HeldServerControls {
  /** Releases the controls. After a completed update (`rendered`) it also replays the visitor's edits. */
  release(rendered: boolean): void;
  /** Lets `hold` take over the controls, with what the component wrote so far. Only a provisional hold has it. */
  handOver?(hold: HoldServerControls): HeldServerControls | undefined;
}
type HoldServerControls = (root: ShadowRoot) => HeldServerControls | undefined;
let serverControlsHook: HoldServerControls | undefined;
let serverControlsGate: HoldServerControls | undefined;
let serverControlsLoader: (() => Promise<void>) | undefined;
let serverControlsLoad: Promise<void> | undefined;

/** @internal Installed by components that render native form controls; see `server-control-edits.ts`. */
export function registerServerControlSupport(hold: HoldServerControls): void {
  serverControlsHook = hold;
}

/**
 * @internal Registers an on-demand loader invoked only when a hydrating server shadow root connects,
 * and the provisional hold that protects its controls until then.
 */
export function registerServerControlLoader(loader: () => Promise<void>, gate: HoldServerControls): void {
  if (serverControlsHook) return;
  serverControlsLoader = loader;
  serverControlsGate = gate;
}

function loadServerControls(): Promise<void> | undefined {
  if (serverControlsHook || !serverControlsLoader) return undefined;
  const loader = serverControlsLoader;
  serverControlsLoad ??= loader().catch(() => {
    serverControlsLoad = undefined;
  });
  return serverControlsLoad;
}

let inputModalityHook: ((doc: Document | null | undefined) => void) | undefined;

/** @internal Installed when a disclosure component imports `focus-modality.ts`. */
export function registerInputModalitySupport(
  track: (doc: Document | null | undefined) => void,
): void {
  inputModalityHook = track;
}

let deprecatedAliasSyncHook: DeprecatedAliasSyncHook | undefined;
let deprecatedAliasAttributeHook: DeprecatedAliasAttributeHook | undefined;
let deprecatedAliasConstructHook: DeprecatedAliasFinishConstructHook | undefined;

/** @internal Installed only by classes that declare deprecated alias tables. */
export function registerDeprecatedAliasSupport(
  sync: DeprecatedAliasSyncHook,
  attribute?: DeprecatedAliasAttributeHook,
  finishConstruct?: DeprecatedAliasFinishConstructHook,
): void {
  deprecatedAliasSyncHook = sync;
  if (DEV_DIAGNOSTICS) {
    deprecatedAliasAttributeHook = attribute;
    deprecatedAliasConstructHook = finishConstruct;
  }
}

// `LyraElement<any>`, not the generic-defaulted `LyraElement`: the hook is invoked from inside the
// class's own constructor/attachInternals(), where `this` is `LyraElement<Events>` for whatever
// `Events` map the concrete subclass declares -- not assignable to a fixed `LyraElement<LyraEventMap>`
// parameter type (contravariance on `emit()`'s event-name parameter). The hook implementations are
// structural only (HTMLElement + ReactiveControllerHost members) and never touch `Events`.
type FormInternalsHook = (host: LyraElement<any>, internals: ElementInternals) => void;
type ExternalLabelFactory = (host: LyraElement<any>) => ReactiveController;

/** @internal Per-constructor override for controls with a deliberately lean label bridge. */
export const FORM_CONTROL_LABEL_FACTORY = /* @__PURE__ */ Symbol('lr-form-control-label-factory');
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

const EMPTY_LOCALE_STRINGS: LyraLocaleStrings = /* @__PURE__ */ Object.freeze(
  /* @__PURE__ */ Object.create(null) as LyraLocaleStrings,
);

// Compact bitmask flags stored in one integer field per instance instead of 9 boolean fields.
const FLAG_LOCALE_CACHE = 1;
const FLAG_LOCALE_SUB = 2;
const FLAG_DEFERRED_LOCALE = 4;
const FLAG_INHERITED_CTX = 8;
const FLAG_IN_PERFORM = 16;
const FLAG_RENDERED = 32;
const FLAG_STRINGS_SNAP = 64;
const FLAG_CROSS_DOC_CREATE = 128;
const FLAG_CROSS_DOC_RESTORE = 256;
const FLAG_IN_UPDATE = 512;
const FLAG_CONSTRUCTED = 1024;
const FLAG_UPGRADING_ATTRS = 2048;
const FLAG_SERVER_RENDER_DROPPED = 4096;

interface ReflectedConverter {
  readonly normalize?: (v: unknown) => unknown;
  readonly normalizeReflected: (host: Element, attr: string, v: unknown) => unknown;
}
const NO_ATTR_HOST = { hasAttribute: () => false } as unknown as Element;
const wrappedReflected = /* @__PURE__ */ new WeakMap<object, readonly [ReflectedConverter, string, (v: unknown) => void]>();

function hasExistingAttributes(host: Element): boolean {
  const c = host as { hasAttributes?: () => boolean; attributes?: { readonly length: number } };
  return typeof c.hasAttributes === 'function' ? c.hasAttributes() : (c.attributes?.length ?? 0) > 0;
}

/** Wraps finalized reactive accessors whose reflected converter exposes `normalizeReflected()`. */
function installReflectedNormalizers(ctor: typeof LyraElement): void {
  const proto = ctor.prototype as object;
  const superProps = (Object.getPrototypeOf(ctor) as typeof LyraElement | null)?.elementProperties;
  for (const [name, opts] of ctor.elementProperties) {
    if (!opts.reflect || opts.noAccessor || (opts as { wrapped?: boolean }).wrapped) continue;
    const conv = opts.converter as Partial<ReflectedConverter> | undefined;
    if (typeof conv !== 'object' || !conv || typeof conv.normalizeReflected !== 'function') continue;
    const attr = opts.attribute === false ? '' : typeof opts.attribute === 'string' ? opts.attribute : typeof name === 'string' ? name.toLowerCase() : '';
    if (!attr) continue;
    let desc = Object.getOwnPropertyDescriptor(proto, name);
    let orig: ((v: unknown) => void) | undefined;
    if (desc) {
      if (superProps?.get(name) === opts || !desc.set || wrappedReflected.has(desc.set)) continue;
      orig = desc.set;
    } else {
      for (let o = Object.getPrototypeOf(proto) as object | null; o && !desc; o = Object.getPrototypeOf(o) as object | null)
        desc = Object.getOwnPropertyDescriptor(o, name);
      if (!desc?.set) continue;
      const prev = wrappedReflected.get(desc.set);
      if (prev && prev[0] === conv && prev[1] === attr) continue;
      orig = prev ? prev[2] : desc.set;
    }
    const c = conv as ReflectedConverter;
    const base = orig;
    const set = function (this: LyraElement<any>, v: unknown): void {
      if (this._lf & FLAG_UPGRADING_ATTRS) {
        base.call(this, c.normalize ? c.normalize(v) : c.normalizeReflected(NO_ATTR_HOST, attr, v));
        return;
      }
      if (!DEV_DIAGNOSTICS) { base.call(this, c.normalizeReflected(this, attr, v)); return; }
      const prev = this._lf & FLAG_IN_UPDATE;
      this._lf |= FLAG_IN_UPDATE;
      let next: unknown;
      try { next = c.normalizeReflected(this, attr, v); } finally { if (!prev) this._lf &= ~FLAG_IN_UPDATE; }
      base.call(this, next);
    };
    wrappedReflected.set(set, [c, attr, base]);
    Object.defineProperty(proto, name, { ...desc, set });
  }
}

// --- Lazy inherited-context observer launcher (loaded on first non-default locale/direction read) ---
type InheritedContextModule = typeof import('./inherited-context-observer.js');
interface PendingInheritedBaseline {
  locale?: string;
  direction?: 'ltr' | 'rtl';
  hostDirChanged?: boolean;
}
let inheritedObserverMod: InheritedContextModule | undefined;
let pendingInheritedHosts: Set<LyraElement<any>> | undefined;
let pendingInheritedBaselines: WeakMap<LyraElement<any>, PendingInheritedBaseline> | undefined;

const DIRECTION_STYLE_HINT = /(?:^|[;\s])(?:direction|all)\s*:|--(?!lr-overlay-stack-index\s*:)/i;
function directionStyleSig(raw: string | null): string {
  return raw && (raw.includes('/*') || raw.includes('\\') || DIRECTION_STYLE_HINT.test(raw)) ? raw : '';
}

function recordPendingContextValue<K extends 'locale' | 'direction'>(
  host: LyraElement<any>,
  key: K,
  value: PendingInheritedBaseline[K],
): void {
  const map = (pendingInheritedBaselines ??= new WeakMap());
  let baseline = map.get(host);
  if (!baseline) map.set(host, (baseline = {}));
  if ((host._lf & FLAG_IN_PERFORM) !== 0 && ((host._lf & FLAG_RENDERED) === 0 || baseline[key] === undefined)) {
    baseline[key] = value;
  } else {
    baseline[key] ??= value;
  }
}

function drainPendingInheritedHosts(mod: InheritedContextModule): void {
  if (!pendingInheritedHosts || pendingInheritedHosts.size === 0) return;
  const hosts = [...pendingInheritedHosts];
  pendingInheritedHosts.clear();
  for (const host of hosts) {
    if (!host.isConnected || (host._lf & FLAG_INHERITED_CTX) === 0 || host._stopCtx) continue;
    const baseline = pendingInheritedBaselines?.get(host);
    if (baseline) pendingInheritedBaselines!.delete(host);
    host._stopCtx = mod.enrollDeferredInheritedHost(
      host,
      baseline,
      (host._lf & FLAG_IN_PERFORM) !== 0,
      (host._lf & FLAG_RENDERED) !== 0,
      (host._lf & FLAG_LOCALE_CACHE) !== 0,
    );
  }
}

const loadInheritedObserver = /* @__PURE__ */ loadWhileNeeded(
  () => import('./inherited-context-observer.js'),
  () => (pendingInheritedHosts?.size ?? 0) > 0,
  (mod) => {
    inheritedObserverMod = mod;
    drainPendingInheritedHosts(mod);
  },
);

// --- Lazy SSR hydration recovery launcher (loaded only when a server shadow root is detected) ---
type HydrationModule = typeof import('./lyra-element-hydration.js');
let hydrationMod: HydrationModule | undefined;
let hydrationLoad: Promise<HydrationModule | undefined> | undefined;
let pendingStaleNodes: WeakMap<LyraElement<any>, number> | undefined;
let pendingServerWrites: WeakMap<LyraElement<any>, PendingServerDataWrite[]> | undefined;
let pendingHydrationSeeds: WeakMap<LyraElement<any>, Set<() => void>> | undefined;

function loadHydrationRecovery(): Promise<HydrationModule | undefined> {
  if (hydrationMod) return Promise.resolve(hydrationMod);
  hydrationLoad ??= import('./lyra-element-hydration.js').then(
    (mod) => {
      hydrationMod = mod;
      hydrationLoad = undefined;
      return mod;
    },
    () => {
      hydrationLoad = undefined;
      return undefined;
    },
  );
  return hydrationLoad;
}

function flushBufferedHydrationState(host: LyraElement<any>, mod: HydrationModule): void {
  const stale = pendingStaleNodes?.get(host);
  if (stale !== undefined) pendingStaleNodes!.delete(host);
  const writes = pendingServerWrites?.get(host);
  if (writes) pendingServerWrites!.delete(host);
  const seeds = pendingHydrationSeeds?.get(host);
  if (seeds) pendingHydrationSeeds!.delete(host);
  if (stale !== undefined || writes || seeds) {
    mod.applyBufferedHydrationState(host as unknown as HydrationHost, stale, writes, seeds);
  }
}

/** Replaces the server markup when the hydration module could not be loaded. */
function dropServerRender(host: LyraElement<any>): void {
  const seeds = pendingHydrationSeeds?.get(host);
  const stale = pendingStaleNodes?.get(host);
  pendingHydrationSeeds?.delete(host);
  pendingServerWrites?.delete(host);
  pendingStaleNodes?.delete(host);
  host.hydratingServerShadow = false;
  if (replaceServerRender(host, stale)) host._lf |= FLAG_SERVER_RENDER_DROPPED;
  if (seeds) drainHydrationSeeds(seeds);
}

// --- Lazy cross-document stylesheet adoption launcher (loaded only on iframe/foreign-doc moves) ---
type CrossDocStylesModule = typeof import('./lyra-cross-document-styles.js');
let crossDocMod: CrossDocStylesModule | undefined;
let crossDocLoad: Promise<CrossDocStylesModule | undefined> | undefined;

function loadCrossDocStyles(): Promise<CrossDocStylesModule | undefined> {
  return (crossDocLoad ??= import('./lyra-cross-document-styles.js').then(
    (mod) => {
      crossDocMod = mod;
      return mod;
    },
    () => {
      crossDocLoad = undefined;
      return undefined;
    },
  ));
}

// --- Deferred pre-render focus state (allocated only when focus() is called before first render) ---
interface DeferredFocusState {
  options?: FocusOptions;
  origin?: Element | null;
  replaying: boolean;
}
let deferredFocusStates: WeakMap<LyraElement<any>, DeferredFocusState> | undefined;

/**
 * The instance-level `blur` installed while a focus is queued. A module-level function keeps its
 * identity stable, so removal never depends on a function name a minifier may rewrite.
 */
function cancelDeferredFocusThenBlur(this: LyraElement<any>): void {
  cancelDeferredFocus(this);
  (Object.getPrototypeOf(this) as HTMLElement).blur.call(this);
}

function cancelDeferredFocus(host: LyraElement<any>): void {
  const state = deferredFocusStates?.get(host);
  if (state) {
    state.options = undefined;
    state.origin = undefined;
  }
  const own = Object.getOwnPropertyDescriptor(host, 'blur');
  if (own?.value === cancelDeferredFocusThenBlur) {
    delete (host as { blur?: unknown }).blur;
  }
}

/** Internal opt-in contract; implementations live outside the base dependency graph. */
export interface LyraCollectionSupport {
  installProperties(ctor: typeof LyraElement): void;
  snapshotEvent(host: LyraElement<any>, name: string, detail: unknown): unknown;
}

const collectionSupportByPrototype = /* @__PURE__ */ new WeakMap<object, LyraCollectionSupport | null>();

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
export const SEED_FIRST_RENDER_STATE = /* @__PURE__ */ Symbol('lr-seed-first-render-state');
/** Internal query used by slot-presence controllers while SSR light DOM is unknowable. */
export const SLOT_PRESENCE_UNRESOLVED = /* @__PURE__ */ Symbol('lr-slot-presence-unresolved');

const REACTIVE_HOST_ATTRIBUTES: ReadonlySet<string> = /* @__PURE__ */ new Set([
  'aria-label',
  'aria-describedby',
  'aria-labelledby',
  'lang',
  'dir',
]);
const DIRECTION_HOST_ATTRIBUTES: ReadonlySet<string> = /* @__PURE__ */ new Set(['class', 'style', 'slot']);
/** Relationship attributes whose element-reflection form (`ariaDescribedByElements`, ...) leaves an
 *  empty attribute: assigning a different element array re-sets `''` to `''`, which no reactive
 *  property sees as a change. */
const ELEMENT_REFERENCE_HOST_ATTRIBUTES: ReadonlySet<string> = /* @__PURE__ */ new Set([
  'aria-describedby',
  'aria-controls',
  'aria-labelledby',
]);

// Tree-shakeable host-attribute observer hook: components that never import
// `observeLyraHostAttribute` drop all observer maps and dispatch helpers cleanly.
let hostAttributeNotifyHook: ((host: LyraElement<any>, name: string) => void) | undefined;
let describedByObservers: WeakMap<LyraElement<any>, (() => void) | Set<() => void>> | undefined;
let labelledByObservers: WeakMap<LyraElement<any>, (() => void) | Set<() => void>> | undefined;
let otherHostAttributeObservers: WeakMap<LyraElement<any>, Map<string, Set<() => void>>> | undefined;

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

function dispatchHostAttributeObservers(host: LyraElement<any>, name: string): void {
  if (name === 'aria-describedby') {
    notifyHostAttributeCallbacks(describedByObservers?.get(host));
  } else if (name === 'aria-labelledby') {
    notifyHostAttributeCallbacks(labelledByObservers?.get(host));
  } else {
    notifyHostAttributeCallbacks(otherHostAttributeObservers?.get(host)?.get(name));
  }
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
  hostAttributeNotifyHook = dispatchHostAttributeObservers;
  if (attribute === 'aria-describedby') {
    return observeSingleSlotHostAttribute((describedByObservers ??= new WeakMap()), host, callback);
  }
  if (attribute === 'aria-labelledby') {
    return observeSingleSlotHostAttribute((labelledByObservers ??= new WeakMap()), host, callback);
  }
  const other = (otherHostAttributeObservers ??= new WeakMap());
  let byAttribute = other.get(host);
  if (!byAttribute) other.set(host, (byAttribute = new Map()));
  let callbacks = byAttribute.get(attribute);
  if (!callbacks) byAttribute.set(attribute, (callbacks = new Set()));
  callbacks.add(callback);
  return () => {
    const currentByAttribute = other.get(host);
    const currentCallbacks = currentByAttribute?.get(attribute);
    if (!currentCallbacks) return;
    currentCallbacks.delete(callback);
    if (currentCallbacks.size === 0) currentByAttribute!.delete(attribute);
    if (currentByAttribute!.size === 0) other.delete(host);
  };
}

/** The shared global attributes observed centrally on every LyraElement host. */
const HOST_OBSERVED_ATTRIBUTES: readonly string[] = /* @__PURE__ */ (() => [
  ...new Set([
    ...REACTIVE_HOST_ATTRIBUTES,
    ...DIRECTION_HOST_ATTRIBUTES,
    ...DOCUMENT_TOKEN_SCOPE_ATTRIBUTES,
  ]),
])();
const SCOPE_HOST_ATTRIBUTE_SET: ReadonlySet<string> = /* @__PURE__ */ new Set(DOCUMENT_TOKEN_SCOPE_ATTRIBUTES);
const HOST_INTEREST_ATTRIBUTES: ReadonlySet<string> = /* @__PURE__ */ new Set([
  ...HOST_OBSERVED_ATTRIBUTES,
  ...ELEMENT_REFERENCE_HOST_ATTRIBUTES,
]);
const EMPTY_ARRAY: readonly never[] = /* @__PURE__ */ Object.freeze([]);
const EMPTY_OBJECT: Readonly<Record<string, never>> = /* @__PURE__ */ Object.freeze({});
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

/** A removed `locale` attribute restores the empty default; an empty value stays unreflected. */
const localeAttributeConverter = {
  fromAttribute: (value: string | null): string => value ?? '',
  toAttribute: (value: string): string | null => value || null,
};

// --- Module-scope helpers for LyraElement internals (mangleable by minifiers) ---
function ensureLocaleCache(host: LyraElement<any>): void {
  if ((host._lf & FLAG_LOCALE_CACHE) !== 0) return;
  host._lf |= FLAG_LOCALE_CACHE;
  enableLyraLocaleCache(host);
}

function ensureInheritedContextObservation(host: LyraElement<any>): void {
  host._lf |= FLAG_INHERITED_CTX;
  if (!host.isConnected || host._stopCtx) return;
  if (inheritedObserverMod) {
    host._stopCtx = inheritedObserverMod.observeInheritedContext(host);
    if ((host._lf & FLAG_IN_PERFORM) !== 0) {
      inheritedObserverMod.beginInheritedContextUpdate(host);
      if ((host._lf & FLAG_RENDERED) !== 0) inheritedObserverMod.markInheritedContextUpdateRendered(host);
    }
    return;
  }
  (pendingInheritedHosts ??= new Set()).add(host);
  loadInheritedObserver();
}

function ensureLocaleSubscription(host: LyraElement<any>): void {
  host._lf |= FLAG_LOCALE_SUB;
  if (!host.isConnected || host._stopLoc) return;
  host._stopLoc = subscribeLyraLocaleForHost(host);
}

function enrollDeferredLocale(host: LyraElement<any>): void {
  // Only a disconnect takes a host out again, and a server-rendered element never disconnects.
  if (!host.isConnected || (host._lf & FLAG_DEFERRED_LOCALE) !== 0 || host._stopLoc) return;
  host._lf |= FLAG_DEFERRED_LOCALE;
  enrollDeferredLocaleHost(host);
}

function recordLocaleRead(host: LyraElement<any>, locale: string | undefined): void {
  if (inheritedObserverMod) inheritedObserverMod.recordInheritedLocaleRead(host, locale);
  else if (locale !== undefined) recordPendingContextValue(host, 'locale', locale);
}

function recordDirectionRead(host: LyraElement<any>, direction: 'ltr' | 'rtl'): void {
  if (inheritedObserverMod) inheritedObserverMod.recordInheritedDirectionRead(host, direction);
  else recordPendingContextValue(host, 'direction', direction);
}

function hydratingRenderLocale(host: LyraElement<any>, locale: string): string {
  if (host.hydratingServerShadow !== true || host.hasUpdated || hasLocaleOverride(host.locale)) return locale;
  return hydrationMod
    ? hydrationMod.resolveHydratingRenderLocale(host as unknown as HydrationHost, locale)
    : locale;
}

function guardPreUpdateWrite(host: LyraElement<any>, name: PropertyKey | undefined): void {
  if (name === undefined || !(host.constructor as typeof LitElement).elementProperties.has(name)) return;
  const writes = host._preWrites;
  if (host._preWin === 'tracking') {
    // A default never replaces a live value or checkedness that was assigned before the upgrade.
    const { settingDefaultValue, settingDefaultChecked } = host as { settingDefaultValue?: boolean; settingDefaultChecked?: boolean };
    if (settingDefaultValue || settingDefaultChecked) return;
    if (writes) {
      writes.set(name, undefined);
    } else if (host._preKey === undefined || host._preKey === name) {
      host._preKey = name;
    } else {
      const map = new Map<PropertyKey, unknown>();
      map.set(host._preKey, undefined);
      map.set(name, undefined);
      host._preKey = undefined;
      host._preWrites = map;
    }
  } else if (host._preKey !== undefined && host._preKey === name) {
    const newer = host._preVal;
    host._preKey = undefined;
    host._preVal = undefined;
    (host as unknown as Record<PropertyKey, unknown>)[name] = newer;
  } else if (writes?.has(name)) {
    const newer = writes.get(name);
    // Each property is replayed once; deleting first keeps this restoring write untracked.
    writes.delete(name);
    (host as unknown as Record<PropertyKey, unknown>)[name] = newer;
  }
}

function endPreUpdateWindow(host: LyraElement<any>): void {
  if (host._preWin !== 'replaying') return;
  host._preWin = undefined;
  host._preKey = undefined;
  host._preVal = undefined;
  host._preWrites = undefined;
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
  protected static override finalize(): void {
    if (Object.hasOwn(this, 'finalized')) return;
    super.finalize();
    installReflectedNormalizers(this);
  }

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

  /** @internal Packed bitmask for boolean instance flags. */
  _lf = 0;
  /** @internal */
  _stopLoc?: () => void;
  /** The load of `beginAbortableLoad()`; `null` after a disconnect aborted it. */
  private _abortableLoad?: AbortController | null;
  /** @internal */
  _stopCtx?: () => void;
  /** @internal */
  _preWin?: 'tracking' | 'replaying';
  /** @internal */
  _preKey?: PropertyKey;
  /** @internal */
  _preVal?: unknown;
  /** @internal */
  _preWrites?: Map<PropertyKey, unknown>;

  private stringsValue?: LyraLocaleStrings;
  /** The source last assigned to `strings`, tracked weakly for objects so caller bags can be collected. */
  private stringsSource?: WeakRef<object> | { readonly primitive: unknown };
  private stringsWriteGeneration?: number;
  private lastLocalizedCatalogVersion?: string;
  /** Locale of the last `localize()`; its catalog version is captured when it can next matter. */
  private lastLocalizedLocale?: string;
  /** Callbacks scheduled during the current update cycle, keyed so that two callers with
   *  *different* purposes each keep a slot. */
  private afterUpdateCallbacks?: Map<string, () => void>;
  /** Callbacks that came due while detached, replayed on reconnect. */
  private deferredAfterUpdate?: Map<string, () => void>;
  /** `undefined` until the first connect decides it, then true only between that connect and the
   *  first update of an element whose shadow DOM a server already rendered. See
   *  {@link seedFirstRenderState}. */
  /** @internal */
  hydratingServerShadow?: boolean;
  /** Native controls whose visitor edits outlive the hydrating update. */
  private heldServerControls?: HeldServerControls;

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
    const source = this.stringsSource;
    const sameSource = !source
      ? value === undefined
      : 'primitive' in source
        ? Object.is(value, source.primitive)
        : value !== undefined && Object.is(value, source.deref());
    if (sameSource) return;
    const current = this.stringsValue ?? EMPTY_LOCALE_STRINGS;
    if ((this._lf & FLAG_STRINGS_SNAP) === 0 && Object.is(value, current)) return;
    const previous = current;
    const generation = (this.stringsWriteGeneration = (this.stringsWriteGeneration ?? 0) + 1);
    this.stringsSource =
      (typeof value === 'object' && value !== null) || typeof value === 'function'
        ? new WeakRef(value as object)
        : { primitive: value };
    const wasSnapshotting = (this._lf & FLAG_STRINGS_SNAP) !== 0;
    this._lf |= FLAG_STRINGS_SNAP;
    let snapshot: LyraLocaleStrings;
    try {
      snapshot = snapshotLyraLocaleStrings(value);
    } finally {
      if (!wasSnapshotting) this._lf &= ~FLAG_STRINGS_SNAP;
    }
    // A proxy trap read while snapshotting may have published a newer assignment; keep that winner.
    if (generation !== this.stringsWriteGeneration) return;
    this.stringsValue = snapshot;
    this.requestUpdate('strings', previous);
  }

  constructor() {
    super();
    if (hasExistingAttributes(this)) {
      this._lf |= FLAG_UPGRADING_ATTRS;
      queueMicrotask(() => { this._lf &= ~FLAG_UPGRADING_ATTRS; });
    }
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
    if (
      DEV_DIAGNOSTICS &&
      deprecatedAliasConstructHook &&
      (this.constructor as { deprecatedAliases?: unknown }).deprecatedAliases
    ) {
      queueMicrotask(() => {
        if ((this._lf & FLAG_CONSTRUCTED) !== 0) return;
        this._lf |= FLAG_CONSTRUCTED;
        deprecatedAliasConstructHook?.(this);
      });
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

  /**
   * Lit caches one constructed `CSSStyleSheet` per class, built in this realm's global document.
   * A shadow root created in another document (an element adopted into an iframe, or a child an
   * adopted element renders later) cannot adopt those sheets: the engine rejects the assignment
   * with `NotAllowedError`, which triggers lazy loading of `lyra-cross-document-styles.ts` to clone
   * owner-realm constructed sheets (or inline `<style>` elements in viewless documents).
   */
  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    // Runs once, on the first connect. `@lit-labs/ssr-client`'s hydrate support patches LitElement
    // only if it evaluated before Lit; unpatched, Lit renders a second template copy in front of a
    // server-rendered shadow root. Capture the leading node count so the first update removes them.
    if (this.shadowRoot && !Object.hasOwn(LitElement, 'observedAttributes')) {
      const count = this.shadowRoot.childNodes.length;
      if (hydrationMod) hydrationMod.recordStaleServerNodes(this as unknown as HydrationHost, count);
      else {
        (pendingStaleNodes ??= new WeakMap()).set(this, count);
        void loadHydrationRecovery();
      }
    }
    // From here on the component can write into the server's native controls.
    if (this.shadowRoot && !this.hasUpdated) this.heldServerControls = (serverControlsHook ?? serverControlsGate)?.(this.shadowRoot);
    try {
      const renderRoot = super.createRenderRoot();
      ensureHostPreferenceTokens(this.shadowRoot, this.ownerDocument);
      return renderRoot;
    } catch (error) {
      if (typeof error !== 'object' || error === null || (error as { name?: unknown }).name !== 'NotAllowedError') {
        throw error;
      }
      // The superclass attached the shadow root before the stylesheet assignment was rejected.
      const renderRoot = this.shadowRoot!;
      if (crossDocMod) {
        crossDocMod.adoptOwnerComponentStylesOnCreate(this as unknown as CrossDocumentStyleHost, renderRoot);
      } else {
        this._lf |= FLAG_CROSS_DOC_CREATE;
        adoptProvisionalStyles(this, renderRoot);
        void loadCrossDocStyles();
      }
      ensureHostPreferenceTokens(renderRoot, this.ownerDocument);
      return renderRoot;
    }
  }

  override connectedCallback(): void {
    this._lf &= ~FLAG_UPGRADING_ATTRS;
    if (DEV_DIAGNOSTICS) {
      if ((this._lf & FLAG_CONSTRUCTED) === 0) {
        this._lf |= FLAG_CONSTRUCTED;
        deprecatedAliasConstructHook?.(this);
      }
      claimDocumentRuntime(this.ownerDocument);
    }
    // Read before `super`, which creates the render root: on the very first connect a shadow root
    // can only already exist because the parser built it from server-rendered declarative markup,
    // which is exactly when the first browser render has to reproduce that markup rather than
    // whatever the browser alone can see.
    if (this.hydratingServerShadow === undefined) {
      this.hydratingServerShadow = !this.hasUpdated && this.shadowRoot !== null;
    }
    if (this.hydratingServerShadow && !this.hasUpdated) {
      void loadHydrationRecovery();
      void loadServerControls();
    }
    if (!this.hasUpdated) this._preWin ??= 'tracking';
    // Before Lit's first update, so a component never paints without its tokens. Every connect
    // re-checks, which restores a layer an application removed by replacing adoptedStyleSheets.
    ensureLyraTokens(this);
    super.connectedCallback();
    ensureHostPreferenceTokens(this.shadowRoot, this.ownerDocument);
    if (DEV_DIAGNOSTICS) {
      warnUnknownAttributes(this);
      watchRetiredProperties(this);
      warnThemeScopeUsage(this);
    }
    inputModalityHook?.(this.ownerDocument);
    recordLyraOwnerDocumentConnection(this);
    // A reconnected element may sit under a different `lang`/`dir` ancestor,
    // and Lit schedules no update for a pure DOM move — the memo from the
    // previous tree must not carry over.
    if ((this._lf & FLAG_LOCALE_CACHE) !== 0) invalidateLyraLocaleCache(this);
    this._stopCtx?.();
    this._stopCtx = undefined;
    if ((this._lf & FLAG_INHERITED_CTX) !== 0) ensureInheritedContextObservation(this);
    if ((this._lf & FLAG_LOCALE_SUB) !== 0) ensureLocaleSubscription(this);
    if (this.lastLocalizedCatalogVersion !== undefined) {
      if (this.lastLocalizedCatalogVersion === '' && isDefaultLocaleRegistryIdle() && !hasNonDefaultLocaleAncestor(this)) {
        enrollDeferredLocale(this);
      } else {
        ensureLocaleCache(this);
        const locale = resolveLyraLocale(this);
        // The default-English fast path rendered without a subscription; follow the locale from here.
        if ((this._lf & FLAG_LOCALE_SUB) === 0) {
          ensureLocaleSubscription(this);
          ensureInheritedContextObservation(this);
          recordLocaleRead(this, locale);
        }
        const currentCatalogVersion = lyraLocaleCatalogVersion(locale);
        if (currentCatalogVersion !== this.lastLocalizedCatalogVersion) requestContextUpdate(this);
      }
    }
    const deferred = this.deferredAfterUpdate;
    if (deferred) {
      this.deferredAfterUpdate = undefined;
      for (const [key, callback] of deferred) this.scheduleAfterUpdate(callback, key);
    }
    if (this._abortableLoad === null) {
      this._abortableLoad = undefined;
      this.resumeInterruptedLoad();
    }
    if (this.hasUpdated && this.hydratingServerShadow === true) {
      hydrationMod?.scheduleHydrationDrain(this as unknown as HydrationHost);
    }
  }

  /**
   * Holds the first update while this copy's fallback token sheet waits for the layer text (no
   * `theme.css` or `tokens-root.css` on the page), or while an on-demand hydration or cross-document
   * style chunk loads. Beside a static provider on a client-rendered element nothing is pending and
   * the update runs synchronously.
   */
  protected override scheduleUpdate(): void | Promise<unknown> {
    const tokenPending = this.hasUpdated ? undefined : lyraTokenLayerPending();
    const prefPending = this.hasUpdated ? undefined : hostPreferencePending(this.ownerDocument);
    const needsHydration =
      !this.hasUpdated &&
      (this.hydratingServerShadow === true ||
        (this.hydratingServerShadow === undefined && this.shadowRoot !== null));
    const hydrationPending = needsHydration && !hydrationMod ? loadHydrationRecovery() : undefined;
    const controlsPending = needsHydration ? loadServerControls() : undefined;
    const crossDocFlags = this._lf & (FLAG_CROSS_DOC_CREATE | FLAG_CROSS_DOC_RESTORE);
    const crossDocPending = crossDocFlags !== 0 && !crossDocMod ? loadCrossDocStyles() : undefined;
    if (tokenPending || prefPending || hydrationPending || controlsPending || crossDocPending) {
      return Promise.all([tokenPending, prefPending, hydrationPending, controlsPending, crossDocPending]).then(() => {
        if (crossDocMod) this.flushPendingCrossDocStyles(crossDocMod);
        if (hydrationMod) flushBufferedHydrationState(this, hydrationMod);
        else if (needsHydration) {
          // The markup is replaced, so what the visitor entered into it is read first.
          this.holdServerControls();
          dropServerRender(this);
        }
        return super.scheduleUpdate();
      });
    }
    if (crossDocFlags !== 0 && crossDocMod) this.flushPendingCrossDocStyles(crossDocMod);
    if (needsHydration && hydrationMod) flushBufferedHydrationState(this, hydrationMod);
    return super.scheduleUpdate();
  }

  private holdServerControls(): void {
    const held = this.heldServerControls;
    if (!serverControlsHook || !this.shadowRoot || (held && !held.handOver)) return;
    this.heldServerControls = held?.handOver ? held.handOver(serverControlsHook) : serverControlsHook(this.shadowRoot);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    const complete = super.getUpdateComplete();
    const pendingCrossDoc = (this._lf & (FLAG_CROSS_DOC_CREATE | FLAG_CROSS_DOC_RESTORE)) !== 0;
    const pendingPref = hostPreferencePending(this.ownerDocument);
    if (!pendingCrossDoc && !pendingPref) return complete;
    return complete.then(async (result) => {
      if ((this._lf & (FLAG_CROSS_DOC_CREATE | FLAG_CROSS_DOC_RESTORE)) !== 0) {
        const mod = await loadCrossDocStyles();
        if (mod) this.flushPendingCrossDocStyles(mod);
      }
      await hostPreferencePending(this.ownerDocument);
      ensureHostPreferenceTokens(this.shadowRoot, this.ownerDocument, this.isConnected);
      return result;
    });
  }

  private flushPendingCrossDocStyles(mod: CrossDocStylesModule): void {
    const flags = this._lf & (FLAG_CROSS_DOC_CREATE | FLAG_CROSS_DOC_RESTORE);
    if (flags === 0) return;
    this._lf &= ~(FLAG_CROSS_DOC_CREATE | FLAG_CROSS_DOC_RESTORE);
    if (this.shadowRoot) dropProvisionalStyles(this, this.shadowRoot);
    if ((flags & FLAG_CROSS_DOC_CREATE) !== 0 && this.shadowRoot) {
      mod.adoptOwnerComponentStylesOnCreate(this as unknown as CrossDocumentStyleHost, this.shadowRoot);
      ensureHostPreferenceTokens(this.shadowRoot, this.ownerDocument, this.isConnected);
    } else if ((flags & FLAG_CROSS_DOC_RESTORE) !== 0 && this.renderRoot) {
      mod.restoreAdoptedComponentStyles(this as unknown as CrossDocumentStyleHost, isHostPreferenceSheet);
      ensureHostPreferenceTokens(this.shadowRoot, this.ownerDocument, this.isConnected);
    }
  }

  override disconnectedCallback(): void {
    disconnectHostPreferenceTokens(this.shadowRoot);
    // A focus queued before the first render belongs to this connection only.
    if (deferredFocusStates?.has(this)) cancelDeferredFocus(this);
    hydrationMod?.handleHydratedDisconnect(this as unknown as HydrationHost);
    const load = this._abortableLoad;
    if (load) {
      this._abortableLoad = null;
      load.abort();
    }
    // While connected the locale subscription re-renders on catalog changes; from here on only a
    // reconnect can notice one, against the catalogs this element last rendered with.
    if ((this._lf & FLAG_DEFERRED_LOCALE) !== 0) {
      this._lf &= ~FLAG_DEFERRED_LOCALE;
      removeDeferredLocaleHost(this);
      this.lastLocalizedCatalogVersion = '';
    } else if (this.lastLocalizedLocale !== undefined) {
      this.lastLocalizedCatalogVersion = lyraLocaleCatalogVersion(this.lastLocalizedLocale);
    }
    this._stopLoc?.();
    this._stopLoc = undefined;
    this._stopCtx?.();
    this._stopCtx = undefined;
    pendingInheritedHosts?.delete(this);
    if ((this._lf & FLAG_LOCALE_CACHE) !== 0) invalidateLyraLocaleCache(this);
    super.disconnectedCallback();
  }

  /**
   * Shared adoption hook for components that retain owner-realm resources. Subclasses override
   * this callback and call `super.adoptedCallback()` just as they do for connect/disconnect; the
   * base invalidation prevents locale or direction state resolved in the former document from
   * surviving until an unrelated update.
   */
  adoptedCallback(): void {
    disconnectHostPreferenceTokens(this.shadowRoot);
    if (crossDocMod) {
      crossDocMod.restoreAdoptedComponentStyles(this as unknown as CrossDocumentStyleHost, isHostPreferenceSheet);
      ensureHostPreferenceTokens(this.shadowRoot, this.ownerDocument, this.isConnected);
    } else if (this.renderRoot && this.ownerDocument?.defaultView) {
      this._lf |= FLAG_CROSS_DOC_RESTORE;
      if (this.shadowRoot) adoptProvisionalStyles(this, this.shadowRoot);
      void loadCrossDocStyles().then((mod) => {
        if (mod) this.flushPendingCrossDocStyles(mod);
      });
    } else if (this.ownerDocument?.defaultView) {
      void loadCrossDocStyles();
    }
    if ((this._lf & FLAG_DEFERRED_LOCALE) !== 0) {
      this._lf &= ~FLAG_DEFERRED_LOCALE;
      removeDeferredLocaleHost(this);
    }
    this._stopLoc?.();
    this._stopLoc = undefined;
    if ((this._lf & FLAG_LOCALE_CACHE) !== 0) invalidateLyraLocaleCache(this);
    if (this.isConnected && (this._lf & FLAG_LOCALE_SUB) !== 0) ensureLocaleSubscription(this);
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
    if (this.hydratingServerShadow === true) {
      hydrationMod?.handleFirstUpdatedHydration(this as unknown as HydrationHost);
    }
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
    const map = deferredFocusStates;
    const existing = map?.get(this);
    if (this.hasUpdated || !this.isConnected || this.hydratingServerShadow || existing?.replaying) return false;
    const state: DeferredFocusState = existing ?? { replaying: false };
    if (!existing) (deferredFocusStates ??= new WeakMap()).set(this, state);
    const queued = state.options !== undefined;
    state.options = options ?? {};
    state.origin = deepActiveElementIn(this.ownerDocument);
    if (!queued) {
      if (!Object.prototype.hasOwnProperty.call(this, 'blur')) {
        Object.defineProperty(this, 'blur', {
          configurable: true,
          writable: true,
          value: cancelDeferredFocusThenBlur,
        });
      }
      const replay = (): void => {
        const pending = state.options;
        const origin = state.origin;
        cancelDeferredFocus(this);
        if (!pending) return;
        // Focus that moved elsewhere after the request is a newer intent; never steal it back.
        const active = deepActiveElementIn(this.ownerDocument);
        if (active !== origin && active !== null && active !== this.ownerDocument.body) return;
        // Replayed once: an update that never renders (`shouldUpdate()` false) must not requeue.
        state.replaying = true;
        try {
          this.focus(pending);
        } finally {
          state.replaying = false;
        }
      };
      // A failed first update has already reported its own error; drop the queued focus quietly.
      // A throwing `focus()` override is reported like any task error, never as a stray rejection.
      this.updateComplete.then(replay, () => cancelDeferredFocus(this)).catch((error: unknown) => {
        if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
      });
    }
    return true;
  }

  /**
   * Invalidates memoized locale/direction when an update can observe a different context. While
   * connected with inherited-context observation active for a channel, unrelated reactive property
   * writes retain that channel's memo so re-renders do not trigger redundant `getComputedStyle()`
   * or ancestor walks; explicit context updates (`name === undefined`), `locale`/`lang`/`dir`
   * changes, reconnects, adoptions, and observed ancestor mutations still invalidate immediately.
   */
  override requestUpdate(...args: Parameters<LitElement['requestUpdate']>): void {
    if ((this._lf & FLAG_LOCALE_CACHE) !== 0) {
      const name = args[0];
      if (
        name === undefined ||
        name === LYRA_CONTEXT_UPDATE ||
        name === 'locale' ||
        name === 'lang' ||
        name === 'dir' ||
        !this.isConnected ||
        !this._stopCtx ||
        !inheritedObserverMod
      ) {
        invalidateLyraLocaleCache(this);
      } else {
        const channels = inheritedObserverMod.observedInheritedChannels(this);
        const keepLocale = (channels & 1) !== 0 && this._stopLoc !== undefined;
        const keepDirection = (channels & 2) !== 0;
        if (!keepLocale || !keepDirection) {
          invalidateLyraLocaleCache(this, !keepLocale, !keepDirection);
        }
      }
    }
    // Forward every argument: standard (TC39) decorators pass `useNewValue`/`newValue` because a
    // private `accessor` cannot be read back through `this[name]`.
    super.requestUpdate(...args);
    deprecatedAliasSyncHook?.(
      this,
      args[0],
      args[1],
      DEV_DIAGNOSTICS ? (this._lf & FLAG_CONSTRUCTED) !== 0 : true,
    );
    // Property writes pass the old value; a bare `requestUpdate(name)` is not an assignment.
    if (this._preWin !== undefined && args.length >= 2) guardPreUpdateWrite(this, args[0]);
    if (
      !this.hasUpdated &&
      this.shadowRoot !== null &&
      args.length >= 2 &&
      (this.hydratingServerShadow === true ||
        (this.hydratingServerShadow === undefined && !this.isConnected))
    ) {
      if (hydrationMod) {
        hydrationMod.noteServerlessDataWrite(this as unknown as HydrationHost, args[0]);
      } else if (args[0] !== undefined) {
        const map = (pendingServerWrites ??= new WeakMap());
        let list = map.get(this);
        if (!list) map.set(this, (list = []));
        list.push({
          name: args[0],
          wasConnected: this.isConnected,
          hadDeferHydration: this.hasAttribute('defer-hydration'),
          hadHydratedAncestor: hasHydratedLitAncestor(this),
        });
        void loadHydrationRecovery();
      }
    }
  }

  protected override performUpdate(): void {
    this._lf &= ~FLAG_UPGRADING_ATTRS;
    if (DEV_DIAGNOSTICS && (this._lf & FLAG_CONSTRUCTED) === 0) {
      this._lf |= FLAG_CONSTRUCTED;
      deprecatedAliasConstructHook?.(this);
    }
    if (this._preWin === 'tracking' && this.isUpdatePending) {
      const writes = this._preWrites;
      if (writes) {
        const self = this as unknown as Record<PropertyKey, unknown>;
        for (const name of writes.keys()) writes.set(name, self[name]);
        this._preWin = 'replaying';
      } else if (this._preKey !== undefined) {
        this._preVal = (this as unknown as Record<PropertyKey, unknown>)[this._preKey];
        this._preWin = 'replaying';
      } else {
        this._preWin = undefined;
      }
    }
    if (this.hydratingServerShadow === true && !this.hasUpdated) this.holdServerControls();
    this._lf = (this._lf | FLAG_IN_PERFORM) & ~FLAG_RENDERED;
    let queueRelease: HeldServerControls | undefined;
    if ((this._lf & FLAG_INHERITED_CTX) !== 0) inheritedObserverMod?.beginInheritedContextUpdate(this);
    try {
      super.performUpdate();
    } finally {
      if (this.heldServerControls && (this.hasUpdated || !this.isUpdatePending)) {
        // Outside Lit's update, so the replayed events may change state like any later user edit.
        queueRelease = this.heldServerControls;
        this.heldServerControls = undefined;
      }
      this._lf &= ~(FLAG_IN_PERFORM | FLAG_RENDERED);
      endPreUpdateWindow(this);
      if ((this._lf & FLAG_INHERITED_CTX) !== 0) inheritedObserverMod?.finishInheritedContextUpdate(this);
      hydrationMod?.runPostUpdateRefocus(this as unknown as HydrationHost);
      queueRelease?.release(this.hasUpdated);
    }
  }

  /** Lit replays pre-upgrade values before calling this; later writes are ordinary ones. */
  protected override shouldUpdate(changedProperties: PropertyValues): boolean {
    endPreUpdateWindow(this);
    return super.shouldUpdate(changedProperties);
  }

  protected override update(changedProperties: PropertyValues): void {
    let hydratingCtx: HydratingUpdateContext | undefined;
    if (hydrationMod && (this.hydratingServerShadow === true || !this.hasUpdated)) {
      flushBufferedHydrationState(this, hydrationMod);
      hydratingCtx = hydrationMod.beginHydratingUpdate(this as unknown as HydrationHost, this.hydratingRender);
    }
    if (DEV_DIAGNOSTICS) this._lf |= FLAG_IN_UPDATE;
    try {
      super.update(changedProperties);
    } catch (error) {
      if ((this._lf & FLAG_SERVER_RENDER_DROPPED) !== 0 && !this.isUpdatePending) {
        discardServerMarkup(this.shadowRoot!);
      } else if (!hydratingCtx || !hydrationMod?.recoverHydratingUpdateError(this as unknown as HydrationHost, hydratingCtx, error)) {
        throw error;
      }
      this._lf &= ~FLAG_SERVER_RENDER_DROPPED;
      hydratingCtx = undefined;
      super.update(changedProperties);
    } finally {
      if (DEV_DIAGNOSTICS) this._lf &= ~FLAG_IN_UPDATE;
      if (hydratingCtx) hydrationMod?.endHydratingUpdate(hydratingCtx);
    }
    this._lf |= FLAG_RENDERED;
    if ((this._lf & FLAG_INHERITED_CTX) !== 0) inheritedObserverMod?.markInheritedContextUpdateRendered(this);
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null,
  ): void {
    this._lf &= ~FLAG_UPGRADING_ATTRS;
    const changed = oldValue !== value;
    const interested = HOST_INTEREST_ATTRIBUTES.has(name);
    let directionHostAttribute = false;
    if (interested) {
      if (
        changed &&
        (this._lf & (FLAG_INHERITED_CTX | FLAG_LOCALE_CACHE)) !== 0 &&
        DIRECTION_HOST_ATTRIBUTES.has(name)
      ) {
        directionHostAttribute =
          name !== 'style' || directionStyleSig(oldValue) !== directionStyleSig(value);
        if (directionHostAttribute && (this._lf & FLAG_INHERITED_CTX) !== 0) {
          if (inheritedObserverMod) {
            inheritedObserverMod.queueInheritedDirectionChange(this, name === 'slot');
          } else {
            pendingInheritedBaselines!.get(this)!.hostDirChanged = true;
          }
        }
      }
      if (
        changed &&
        this.isConnected &&
        (name === 'class' ? namesScopeClass(value) : SCOPE_HOST_ATTRIBUTE_SET.has(name))
      ) {
        ensureLyraTokens(this);
      }
    }
    if (DEV_DIAGNOSTICS) {
      if ((this._lf & FLAG_CONSTRUCTED) === 0) {
        this._lf |= FLAG_CONSTRUCTED;
        deprecatedAliasConstructHook?.(this);
      }
      if (changed) {
        deprecatedAliasAttributeHook?.(this, name, value, (this._lf & FLAG_IN_UPDATE) !== 0);
      }
    }
    super.attributeChangedCallback(name, oldValue, value);
    if (!interested) return;
    if (
      changed
        ? REACTIVE_HOST_ATTRIBUTES.has(name)
        : value === '' && ELEMENT_REFERENCE_HOST_ATTRIBUTES.has(name)
    ) {
      requestContextUpdate(this);
      hostAttributeNotifyHook?.(this, name);
    } else if (directionHostAttribute && (this._lf & FLAG_LOCALE_CACHE) !== 0) {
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
    if (hydrationMod) {
      hydrationMod.queueHydrationSeed(this as unknown as HydrationHost, seed);
    } else {
      const map = (pendingHydrationSeeds ??= new WeakMap());
      let seeds = map.get(this);
      if (!seeds) map.set(this, (seeds = new Set()));
      seeds.add(seed);
      void loadHydrationRecovery().then((mod) => {
        if (!mod) return;
        flushBufferedHydrationState(this, mod);
      });
    }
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
   * Starts a load that a disconnect or the next call aborts.
   * @deprecated Removed no earlier than 41.0.0. Manage an `AbortController` of your own.
   */
  protected beginAbortableLoad(): AbortSignal | undefined {
    // An abort listener may start another load; this call replaces that one too.
    for (let load = this._abortableLoad; load; load = this._abortableLoad) {
      this._abortableLoad = undefined;
      load.abort();
    }
    const Controller = this.ownerDocument?.defaultView?.AbortController;
    this._abortableLoad = Controller && new Controller();
    return this._abortableLoad?.signal;
  }

  /**
   * Marks the load behind `signal` as finished, so a later disconnect does not interrupt it.
   * @deprecated Removed no earlier than 41.0.0. Manage an `AbortController` of your own.
   */
  protected endAbortableLoad(signal: AbortSignal | undefined): void {
    if (signal && this._abortableLoad?.signal === signal) this._abortableLoad = undefined;
  }

  /**
   * Called on reconnect after a disconnect aborted an unfinished `beginAbortableLoad()`.
   * @deprecated Removed no earlier than 41.0.0. Restart the load in `connectedCallback()`.
   */
  protected resumeInterruptedLoad(): void {}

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

  /** @internal Upgrades a deferred default-English subscription on the first locale/catalog change. */
  upgradeDeferredLocaleSubscription(fromActiveLocale: boolean): void {
    this._lf &= ~FLAG_DEFERRED_LOCALE;
    if (!this.isConnected || ownerView(this) === null) return;
    ensureLocaleCache(this);
    ensureLocaleSubscription(this);
    ensureInheritedContextObservation(this);
    const resolved = resolveLyraLocaleWithHostOverride(this, this.locale);
    recordLocaleRead(this, resolved);
    this.lastLocalizedLocale = resolved;
    if ((fromActiveLocale && resolved !== 'en') || lyraLocaleCatalogVersion(resolved) !== '') {
      requestContextUpdate(this);
    }
  }

  /** Resolve a localized message using this component's overrides and locale. */
  protected localize(
    key: string,
    fallback?: string,
    values?: Record<string, string | number>,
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
        enrollDeferredLocale(this);
        return direct;
      }
    }
    ensureLocaleCache(this);
    let effectiveLocale: string | undefined;
    const resolveLocale = () => (effectiveLocale ??= this.effectiveMessageLocale);
    const message = resolveLyraStringWithLocale(
      () => hydratingRenderLocale(this, resolveLocale()),
      key,
      this.stringsValue,
      fallback,
      values,
      trustedDefaults,
    );
    const locale = effectiveLocale ?? peekLyraLocale(this);
    // effectiveMessageLocale already recorded an inherited (non-overridden) locale it resolved.
    if ((effectiveLocale === undefined || hasLocaleOverride(this.locale)) && locale !== undefined) {
      ensureInheritedContextObservation(this);
      recordLocaleRead(this, locale);
    }
    if (locale !== undefined) {
      this.lastLocalizedLocale = locale;
      // A detached update has no subscription to rely on, so capture its catalogs right away.
      if (!this.isConnected) this.lastLocalizedCatalogVersion = lyraLocaleCatalogVersion(locale);
      ensureLocaleSubscription(this);
    }
    return message;
  }

  /** The canonical public locale used for message-catalog lookup and propagation to child controls. */
  protected get effectiveMessageLocale(): string {
    ensureLocaleCache(this);
    const locale = resolveLyraLocaleWithHostOverride(this, this.locale);
    if (hasLocaleOverride(this.locale)) return locale;
    ensureInheritedContextObservation(this);
    recordLocaleRead(this, locale);
    ensureLocaleSubscription(this);
    return locale;
  }

  /** The message locale to hand a composed child control while rendering: during a hydrating
   * first render it is the locale the server rendered with, so the child's adopted text matches. */
  protected get renderMessageLocale(): string {
    return hydratingRenderLocale(this, this.effectiveMessageLocale);
  }

  /** The canonical, structurally valid locale used for locale-sensitive platform APIs. */
  protected get effectiveLocale(): string {
    return resolveIntlLocale(hydratingRenderLocale(this, this.effectiveMessageLocale));
  }

  /** @deprecated Removed no earlier than 41.0.0. Use `effectiveLocale`. */
  protected get effectiveIntlLocale(): string {
    return this.effectiveLocale;
  }

  /** Formats `value` in the effective locale through the shared formatter cache; non-finite prints as 0.
   *  `options` is a plain literal; pass a caller-owned bag to `getNumberFormat()` instead. */
  protected formatLocaleNumber(value: number, options?: Intl.NumberFormatOptions): string {
    return getPlainNumberFormat(this.effectiveLocale, options).format(finiteNumber(value, 0) + 0);
  }

  /** The effective text direction, including inherited CSS direction. */
  protected get effectiveDirection(): 'ltr' | 'rtl' {
    ensureLocaleCache(this);
    const direction = resolveLyraDirection(this);
    ensureInheritedContextObservation(this);
    recordDirectionRead(this, direction);
    return direction;
  }

  /** Registers a callback or listener object for a known native event on a broad event map.
   * @ignore The component callback overload documents the listener in the element manifest.
   */
  override addEventListener<K extends keyof HTMLElementEventMap>(
    type: string extends keyof Events ? K : never,
    listener: InstanceListener<this, HTMLElementEventMap[K]>,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** Registers a listener, typed against this component's own event map as well as the native
   *  `HTMLElement` events. Runtime behavior is the native `addEventListener()`. */
  override addEventListener<K extends keyof Events & string>(
    type: K,
    listener: (this: this, event: Events[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** Registers a listener, typed against this component's own event map as well as the native
   *  `HTMLElement` events. Runtime behavior is the native `addEventListener()`. */
  override addEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: this, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** Registers a callback or listener object using the component's event type. */
  override addEventListener<K extends keyof Events & string>(
    type: K,
    listener: InstanceListener<this, Events[K]>,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** Registers a callback or listener object using the native HTML event type. */
  override addEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: InstanceListener<this, HTMLElementEventMap[K]>,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** Registers a listener for any event name. Native registration accepts a null listener. */
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void;
  /** Registers a native listener for any event name. */
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void;
  /** Registers a listener, typed against this component's own event map as well as the native
   *  `HTMLElement` events. Runtime behavior is the native `addEventListener()`. */
  override addEventListener(
    type: string,
    listener: unknown,
    options?: boolean | AddEventListenerOptions,
  ): void {
    if (DEV_DIAGNOSTICS) warnRetiredListener(this, type);
    super.addEventListener(
      type,
      listener as EventListenerOrEventListenerObject,
      options,
    );
  }

  /** Removes a callback or listener object for a known native event on a broad event map.
   * @ignore The component callback overload documents the listener in the element manifest.
   */
  override removeEventListener<K extends keyof HTMLElementEventMap>(
    type: string extends keyof Events ? K : never,
    listener: InstanceListener<this, HTMLElementEventMap[K]>,
    options?: boolean | EventListenerOptions,
  ): void;
  /** Removes a listener registered with `addEventListener()`; runtime behavior is the native
   *  `removeEventListener()`. */
  override removeEventListener<K extends keyof Events & string>(
    type: K,
    listener: (this: this, event: Events[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  /** Removes a listener registered with `addEventListener()`; runtime behavior is the native
   *  `removeEventListener()`. */
  override removeEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: this, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  /** Removes a callback or listener object using the component's event type. */
  override removeEventListener<K extends keyof Events & string>(
    type: K,
    listener: InstanceListener<this, Events[K]>,
    options?: boolean | EventListenerOptions,
  ): void;
  /** Removes a callback or listener object using the native HTML event type. */
  override removeEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: InstanceListener<this, HTMLElementEventMap[K]>,
    options?: boolean | EventListenerOptions,
  ): void;
  /** Removes a listener for any event name. Native removal accepts a null listener. */
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void;
  /** Removes a native listener for any event name. */
  override removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ): void;
  /** Removes a listener registered with `addEventListener()`; runtime behavior is the native
   *  `removeEventListener()`. */
  override removeEventListener(
    type: string,
    listener: unknown,
    options?: boolean | EventListenerOptions,
  ): void {
    super.removeEventListener(
      type,
      listener as EventListenerOrEventListenerObject,
      options,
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
