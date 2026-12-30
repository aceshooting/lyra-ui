import type { MessagePart } from '@aceshooting/lyra-ui/ai';
import { createIslandParser, type IslandParser, type IslandResult } from './islands.js';
import { validateCanonicalView } from './isolation.js';
import { memberOf } from './rendered-node.js';
import { findViewNode } from './json-bytes.js';
import type { LyraGenPartialView, LyraGenProgressiveOptions } from './partial-view.js';
import { snapshotJson } from './schema.js';
import type { MarkupOptions } from './parser.js';
import type { JsonValue, LyraGenCatalog, LyraGenDiagnostic, LyraGenIsolation, LyraGenNode, LyraGenRecoveryMode, LyraGenValidationResult, LyraGenView } from './types.js';

export type LyraGenChatStatus = 'streaming' | 'complete' | 'interrupted' | 'cancelled' | 'error';
export type LyraGenChatIslandStatus = 'loading' | 'ready' | 'incomplete' | 'error';
/** Viewer-authorized metadata. Model-authored source labels never establish provenance. */
export interface LyraGenChatSource { readonly id: string; readonly label: string }
export interface LyraGenChatSuggestion {
  /** Host-declared action name, such as ask:details. */
  readonly id: string;
  readonly label: string;
  readonly question: string;
  readonly context?: JsonValue;
}
export interface LyraGenChatAsk extends LyraGenChatSuggestion { readonly signal: AbortSignal }
export interface LyraGenChatStrings {
  readonly loading: string;
  readonly incomplete: string;
  readonly invalid: string;
  readonly sourceUnavailable: string;
}
export interface LyraGenChatOptions {
  readonly messageId: string;
  readonly surfaceId: string;
  readonly revision?: number;
  readonly catalog: LyraGenCatalog;
  readonly limits?: MarkupOptions['limits'];
  /** `'strict'` (default) shows the invalid fallback for any error; `'isolate'` contains component-local defects in place and keeps the island ready. */
  readonly recovery?: LyraGenRecoveryMode;
  /** Host-localized strings; this DOM-free controller does not choose a UI locale. */
  readonly strings: LyraGenChatStrings;
  /** Host-only provenance text, rendered outside the generated view. */
  readonly provenance?: string;
  /** Keep current viewer permissions here; call refreshSources after changes. */
  readonly sources?: ReadonlyMap<string, LyraGenChatSource>;
  readonly suggestions?: readonly LyraGenChatSuggestion[];
  readonly canAsk?: () => boolean;
  readonly onAsk?: (request: LyraGenChatAsk) => void | Promise<void>;
  /**
   * Opt in to validated previews of an island whose body is still streaming (`true` uses the
   * default interval). Off by default; committed documents are identical either way.
   */
  readonly progressive?: boolean | LyraGenProgressiveOptions;
}
export interface LyraGenChatIsland {
  readonly kind: 'lyra-gen-island';
  readonly partId: string;
  readonly surfaceId: string;
  readonly status: LyraGenChatIslandStatus;
  readonly fallback: string;
  readonly provenance?: string;
  readonly document?: LyraGenView;
  readonly diagnostics: readonly LyraGenDiagnostic[];
  /** Subtrees contained by `recovery: 'isolate'`; the island stays `ready`. Absent in strict mode or when nothing was contained. */
  readonly isolated?: readonly LyraGenIsolation[];
  /**
   * Progressive mode, `loading` islands only: the latest preview, with host source authorization
   * applied. Pass it to the island's `lr-gen-view` as `.partial`; the committed `document` of the
   * same surface and revision replaces it. Absent once the island is ready, invalid, interrupted or
   * cancelled.
   */
  readonly partial?: LyraGenPartialView;
}
export interface LyraGenChatSnapshot {
  readonly status: LyraGenChatStatus;
  /** Standard text/data parts; no new Lyra UI wire type is required. */
  readonly parts: readonly MessagePart[];
  readonly islands: readonly LyraGenChatIsland[];
  readonly diagnostics: readonly LyraGenDiagnostic[];
  readonly resumable: boolean;
}
export type LyraGenChatAskResult = 'accepted' | 'duplicate' | 'disabled' | 'unknown' | 'failed';

