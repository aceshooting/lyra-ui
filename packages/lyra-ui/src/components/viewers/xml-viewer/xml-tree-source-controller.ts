import { html, nothing, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraClipboardWriteOutcome } from '../../../internal/clipboard.js';
import type { LyraAnchor, LyraHighlight } from '../../../internal/document-anchors.js';
import type { HierarchySourceController } from '../../../internal/hierarchy-source-controller.js';
import type { HierarchySourceCopyController, HierarchySourceSearchController } from '../../../internal/hierarchy-source-search.js';
import type { HierarchySourceEffectSnapshot } from '../../../internal/hierarchy-summary-source.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { renderHighlightLimit } from '../../../internal/highlight-limit-notice.js';
import type { HierarchySourceHostController } from '../../../internal/lazy-hierarchy-source.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { styleMap } from '../../../internal/style-map.js';
import type { LyraHierarchyQuery, LyraHierarchySource, LyraInspectionNode } from '../../../data-sources.js';
import { VIEWER_SEARCH_QUERY_LIMIT } from '../viewer-search-limits.js';
import { sourcePathKey } from './xml-document-parser.js';
import type { ResolvedXmlHighlight, XmlHighlightResolution } from './xml-search.js';

export type XmlViewerTreeSource = LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery>;

/** A source button owns only its own activation keys; Escape, arrows and shortcuts keep propagating
 *  to the row, the tree and any enclosing dialog. */
function stopActivationKey(event: KeyboardEvent): void {
  if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
}

export interface XmlTreeSourceHost extends HTMLElement, ReactiveControllerHost {
  readonly treeSource: XmlViewerTreeSource | undefined;
  readonly name: string;
  readonly copyable: boolean;
  readonly maxHeight: string;
  readonly highlights: readonly LyraHighlight[];
  readonly activeHighlightId: string | null;
  readonly hasUpdated: boolean;
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly updateComplete: Promise<boolean>;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export interface XmlTreeSourceHooks {
  readonly locale: () => string;
  readonly direction: () => 'ltr' | 'rtl';
  readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string;
  readonly searchQuery: () => string;
  readonly setSearchQuery: (query: string) => void;
  readonly activePath: () => string | null;
  readonly setActivePath: (path: string | null) => void;
  readonly activeSearchIndex: () => number;
  readonly setActiveSearchIndex: (index: number) => void;
  readonly effectiveMaxBytes: () => number;
  /** Ends the running jump because the viewer moves on; it then reports `found: false`. */
  readonly yieldAnchor: () => void;
  readonly resetCopyFeedback: () => void;
  readonly hasCopyFeedback: () => boolean;
  readonly showCopyFeedback: (key: string, ok: boolean) => void;
  readonly copyButtonLabel: (key: string, rest: string) => string;
  readonly emitCopyEvent: (outcome: LyraClipboardWriteOutcome) => void;
  readonly emitSearchChange: () => void;
  readonly emitRenderError: (error: unknown) => void;
  readonly emitHighlightActivate: (highlightId: string) => void;
  readonly resolveHighlights: () => XmlHighlightResolution;
  readonly highlightActionLabel: (highlight: LyraHighlight, index: number, total: number) => string;
  readonly renderAnchorLiveRegion: () => unknown;
  readonly announce: (message: string) => void;
  readonly announcePolite: (message: string) => void;
  readonly transition: (channel: string, state: string, message: string) => void;
}

/** Owns the lazy `treeSource` provider mode for `<lr-xml-viewer>`: controller binding, global search,
 *  provider copy, source anchor reveal, effect announcements, and virtualized row rendering. */
export class XmlTreeSourceController implements ReactiveController {
  sourceMode = false;
  #sourceSearchIntent = 0;
  #sourceAnchorTask?: object;
  #sourceAnnouncement?: string;
  #searchController?: HierarchySourceSearchController;
  #copyController?: HierarchySourceCopyController;
  #renderedHighlights = new Map<string, readonly ResolvedXmlHighlight[]>();

  constructor(
    private readonly host: XmlTreeSourceHost,
    private readonly sourceHost: HierarchySourceHostController<LyraInspectionNode>,
    private readonly hooks: XmlTreeSourceHooks,
  ) {
    host.addController(this);
  }

