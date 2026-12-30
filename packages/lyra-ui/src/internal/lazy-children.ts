import type { ReactiveControllerHost } from 'lit';
import { sharedBrowserRegistry } from './browser-registry.js';
import { missingInScope, isDefinedForRoot, registryForRoot, scopeOf, warnMissingInPlainScope, type LyraDefinitionRoot } from './definition-registry.js';
import { tag } from './prefix.js';
import { DEV_DIAGNOSTICS, devWarn, diagnosticText } from './dev-warning.js';

/** Registration imports keyed by unprefixed child tag name (`'select'`, `'date-input'`). */
export type LazyChildLoaders = Readonly<Record<string, () => Promise<unknown>>>;

interface LazyChildren {
  readonly remaining: Map<string, () => Promise<unknown>>;
  readonly pending: Map<string, Promise<boolean>>;
  readonly names: readonly string[];
  /** One selector matching any still-remaining child undefined; rebuilt when `remaining` changes. */
  selector: string | undefined;
}

const lazyChildrenRegistryKey = Symbol.for('@aceshooting/lyra-ui.lazy-children.v1');
interface LazyChildrenRegistryState {
  readonly owners: Map<string, LazyChildren>;
  readonly classOwned: WeakMap<LazyChildLoaders, LazyChildren>;
}
const { owners, classOwned } = sharedBrowserRegistry<LazyChildrenRegistryState>(
  lazyChildrenRegistryKey,
  () => ({
    owners: new Map<string, LazyChildren>(),
    classOwned: new WeakMap<LazyChildLoaders, LazyChildren>(),
  }),
);

const stateFor = (loaders: LazyChildLoaders): LazyChildren => ({
  remaining: new Map(Object.entries(loaders)),
  pending: new Map(),
  names: Object.keys(loaders),
  selector: undefined,
});

/**
 * Installs the optional child registrations a composite's default entry defers until first use.
 * The class module only names its `owner`; a lean entry that installs nothing leaves every child
 * to the consumer's own imports.
 */
export function defineLazyChildren(owner: string, loaders: LazyChildLoaders): void {
  owners.set(owner, stateFor(loaders));
}

/**
 * A definition upgrades only the elements in the document of its own registry. A child that was
 * rendered into another document (a frame or a popup) before its code arrived is upgraded here in
 * this document and put back, with its content and the properties it was given.
 */
function upgradeForeignChildren(root: ParentNode): void {
  if ((root as Partial<Node>).ownerDocument === document || scopeOf(root as ParentNode & LyraDefinitionRoot)) return;
  for (const child of root.querySelectorAll(':not(:defined)')) {
    const { parentNode, nextSibling } = child;
    // An earlier turn may have upgraded it along with the element around it.
    if (!parentNode || !customElements.get(child.localName) || child.matches(':defined')) continue;
    document.adoptNode(child);
    customElements.upgrade(child);
    parentNode.insertBefore(child, nextSibling);
  }
}

/**
 * Starts the registration of every deferred child that `root` currently contains undefined and
 * returns a promise for those registrations and the first render of the connected children, or
 * `undefined` when none is outstanding. A child in a detached root is only registered: its first
 * render needs a connection, so waiting for it would never end. A host may therefore load through
 * a detached root what it is about to show, and awaits the children it then mounts.
 * `owner` is either a name installed by `defineLazyChildren()` or a module-level loader record a class module owns itself (children it
 * must reach whichever entry registered it). Each child loads once per page; a failed import is
 * forgotten so the next call, from the host's next update, retries it. Nothing schedules that
 * update: a host that must recover without one awaits the result and requests it itself. The
 * returned promise never rejects, so a host's `updateComplete` stays settleable; it resolves
 * `false` when any of the awaited imports failed. A root that contains none of the remaining
 * children costs one selector query, so hosts that update often still gate the call on a cheap
 * condition for the state that renders those children.
 * A root in a scoped registry has only the definitions of that scope. Nothing is imported for what
 * the scope lacks: the promise resolves `false` then, whatever the page has. A child that was made
 * with the page's registry gets nothing from a scope that has its class, so that one is imported.
 */
