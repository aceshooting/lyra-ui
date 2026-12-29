import { adoptStyles } from '../../../internal/adopted-styles.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { nativeSearchStyles } from '../../../internal/native-search.styles.js';
import { graphSourceCountText } from '../../../internal/graph-source-messages.js';
import { revealWithinScrollParent } from '../../../internal/scroll-region.js';
import { renderNativeSearch } from '../../../internal/native-search.js';
import { isRovingTargetAvailable, resolveListMove } from '../../../internal/list-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraGraphSourceQuery, LyraGraphSourceSummary } from '../../../data-sources.js';
import { GraphSourceController } from './graph-source-controller.js';
import { SourcePageController, resolveSourceSelection, sourceFailure } from '../../../internal/source-page-controller.js';
import { sourceCount, sourceRevision } from '../../../internal/source-request-controller.js';
import { findSourceRow } from '../../../internal/source-row.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { applyComposedFocusRepair, captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { normalizeSourcePageNumber, sourcePageNumberOfRecord } from '../../../internal/source-paging.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { activeElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { isSourceRecordKey, normalizeGraphModel, type NormalizedGraphModel } from './graph-model.js';
import { canonicalIdentityList } from '../retrieval-identity.js';
import type { AnnouncementSinkController } from '../../../internal/announcer.js';
import { type GraphSourceValue, type GraphSourceRecord, graphSourceField, graphSourceRows } from './graph-source-rows.js';
import type { GraphHost, GraphMessages, GraphSource } from './graph-host.js';
import type {
  GraphSourceBridgeState,
  GraphSourceCompositionProfile,
  GraphSourceOptions,
} from '../../../internal/graph-source-composition.js';

const EMPTY_SOURCE_QUERY: LyraGraphSourceQuery = Object.freeze({
  kind: 'nodes',
  search: '',
  centerKey: null,
  direction: 'both',
  nodeTypes: Object.freeze([]),
});

function graphSourceSummary(raw: unknown): LyraGraphSourceSummary {
  return Object.freeze({
    nodes: sourceCount(graphSourceField(raw, 'nodes')),
    edges: sourceCount(graphSourceField(raw, 'edges')),
  });
}

/** Lazily loaded provider-mode runtime: global paged catalog, scene controller, search, and focus repair. */
export class GraphSourceRuntime {
  constructor(
    private readonly host: GraphHost,
    private readonly messages: GraphMessages,
    private readonly options: GraphSourceOptions,
    private readonly bridge: GraphSourceBridgeState,
  ) {
    this.#ensureSearchStyles();
  }

  #ensureSearchStyles(): void {
    adoptStyles(this.host.renderRoot as ShadowRoot, `${nativeSearchStyles.cssText}\n${missingNoticeStyles.cssText}`);
  }

  #sourceSyncing = false;
  #sourcePageInputs?: readonly unknown[];
  #sourceBindingError?: unknown;
  #sourceFailureInputs?: readonly unknown[];
  #sourceQuery: LyraGraphSourceQuery = EMPTY_SOURCE_QUERY;
  #sourceCenter: string | null = null;
  #sourceKeys: readonly string[] = [];
  #sourceModel?: NormalizedGraphModel;
  #sourceModelScene?: GraphSourceController['state']['scene'];
  #sourceMissing = false;
  #sourceRovingKey?: string;
  #sourceRestorePager = false;
  #sourceRestoreOnlyIfLost = false;
  #sourcePagePromise: Promise<boolean> = Promise.resolve(false);
  #compositionPublished?: readonly unknown[];

  readonly sourceScene = new GraphSourceController(this.host, {
    onChange: () => { this.host.requestUpdate('sourceState', null); },
  });

  readonly #sourcePages = new SourcePageController<GraphSourceValue, LyraGraphSourceQuery, LyraGraphSourceSummary>(this.host, {
    normalizeRecord: record => record as GraphSourceRecord,
    normalizeSummary: value => graphSourceSummary(value),
    validateMetadata: (result, query) => {
      const count = result.summary[query.kind];
      if (
        result.total > count ||
        (!query.search && query.centerKey === null && !query.nodeTypes.length && result.total !== count) ||
        result.rows.some(row => row.value.kind !== (query.kind === 'nodes' ? 'node' : 'edge'))
      ) {
        throw new TypeError('Invalid global graph count or kind');
      }
      this.#assertSourceTotals(result.summary);
    },
    onChange: () => { this.host.requestUpdate('sourceState', null); },
  });

  get #profile(): Readonly<GraphSourceCompositionProfile> | undefined {
    return this.bridge.compositionProfile();
  }

  /** All records that the filter of a composing component lets through. */
  get #unscopedQuery(): LyraGraphSourceQuery {
    const { search, nodeTypes } = this.#profile ?? EMPTY_SOURCE_QUERY;
    return { ...EMPTY_SOURCE_QUERY, search, nodeTypes };
  }

  onCompositionChanged(): void {
    if (this.#profile) {
      this.bridge.sourceNavigation++;
      this.#resetPage();
    }
    this.applyPendingComposition();
  }

  /** Applies a composition set before this code loaded. Requests and pages set since then stay current. */
  applyPendingComposition(): void {
    if (this.#profile) this.#applySourceQuery(this.#unscopedQuery);
    this.host.requestUpdate('sourceState', null);
  }

  async resolveComposition(keys: readonly string[]) {
    if (!this.sourceMode || this.#profile?.empty) return undefined;
    const profile = this.#profile;
    const currentSource = this.bridge.sourceAuthority();
    const current = () => currentSource() && this.#profile === profile;
    const records = await resolveSourceSelection(this.#sourcePages, keys);
    return records && current() ? Object.freeze({ records, current }) : undefined;
  }

  async focusComposition(key: string): Promise<(() => boolean) | undefined> {
    if (!this.sourceMode || this.#profile?.empty) return undefined;
    const source = this.host.graphSource;
    const epoch = this.bridge.sourceEpoch;
    const profile = this.#profile;
    this.bridge.sourceNavigation++;
    const current = this.bridge.sourceAuthority();
    if (this.sourceScene.state.pending || !this.sourceScene.state.scene?.nodes.some(node => node.key === key)) {
      if (!await this.ensureSourceScene(key, current) || !current()) return undefined;
    }
    if (this.sourceList) {
      if (!findSourceRow(this.host.renderRoot, key) && !await this.revealSourceRecord(key, false)) return undefined;
    } else if (!await this.options.focusSceneNode(key.slice(5), undefined, current)) {
      return undefined;
    }
    const finalCurrent = this.bridge.sourceAuthority();
    const accepted = () =>
      finalCurrent() &&
      this.host.graphSource === source &&
      this.bridge.sourceEpoch === epoch &&
      this.#profile === profile;
    return accepted() ? accepted : undefined;
  }

  #publishSourceComposition(): void {
    const profile = this.#profile;
    if (!profile || !this.sourceMode) return;
    const state = this.#sourcePages.state;
    const signature = [profile, state, this.#sourceQuery, this.host.sourcePageNumber, this.bridge.sourceEpoch, this.#sourceBindingError];
    if (this.#compositionPublished && signature.every((value, index) => value === this.#compositionPublished![index])) return;
    this.#compositionPublished = signature;
    const currentSource = this.bridge.sourceAuthority();
    const current = () => currentSource() && this.#profile === profile && this.#sourcePages.state === state;
    const pageSize = this.options.pageSize();
    if (current()) {
      profile.accepted(Object.freeze({
        query: this.#sourceQuery,
        page: this.options.page(pageSize),
        pageSize,
        total: this.host.sourceTotal,
        current,
      }));
    }
  }

  get sourceTotal(): number | null {
    if (this.sourceMode && this.#profile?.empty) return 0;
    return this.sourceMode && !this.#sourceBindingError ? this.#sourcePages.state.result?.total ?? null : null;
  }

  get sourceMode(): boolean { return this.host.graphSource !== undefined; }
  get sourceList(): boolean { return this.sourceMode && this.host.view === 'list'; }
  get #sourceRows(): readonly GraphSourceRecord[] { return this.#sourceBindingError ? [] : this.#sourcePages.state.result?.rows ?? []; }
  get sourceDiagramBlocked(): boolean { return this.sourceMode && (!!this.#sourceBindingError || !this.sourceScene.state.scene); }

  #assertSourceTotals(summary: LyraGraphSourceSummary): void {
    const scene = this.sourceScene.state.scene;
    if (scene && (scene.total.nodes !== summary.nodes || scene.total.edges !== summary.edges)) {
      throw new TypeError('Inconsistent graph totals');
    }
  }

  syncGraphSource(): void {
    if (!this.#sourcePages || !this.sourceScene || this.#sourceSyncing) return;
    this.#sourceSyncing = true;
    const epoch = this.bridge.sourceEpoch;
    try {
      if (!this.sourceMode || this.#profile?.empty) {
        if (this.bridge.sourceInputs || this.#sourceBindingError !== undefined || this.#sourceFailureInputs) {
          this.#sourcePages.bind(undefined);
          this.sourceScene.bind(undefined);
          this.bridge.sourceInputs = undefined;
          this.#sourcePageInputs = undefined;
          this.#sourceModel = undefined;
          this.#sourceModelScene = undefined;
          this.#sourceBindingError = undefined;
          this.#sourceFailureInputs = undefined;
          this.options.modelChanged();
          this.options.clearPositions();
        }
        return;
      }
      const source = this.host.graphSource!;
      const locale = this.messages.locale();
      const failureInputs = [source, epoch, locale];
      if (
        this.#sourceBindingError !== undefined &&
        this.#sourceFailureInputs &&
        failureInputs.every((value, index) => value === this.#sourceFailureInputs![index])
      ) {
        return;
      }
      if (!source || typeof source !== 'object') throw new TypeError('Invalid graph source');
      const revision = sourceRevision(source.revision);
      const records = source.records;
      if (!records || sourceRevision(records.revision) !== revision) throw new TypeError('Invalid graph records source');
      if (epoch !== this.bridge.sourceEpoch || source !== this.host.graphSource) return;
      const inputs = [source, revision, records, epoch, locale];
      const rebound = !this.bridge.sourceInputs || inputs.some((value, index) => value !== this.bridge.sourceInputs![index]);
      if (rebound) {
        this.bridge.bumpNavigationForBind(source, epoch);
        this.options.stopLayout();
        this.#sourceBindingError = undefined;
        this.#sourceFailureInputs = undefined;
        this.#sourceMissing = false;
        this.#sourcePageInputs = undefined;
        const current = () =>
          this.bridge.sourceEpoch === epoch &&
          this.host.graphSource === source &&
          source.revision === revision &&
          source.records === records &&
          records.revision === revision;
        const check = () => { if (!current()) throw new Error('Graph source revoked'); };
        const wrapped: GraphSource['records'] = {
          revision,
          query: async request => {
            const raw = await records.query(request);
            check();
            if (graphSourceField(raw, 'groups') !== undefined || graphSourceField(raw, 'tags') !== undefined) {
              throw new TypeError('Unexpected graph metadata');
            }
            const rows = graphSourceRows(graphSourceField(raw, 'rows'), request.pageSize);
            const result = {
              rows,
              total: sourceCount(graphSourceField(raw, 'total')),
              summary: graphSourceSummary(graphSourceField(raw, 'summary')),
            };
            check();
            return result;
          },
          lookup: async (keys, context) => {
            if (keys.length > 32) throw new RangeError('Graph reservation limit exceeded');
            const raw = await records.lookup(keys, context);
            check();
            const rows = graphSourceRows(raw, keys.length);
            check();
            return rows;
          },
          locate: async (key, query, context) => {
            const result = await records.locate(key, query, context);
            check();
            return result;
          },
        };
        const bound = this.sourceScene.bind({ source, epoch, locale });
        if (epoch !== this.bridge.sourceEpoch || source !== this.host.graphSource) return;
        if (!bound) throw this.sourceScene.state.error ?? new TypeError('Invalid graph source');
        this.#sourcePages.bind({ source: wrapped, revision, epoch, locale });
        if (epoch !== this.bridge.sourceEpoch || source !== this.host.graphSource) return;
        this.bridge.sourceInputs = inputs;
        this.options.clearPositions();
        this.#sourceModel = undefined;
        this.#sourceModelScene = undefined;
        this.options.modelChanged();
        if (this.host.view !== 'list') {
          void this.sourceScene.request({
            mode: 'neighborhood',
            centerKey: this.#sourceCenter,
            bounds: null,
            includeKeys: this.#sourceKeys,
          });
        }
      }
      const size = this.options.pageSize();
      let page = this.options.page(size);
      if (this.#sourcePageInputs && this.#sourcePageInputs[1] !== size) {
        page = 1;
        this.host.sourcePageNumber = 1;
      }
      const pageInputs = [page, size, this.#sourceQuery];
      if (!this.#sourcePageInputs || pageInputs.some((value, index) => value !== this.#sourcePageInputs![index])) {
        this.#sourcePageInputs = pageInputs;
        this.#sourceMissing = false;
        this.#sourcePagePromise = this.#sourcePages.request(this.#sourceQuery, page, size);
      }
    } catch (error) {
      if (epoch === this.bridge.sourceEpoch) {
        this.#sourcePages.bind(undefined);
        this.sourceScene.bind(undefined);
        if (epoch === this.bridge.sourceEpoch) {
          this.#sourceBindingError = sourceFailure(error);
          this.#sourceFailureInputs = [this.host.graphSource, epoch, this.messages.locale()];
          this.bridge.sourceInputs = undefined;
          this.host.requestUpdate('sourceState', null);
        }
      }
    } finally {
      this.#sourceSyncing = false;
      if (epoch !== this.bridge.sourceEpoch) {
        queueMicrotask(() => { if (this.host.isConnected) this.host.requestUpdate('sourceState', null); });
      }
    }
  }

  /** Keeps focus in the navigator when the update removes the control that had it. */
  captureSourceActionFocus(): void {
    const navigator = this.host.shadowRoot?.querySelector<HTMLElement>('[part="source-navigator"]');
    this.bridge.sourceRestoreFocus = navigator ? captureComposedFocusRepair(navigator, navigator) : null;
    this.#sourceRestorePager = false;
    this.#sourceRestoreOnlyIfLost = true;
  }

  #setSourceQuery(query: LyraGraphSourceQuery): void {
    this.bridge.sourceNavigation++;
    this.#resetPage();
    this.#applySourceQuery(query);
  }

  #resetPage(): void {
    this.#sourceSyncing = true;
    this.host.sourcePageNumber = 1;
    this.#sourceSyncing = false;
  }

  #applySourceQuery(query: LyraGraphSourceQuery): void {
    this.#sourceQuery = Object.freeze({ ...query, nodeTypes: Object.freeze([...query.nodeTypes]) });
    this.#sourcePageInputs = undefined;
    this.syncGraphSource();
    this.host.requestUpdate('sourceState', null);
  }

  async revealSourceRecord(key: string, focus: boolean): Promise<boolean> {
    if (!this.sourceMode || !isSourceRecordKey(key)) return false;
    this.#setSourceQuery({ ...this.#unscopedQuery, kind: key.startsWith('node:') ? 'nodes' : 'edges' });
    const current = this.bridge.sourceAuthority();
    await this.#sourcePagePromise;
    if (!current()) return false;
    const index = await this.#sourcePages.locate(key);
    if (!current()) return false;
    if (index === null) {
      this.#sourceMissing = true;
      this.host.requestUpdate('sourceState', null);
      return false;
    }
    this.#sourceSyncing = true;
    this.host.sourcePageNumber = sourcePageNumberOfRecord(index, this.host.sourcePageSize);
    this.#sourceSyncing = false;
    this.syncGraphSource();
    await this.#sourcePagePromise;
    if (!current()) return false;
    this.#sourceRovingKey = key;
    this.bridge.sourceRestoreFocus = null;
    this.host.requestUpdate('sourceState', null);
    await this.host.updateComplete;
    if (!current()) return false;
    const target = findSourceRow<HTMLButtonElement>(this.host.renderRoot, key);
    if (!target) return false;
    revealWithinScrollParent(target, { block: 'nearest' });
    if (!current()) return false;
    if (!focus) return true;
    target.focus({ preventScroll: true });
    return current() && shadowFocusTarget(this.host) === target;
  }

  async ensureSourceScene(key: string, current: () => boolean): Promise<GraphSourceRecord | undefined> {
    const records = await resolveSourceSelection(this.#sourcePages, [key]);
    if (!current() || !records) return undefined;
    const record = records.find(row => row.key === key);
    if (!record) {
      this.#sourceMissing = true;
      this.host.requestUpdate('sourceState', null);
      return undefined;
    }
    const keys = new Set<string>([key]);
    if (record.value.kind === 'edge') {
      keys.add(`node:${record.value.value.source}`);
      keys.add(`node:${record.value.value.target}`);
      this.#sourceCenter = `node:${record.value.value.source}`;
    } else {
      this.#sourceCenter = key;
    }
    for (const id of canonicalIdentityList(this.host.selectedNodeIds)) {
      if (keys.size === 32) break;
      keys.add(`node:${id}`);
    }
    for (const id of canonicalIdentityList(this.host.selectedEdgeIds)) {
      if (keys.size === 32) break;
      keys.add(`edge:${id}`);
    }
    this.#sourceKeys = Object.freeze([...keys]);
    const accepted = await this.sourceScene.request({
      mode: 'neighborhood',
      centerKey: this.#sourceCenter,
      bounds: null,
      includeKeys: this.#sourceKeys,
    });
    if (!accepted || !current()) return undefined;
    const scene = this.sourceScene.state.scene!;
    if (!(record.value.kind === 'node' ? scene.nodes : scene.edges).some(item => item.key === key)) return undefined;
    this.host.requestUpdate('sourceState', null);
    await this.host.updateComplete;
    return current() ? record : undefined;
  }

  async #activateSourceRecord(record: GraphSourceRecord, event: MouseEvent | KeyboardEvent): Promise<void> {
    if (!this.#sourceRows.includes(record) || this.#sourcePages.state.pending || this.#sourceBindingError) return;
    this.bridge.sourceNavigation++;
    const current = this.bridge.sourceAuthority();
    const nodes = this.host.selectedNodeIds;
    const edges = this.host.selectedEdgeIds;
    const maySelect = this.options.selectionActionAuthority();
    const toggle = event.ctrlKey || event.metaKey;
    const accepted = await this.ensureSourceScene(record.key, current);
    if (!accepted || !current() || nodes !== this.host.selectedNodeIds || edges !== this.host.selectedEdgeIds) return;
    if (accepted.value.kind === 'node') {
      const value = accepted.value.value;
      const position = this.options.nodePosition(value.id) ?? this.sourceScene.state.scene?.nodes.find(node => node.key === record.key)?.value.position ?? { x: 0, y: 0, z: 0 };
      this.messages.emit('lr-node-activate', { nodeId: value.id, ...position });
      if (maySelect()) this.options.emitSelectionIntent('node', value.id, toggle);
    } else {
      const value = accepted.value.value;
      this.messages.emit('lr-edge-activate', { sourceNodeId: value.source, targetNodeId: value.target, edgeId: value.id });
      if (maySelect()) this.options.emitSelectionIntent('link', value.id, toggle);
    }
  }

  #onSourceRowKey(event: KeyboardEvent): void {
    if (shouldIgnoreNavigationKey(event)) return;
    const rows = [...this.host.renderRoot.querySelectorAll<HTMLButtonElement>('[data-source-key]')];
    const index = rows.indexOf(event.currentTarget as HTMLButtonElement);
    const next = resolveListMove(event.key, {
      current: index,
      count: rows.length,
      direction: this.messages.direction(),
      orientation: 'both',
      wrap: false,
      clamp: true,
      isAvailable: candidate => isRovingTargetAvailable(rows[candidate]!),
    });
    if (next === null) return;
    event.preventDefault();
    const target = rows[next]!;
    this.#sourceRovingKey = target.dataset['sourceKey'];
    this.host.requestUpdate('sourceState', null);
    target.focus();
  }

  renderWithDiagram(result: TemplateResult): TemplateResult {
    const sceneState = this.sourceScene.state;
    const bindingError = this.#sourceBindingError;
    const current = this.bridge.sourceAuthority();
    const retryScene = () => {
      if (
        current() &&
        this.sourceScene.state === sceneState &&
        this.#sourceBindingError === bindingError &&
        !sceneState.pending &&
        (sceneState.error || bindingError)
      ) {
        this.host.requestUpdate();
      }
    };
    const diagram = sceneState.pending || sceneState.error || bindingError
      ? html`<div part="source-status" aria-busy=${sceneState.pending ? 'true' : 'false'}>${this.messages.localize(sceneState.pending ? 'loading' : 'graphSourceSceneError')}${!sceneState.pending ? html`<button type="button" @click=${retryScene}>${this.messages.localize('retry')}</button>` : nothing}</div>`
      : result;
    return html`<div class="source-layout"><div class="source-diagram">${diagram}</div>${this.renderSourceNavigator()}</div>`;
  }

  renderSourceNavigator(): TemplateResult {
    const state = this.#sourcePages.state;
    const current = this.bridge.sourceAuthority();
    const bindingError = this.#sourceBindingError;
    const currentPage = () => current() && this.#sourcePages.state === state && this.#sourceBindingError === bindingError;
    const failed = !!this.#sourceBindingError || !!state.error || !!state.selectionError;
    const rows = this.#sourceRows;
    const active = rows.some(row => row.key === this.#sourceRovingKey) ? this.#sourceRovingKey : rows[0]?.key;
    const summary = state.result?.summary;
    const scene = this.sourceScene.state.scene;
    const format = (value: number) => getPlainNumberFormat(this.messages.locale(), { useGrouping: false }).format(value);
    const countText = summary
      ? graphSourceCountText(
          (key, values) => this.messages.localize(key, undefined, values),
          format,
          summary,
          scene ? { coverage: scene.coverage, shown: { nodes: scene.nodes.length, edges: scene.edges.length } } : undefined,
        )
      : undefined;
    const stop = (event: Event) => event.stopPropagation();
    return html`<section part="source-navigator" aria-label=${this.messages.localize('graphSourceRecords')} aria-busy=${state.pending ? 'true' : 'false'} tabindex="-1" @input=${stop}
      ><div class="source-toolbar"
        ><select part="source-kind" data-source-kind aria-label=${this.messages.localize('graphSourceRecords')} .value=${live(this.#sourceQuery.kind)} @change=${(event: Event) => this.#setSourceQuery({ ...this.#sourceQuery, kind: (event.target as HTMLSelectElement).value === 'edges' ? 'edges' : 'nodes' })}
          ><option value="nodes">${this.messages.localize('graphSourceNodes')}</option><option value="edges">${this.messages.localize('graphSourceEdges')}</option
        ></select
        >${this.#profile ? nothing : html`<span class="source-search">${renderNativeSearch({
          host: this.host,
          part: 'source-search',
          value: this.#sourceQuery.search,
          label: this.messages.localize('search'),
          placeholder: '',
          clearLabel: this.messages.localize('clear'),
          autocomplete: 'off',
          spellcheck: false,
          autocorrect: 'off',
          onValue: search => this.#setSourceQuery({ ...this.#sourceQuery, search: search.slice(0, 65_536) }),
        })}</span>`}${this.#sourceQuery.centerKey ? html`<button type="button" part="source-action" @click=${() => { this.captureSourceActionFocus(); this.#setSourceQuery({ ...this.#sourceQuery, centerKey: null, direction: 'both' }); }}>${this.messages.localize('graphSourceAllRecords')}</button
          ><select part="source-direction" aria-label=${this.messages.localize('graphSourceDirection')} .value=${live(this.#sourceQuery.direction)} @change=${(event: Event) => { const value = (event.target as HTMLSelectElement).value; this.#setSourceQuery({ ...this.#sourceQuery, direction: value === 'in' || value === 'out' ? value : 'both' }); }}
            ><option value="both">${this.messages.localize('graphSourceBothDirections')}</option><option value="in">${this.messages.localize('neighborDirectionIn')}</option><option value="out">${this.messages.localize('neighborDirectionOut')}</option
          ></select>` : nothing}</div
      >${countText ? html`<p part="source-coverage">${countText}</p>` : nothing}${failed || state.pending || this.#sourceMissing ? html`<p part="source-status">${this.messages.localize(failed ? 'graphSourceRecordsError' : state.pending ? 'loading' : 'graphSourceRecordMissing')}</p>` : nothing}${failed ? html`<button type="button" part="source-action" @click=${() => { if (currentPage()) { this.captureSourceActionFocus(); this.host.requestUpdate(); } }}>${this.messages.localize('retry')}</button>` : nothing}${!failed && !state.pending ? html`<ul class="source-rows">${rows.length ? repeat(rows, record => record.key, record => {
        const value = record.value.value;
        const label = value.accessibleLabel || value.label || value.id;
        const selected = this.options.isSelected(record.value.kind === 'node' ? 'node' : 'link', value.id);
        return html`<li><button type="button" part=${`source-row${active === record.key ? ' source-row-active' : ''}`} data-source-key=${record.key}
          tabindex=${active === record.key ? '0' : '-1'} aria-pressed=${this.host.selectionMode === 'none' ? nothing : selected ? 'true' : 'false'}
          @focus=${() => { queueMicrotask(() => { if (currentPage() && this.#sourceRovingKey !== record.key && this.host.renderRoot.querySelector('[data-source-key]:focus')?.getAttribute('data-source-key') === record.key) { this.#sourceRovingKey = record.key; this.host.requestUpdate('sourceState', null); } }); }}
          @keydown=${(event: KeyboardEvent) => { if (currentPage()) this.#onSourceRowKey(event); }}
          @click=${(event: MouseEvent) => this.#activateSourceRecord(record, event)}>${label}</button
          >${record.value.kind === 'node' ? html`<button type="button" part="source-incident" tabindex=${active === record.key ? '0' : '-1'} data-source-incident=${record.key} aria-label=${this.messages.localize('graphSourceIncidentEdges', undefined, { label })}
            @click=${() => {
              if (currentPage() && !state.pending && !bindingError && this.#sourceRows.includes(record)) {
                this.captureSourceActionFocus();
                this.#setSourceQuery({ ...this.#unscopedQuery, kind: 'edges', centerKey: record.key });
              }
            }}>${this.messages.localize('graphSourceIncidentEdges', undefined, { label })}</button>` : nothing}</li>`;
      }) : html`<li>${this.messages.localize('noData')}</li>`}</ul>` : nothing}${renderMissingNotice(this.host)}<lr-pagination format="compact" with-edges .page=${normalizeSourcePageNumber(this.host.sourcePageNumber, this.host.sourcePageSize)}
        .pageSize=${this.options.pageSize()} .total=${this.host.sourceTotal ?? -1} .disabled=${failed || state.pending || this.host.sourceTotal === null}
        .strings=${this.host.strings} @lr-page-change=${(event: CustomEvent<{ page: number }>) => { event.stopPropagation(); this.host.sourcePageNumber = event.detail.page; }}
        @lr-before-page-change=${stop} @lr-activate=${stop} @focus=${stop} @blur=${stop}></lr-pagination></section>`;
  }

  sourceGraphModel(): NormalizedGraphModel {
    if (!this.#sourceModel) {
      const scene = this.#sourceBindingError ? undefined : this.sourceScene.state.scene;
      const nodes = Object.freeze(scene?.nodes.map(entry => entry.value) ?? []);
      const ids = new Set(nodes.map(node => node.id));
      const { nodeTypes, communities } = normalizeGraphModel([], [], this.host.nodeTypes, this.host.communities);
      this.#sourceModel = Object.freeze({
        nodes,
        links: Object.freeze(scene?.edges.map(entry => entry.value) ?? []),
        nodeTypes,
        communities: Object.freeze(communities.map(community => Object.freeze({
          ...community,
          memberIds: Object.freeze(community.memberIds.filter(id => ids.has(id))),
        }))),
      });
    }
    return this.#sourceModel;
  }

  disconnect(): void {
    this.#sourcePageInputs = undefined;
    this.#sourceFailureInputs = undefined;
  }

  adopted(): void {
    this.#sourceFailureInputs = undefined;
    this.#ensureSearchStyles();
    this.sourceScene.adopted();
    this.#sourcePages.adopted();
    this.host.requestUpdate('sourceState', null);
  }

  requestUpdate(name?: PropertyKey): void {
    if (!this.#sourceSyncing && ['sourcePageNumber', 'sourcePageSize'].includes(String(name))) {
      this.bridge.sourceNavigation = (this.bridge.sourceNavigation ?? 0) + 1;
      const active = activeElementIn(this.host.shadowRoot);
      const navigator = this.host.shadowRoot?.querySelector<HTMLElement>('[part="source-navigator"]');
      this.bridge.sourceRestoreFocus = navigator ? captureComposedFocusRepair(navigator, navigator) : null;
      this.#sourceRestorePager = active === this.host.shadowRoot?.querySelector(tag('pagination'));
      this.#sourceRestoreOnlyIfLost = false;
    }
    if (name === undefined || ['graphSource', 'sourcePageNumber', 'sourcePageSize'].includes(String(name))) {
      this.syncGraphSource();
    }
  }

  prepare(changed: PropertyValues, announcements: AnnouncementSinkController): boolean {
    this.syncGraphSource();
    const acceptedScene = this.sourceScene.state.scene;
    const sourceSceneChanged = this.sourceMode && (
      this.#sourceModelScene !== acceptedScene ||
      changed.has('graphSource') ||
      changed.has('nodeTypes') ||
      changed.has('communities')
    );
    if (sourceSceneChanged) {
      this.#sourceModelScene = acceptedScene;
      this.#sourceModel = undefined;
      this.options.modelChanged();
    }
    if (this.sourceMode && this.#sourcePages.state.result) {
      try {
        this.#assertSourceTotals(this.#sourcePages.state.result.summary);
      } catch (error) {
        this.#sourceBindingError = sourceFailure(error);
        this.#sourceModel = undefined;
      }
      if (this.host.sourcePageNumber !== this.#sourcePages.state.pageNumber) {
        this.#sourceSyncing = true;
        this.host.sourcePageNumber = this.#sourcePages.state.pageNumber;
        this.#sourceSyncing = false;
        if (this.#sourcePageInputs) this.#sourcePageInputs = [this.host.sourcePageNumber, ...this.#sourcePageInputs.slice(1)];
      }
    }
    if (this.sourceMode) {
      const records = this.#sourcePages.state;
      const recordStatus = this.#sourceBindingError || records.error || records.selectionError
        ? 'error'
        : records.pending ? 'loading' : 'ready';
      announcements.transition(
        'source-records',
        recordStatus,
        recordStatus === 'error'
          ? this.messages.localize('graphSourceRecordsError')
          : recordStatus === 'loading' ? this.messages.localize('loading') : '',
      );
      const scene = this.sourceScene.state;
      const sceneStatus = this.#sourceBindingError || scene.error
        ? 'error'
        : scene.pending ? 'loading' : 'ready';
      announcements.transition(
        'source-scene',
        sceneStatus,
        sceneStatus === 'error'
          ? this.messages.localize('graphSourceSceneError')
          : sceneStatus === 'loading' ? this.messages.localize('loading') : '',
      );
    }
    if (
      this.sourceMode &&
      !this.#profile?.empty &&
      changed.has('view') &&
      this.host.view !== 'list' &&
      !this.sourceScene.state.scene &&
      !this.sourceScene.state.pending &&
      !this.#sourceBindingError
    ) {
      void this.sourceScene.request({
        mode: 'neighborhood',
        centerKey: this.#sourceCenter,
        bounds: null,
        includeKeys: this.#sourceKeys,
      });
    }
    return sourceSceneChanged;
  }

  afterUpdate(): void {
    this.#publishSourceComposition();
    if (this.sourceMode && !this.#sourcePages.state.pending && this.bridge.sourceRestoreFocus) {
      const repair = this.bridge.sourceRestoreFocus;
      const onlyIfLost = this.#sourceRestoreOnlyIfLost;
      this.bridge.sourceRestoreFocus = null;
      this.#sourceRestoreOnlyIfLost = false;
      const target = this.#sourceRestorePager
        ? this.host.renderRoot.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>(tag('pagination'))
        : undefined;
      this.#sourceRestorePager = false;
      if (target) {
        const current = this.bridge.sourceAuthority();
        void target.updateComplete.then(() => { if (current()) applyComposedFocusRepair(repair, target); });
      } else if (!onlyIfLost || !repair.activeElement.isConnected || activeElementIn(this.host.shadowRoot) !== repair.activeElement) {
        applyComposedFocusRepair(repair, [
          this.host.renderRoot.querySelector<HTMLElement>('[data-source-key]'),
          this.host.renderRoot.querySelector<HTMLElement>('[part="source-navigator"]'),
        ]);
      }
    }
  }
}
