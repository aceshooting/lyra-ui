import { resolveLimits } from './schema.js';
import { validateCanonicalView, ViewValidationCache } from './isolation.js';
import type { LyraGenCatalog, LyraGenLimits, LyraGenNode, LyraGenValidationResult, LyraGenView } from './types.js';

/** Preview expansion observes both the host validation budget and explicit syntax component limits. */
export function previewComponentLimits(validation: Partial<LyraGenLimits> | undefined, syntax?: Partial<Pick<LyraGenLimits, 'maxComponents' | 'maxComponentDepth'>>): Partial<LyraGenLimits> | undefined {
  if (syntax?.maxComponents === undefined && syntax?.maxComponentDepth === undefined) return validation;
  const host = resolveLimits(validation);
  const parser = resolveLimits(syntax);
  return { ...host, maxComponents: Math.min(host.maxComponents, parser.maxComponents), maxComponentDepth: Math.min(host.maxComponentDepth, parser.maxComponentDepth) };
}

/**
 * A validated preview of a view that is still streaming. It carries the surface and revision the
 * final commit will carry: a preview is not a separate revision, so a host never patches it and
 * replaces it with the committed view (or discards it when the stream fails or is cancelled).
 */
export interface LyraGenPartialView {
  readonly view: LyraGenView;
  /** Ids of shown nodes whose subtree is still open: more children can still arrive under them. */
  readonly partialNodes: readonly string[];
  /** Starts at 1 and increases by one with every preview of the same stream. */
  readonly sequence: number;
  /** UTF-16 code units consumed when the preview was assembled. */
  readonly receivedCodeUnits: number;
}
export interface LyraGenProgressiveOptions {
  /**
   * Minimum code units between two preview attempts (default 128). Attempts also wait for a
   * quarter of the input already consumed, up to 1,024 code units (or 1/32 of the input, once that is
   * more), so validation work stays linear in the stream length. With `normalize`, which validates
   * the whole view every time, they always wait for the quarter.
   */
  readonly minCodeUnits?: number;
}
export const DEFAULT_PARTIAL_INTERVAL = 128;

/** Pointer of the node that owns a diagnostic path. */
const ownerPattern = /^\/root(?:\/children\/\d+)*/u;

/** Removes the nodes at the given pointers; returns undefined when a removal would hide a shown node. */
function prune(root: LyraGenNode, paths: ReadonlySet<string>, shown: ReadonlyMap<string, string>): LyraGenNode | undefined {
  let blocked = false;
  // The source is not validated yet, so a child can be any JSON value and `children` need not be a list.
  const walk = (node: LyraGenNode | null, path: string): LyraGenNode | null | undefined => {
    if (paths.has(path)) { if (node && shown.has(node.id)) blocked = true; return undefined; }
    if (!Array.isArray(node?.children)) return node;
    const children = node.children as readonly LyraGenNode[];
    const kept = children.map((child, index) => walk(child, `${path}/children/${index}`)).filter((child): child is LyraGenNode => child !== undefined);
    if (kept.length === children.length && kept.every((child, index) => child === children[index])) return node;
    const { children: _removed, ...rest } = node;
    return kept.length ? { ...rest, children: kept } : rest;
  };
  const result = walk(root, '/root');
  return blocked ? undefined : result as LyraGenNode | undefined;
}

export type NormalizePreview = (view: LyraGenView, catalog: LyraGenCatalog, options: { normalize: true; limits?: Partial<LyraGenLimits> }) => LyraGenValidationResult;

/**
 * Admits best-effort previews: each candidate passes strict `validateView`; nodes that fail are
 * dropped when they were never shown, and a candidate that would hide or retype a shown node is
 * skipped, so successive previews only grow. Completed subtrees keep their object identity between
 * offers, so each attempt admits and validates only the nodes that are new or still open.
 */
export class PartialViewTracker {
  readonly #shown = new Map<string, string>();
  readonly #catalog: LyraGenCatalog;
  readonly #limits: Partial<LyraGenLimits> | undefined;
  readonly #normalize?: NormalizePreview;
  readonly #interval: number;
  readonly #cache = new ViewValidationCache();
  #sequence = 0;
  #attempted = 0;

  constructor(catalog: LyraGenCatalog, options: LyraGenProgressiveOptions, limits?: Partial<LyraGenLimits>, normalize?: NormalizePreview) {
    this.#catalog = catalog;
    this.#limits = limits;
    this.#normalize = normalize;
    const interval = options.minCodeUnits;
    this.#interval = typeof interval === 'number' && Number.isSafeInteger(interval) && interval >= 0 ? interval : DEFAULT_PARTIAL_INTERVAL;
  }

  /** True when enough input has arrived since the previous attempt. */
  due(received: number): boolean {
    const quarter = this.#attempted / 4;
    const wait = this.#normalize ? quarter : Math.min(quarter, Math.max(1024, this.#attempted / 32));
    return received - this.#attempted >= Math.max(this.#interval, Math.floor(wait));
  }

  offer(view: Omit<LyraGenView, 'root'> & { readonly root: LyraGenNode }, open: ReadonlySet<string>, received: number): LyraGenPartialView | undefined {
    this.#attempted = received;
    let root: LyraGenNode | undefined = view.root;
    for (let attempt = 0; attempt < 4 && root; attempt++) {
      const candidate = { ...view, root };
      const checked = this.#normalize
        ? this.#normalize(candidate, this.#catalog, { limits: this.#limits, normalize: true })
        : validateCanonicalView(candidate, this.#catalog, { limits: this.#limits }, candidate, this.#cache);
      if (checked.ok) return this.#accept(checked.value, open, received);
      const owners = new Set<string>();
      for (const diagnostic of checked.diagnostics) {
        if (diagnostic.severity !== 'error') continue;
        const owner = ownerPattern.exec(diagnostic.path)?.[0];
        if (!owner || owner === '/root') return undefined;
        owners.add(owner);
      }
      if (!owners.size) return undefined;
      root = prune(root, owners, this.#shown);
    }
    return undefined;
  }

  #accept(view: LyraGenView, open: ReadonlySet<string>, received: number): LyraGenPartialView | undefined {
    const types = new Map<string, string>();
    const partialNodes: string[] = [];
    const pending: LyraGenNode[] = [view.root];
    for (let index = 0; index < pending.length; index++) {
      const node = pending[index]!;
      types.set(node.id, node.type);
      if (open.has(node.id)) partialNodes.push(node.id);
      if (node.children) pending.push(...node.children);
    }
    for (const [id, type] of this.#shown) if (types.get(id) !== type) return undefined;
    for (const [id, type] of types) this.#shown.set(id, type);
    return Object.freeze({ view, partialNodes: Object.freeze(partialNodes), sequence: ++this.#sequence, receivedCodeUnits: received });
  }
}
