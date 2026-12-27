import type { LyraDefinitionRoot } from './definition-registry.js';

/** Shared ceilings for iterative traversal of a rendered tree, including caller-owned open roots. */
export interface RenderedTreeTraversalOptions {
  /** Maximum retained elements. Default 10,000. */
  readonly maxElements?: number | undefined;
  /** Maximum supplied/open-shadow roots. Default 2,000. */
  readonly maxRoots?: number | undefined;
  /** Maximum light/shadow nesting depth. Default 256. */
  readonly maxDepth?: number | undefined;
  /** Maximum root/element visits. Default 100,000. */
  readonly maxWork?: number | undefined;
}

export type RenderedTreeTraversalLimit = keyof RenderedTreeTraversalOptions;

export interface RenderedTreeTraversalLimits {
  readonly maxElements: number;
  readonly maxRoots: number;
  readonly maxDepth: number;
  readonly maxWork: number;
}

export interface RenderedTreeTraversalState {
  work: number;
  /** Optional operation-wide retained-element set shared by repeated scans. */
  readonly elements?: Set<Element>;
  /** Optional operation-wide retained-root set shared by repeated scans. */
  readonly roots?: Set<LyraDefinitionRoot>;
}

export interface RenderedTreeTraversalResult {
  readonly roots: readonly LyraDefinitionRoot[];
  readonly elements: readonly Element[];
  /** Rendered-tree depth for every newly retained root in this scan. */
  readonly rootDepths: ReadonlyMap<LyraDefinitionRoot, number>;
  /** Rendered-tree depth for every newly retained element in this scan. */
  readonly elementDepths: ReadonlyMap<Element, number>;
}

/** A truthful, inspectable failure instead of a partial traversal result. */
export class RenderedTreeTraversalError extends Error {
  override readonly name = 'RenderedTreeTraversalError';

  constructor(readonly operation: string, readonly limit: RenderedTreeTraversalLimit, readonly maximum: number) {
    super(`${operation} exceeded ${limit} (${maximum})`);
  }
}

/** @internal */
export const DEFAULT_RENDERED_TREE_TRAVERSAL_LIMITS: RenderedTreeTraversalLimits = Object.freeze({
  maxElements: 10_000,
  maxRoots: 2_000,
  maxDepth: 256,
  maxWork: 100_000,
});

function finiteLimit(
  value: number | undefined,
  fallback: number,
  operation: string,
  name: RenderedTreeTraversalLimit,
): number {
  const resolved = value ?? fallback;
  if (!Number.isFinite(resolved) || !Number.isInteger(resolved) || resolved < 0) {
    throw new RangeError(`${operation} ${name} must be an integer >= 0`);
  }
  return resolved;
}

export function renderedTreeTraversalLimits(
  options: RenderedTreeTraversalOptions,
  operation: string,
): RenderedTreeTraversalLimits {
  return {
    maxElements: finiteLimit(
      options.maxElements,
      DEFAULT_RENDERED_TREE_TRAVERSAL_LIMITS.maxElements,
      operation,
      'maxElements',
    ),
    maxRoots: finiteLimit(options.maxRoots, DEFAULT_RENDERED_TREE_TRAVERSAL_LIMITS.maxRoots, operation, 'maxRoots'),
    maxDepth: finiteLimit(options.maxDepth, DEFAULT_RENDERED_TREE_TRAVERSAL_LIMITS.maxDepth, operation, 'maxDepth'),
    maxWork: finiteLimit(options.maxWork, DEFAULT_RENDERED_TREE_TRAVERSAL_LIMITS.maxWork, operation, 'maxWork'),
  };
}

interface RootWork {
  readonly root: LyraDefinitionRoot;
  readonly depth: number;
}

interface ElementWork {
  readonly element: Element;
  readonly depth: number;
}

let nativeGetters = new WeakMap<object, Map<string, ((this: unknown) => unknown) | undefined>>();

/** @internal Drops the memoized accessors, so a test can stage a different descriptor. */
export function resetNativeGetterCache(): void {
  nativeGetters = new WeakMap();
}

/** A prototype's native accessor, looked up once per prototype and name. */
export function nativeGetter(prototype: object, name: string): ((this: unknown) => unknown) | undefined {
  let byName = nativeGetters.get(prototype);
  if (!byName) nativeGetters.set(prototype, byName = new Map());
  if (!byName.has(name)) byName.set(name, Object.getOwnPropertyDescriptor(prototype, name)?.get);
  return byName.get(name);
}

export function nativeNodeType(node: Node): number | undefined {
  try {
    const NodeConstructor = typeof Node === 'undefined' ? undefined : Node;
    const getter = NodeConstructor && nativeGetter(NodeConstructor.prototype, 'nodeType');
    return (getter?.call(node) as number | undefined) ?? node.nodeType;
  } catch {
    return undefined;
  }
}

export function isElement(node: Node): node is Element {
  return nativeNodeType(node) === 1;
}

export function ownerDocumentFor(node: Node): Document | undefined {
  if (nativeNodeType(node) === 9) return node as Document;
  try {
    const ambientGetter =
      typeof Node === 'undefined' ? undefined : nativeGetter(Node.prototype, 'ownerDocument');
    return (ambientGetter?.call(node) as Document | null | undefined) ?? node.ownerDocument ?? undefined;
  } catch {
    return undefined;
  }
}

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

/** Whether an element can be a custom element at all: one in SVG or MathML never upgrades. Minimal
 *  DOM implementations leave the namespace out. */
export function isHtmlNamespace(namespace: unknown): boolean {
  return namespace === undefined || namespace === HTML_NAMESPACE;
}