/** Properties of an authorized citation or source card that only the host source registry sets. */
const AUTHORIZED_SOURCE_PROPERTIES: ReadonlySet<string> = new Set(['sourceId', 'label', 'heading', 'status', 'href', 'disabled']);
const SOURCE_DIRECTIVES = ['bindings', 'reads', 'liveReads', 'itemReads', 'computes'] as const;
const identity = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
/** Structural equality for plain JSON trees: identity first, then a short-circuiting walk.
 * The order of keys, and so of attributes in the source, does not matter. */
function sameTree(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left)) {
    const other = right as unknown[];
    if (left.length !== other.length) return false;
    for (let index = 0; index < left.length; index++) if (!sameTree(left[index], other[index])) return false;
    return true;
  }
  const a = Object.entries(left as Record<string, unknown>).filter(([, value]) => value !== undefined);
  const b = new Map(Object.entries(right as Record<string, unknown>).filter(([, value]) => value !== undefined));
  return a.length === b.size && a.every(([key, value]) => b.has(key) && sameTree(value, b.get(key)));
}
const issue = (code: string, message: string): LyraGenDiagnostic => ({ code, message, path: '', severity: 'error' });

/** Streaming adapter for the existing message-parts renderPart hook. Closed islands validate
 * before publication; source authorization and provenance stay under host ownership. */
export class LyraGenChatController {
  private parser: IslandParser | undefined;
  private result: IslandResult = { parts: [], diagnostics: [] };
  private retryResult?: IslandResult;
  private status: LyraGenChatStatus = 'streaming';
  private disposed = false;
  private sourceReleased = false;
  private resumable = false;
  private interruptionReason?: string;
  private readonly options: LyraGenChatOptions;
  private parsedViews = new WeakMap<LyraGenView, LyraGenValidationResult>();
  private previews = new WeakMap<LyraGenPartialView, LyraGenPartialView | null>();
  private readonly shownPreviews = new Map<string, LyraGenPartialView>();
  private readonly rawViews = new Map<string, LyraGenView>();
  private readonly islands = new Map<string, LyraGenChatIsland>();
  private readonly admittedRoots = new Map<string, LyraGenNode>();
  private readonly partCache = new Map<string, MessagePart>();
  private readonly suggestions = new Map<string, LyraGenChatSuggestion>();
  private readonly activations = new Set<string>();
  private readonly requests = new Set<AbortController>();
  private current: LyraGenChatSnapshot;

  constructor(options: LyraGenChatOptions) {
    if (!identity.test(options.messageId) || !identity.test(options.surfaceId)) throw new TypeError('Chat identities must be short explicit identifiers.');
    this.options = { ...options, strings: { ...options.strings } };
    if ((options.suggestions?.length ?? 0) > 128) throw new TypeError('Too many chat suggestions.');
    for (const suggestion of options.suggestions ?? []) {
      if (!/^ask:[A-Za-z0-9_.:-]{1,64}$/.test(suggestion.id) || this.suggestions.has(suggestion.id)
        || !suggestion.label.trim() || !suggestion.question.trim() || suggestion.question.length > 4096) throw new TypeError('Invalid host chat suggestion.');
      const context = snapshotJson(suggestion.context ?? null);
      if (!context.ok) throw new TypeError('Invalid host suggestion context.');
      this.suggestions.set(suggestion.id, Object.freeze({ ...suggestion, ...(suggestion.context !== undefined ? { context: context.value } : {}) }));
    }
    this.parser = this.newParser();
    this.current = this.project();
  }

  private newParser(): IslandParser {
    const progressive = this.options.progressive;
    return createIslandParser({ catalog: this.options.catalog, surfaceId: this.options.surfaceId,
      revision: this.options.revision ?? 0, allowedTags: Object.keys(this.options.catalog.components),
      ...(this.options.limits ? { limits: this.options.limits } : {}),
      ...(progressive ? { progressive: { ...(progressive === true ? {} : progressive), catalog: this.options.catalog } } : {}) });
  }

