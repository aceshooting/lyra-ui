import { DEV_DIAGNOSTICS, devWarn, devWarnOnce } from './dev-warning.js';
import { getRootNodeOf, localNameOf, ownerDocumentOf, safeNodeType } from './safe-dom-read.js';

/** A DOM root whose currently rendered Lyra elements can be inspected or loaded. */
export type LyraDefinitionRoot = Document | DocumentFragment | Element;

interface RegistryBearingRoot {
  readonly customElements?: CustomElementRegistry;
  readonly customElementRegistry?: CustomElementRegistry;
}

/** The document of `root`. A form answers `form.ownerDocument` with a field of that name; an object
 *  that only looks like a root has nothing but its own properties. */
function documentOf(root: LyraDefinitionRoot): Document | null {
  const type = safeNodeType(root);
  if ((type ?? root.nodeType) === 9) return root as Document;
  return type === undefined ? root.ownerDocument : ownerDocumentOf(root);
}

const elementCustomElementRegistryGetter = () =>
  typeof Element === 'undefined'
    ? undefined
    : Object.getOwnPropertyDescriptor(Element.prototype, 'customElementRegistry')?.get;

function explicitRegistry(value: unknown): CustomElementRegistry | undefined {
  if (!value || typeof value !== 'object') return undefined;
  // A `<form>` answers property reads with named controls, so never read `customElements` or
  // own/named `customElementRegistry` off it directly.
  if (safeNodeType(value) === 1 && localNameOf(value as Element) === 'form') {
    const get = elementCustomElementRegistryGetter();
    return get ? (get.call(value) as CustomElementRegistry | null | undefined) ?? undefined : undefined;
  }
  const candidate = value as RegistryBearingRoot;
  return candidate.customElementRegistry ?? candidate.customElements;
}

/** The registry that `root` itself was created with. A global element keeps the global one inside a
 *  root that has a scope. Only where elements do not name their registry does the root decide. */
export function ownRegistry(root: LyraDefinitionRoot): CustomElementRegistry | undefined {
  try {
    return explicitRegistry(root) ?? registryForRoot(root);
  } catch {
    return undefined;
  }
}

const scopedRegistries = new WeakMap<CustomElementRegistry, boolean>();

/** Whether `registry` was created by a script. The registry of another window, also of a removed
 *  frame whose document no longer names it, refuses to take an element of a different document. The
 *  element comes from this window, because a removed frame may not create documents. */
function isScopedRegistry(registry: CustomElementRegistry): boolean {
  let scoped = scopedRegistries.get(registry);
  if (scoped === undefined) {
    try {
      registry.initialize(document.implementation.createHTMLDocument('').createElement('div'));
      scoped = true;
    } catch {
      scoped = false;
    }
    scopedRegistries.set(registry, scoped);
  }
  return scoped;
}

/** The scoped registry that `root` belongs to, or `undefined` for a page without one. A scope can
 *  lack a definition: that is neither "no scope" nor a reason to register it for the page. */
export function scopeOf(root: LyraDefinitionRoot | null | undefined): CustomElementRegistry | undefined {
  const registry = root ? ownRegistry(root) : undefined;
  if (!root || !registry || registry === globalThis.customElements || typeof registry.initialize !== 'function') return undefined;
  const ownerDocument = documentOf(root);
  if (!ownerDocument || registry === ownerDocument.defaultView?.customElements) return undefined;
  return isScopedRegistry(registry) ? registry : undefined;
}

/** Whether `name` is defined for what `root` renders: by its scope alone when it has one, else by
 *  the page or by the global registry that Lit creates elements with. */
export function isDefinedForRoot(root: LyraDefinitionRoot | null | undefined, name: string): boolean {
  const scope = scopeOf(root);
  if (scope) return scope.get(name) !== undefined;
  if (root && ownRegistry(root)?.get(name)) return true;
  return typeof customElements !== 'undefined' && customElements.get(name) !== undefined;
}

/** Those of `names` that the scope of `root` lacks; none for a root without a scope. */
export function missingInScope(root: LyraDefinitionRoot | null | undefined, names: readonly string[]): string[] {
  const scope = scopeOf(root);
  return scope ? names.filter((name) => scope.get(name) === undefined) : [];
}

/** Whether `registry` is the global one of a removed frame. Its document keeps it, but Chromium ignores
 *  `define()` there and `whenDefined()` never settles. A document without a window can also have been
 *  given a scoped registry, of this window or another. This module can run in the removed frame itself,
 *  where `isScopedRegistry()` cannot always tell. */
function isAbandoned(registry: CustomElementRegistry, ownerDocument: Document | null | undefined): boolean {
  if (!ownerDocument || ownerDocument.defaultView) return false;
  if (registry !== (ownerDocument as RegistryBearingRoot).customElementRegistry) return false;
  return registry === globalThis.customElements || (!(registry instanceof CustomElementRegistry) && !isScopedRegistry(registry));
}

/** Runs `register`, which registers `names` for the page. A scope never gets there: it has them, or
 *  the result rejects with those it lacks. */