  hostConnected(): void {}

  get hierarchy(): HierarchySourceController<LyraInspectionNode> | undefined {
    return this.sourceHost.control;
  }

  get sourceSearch(): HierarchySourceSearchController | undefined {
    const runtime = this.sourceHost.runtime;
    const control = this.hierarchy;
    return runtime && control
      ? (this.#searchController ??= new runtime.search.HierarchySourceSearchController({
        host: this.host,
        control,
        source: () => this.host.treeSource,
        query: () => this.sourceQuery,
        revealFirst: true,
        beforeStep: () => {
          this.#sourceAnchorTask = undefined;
          this.hooks.yieldAnchor();
        },
        cursor: () => this.hooks.activeSearchIndex(),
        setCursor: (index) => this.hooks.setActiveSearchIndex(index),
        changed: () => this.host.requestUpdate('sourceSearchResult', null),
        emitChange: () => this.hooks.emitSearchChange(),
      }))
      : undefined;
  }

  get #sourceCopy(): HierarchySourceCopyController | undefined {
    const runtime = this.sourceHost.runtime;
    const control = this.hierarchy;
    return runtime && control
      ? (this.#copyController ??= new runtime.search.HierarchySourceCopyController({
        host: this.host,
        control,
        source: () => this.host.treeSource,
        sinks: {
          clearFeedback: () => this.hooks.resetCopyFeedback(),
          feedback: (key, ok) => this.hooks.showCopyFeedback(key, ok),
          message: (ok) => this.hooks.localize(ok ? 'copied' : 'copyFailed'),
          announce: (message) => this.hooks.announce(message),
          emit: (outcome) => this.hooks.emitCopyEvent(outcome),
        },
      }))
      : undefined;
  }

  get sourceQuery(): string {
    const query: unknown = this.hooks.searchQuery();
    return typeof query === 'string' && query.length <= VIEWER_SEARCH_QUERY_LIMIT && query.trim() ? query : '';
  }

  /** Also runs for a new query or locale; a new source has already ended the jump by itself. */
  onSourceRebind(): void {
    this.hooks.yieldAnchor();
    this.invalidateSourceSearch();
  }

  revealSourceKey(key: string): Promise<boolean> {
    this.#searchController?.supersedeSteps();
    this.#sourceAnchorTask = undefined;
    this.hooks.yieldAnchor();
    return this.sourceHost.reveal(key);
  }

  syncSource(force = false): void {
    this.sourceHost.sync(force);
  }

  invalidateSourceSearch(): void {
    this.#sourceSearchIntent += 1;
    this.#searchController?.invalidate();
    this.#copyController?.invalidate();
    this.#sourceAnchorTask = undefined;
    if (this.host.treeSource !== undefined || this.sourceMode) this.hooks.setActiveSearchIndex(-1);
    if (this.hooks.hasCopyFeedback()) this.hooks.resetCopyFeedback();
  }

  scheduleSearch(): void {
    this.sourceSearch?.schedule();
  }

  async search(query: string): Promise<number> {
    this.hooks.yieldAnchor();
    const source = this.host.treeSource;
    this.hooks.setSearchQuery(query);
    this.invalidateSourceSearch();
    this.syncSource();
    if (!this.sourceHost.runtime) {
      const bootIntent = this.#sourceSearchIntent;
      const loaded = await this.sourceHost.gate.ensure(
        () => this.host.treeSource === source && this.#sourceSearchIntent === bootIntent,
      );
      if (!loaded || this.host.treeSource !== source || this.#sourceSearchIntent !== bootIntent) return 0;
      this.syncSource();
    }
    const search = this.sourceSearch!;
    const intent = search.generation;
    this.host.requestUpdate('sourceSearchIntent', null);
    await this.host.updateComplete;
    if (intent !== search.generation) return 0;
    return search.task;
  }

  stepSearch(delta: 1 | -1): Promise<boolean> {
    return this.sourceSearch?.step(delta) ?? Promise.resolve(false);
  }

  clearSearch(): void {
    this.hooks.setSearchQuery('');
    this.sourceHost.existingControl?.cancelSearch();
    this.invalidateSourceSearch();
    this.syncSource();
    this.host.requestUpdate('sourceSearchIntent', null);
  }

  async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const key = anchor.kind === 'node-path' ? sourcePathKey(anchor.path) : undefined;
    if (key === undefined) return false;
    const task = {};
    this.#sourceAnchorTask = task;
    try {
      const found = await this.sourceHost.reveal(key, () => this.#sourceAnchorTask === task);
      if (!found || this.#sourceAnchorTask !== task) return false;
      this.hooks.setActivePath(key);
      await this.host.updateComplete;
      return this.#sourceAnchorTask === task;
    } finally {
      if (this.#sourceAnchorTask === task) this.#sourceAnchorTask = undefined;
    }
  }

  applyUpdatedEffects(): void {
    this.sourceHost.updateEffects();
  }

  onEffectsApplied(message: string, snapshot: HierarchySourceEffectSnapshot): void {
    const { current } = snapshot;
    const error = snapshot.error || snapshot.rowError;
    if (!snapshot.rowError) {
      this.hooks.transition('source', error ? 'error' : snapshot.loading ? 'loading' : 'loaded', message);
    }
    if (!current()) return;
    if (error && this.#sourceAnnouncement !== message) this.hooks.emitRenderError(error);
    if (current()) this.#sourceAnnouncement = error ? message : undefined;
  }

  readonly cancelSourceAnchor = (): void => {
    if (this.host.treeSource === undefined) return;
    this.hooks.yieldAnchor();
    this.#searchController?.supersedeSteps();
    if (this.#sourceAnchorTask) {
      this.#sourceAnchorTask = undefined;
      this.sourceHost.existingControl?.cancelPending();
    }
  };

  connect(): void {
    this.sourceHost.clearBinding();
    this.sourceHost.clearAnnouncement();
    this.host.requestUpdate('sourceReconnect', null);
    this.host.renderRoot.addEventListener('click', this.cancelSourceAnchor, true);
    this.host.renderRoot.addEventListener('keydown', this.cancelSourceAnchor, true);
  }

  disconnect(): void {
    this.invalidateSourceSearch();
    this.sourceHost.clearBinding();
    this.sourceHost.clearAnnouncement();
    this.host.renderRoot.removeEventListener('click', this.cancelSourceAnchor, true);
    this.host.renderRoot.removeEventListener('keydown', this.cancelSourceAnchor, true);
  }

  adopted(): void {
    this.invalidateSourceSearch();
    this.sourceHost.adopted();
  }

  #sourceCopyButton(node?: LyraInspectionNode): TemplateResult | typeof nothing {
    const runtime = this.sourceHost.runtime;
    const control = this.hierarchy;
    if (!runtime || !control || !this.host.copyable || !runtime.search.hasHierarchySourceCopy(() => this.host.treeSource)) {
      return nothing;
    }
    const source = this.host.treeSource;
    const epoch = control.epoch;
    const key = node?.path ?? null;
    // A provider chooses its keys, so a node named like the toolbar button needs an identity of its own.
    const feedbackKey = node ? `node:${node.path}` : 'document';
    const projection = control.projection;
    const label = node
      ? this.hooks.localize('xmlViewerCopyNode', undefined, { name: node.name })
      : this.hooks.localize('xmlViewerCopyDocument');
    return html`<button part="copy-button" type="button" aria-label=${this.hooks.copyButtonLabel(feedbackKey, label)}
      @keydown=${stopActivationKey}
      @click=${(event: Event) => {
        event.stopPropagation();
        const button = event.currentTarget as HTMLButtonElement;
        if (
          button.isConnected
          && button.getRootNode() === this.host.renderRoot
          && !control.loading
          && projection === control.projection
          && source === this.host.treeSource
          && epoch === control.epoch
        ) {
          void this.#sourceCopy?.copy(
            key,
            runtime.search.hierarchyCopyScope(node?.kind),
            this.hooks.effectiveMaxBytes(),
            feedbackKey,
          );
        }
      }}>${this.hooks.copyButtonLabel(feedbackKey, this.hooks.localize('copy'))}</button>`;
  }

  #renderSourceNode(node: LyraInspectionNode): TemplateResult {
    const control = this.hierarchy!;
    const search = this.sourceSearch;
    const match = Boolean(search?.isMatch(node.path));
    const active = Boolean(search?.isActive(node.path));
    const entries = this.#renderedHighlights.get(node.path);
    const tint = entries?.[0]?.highlight;
    const source = this.host.treeSource;
    const epoch = control.epoch;
    const projection = control.projection;
    const highlights = this.host.highlights;
    const part = node.kind === 'element'
      ? 'tag'
      : node.kind === 'attribute'
        ? 'attribute'
        : node.kind === 'comment'
          ? 'comment'
          : node.kind === 'processing-instruction'
            ? 'pi'
            : 'text';
    return html`<span class="syntax" part=${part} ?data-match=${match} ?data-active-match=${active}
      ?data-active=${this.hooks.activePath() === node.path}
      data-highlight=${tint ? tint.tone ?? 'accent' : nothing}
      ?data-active-highlight=${tint !== undefined && tint.id === this.host.activeHighlightId}
      >${node.kind === 'attribute'
        ? html`<span part="attribute-name">${node.name}</span>${node.value === undefined ? nothing : html`="<span part="attribute-value">${node.value}</span>"`}`
        : html`${node.name}${node.value === undefined ? nothing : html` <span class="value">${node.value}</span>`}`}</span>${this.#sourceCopyButton(node)}
      ${entries?.map(({ highlight, index, total }) => html`<button type="button" part="highlight-action" aria-label=${this.hooks.highlightActionLabel(highlight, index, total)}
            @keydown=${stopActivationKey}
            @click=${(event: Event) => {
              event.stopPropagation();
              const button = event.currentTarget as HTMLButtonElement;
              if (
                button.isConnected
                && button.getRootNode() === this.host.renderRoot
                && !control.loading
                && source === this.host.treeSource
                && epoch === control.epoch
                && projection === control.projection
                && highlights === this.host.highlights
                && this.#renderedHighlights.get(node.path)?.some((entry) => entry.highlight === highlight)
              ) {
                this.hooks.emitHighlightActivate(highlight.id);
              }
            }}>${normalizeLabel(highlight.label) ?? this.hooks.highlightActionLabel(highlight, index, total)}</button>`)}`;
  }

  render(): TemplateResult {
    const runtime = this.sourceHost.runtime;
    const control = this.hierarchy;
    const search = this.sourceSearch;
    if (!runtime || !control || !search) return this.sourceHost.loadNotice(this.hooks.localize('treeSourceError'), this.hooks.localize('retry'));
    const partial = !search.exact && Boolean(this.sourceQuery);
    const count = search.count;
    const highlights = this.hooks.resolveHighlights();
    this.#renderedHighlights = highlights.byPath;
    const maxHeight = sanitizeCssLength(this.host.maxHeight);
    return html`<div class="source-shell" style=${styleMap(maxHeight ? { '--lr-xml-viewer-max-height': maxHeight } : {})}>
      ${this.host.copyable && runtime.search.hasHierarchySourceCopy(() => this.host.treeSource)
        ? html`<div part="toolbar">${this.#sourceCopyButton()}</div>`
        : nothing}
      ${this.sourceHost.renderView({
        label: hostAriaLabel(this.host) ?? normalizeLabel(this.host.name) ?? this.hooks.localize('xmlViewerLabel'),
        rtl: () => this.hooks.direction() === 'rtl',
        multiple: false,
        loading: this.hooks.localize('loading'),
        error: this.hooks.localize('treeSourceError'),
        empty: this.hooks.localize('noData'),
        retry: this.hooks.localize('retry'),
        expand: this.hooks.localize('expand'),
        collapse: this.hooks.localize('collapse'),
        summary: this.sourceHost.summary(),
        name: (node) => node.name,
        content: (node) => this.#renderSourceNode(node),
        select: () => {},
      })}
      ${partial
        ? html`<div part="search-status">${search.unavailable
            ? this.hooks.localize('sourceSearchUnavailable')
            : this.hooks.localize('viewerSearchMatchCount', undefined, {
              count: this.hooks.localize('countAtLeast', undefined, {
                count: getPlainNumberFormat(this.hooks.locale()).format(count),
              }),
              pluralCount: count,
            })}</div>`
        : nothing}
      ${renderHighlightLimit(this.host, highlights.shown, highlights.total)}
      ${this.hooks.renderAnchorLiveRegion()}
    </div>`;
  }
}