  get snapshot(): LyraGenChatSnapshot { return this.current; }
  get asking(): boolean { return this.requests.size > 0; }
  /** Logical source length, counted once; this is not a heap or backing-store measurement. */
  get retainedSourceCharacters(): number { return this.result.parts.at(-1)?.end ?? 0; }
  get sourceAvailable(): boolean { return !this.disposed && !this.sourceReleased; }
  islandForPart(partId: string): LyraGenChatIsland | undefined { return this.islands.get(partId); }

  push(chunk: string): LyraGenChatSnapshot {
    if (this.disposed) return this.current;
    if (this.sourceReleased) return this.rejectReleasedSource();
    if (this.status !== 'streaming') return this.current;
    const previous = this.result;
    this.result = this.parser!.push(chunk);
    if (this.result.diagnostics.some(diagnostic => diagnostic.severity === 'error')) { this.retryResult = previous; this.status = 'error'; }
    return this.current = this.project();
  }
  finish(): LyraGenChatSnapshot {
    if (this.disposed) return this.current;
    if (this.sourceReleased) return this.rejectReleasedSource();
    if (this.status !== 'streaming') return this.current;
    this.result = this.parser!.finish();
    this.status = 'complete';
    return this.current = this.project();
  }
  /** Pause transport in the application; the retained scanner can continue only after resume. */
  interrupt(resumable: boolean, reason?: string): LyraGenChatSnapshot {
    if (this.disposed) return this.current;
    if (this.sourceReleased) return this.rejectReleasedSource();
    if (this.status !== 'streaming') return this.current;
    this.status = 'interrupted'; this.resumable = resumable; this.interruptionReason = reason;
    this.abortRequests();
    if (!resumable) this.result = this.parser!.cancel();
    return this.current = this.project();
  }
  resume(): LyraGenChatSnapshot {
    if (this.disposed) return this.current;
    if (this.sourceReleased) return this.rejectReleasedSource();
    if (this.status !== 'interrupted' || !this.resumable) return this.current;
    this.status = 'streaming'; this.resumable = false; this.interruptionReason = undefined;
    return this.current = this.project();
  }
  cancel(): LyraGenChatSnapshot {
    if (this.disposed || this.status === 'cancelled') return this.current;
    this.status = 'cancelled'; this.resumable = false;
    if (this.sourceReleased) { this.abortRequests(); return this.current = Object.freeze({ ...this.current, status: 'cancelled', resumable: false }); }
    this.result = this.parser!.cancel();
    this.abortRequests();
    return this.current = this.project();
  }
  /** Retry replaces the unfinished/invalid tail, starting at its opening fence (or the final
   * prose segment). The host supplies that tail again, including its fence; completed islands
   * preceding it keep their identities. This does not reconnect the provider transport. */
  retry(): LyraGenChatSnapshot {
    if (this.disposed) return this.current;
    if (this.sourceReleased) return this.rejectReleasedSource();
    if (this.status === 'streaming') return this.current;
    const basis = this.retryResult ?? this.result;
    const last = basis.parts.at(-1);
    this.retryResult = undefined;
    const lastInvalid = last?.kind === 'island'
      && this.islands.get(`${this.options.messageId}:island:${last.start}`)?.status !== 'ready';
    // The parser's parts tile the accepted source, so the retained prefix is their concatenation.
    const keep = last && (last.kind === 'prose' || lastInvalid) ? last.start : Infinity;
    let prefix = '';
    for (const part of basis.parts) if (part.end <= keep) prefix += part.source;
    this.abortRequests(); this.parser = this.newParser(); this.result = this.parser.push(prefix);
    this.status = 'streaming'; this.resumable = false; this.interruptionReason = undefined;
    return this.current = this.project();
  }