export function registerForRoot(
  root: LyraDefinitionRoot | null | undefined,
  names: readonly string[],
  register: () => Promise<unknown>,
): Promise<unknown> {
  if (!scopeOf(root)) return register();
  const missing = missingInScope(root, names);
  return missing.length === 0 ? Promise.resolve() : Promise.reject(new Error(
    `Missing scoped definition for ${missing.join(', ')}. Include its class in this registry.`,
  ));
}

/** Where discovery looks for what `root` contains: a scoped registry of its own or around it first,
 *  then the root's owning-window registry. `ownRegistry()` answers for the element itself. */
export function registryForRoot(root: LyraDefinitionRoot): CustomElementRegistry | undefined {
  try {
    const registry = resolveRegistry(root);
    return registry && !isAbandoned(registry, documentOf(root)) ? registry : undefined;
  } catch {
    // Consumer-owned roots can shadow DOM methods/accessors. One malformed node must not make a
    // public rendered-tree readiness operation reject or fall back to an unrelated registry.
    return undefined;
  }
}

function resolveRegistry(root: LyraDefinitionRoot): CustomElementRegistry | undefined {
  const ownerDocument = documentOf(root);
  const globalRegistry = ownerDocument?.defaultView?.customElements;
  const direct = explicitRegistry(root);
  if (direct && direct !== globalRegistry) return direct;

  const ownMethod = typeof (root as Partial<Node>).getRootNode === 'function';
  if (ownMethod || safeNodeType(root) !== undefined) {
    const containingRoot = ownMethod ? root.getRootNode() : getRootNodeOf(root);
    const scoped = explicitRegistry(containingRoot);
    if (scoped) return scoped;
  }

  return direct ?? globalRegistry;
}

/** Documents without a registry: creating an element there never runs a constructor. */
const detachedDocuments = new WeakMap<Document, Document>();

/** An element of no registry yet, made without the HTML parser: a page can refuse that to scripts. */
function createDetached(owner: Document, name: string): HTMLElement {
  let detached = detachedDocuments.get(owner);
  if (!detached) detachedDocuments.set(owner, detached = owner.implementation.createHTMLDocument(''));
  return detached.createElement(name);
}

/** Creates an instance of a scoped definition through its upgrade; one that `registry` lacks waits
 *  for it. A constructor that runs directly makes its element in the document of its own realm, not
 *  in `owner`. */
export function createScopedElement(owner: Document, registry: CustomElementRegistry, name: string): HTMLElement {
  const element = createDetached(owner, name);
  registry.initialize(element);
  owner.adoptNode(element);
  registry.upgrade(element);
  return element;
}

/** The Lit render options of a component; a scope puts its own `importNode()` there. */
interface ScopedHost {
  readonly renderOptions?: { readonly creationScope?: ScopedHostCreationScope };
}

/** What `createScopedRegistry()` gives each component of its scope. */
export interface ScopedHostCreationScope {
  importNode<T extends Node>(node: T, deep?: boolean): T;
  /** Names a missing element on the console, once per scope. */
  reportMissing?(name: string): void;
}

/** Reports `name`, which `host` needs outside its own tree and its scope lacks. */
export function reportMissingFor(host: Element, name: string): void {
  (host as unknown as ScopedHost).renderOptions?.creationScope?.reportMissing?.(name);
}

const warned = new WeakMap<CustomElementRegistry, Set<string>>();

/** Names an element that the plain registry `scope` of `host` lacks, once. `createScopedRegistry()`
 *  reports its own. */
export function warnMissingInPlainScope(host: Element, scope: CustomElementRegistry, name: string): void {
  if (!DEV_DIAGNOSTICS || (host as unknown as ScopedHost).renderOptions?.creationScope) return;
  const names = warned.get(scope) ?? new Set<string>();
  if (names.has(name)) return;
  warned.set(scope, names.add(name));
  devWarn(`Lyra: the scoped registry has no definition for <${name}>. Include its class in this registry.`);
}

/** `document.createElement()` with the definitions that `host` itself was created with. An element
 *  that its scope lacks is treated like one in a template of `host`: undefined until it is added. */
export function createElementFor(host: Element, name: string): HTMLElement {
  const owner = host.ownerDocument;
  const scope = scopeOf(host);
  if (!scope) {
    // Moved into another window. In the page of this module a definition can still follow.
    const registry = owner.defaultView?.customElements;
    if (DEV_DIAGNOSTICS && registry && registry !== globalThis.customElements && !registry.get(name)) {
      devWarnOnce(`lyra-other-window:${name}`, `<${name}> elements are not registered in the requested owner document.`);
    }
    return owner.createElement(name);
  }
  if (!scope.get(name)) {
    const creationScope = (host as unknown as ScopedHost).renderOptions?.creationScope;
    if (creationScope) return creationScope.importNode(createDetached(owner, name));
    warnMissingInPlainScope(host, scope, name);
  }
  return createScopedElement(owner, scope, name);
}