export function loadLazyChildren(
  owner: string | LazyChildLoaders,
  root: ParentNode | null | undefined,
): Promise<boolean> | undefined {
  if (!root || typeof root.querySelector !== 'function') return undefined;
  const scope = scopeOf(root as ParentNode & LyraDefinitionRoot);
  const lacking = scope ? lackingInScope(owner, root) : undefined;
  let children: LazyChildren | undefined;
  if (typeof owner === 'string') {
    children = owners.get(owner);
  } else {
    children = classOwned.get(owner);
    if (!children) classOwned.set(owner, children = stateFor(owner));
  }
  if (!children) return lacking;
  const state = children;
  const contains = (selector: string): boolean => (scope
    ? Array.from(root.querySelectorAll(selector)).some((child) => !child.matches(':defined') && !scopeOf(child) && scope.get(child.localName))
    : root.querySelector(selector) !== null);
  // Only the children of this root: a slow import that another root waits for must not hold it up.
  const loads: Promise<boolean>[] = [];
  const wait = (name: string, load: Promise<boolean>): void => {
    loads.push(load.then((loaded) => {
      const failed = failedChildren.get(root);
      if (loaded) failed?.delete(tag(name));
      else if (failed) failed.add(tag(name));
      else failedChildren.set(root, new Set([tag(name)]));
      return loaded;
    }));
  };
  for (const [name, load] of state.pending) if (contains(tag(name))) wait(name, load);
  state.selector ??= Array.from(state.remaining.keys(), (name) => `${tag(name)}:not(:defined)`).join(',');
  const outstanding = state.selector !== '' && contains(state.selector);
  if (outstanding) for (const [name, load] of state.remaining) {
    if (!contains(`${tag(name)}:not(:defined)`)) continue;
    state.remaining.delete(name);
    state.selector = undefined;
    const attempt = Promise.resolve()
      .then(load)
      .then(() => true, (error: unknown) => {
        state.remaining.set(name, load);
        state.selector = undefined;
        if (DEV_DIAGNOSTICS) devWarn(`Lyra: <${tag(name)}> could not be registered; it is retried when its host next updates. ${diagnosticText(error)}`);
        return false;
      })
      .finally(() => {
        state.pending.delete(name);
      });
    state.pending.set(name, attempt);
    wait(name, attempt);
  }
  if (loads.length === 0) return lacking;
  // A pending load may have been started by another root, so every caller settles its own children.
  // Connection is read once the code is here: a host removed meanwhile must settle as well.
  return Promise.all(loads.map((load) => load.then((loaded) => {
    if (loaded) upgradeForeignChildren(root);
    return loaded;
  })))
    .then((results) => Promise.all(state.names.flatMap((name) => Array.from(root.querySelectorAll(tag(name)),
      // A child whose own update failed reports that itself; its registration still succeeded.
      (child): Promise<unknown> => (child.isConnected
        ? Promise.resolve((child as Element & { updateComplete?: Promise<unknown> }).updateComplete).catch(() => undefined)
        : Promise.resolve()))))
      .then(() => !lacking && results.every(Boolean)));
}

/** The child names of `owner`, or `undefined` for an owner whose loaders are not installed. */
const childNames = (owner: string | LazyChildLoaders): readonly string[] | undefined =>
  typeof owner === 'string' ? owners.get(owner)?.names : Object.keys(owner);

/** The undefined children of `owner` in `root`. A scope is usually built from classes alone, which
 *  installs no loaders; there every undefined element of this library belongs to the owner. In a
 *  scope, an element that the application made with the page's registry never does, unless the scope
 *  has its class: then the code is loaded for the page. */
function undefinedChildren(owner: string | LazyChildLoaders, root: ParentNode): Element[] {
  const names = childNames(owner);
  const scope = scopeOf(root as ParentNode & LyraDefinitionRoot);
  if (names) {
    const children = names.length ? Array.from(root.querySelectorAll(names.map((name) => `${tag(name)}:not(:defined)`).join(','))) : [];
    return scope ? children.filter((child) => scopeOf(child) === scope || scope.get(child.localName)) : children;
  }
  if (!scope) return [];
  return Array.from(root.querySelectorAll(':not(:defined)')).filter((child) => child.localName.startsWith(tag('')) && scopeOf(child) === scope);
}

