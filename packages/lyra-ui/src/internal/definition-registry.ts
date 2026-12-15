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

/** Resolves a scoped registry first, then the root's owning-window registry. */
export function registryForRoot(root: LyraDefinitionRoot): CustomElementRegistry | undefined {
  try {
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
  } catch {
    // Consumer-owned roots can shadow DOM methods/accessors. One malformed node must not make a
    // public rendered-tree readiness operation reject or fall back to an unrelated registry.
    return undefined;
  }
}
