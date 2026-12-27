/** A DOM root whose currently rendered Lyra elements can be inspected or loaded. */
export type LyraDefinitionRoot = Document | DocumentFragment | Element;

interface RegistryBearingRoot {
  readonly customElements?: CustomElementRegistry;
  readonly customElementRegistry?: CustomElementRegistry;
}

function explicitRegistry(value: unknown): CustomElementRegistry | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as RegistryBearingRoot;
  return candidate.customElementRegistry ?? candidate.customElements;
}

/** Whether `name` is defined for what `root` renders: Lit uses the global registry, unless the
 *  root belongs to a scoped one. */
export function isDefinedForRoot(root: LyraDefinitionRoot | null | undefined, name: string): boolean {
  const registry = root ? registryForRoot(root) : undefined;
  if (registry?.get(name)) return true;
  return typeof customElements !== 'undefined' && registry !== customElements && customElements.get(name) !== undefined;
}

/** Whether `registry` is the global one of a removed frame. Its document keeps it, but Chromium ignores
 *  `define()` there and `whenDefined()` never settles. A document without a window that was given a
 *  registry has one of this window. */
function isAbandoned(registry: CustomElementRegistry, ownerDocument: Document | null | undefined): boolean {
  if (!ownerDocument || ownerDocument.defaultView) return false;
  return registry === (ownerDocument as RegistryBearingRoot).customElementRegistry && !(registry instanceof CustomElementRegistry);
}

/** Resolves a scoped registry first, then the root's owning-window registry. */
export function registryForRoot(root: LyraDefinitionRoot): CustomElementRegistry | undefined {
  try {
    const registry = resolveRegistry(root);
    return registry && !isAbandoned(registry, root.nodeType === 9 ? (root as Document) : root.ownerDocument) ? registry : undefined;
  } catch {
    // Consumer-owned roots can shadow DOM methods/accessors. One malformed node must not make a
    // public rendered-tree readiness operation reject or fall back to an unrelated registry.
    return undefined;
  }
}

function resolveRegistry(root: LyraDefinitionRoot): CustomElementRegistry | undefined {
  const ownerDocument = root.nodeType === 9 ? (root as Document) : root.ownerDocument;
  const globalRegistry = ownerDocument?.defaultView?.customElements;
  const direct = explicitRegistry(root);
  if (direct && direct !== globalRegistry) return direct;

  if ('getRootNode' in root && typeof root.getRootNode === 'function') {
    const containingRoot = root.getRootNode();
    const scoped = explicitRegistry(containingRoot);
    if (scoped) return scoped;
  }

  return direct ?? globalRegistry;
}

/** Documents without a registry: creating an element there never runs a constructor. */
const detachedDocuments = new WeakMap<Document, Document>();

/** Creates an instance of a scoped definition through its upgrade. A constructor that runs
 *  directly makes its element in the document of its own realm, not in `owner`. */
export function createScopedElement(owner: Document, registry: CustomElementRegistry, name: string): HTMLElement {
  let detached = detachedDocuments.get(owner);
  if (!detached) detachedDocuments.set(owner, detached = owner.implementation.createHTMLDocument(''));
  const element = detached.createElement(name);
  registry.initialize(element);
  owner.adoptNode(element);
  registry.upgrade(element);
  return element;
}

/** The scoped registry that `host` was created with, when it defines `name`. */
export function scopedRegistryWith(host: Element, name: string): CustomElementRegistry | undefined {
  const registry = registryForRoot(host);
  const scoped = registry && registry !== globalThis.customElements && registry !== host.ownerDocument.defaultView?.customElements
    && typeof registry.initialize === 'function' && registry.get(name) !== undefined;
  return scoped ? registry : undefined;
}

/** `document.createElement()` with the definitions that `host` itself was created with. */
export function createElementFor(host: Element, name: string): HTMLElement {
  const registry = scopedRegistryWith(host, name);
  return registry ? createScopedElement(host.ownerDocument, registry, name) : host.ownerDocument.createElement(name);
}