/** Records the children that the scope of `root` lacks; `undefined` when it has all of them. */
function lackingInScope(owner: string | LazyChildLoaders, root: ParentNode): Promise<boolean> | undefined {
  const names = [...new Set(undefinedChildren(owner, root).map((child) => child.localName))];
  const missing = missingInScope(root as ParentNode & LyraDefinitionRoot, names);
  if (!missing.length) return undefined;
  const failed = failedChildren.get(root) ?? new Set<string>();
  failedChildren.set(root, failed);
  const host = ((root as Partial<ShadowRoot>).host ?? root) as Element;
  const scope = scopeOf(root as ParentNode & LyraDefinitionRoot)!;
  for (const name of missing) {
    warnMissingInPlainScope(host, scope, name);
    failed.add(name);
  }
  return Promise.resolve(false);
}

/** The children of a root whose load failed. One that is still on its way is not missing yet. */
const failedChildren = new WeakMap<ParentNode, Set<string>>();

const pendingLazyLoads = new WeakMap<object, Promise<unknown>>();

/** Records an active lazy-child load for `host`, to be awaited from its `getUpdateComplete()`. */
export function trackLazyChildLoad(host: object, work: Promise<unknown>): void {
  const existing = pendingLazyLoads.get(host);
  const combined = existing ? Promise.allSettled([existing, work]) : work;
  pendingLazyLoads.set(host, combined);
  const settled = (): void => {
    if (pendingLazyLoads.get(host) === combined) pendingLazyLoads.delete(host);
  };
  combined.then(settled, settled);
}

type LazyChildHost = Element & { readonly renderRoot?: ParentNode | null };

/** Children whose failure was announced; one failed import concerns every host of the page. A child
 *  that anyone defined later cannot fail again, so nothing has to be forgotten here. */
const announcedFailures = new Set<string>();
/** What a scope lacks says nothing about the page or about another scope. */
const announcedInScope = new WeakMap<CustomElementRegistry, Set<string>>();
function announcedFor(root: ParentNode | null | undefined): Set<string> {
  const scope = scopeOf(root as (ParentNode & LyraDefinitionRoot) | null | undefined);
  if (!scope) return announcedFailures;
  let announced = announcedInScope.get(scope);
  if (!announced) announcedInScope.set(scope, announced = new Set());
  return announced;
}
/** A live region needs this long between mounting and its first text, or a reader can miss it. */
const LIVE_REGION_SETTLE_MS = 100;
/** The roots that one announcement of a host and owner waits for. A child that is replaced again and
 *  again fails each time, and must not start an announcement each time. */
const waitingAnnouncements = new WeakMap<object, Map<string | LazyChildLoaders, Set<ParentNode>>>();

/** Whether `child` shows inside `host` once it is defined. The fallback of a filled slot, closed
 *  details and hidden content do not; whether the host itself shows is not asked. */
function isRenderedIn(child: Element, host: object): boolean {
  let node: Node | null | undefined = child;
  while (node && node !== host) {
    const { parentNode }: Node = node;
    if (node.nodeType === 1) {
      const element = node as Element, parent = parentNode as Element | null;
      if (parent?.localName === 'slot' && (parent as HTMLSlotElement).assignedNodes().length > 0) return false;
      if (parent?.localName === 'details' && !(parent as HTMLDetailsElement).open && element.localName !== 'summary') return false;
      // Styles may hide the child only until it is defined, so of its own only the attribute counts.
      if (element === child ? element.hasAttribute('hidden') : getComputedStyle(element).display === 'none') return false;
      if (element.assignedSlot) { node = element.assignedSlot; continue; }
    }
    node = parentNode ?? (node as Partial<ShadowRoot>).host;
  }
  return true;
}

/** The children of `owner` in `root` that `host` really renders now and whose code failed to load. */
function missingLazyChildren(host: object, owner: string | LazyChildLoaders, root: ParentNode | null | undefined): Element[] {
  const failed = root ? failedChildren.get(root) : undefined;
  if (!root || !failed?.size) return [];
  return undefinedChildren(owner, root).filter((child) => failed.has(child.localName) && isRenderedIn(child, host)
    // A definition upgrades a disconnected child only once it is connected.
    && (child.isConnected || !isDefinedForRoot(root as ParentNode & LyraDefinitionRoot, child.localName)));
}

/** The first of the missing children, see {@link missingLazyChildren}. */
function missingLazyChild(host: object, owner: string | LazyChildLoaders, root: ParentNode | null | undefined): Element | null {
  return missingLazyChildren(host, owner, root)[0] ?? null;
}