  /** Revalidate viewer source availability without reparsing or replacing unrelated control ids. */
  refreshSources(): LyraGenChatSnapshot {
    if (this.disposed) return this.current;
    // A preview that no longer validates must not fall back to one authorized before the refresh.
    this.previews = new WeakMap(); this.shownPreviews.clear();
    for (const [partId, raw] of this.rawViews) this.admit(partId, raw, true);
    return this.current = this.sourceReleased ? this.projectReleased() : this.project();
  }

  resolveCitation(surfaceId: string, nodeId: string): LyraGenChatSource | undefined {
    const raw = [...this.rawViews.values()].find(view => view.surfaceId === surfaceId);
    const node = raw ? findViewNode(raw.root, nodeId) : undefined;
    return node && (node.type === 'citation' || node.type === 'source-card') ? this.source(node.props?.['sourceId']) : undefined;
  }

  /** One host callback per activation id, bounded at 256 ids over the controller's lifetime. The
   * caller chooses activation ids; generated payloads cannot supply questions or grant permission.
   * An id stays used once accepted, aborted or in flight; a `'failed'` request (the host callback
   * threw or rejected) releases it, so the same activation can be tried again. */
  async requestSuggestion(id: string, activationId: string): Promise<LyraGenChatAskResult> {
    if (this.disposed) return 'disabled';
    const suggestion = this.suggestions.get(id);
    if (!suggestion || !identity.test(activationId)) return 'unknown';
    if (this.activations.has(activationId)) return 'duplicate';
    if (!this.options.onAsk || this.options.canAsk?.() === false || this.status !== 'complete' || this.asking || this.activations.size >= 256) return 'disabled';
    this.activations.add(activationId);
    const request = new AbortController(); this.requests.add(request);
    try {
      await this.options.onAsk({ ...suggestion, signal: request.signal });
      return request.signal.aborted ? 'disabled' : 'accepted';
    } catch {
      if (request.signal.aborted) return 'disabled';
      this.activations.delete(activationId);
      return 'failed';
    } finally { this.requests.delete(request); }
  }
  /** Drop raw transport/fence text after the host has persisted or otherwise finished with it.
   * Admitted documents, prose presentation, edits owned by views, and source authorization stay
   * available. Resume/retry require a new controller after release and report a diagnostic. */
  releaseSource(): LyraGenChatSnapshot {
    if (this.disposed || this.sourceReleased) return this.current;
    this.abortRequests(); this.parser?.cancel(); this.parser = undefined;
    this.result = { parts: [], diagnostics: [] }; this.retryResult = undefined;
    this.parsedViews = new WeakMap(); this.previews = new WeakMap(); this.shownPreviews.clear();
    this.partCache.clear(); this.sourceReleased = true; this.resumable = false;
    const parts = this.current.parts.some(part => part.interruption?.resumable)
      ? Object.freeze(this.current.parts.map(part => part.interruption?.resumable
        ? Object.freeze({ ...part, interruption: Object.freeze({ ...part.interruption, resumable: false }) }) : part))
      : this.current.parts;
    return this.current = Object.freeze({ ...this.current, parts: Object.freeze(parts), resumable: false });
  }
  dispose(): void {
    this.disposed = true; this.abortRequests(); this.parser?.cancel(); this.parser = undefined;
    this.result = { parts: [], diagnostics: [] }; this.retryResult = undefined;
    this.parsedViews = new WeakMap(); this.previews = new WeakMap(); this.shownPreviews.clear();
    this.islands.clear(); this.rawViews.clear(); this.admittedRoots.clear(); this.partCache.clear(); this.suggestions.clear(); this.activations.clear();
    this.current = Object.freeze({ status: 'cancelled', parts: [], islands: [], diagnostics: [], resumable: false });
  }
  private rejectReleasedSource(): LyraGenChatSnapshot {
    const diagnostic = issue('chat.source-released', 'Source was released. Create a new chat controller to resume or retry.');
    return this.current = Object.freeze({ ...this.current,
      diagnostics: Object.freeze([...this.current.diagnostics.filter(item => item.code !== diagnostic.code), diagnostic]) });
  }
  private projectReleased(): LyraGenChatSnapshot {
    const parts = this.current.parts.map((part): MessagePart => {
      const island = this.islands.get(part.id);
      if (!island || part.type !== 'data' || part.name !== 'lyra-gen-island' || part.data === island) return part;
      return Object.freeze({ ...part, data: island } as MessagePart);
    });
    return Object.freeze({ ...this.current, parts: Object.freeze(parts),
      islands: Object.freeze(this.current.islands.map(island => this.islands.get(island.partId) ?? island)) });
  }