/** The local name of an HTML element, `undefined` in any other namespace. Uses the owner realm's
 *  native accessor so an own consumer getter cannot abort sibling work. */
export function nativeElementLocalName(element: Element): string | undefined {
  try {
    const ownerWindow = ownerDocumentFor(element)?.defaultView;
    const ElementConstructor = ownerWindow?.Element ?? (typeof Element === 'undefined' ? undefined : Element);
    const read = (name: string): unknown => ElementConstructor && nativeGetter(ElementConstructor.prototype, name)?.call(element);
    if (!isHtmlNamespace(read('namespaceURI'))) return undefined;
    const localName = read('localName');
    return typeof localName === 'string' ? localName : undefined;
  } catch {
    return undefined;
  }
}

/** Uses the owner realm's native accessors so hostile own getters cannot block valid siblings,
 *  and streams each element child directly so callers enforce limits without scanning ahead. */
function forEachChildElement(node: Node, visit: (child: Element) => void): void {
  let childNodes: NodeListOf<ChildNode>;
  let length: number;
  try {
    const ownerWindow = ownerDocumentFor(node)?.defaultView;
    const NodeConstructor = ownerWindow?.Node ?? (typeof Node === 'undefined' ? undefined : Node);
    const getter = NodeConstructor && nativeGetter(NodeConstructor.prototype, 'childNodes');
    childNodes = (getter?.call(node) ?? node.childNodes) as NodeListOf<ChildNode>;
    length = childNodes.length;
  } catch {
    return;
  }
  if (typeof length !== 'number' || length <= 0) return;
  for (let index = 0; index < length; index += 1) {
    let child: ChildNode | null;
    try {
      child = childNodes.item(index);
    } catch {
      return;
    }
    if (child && isElement(child)) visit(child);
  }
}

/** Returns only an open shadow root and fails soft for consumer-shadowed native accessors. */
export function openShadowRoot(element: Element): ShadowRoot | undefined {
  try {
    const ownerWindow = ownerDocumentFor(element)?.defaultView;
    const ElementConstructor = ownerWindow?.Element ?? (typeof Element === 'undefined' ? undefined : Element);
    const getter =
      ElementConstructor && nativeGetter(ElementConstructor.prototype, 'shadowRoot');
    return (getter?.call(element) as ShadowRoot | null | undefined) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Iteratively collects a rendered light/open-shadow tree. A limit throws before the candidate is
 * retained, so callers never mistake a partial prefix for complete discovery.
 */
export function collectRenderedTree(
  root: LyraDefinitionRoot,
  limits: RenderedTreeTraversalLimits,
  state: RenderedTreeTraversalState,
  operation: string,
  initialDepth = 0,
): RenderedTreeTraversalResult {
  const roots: LyraDefinitionRoot[] = [];
  const elements: Element[] = [];
  const rootDepths = new Map<LyraDefinitionRoot, number>();
  const elementDepths = new Map<Element, number>();
  const seenRoots = new Set<LyraDefinitionRoot>();
  const seenElements = new Set<Element>();
  const rootWork: RootWork[] = [];
  const elementWork: ElementWork[] = [];
  let rootIndex = 0;
  let elementIndex = 0;

  const spendWork = (): void => {
    if (state.work >= limits.maxWork) {
      throw new RenderedTreeTraversalError(operation, 'maxWork', limits.maxWork);
    }
    state.work += 1;
  };

  const checkDepth = (depth: number): void => {
    if (depth > limits.maxDepth) {
      throw new RenderedTreeTraversalError(operation, 'maxDepth', limits.maxDepth);
    }
  };

  const enqueueRoot = (candidate: LyraDefinitionRoot, depth: number): void => {
    if (seenRoots.has(candidate)) return;
    checkDepth(depth);
    const retainedRoots = state.roots ?? seenRoots;
    const isNew = !retainedRoots.has(candidate);
    if (isNew && retainedRoots.size >= limits.maxRoots) {
      throw new RenderedTreeTraversalError(operation, 'maxRoots', limits.maxRoots);
    }
    spendWork();
    seenRoots.add(candidate);
    rootWork.push({ root: candidate, depth });
    if (isNew) {
      retainedRoots.add(candidate);
      roots.push(candidate);
      rootDepths.set(candidate, depth);
    }
  };

  const enqueueElement = (element: Element, depth: number): void => {
    if (seenElements.has(element)) return;
    checkDepth(depth);
    const retainedElements = state.elements ?? seenElements;
    const isNew = !retainedElements.has(element);
    if (isNew && retainedElements.size >= limits.maxElements) {
      throw new RenderedTreeTraversalError(operation, 'maxElements', limits.maxElements);
    }
    spendWork();
    seenElements.add(element);
    elementWork.push({ element, depth });
    if (isNew) {
      retainedElements.add(element);
      elements.push(element);
      elementDepths.set(element, depth);
    }
  };

  enqueueRoot(root, initialDepth);
  while (rootIndex < rootWork.length || elementIndex < elementWork.length) {
    while (rootIndex < rootWork.length) {
      const current = rootWork[rootIndex++]!;
      if (isElement(current.root)) enqueueElement(current.root, current.depth);
      else forEachChildElement(current.root, (child) => enqueueElement(child, current.depth));
    }

    if (elementIndex >= elementWork.length) continue;
    const current = elementWork[elementIndex++]!;
    forEachChildElement(current.element, (child) => enqueueElement(child, current.depth + 1));
    const shadowRoot = openShadowRoot(current.element);
    if (shadowRoot) enqueueRoot(shadowRoot, current.depth + 1);
  }

  return { roots, elements, rootDepths, elementDepths };
}