/** Whether every undefined child of `owner` in `root` failed already, so that none asks for its first load. */
export function onlyFailedChildren(owner: string | LazyChildLoaders, root: ParentNode): boolean {
  const failed = failedChildren.get(root);
  return undefinedChildren(owner, root).every((child) => failed?.has(child.localName));
}

/** Calls `run` once anyone defines `child`. The registry keeps its promise for the life of the page,
 *  so it holds neither `target` nor `root`. */
function whenLazyChildDefined<T extends object>(
  child: Element,
  root: ParentNode,
  target: T,
  run: (target: T, root: ParentNode | undefined) => void,
): void {
  const targetRef = new WeakRef(target), rootRef = new WeakRef(root);
  for (const registry of new Set([customElements, registryForRoot(root as ParentNode & LyraDefinitionRoot)])) {
    void registry?.whenDefined(child.localName).then(() => {
      const current = targetRef.deref();
      if (current) run(current, rootRef.deref());
    });
  }
}

/**
 * Says that a part is missing, for hosts without a notice of their own (`LazyPartFailures`). The
 * source is the host when it shows a notice, which also stands for a decorative child; otherwise it
 * is the undefined child, so one inside closed content stays silent until it is wanted.
 */
async function announceMissingChild(
  host: LazyChildHost,
  owner: string | LazyChildLoaders,
  root: ParentNode | null | undefined,
  notice: boolean,
): Promise<void> {
  if (!root) return;
  let waiting = waitingAnnouncements.get(host);
  if (!waiting) waitingAnnouncements.set(host, waiting = new Map());
  const joined = waiting.get(owner);
  if (joined) {
    joined.add(root);
    return;
  }
  const roots = new Set([root]);
  waiting.set(owner, roots);
  const missing = (): Element[] => (host.isConnected ? [...roots].flatMap((each) => missingLazyChildren(host, owner, each)) : []);
  const unsaid = (): Element | undefined => missing().find((child) => !announced.has(child.localName));
  const announced = announcedFor(root);
  let settling = false;
  try {
    // On demand: most hosts carry the announcer already, and the others keep their size.
    const { acquireAnnouncementSink } = await import('./announcer.js');
    const source = unsaid();
    if (!source) return;
    const sink = acquireAnnouncementSink('assertive', { document: host.ownerDocument, source: notice ? host : source });
    settling = true;
    setTimeout(() => {
      waiting.delete(owner);
      const text = (host as unknown as { localize?(key: string): string }).localize?.('agentQuestionFormLoadFailed') ?? '';
      const current = unsaid();
      // Another child can come first meanwhile, for example in details that opened.
      const moved = current !== undefined && current !== source && !notice;
      const said = current !== undefined && !moved && sink.announce(text);
      // One message covers every child that is missing at this moment.
      if (said) for (const child of missing()) announced.add(child.localName);
      // The message stays readable for its own lifetime; an empty region goes at once.
      if (said) setTimeout(() => { sink.release(); }, sink.messageTtlMs);
      else sink.release();
      if (moved) for (const each of roots) void announceMissingChild(host, owner, each, notice).catch(() => { /* The announcer is missing as well. */ });
    }, LIVE_REGION_SETTLE_MS);
  } finally {
    if (!settling) waiting.delete(owner);
  }
}

/** One part of a host whose code failed to load. The failure is a fact; whether it matters is asked. */
interface FailedPart {
  readonly id: unknown;
  readonly needed: () => boolean;
  readonly children?: FailedChildren | undefined;
  /** Whether `children.root` was a part of the host, not only a place to ask from. */
  readonly inside: boolean;
  readonly listening: AbortController;
  /** What the last check found. */
  shown: boolean;
  /** The next request comes from the update that shows the failure, and must not repeat the load. */
  repeats: boolean;
}
interface FailedChildren { readonly owner: string | LazyChildLoaders; readonly root: ParentNode }

/** Whether `root` is a part of `host`; an inner root, for example of a table, can be replaced. */
export function belongsTo(root: ParentNode, host: object): boolean {
  let node: Node | null | undefined = root as ParentNode & Node;
  while (node && node !== host) node = node.parentNode ?? (node as Partial<ShadowRoot>).host;
  return node === host;
}