  private abortRequests(): void { for (const request of this.requests) request.abort(); this.requests.clear(); }
  private source(id: unknown): LyraGenChatSource | undefined {
    if (typeof id !== 'string') return undefined;
    try {
      const source = this.options.sources?.get(id);
      return source && source.id === id && typeof source.label === 'string' && source.label.trim()
        ? Object.freeze({ id, label: source.label }) : undefined;
    } catch { return undefined; }
  }
  private validation(): { readonly recovery: LyraGenRecoveryMode } {
    return { recovery: this.options.recovery === 'isolate' ? 'isolate' : 'strict' };
  }
  /** Replace generated source labels with host-authorized ones, or the unavailable placeholder. */
  private authorize(root: LyraGenNode): LyraGenNode {
    const rewrite = (node: LyraGenNode): LyraGenNode => {
      if (node.type === 'citation' || node.type === 'source-card') {
        const source = this.source(node.props?.['sourceId']);
        if (!source) {
          if (node.type === 'source-card' && this.options.catalog.components['source-card']?.properties['disabled']) {
            return { id: node.id, type: 'source-card', props: { sourceId: node.props?.['sourceId'] ?? '',
              heading: this.options.strings.sourceUnavailable, disabled: true }, ...(node.slot ? { slot: node.slot } : {}) };
          }
          return { id: node.id, type: 'text', text: this.options.strings.sourceUnavailable,
            ...(node.slot ? { slot: node.slot } : {}) };
        }
        const props = Object.fromEntries(Object.entries(node.props!).filter(([key]) => !['status', 'href'].includes(key)));
        // Generated reads, live reads, item reads, computations and bindings render after props,
        // so none may target a host-authorized property; the a11y label could also rename it.
        const authorized: Record<string, unknown> = { ...node };
        for (const key of SOURCE_DIRECTIVES) {
          const map = node[key];
          delete authorized[key];
          if (map === undefined) continue;
          const kept = Object.fromEntries(Object.entries(map).filter(([property]) => !AUTHORIZED_SOURCE_PROPERTIES.has(property)));
          if (Object.keys(kept).length) authorized[key] = kept;
        }
        delete authorized['a11y'];
        if (node.a11y) {
          const accessibility: Record<string, unknown> = { ...node.a11y };
          delete accessibility['label'];
          if (Object.keys(accessibility).length) authorized['a11y'] = accessibility;
        }
        authorized['props'] = { ...props, sourceId: source.id, [node.type === 'citation' ? 'label' : 'heading']: source.label };
        if (node.children) authorized['children'] = node.children.map(rewrite);
        return authorized as unknown as LyraGenNode;
      }
      if (!node.children) return node;
      let nextChildren: LyraGenNode[] | undefined;
      for (let index = 0; index < node.children.length; index += 1) {
        const child = node.children[index]!;
        const rewritten = rewrite(child);
        if (rewritten !== child) {
          nextChildren ??= node.children.slice(0, index);
          nextChildren.push(rewritten);
        } else if (nextChildren) {
          nextChildren.push(child);
        }
      }
      return nextChildren ? { ...node, children: nextChildren } : node;
    };
    return rewrite(root);
  }
  /** The preview with host source authorization applied; a preview that no longer validates keeps the previous one. */
  private preview(partId: string, partial: LyraGenPartialView | undefined): LyraGenPartialView | undefined {
    if (!partial) return undefined;
    let shown = this.previews.get(partial);
    if (shown === undefined) {
      const root = this.authorize(partial.view.root);
      if (root === partial.view.root) shown = partial;
      else {
        const checked = validateCanonicalView({ ...partial.view, root }, this.options.catalog);
        shown = checked.ok ? Object.freeze({ ...partial, view: checked.value }) : null;
      }
      this.previews.set(partial, shown);
    }
    if (shown) this.shownPreviews.set(partId, shown);
    return shown ?? this.shownPreviews.get(partId);
  }
  private admit(partId: string, raw: LyraGenView, refresh = false): LyraGenChatIsland {
    const previous = this.islands.get(partId);
    if (!refresh && this.rawViews.get(partId) === raw && previous) return previous;
    const root = this.authorize(raw.root);
    const previousRoot = this.admittedRoots.get(partId) ?? previous?.document?.root;
    const changed = previous?.document && previousRoot && !sameTree(previousRoot, root);
    const revision = refresh && changed ? previous!.document!.revision + 1 : previous?.document?.revision ?? raw.revision;
    const admitted = validateCanonicalView({ ...raw, root, revision }, this.options.catalog, this.validation());
    const island: LyraGenChatIsland = Object.freeze({ kind: 'lyra-gen-island', partId, surfaceId: raw.surfaceId,
      status: admitted.ok ? 'ready' : 'error', fallback: admitted.ok ? '' : this.options.strings.invalid,
      ...(this.options.provenance ? { provenance: this.options.provenance } : {}),
      ...(admitted.ok ? { document: !changed && previous?.document ? previous.document : admitted.value } : {}), diagnostics: admitted.diagnostics,
      ...(admitted.ok && admitted.isolated ? { isolated: admitted.isolated } : {}) });
    this.rawViews.set(partId, raw); this.islands.set(partId, island); this.admittedRoots.set(partId, root);
    return island;
  }

  private project(): LyraGenChatSnapshot {
    const parts: MessagePart[] = [];
    const live = new Set<string>();
    const diagnostics = [...this.result.diagnostics];
    const use = (part: MessagePart): void => {
      const cached = this.partCache.get(part.id);
      const same = cached && cached.state === part.state
        && cached.interruption?.resumable === part.interruption?.resumable
        && cached.interruption?.reason === part.interruption?.reason
        && (cached.type === 'text' && part.type === 'text' && cached.text === part.text
          || cached.type === 'data' && part.type === 'data' && cached.data === part.data);
      const owned = same ? cached : Object.freeze(part);
      this.partCache.set(part.id, owned); parts.push(owned); live.add(part.id);
    };
    let islandIndex = 0;
    for (const [index, part] of this.result.parts.entries()) {
      if (part.kind === 'prose') {
        const tail = index === this.result.parts.length - 1;
        use({ id: `${this.options.messageId}:prose:${part.start}`, type: 'text', text: part.source,
          state: tail && this.status === 'streaming' ? 'streaming' : tail && this.status === 'interrupted' ? 'interrupted' : 'complete',
          ...(tail && this.status === 'interrupted' ? { interruption: { resumable: this.resumable,
            ...(this.interruptionReason ? { reason: this.interruptionReason } : {}) } } : {}) });
        continue;
      }
      const surfaceId = `${this.options.surfaceId}:island-${islandIndex++}`;
      const partId = `${this.options.messageId}:island:${part.start}`;
      let island: LyraGenChatIsland;
      if (part.closed && part.result.status === 'complete' && part.result.view) {
        let checked = this.parsedViews.get(part.result.view);
        if (!checked) {
          checked = validateCanonicalView(part.result.view, this.options.catalog, this.validation());
          this.parsedViews.set(part.result.view, checked);
        }
        const old = this.rawViews.get(partId);
        // An isolated view only re-validates as the very object returned, so keep the original parse as the raw view.
        const source = checked.ok && checked.isolated ? part.result.view : checked.ok ? checked.value : part.result.view;
        if (old && checked.ok && old !== source && !sameTree(old, source)) {
          island = Object.freeze({ kind: 'lyra-gen-island', partId, surfaceId: old.surfaceId, status: 'error',
            fallback: this.options.strings.invalid, ...(this.options.provenance ? { provenance: this.options.provenance } : {}), diagnostics: [issue('chat.identity-conflict', 'A replay changed an already published island.')] });
        } else if (checked.ok) island = this.admit(partId, old ?? source);
        else island = Object.freeze({ kind: 'lyra-gen-island', partId, surfaceId: part.result.view.surfaceId,
          status: 'error', fallback: this.options.strings.invalid, ...(this.options.provenance ? { provenance: this.options.provenance } : {}), diagnostics: checked.diagnostics });
      } else {
        const loading = !part.closed && part.result.status !== 'error' && this.status === 'streaming';
        const partial = loading ? this.preview(partId, part.partial) : undefined;
        island = Object.freeze({ kind: 'lyra-gen-island', partId, surfaceId,
          ...(partial ? { partial } : {}),
          status: part.closed || part.result.status === 'error' ? 'error' : this.status === 'streaming' ? 'loading' : 'incomplete',
          fallback: part.closed || part.result.status === 'error' ? this.options.strings.invalid
            : this.status === 'streaming' ? this.options.strings.loading : this.options.strings.incomplete,
          ...(this.options.provenance ? { provenance: this.options.provenance } : {}), diagnostics: Object.freeze([...part.result.diagnostics]) });
      }
      this.islands.set(partId, island); diagnostics.push(...island.diagnostics);
      use({ id: partId, type: 'data', name: 'lyra-gen-island', data: island,
        state: island.status === 'loading' ? 'streaming' : island.status === 'incomplete' ? 'interrupted' : 'complete',
        ...(island.status === 'incomplete' ? { interruption: { resumable: this.resumable } } : {}) });
    }
    for (const id of this.islands.keys()) {
      if (live.has(id)) continue;
      if (!this.rawViews.has(id)) this.islands.delete(id);
    }
    for (const id of this.partCache.keys()) if (!live.has(id)) this.partCache.delete(id);
    for (const id of this.shownPreviews.keys()) if (!live.has(id) || this.islands.get(id)?.status !== 'loading') this.shownPreviews.delete(id);
    return Object.freeze({ status: this.status, parts: Object.freeze(parts),
      islands: Object.freeze([...live].map(id => this.islands.get(id)).filter((island): island is LyraGenChatIsland => !!island)),
      diagnostics: Object.freeze(diagnostics), resumable: this.resumable });
  }
}