/**
 * The parts of `host` whose code failed to load. A notice shows while {@link any} is true: a part
 * failed and the host needs it now. Nobody has to take a failure back. The question is asked again
 * after each update and connection of the host, and when content moves in or out of a slot, a
 * section opens or anyone defines a child. The host then updates if the answer changed.
 */
export class FailedParts {
  #parts: FailedPart[] = [];
  #observing = false;
  readonly #watched = new Set<string>();

  constructor(
    private readonly host: LazyChildHost,
    /** Runs when a part starts to be missing, not while it stays so. */
    private readonly announce: (part: Pick<FailedPart, 'id' | 'children'>) => void,
  ) {}

  /** Whether the host misses a part now. */
  get any(): boolean {
    return this.#parts.some((part) => this.#misses(part));
  }

  /** Whether the part is missing now. */
  has(id: unknown): boolean {
    return this.#parts.some((part) => part.id === id && this.#misses(part));
  }

  /** Records a failed load. With `children`, only a child that the host renders counts as missing. */
  record(id: unknown, needed: () => boolean, children?: FailedChildren): void {
    this.#observe();
    const known = this.#find(id, children?.root);
    // An older failure that did not matter any more does not hide that this one is new.
    const missed = known !== undefined && this.#misses(known);
    if (known) this.#remove(known);
    const part: FailedPart = {
      id, needed, children, inside: children !== undefined && belongsTo(children.root, this.host),
      listening: new AbortController(), shown: known !== undefined && known.shown && missed, repeats: known?.repeats ?? false,
    };
    const { signal } = part.listening;
    const check = (): void => { this.check(); };
    children?.root.addEventListener('slotchange', check, { signal });
    children?.root.addEventListener('toggle', check, { capture: true, signal });
    this.#parts.push(part);
    this.check();
  }

  /** Moves the failure of a part to another root, for a part that has only one. */
  replace(id: unknown, root: ParentNode): void {
    const known = this.#parts.find((part) => part.id === id && part.children?.root !== root);
    if (!known) return;
    this.#remove(known);
    this.#parts.push({ ...known, inside: false, children: known.children && { ...known.children, root } });
  }