export function createChatStream(options: LyraGenChatOptions): LyraGenChatController { return new LyraGenChatController(options); }

/** Move the existing host-owned shell, never reconstruct its generated view. This preserves
 * element identity; pending loads/approvals may cancel on browsers using disconnect/reconnect.
 * Browser focus, panel accessibility and transcript scroll still need composition qualification. */
export function moveChatSurface(surface: HTMLElement, host: HTMLElement, before: Node | null = null): void {
  if (memberOf(surface, 'parentNode') === host && memberOf(surface, 'nextSibling') === before) return;
  const surfaceDocument = memberOf(surface, 'ownerDocument');
  let focused: Element | null = surfaceDocument.activeElement;
  while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
  let owner: Node | null = focused;
  let restore = false;
  // Realm-neutral checks: nodes of an iframe or adopted document fail the parent's instanceof tests.
  // The methods come from the prototype, and the walk takes one step per shadow root: a form control named
  // `contains` or `parentNode` hides that member of its form.
  while (owner && !(restore = Node.prototype.contains.call(surface, owner))) {
    const root: Node = Node.prototype.getRootNode.call(owner);
    owner = root.nodeType === 11 && 'host' in root ? (root as ShadowRoot).host : null;
  }
  const target = host as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void };
  const move = memberOf(target, 'moveBefore');
  if (move && memberOf(surface, 'isConnected') && memberOf(host, 'isConnected') && surfaceDocument === memberOf(host, 'ownerDocument')) move.call(host, surface, before);
  else memberOf(host, 'insertBefore').call(host, surface, before);
  if (!restore || !focused || !memberOf(focused, 'isConnected')) return;
  const focus = memberOf(focused as HTMLElement, 'focus');
  if (typeof focus === 'function') focus.call(focused, { preventScroll: true });
}