  /** Drops the failures of a part, for example because a later load succeeded. */
  forget(id: unknown): void {
    let shown = false;
    for (const part of this.#parts.filter((each) => each.id === id)) {
      shown ||= part.shown;
      this.#remove(part);
    }
    // Hosts call this from `updated()`, where a direct request would be an update right after an update.
    if (shown) queueMicrotask(() => { this.#requestUpdate(); });
  }

  /** Whether the running update only shows the failure of this part. True once per failure. */
  takeRepeat(id: unknown, root: ParentNode): boolean {
    const part = this.#find(id, root), repeats = part?.repeats ?? false;
    if (part) part.repeats = false;
    return repeats;
  }

  /** Compares what the notice says with what the host needs now. */
  check(): void {
    if (!this.host.isConnected) return;
    let changed = false;
    for (const part of [...this.#parts]) {
      if (this.#isGone(part)) this.#remove(part);
      else this.#watch(part);
      const misses = this.#misses(part);
      if (misses === part.shown) continue;
      part.shown = misses;
      changed = true;
      if (misses) this.announce(part);
    }
    if (!changed) return;
    // Every missing part is asked for in that update, which runs in this task.
    for (const part of this.#parts) part.repeats = part.shown;
    // The parts of that moment: a second record of one failure replaces its part.
    setTimeout(() => { for (const part of this.#parts) part.repeats = false; });
    this.#requestUpdate();
  }

  #find(id: unknown, root: ParentNode | undefined): FailedPart | undefined {
    return this.#parts.find((part) => part.id === id && part.children?.root === root);
  }

  #misses(part: FailedPart): boolean {
    if (!this.#parts.includes(part) || this.#isGone(part) || !part.needed()) return false;
    return !part.children || missingLazyChild(this.host, part.children.owner, part.children.root) !== null;
  }

  /** A root that left the host waits for nothing any more; when it comes back, the host asks again. */
  #isGone(part: FailedPart): boolean {
    return part.inside && !belongsTo(part.children!.root, this.host);
  }

  #remove(part: FailedPart): void {
    part.listening.abort();
    this.#parts = this.#parts.filter((each) => each !== part);
  }

  #watch({ children }: FailedPart): void {
    if (!children) return;
    for (const child of missingLazyChildren(this.host, children.owner, children.root)) {
      if (this.#watched.has(child.localName)) continue;
      this.#watched.add(child.localName);
      whenLazyChildDefined(child, children.root, this, (current) => {
        for (const part of current.#parts) if (part.children) upgradeForeignChildren(part.children.root);
        current.check();
      });
    }
  }

  #observe(): void {
    if (this.#observing) return;
    this.#observing = true;
    // A request while the host updates would be an update right after an update.
    const check = (): void => { queueMicrotask(() => { this.check(); }); };
    (this.host as Partial<ReactiveControllerHost>).addController?.({ hostConnected: check, hostUpdated: check });
  }

  /** Named: a plain request asks some hosts to read their data again. */
  #requestUpdate(): void {
    (this.host as unknown as { requestUpdate(name?: PropertyKey, oldValue?: unknown): void }).requestUpdate('lazyPartFailures', null);
  }
}

const failedParts = new WeakMap<object, FailedParts>();

/** Whether `host`, which passes `notice` to `ensureLazyChildren()`, renders a child whose code could
 *  not be loaded. */
export function hasMissingLazyChildren(host: object): boolean {
  return failedParts.get(host)?.any ?? false;
}

/**
 * Triggers lazy child registration for `root`, by default `host`'s render root, and records any
 * active load. A child that cannot be loaded is announced once, until it loads. With `notice`, the
 * host updates when `hasMissingLazyChildren()` changes; each other update asks for the code again.
 */
export function ensureLazyChildren(
  host: LazyChildHost,
  owner: string | LazyChildLoaders,
  notice = false,
  root: ParentNode | null | undefined = host.renderRoot,
): void {
  const repeats = root ? failedParts.get(host)?.takeRepeat(owner, root) === true && onlyFailedChildren(owner, root) : false;
  const pending = repeats ? undefined : loadLazyChildren(owner, root);
  // An inner root can have been replaced without an update. A host cannot be updated while it updates.
  const known = failedParts.get(host);
  if (known) queueMicrotask(() => { known.check(); });
  if (!pending) return;
  trackLazyChildLoad(host, pending);
  const inside = root ? belongsTo(root, host) : false;
  void pending.then((loaded) => {
    // The host replaced this root while the code loaded, so it misses nothing there.
    if (inside && root && !belongsTo(root, host)) return undefined;
    if (loaded) {
      failedParts.get(host)?.check();
      return undefined;
    }
    if (notice && root) {
      let parts = failedParts.get(host);
      if (!parts) failedParts.set(host, parts = new FailedParts(host, ({ children }) => {
        void announceMissingChild(host, children!.owner, children!.root, true).catch(() => { /* The announcer is missing as well. */ });
      }));
      parts.record(owner, () => true, { owner, root });
    }
    return announceMissingChild(host, owner, root, notice);
  }).catch(() => { /* The announcer is missing as well. */ });
}

const wrappedUpdatePromises = new WeakMap<Promise<boolean>, { promise: Promise<boolean>; settled: boolean }>();

/** Awaits `updateComplete` followed by any lazy child registrations started during that update.
 *  Caches the wrapper per underlying `updateComplete` promise so repeated reads of `.updateComplete`
 *  while idle preserve Promise identity; a load tracked after the wrapper settled replaces it. */
export function awaitLazyChildren(
  host: object,
  updateComplete: Promise<boolean>,
): Promise<boolean> {
  const existing = wrappedUpdatePromises.get(updateComplete);
  if (existing && !(existing.settled && pendingLazyLoads.has(host))) return existing.promise;
  const entry = { settled: false } as { promise: Promise<boolean>; settled: boolean };
  entry.promise = (async () => {
    const result = await updateComplete;
    let pending = pendingLazyLoads.get(host);
    while (pending) {
      // The code that started the load handles its failure; `updateComplete` only waits for it.
      await pending.catch(() => undefined);
      const next = pendingLazyLoads.get(host);
      if (next === pending) break;
      pending = next;
    }
    entry.settled = true;
    return result;
  })();
  wrappedUpdatePromises.set(updateComplete, entry);
  return entry.promise;
}
