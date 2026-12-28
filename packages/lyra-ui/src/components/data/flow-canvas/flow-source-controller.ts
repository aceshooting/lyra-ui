import { formatLocaleNumber, parseLocaleNumber } from '../../../internal/number-input-locale.js';
import { needsLocalizedNumberField } from '../../../internal/native-number-locale.js';
import { graphSourceCountText } from '../../../internal/graph-source-messages.js';
import { revealInOwnScroller } from '../../../internal/reveal-row.js';
import type { LyraGraphSource, LyraGraphScene, LyraGraphSourceQuery, LyraGraphSourceSummary, LyraGraphOverview, LyraSourceRecord, LyraSourceBounds } from '../../../data-sources.js';
import { SourcePageController, sourceFailure } from '../../../internal/source-page-controller.js';
import { SourceRequestController, sourceCount, sourceRevision } from '../../../internal/source-request-controller.js';
import { GraphSceneController, SceneReader } from '../../../internal/graph-scene-controller.js';
import { flowSceneDomain } from './flow-scene-envelope.js';
import { flowSourceRows, flowSourceSummary, flowSourceOverview, sameFlowBounds, type FlowSourceValue } from './flow-source.js';
import { live } from 'lit/directives/live.js';
import { html, nothing, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { repairUnavailableControlFocus } from '../../../internal/focus-navigation.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { normalizeSourcePageNumber, normalizeSourcePageSize, sourcePageNumberOfRecord, sourcePageStart } from '../../../internal/source-paging.js';
import type { FlowNode, FlowEdge } from './flow-types.js';

const EMPTY_FLOW_QUERY: LyraGraphSourceQuery = Object.freeze({ kind: 'nodes', search: '', centerKey: null, direction: 'both', nodeTypes: Object.freeze([]) });
const EMPTY_FLOW_NODES: readonly FlowNode[] = Object.freeze([]);
const EMPTY_FLOW_EDGES: readonly FlowEdge[] = Object.freeze([]);

type FlowCanvasSource = LyraGraphSource<FlowNode, FlowEdge>;

export interface FlowSourceHost extends HTMLElement, ReactiveControllerHost {
  readonly graphSource?: FlowCanvasSource;
  readonly renderRoot: ParentNode;
  readonly selectedNodeIds: readonly string[];
  readonly selectedEdgeIds: readonly string[];
  readonly sourcePageSize: number;
  readonly sourceTotal: number | null;
  sourcePageNumber: number;
  revealSourceKey(key: string): Promise<boolean>;
}

export interface FlowSourceOptions {
  locale(): string;
  localize(key: string, fallback?: string, values?: Record<string, string | number>): string;
  formatNumber(value: number): string;
  acceptPage(pageNumber: number): void;
  bounds(): LyraSourceBounds;
  invalidate(): void;
  sceneChanged(): void;
  overviewChanged(): void;
  activate(value: FlowSourceValue, additive: boolean): void;
  nodeText(node: FlowNode): string;
  edgeText(edge: FlowEdge): string;
}

function totalsDiffer(a: LyraGraphSourceSummary, b: LyraGraphSourceSummary): boolean {
  return a.nodes !== b.nodes || a.edges !== b.edges;
}

/** One source epoch owns the viewport, overview and independently paged record navigator.
 *  The three request controllers remain attached directly to the element. */
export class FlowSourceController {
  constructor(private readonly host: FlowSourceHost, private readonly options: FlowSourceOptions) {}

  #pageSize(): number { return normalizeSourcePageSize(this.host.sourcePageSize); }
  #page(size: number): number { return normalizeSourcePageNumber(this.host.sourcePageNumber, size); }

  get #hasSource(): boolean { return this.host.graphSource !== undefined; }

  pageChanged(resized = false): void {
    if (resized || !this.#syncing) this.#intent++;
    this.sync();
  }

  #epoch = 0;
  #intent = 0;
  #syncing = false;
  #inputs?: readonly unknown[];
  #pageInputs?: readonly unknown[];
  #pagePromise: Promise<boolean> = Promise.resolve(false);
  #sceneInputs = '';
  #query = EMPTY_FLOW_QUERY;
  #error?: unknown;
  #sceneFailure = false;
  #missing = false;
  nodes = EMPTY_FLOW_NODES;
  edges = EMPTY_FLOW_EDGES;
  acceptedScene?: LyraGraphScene<FlowNode, FlowEdge>;
  world?: LyraSourceBounds;
  overview: LyraGraphOverview | null = null;
  #overviewEpoch = -1;
  #overviewRunning = false;
  #overviewQueued?: () => Promise<void>;
  readonly #overviewRequests = new SourceRequestController(this.host, { channels: ['overview'] });
  readonly #pages = new SourcePageController<FlowSourceValue, LyraGraphSourceQuery, LyraGraphSourceSummary>(this.host, {
    normalizeRecord: record => record as LyraSourceRecord<FlowSourceValue>,
    normalizeSummary: raw => flowSourceSummary(raw, new SceneReader(() => true)),
    validateMetadata: (result, query) => {
      const total = result.summary[query.kind];
      if (result.total > total || (!query.search && query.centerKey === null && result.total !== total) ||
        result.rows.some(row => row.value.kind !== (query.kind === 'nodes' ? 'node' : 'edge'))) throw new TypeError('Invalid flow record total');
      const scene = this.acceptedScene;
      if (scene && totalsDiffer(scene.total, result.summary)) throw new TypeError('Inconsistent flow totals');
    },
    onChange: () => {
      if (!this.#hasSource) return;
      const state = this.#pages.state;
      if (state.result && !state.pending && !state.error) {
        this.options.acceptPage(state.pageNumber);
        this.#pageInputs = [this.#query, state.pageNumber, state.pageSize];
      }
      this.options.invalidate();
    },
  });
  readonly #scene = new GraphSceneController<FlowNode, FlowEdge>(this.host, {
    domain: flowSceneDomain,
    onChange: () => {
      if (!this.#hasSource) return;
      const scene = this.#scene.state.scene;
      if (this.#scene.state.error) {
        this.nodes = EMPTY_FLOW_NODES; this.edges = EMPTY_FLOW_EDGES;
        this.options.sceneChanged();
      }
      if (scene && scene !== this.acceptedScene) {
        const previousScene = this.acceptedScene;
        const summary = this.#pages.state.result?.summary;
        this.#sceneFailure = !scene.worldBounds || Boolean(this.world && !sameFlowBounds(this.world, scene.worldBounds)) ||
          Boolean(summary && totalsDiffer(summary, scene.total)) ||
          Boolean(previousScene && totalsDiffer(previousScene.total, scene.total));
        this.nodes = this.#sceneFailure ? EMPTY_FLOW_NODES : Object.freeze(scene.nodes.map(node => node.value));
        this.edges = this.#sceneFailure ? EMPTY_FLOW_EDGES : Object.freeze(scene.edges.map(edge => edge.value));
        if (!this.#sceneFailure) { this.acceptedScene = scene; this.world ??= scene.worldBounds!; }
        this.options.sceneChanged();
      }
      this.options.invalidate();
    },
  });

  get total(): number | null { return this.host.graphSource === undefined || this.#error ? null : this.#pages.state.result?.total ?? null; }

  reset(): void {
    this.#epoch++; this.#intent++; this.#inputs = undefined; this.#pageInputs = undefined;
    this.#sceneInputs = ''; this.#query = EMPTY_FLOW_QUERY;
    this.#error = undefined; this.#missing = false; this.#sceneFailure = false;
    this.nodes = EMPTY_FLOW_NODES; this.edges = EMPTY_FLOW_EDGES; this.acceptedScene = undefined;
    this.world = undefined; this.overview = null; this.#overviewEpoch = -1; this.#overviewQueued = undefined;
    this.#pages.bind(undefined); this.#scene.bind(undefined); this.#overviewRequests.setSource(undefined, undefined);
  }

  #owner(source: FlowCanvasSource | undefined, epoch: number): () => boolean {
    const owner = this.host.ownerDocument;
    return () => this.host.isConnected && this.host.graphSource === source && this.#epoch === epoch && this.host.ownerDocument === owner;
  }

  authority(): () => boolean {
    const source = this.host.graphSource;
    const owned = this.#owner(source, this.#epoch);
    if (!source) return owned;
    let revision: unknown;
    try { revision = source.revision; } catch { return () => false; }
    if (!owned()) return () => false;
    return () => {
      if (!owned()) return false;
      try { const currentRevision = source.revision; return owned() && currentRevision === revision; } catch { return false; }
    };
  }
  sync(): void {
    if (!this.host.isConnected || !this.#hasSource || this.#syncing || this.#error) return;
    this.#syncing = true;
    const source = this.host.graphSource!, epoch = this.#epoch;
    const owned = this.#owner(source, epoch);
    try {
      const revision = sourceRevision(source.revision); if (!owned()) return;
      const records = source.records; if (!owned()) return;
      if (sourceRevision(records.revision) !== revision) throw new TypeError('Invalid flow records revision');
      if (!owned()) return;
      const inputs = [source, records, revision, epoch, this.options.locale()];
      if (!this.#inputs || inputs.some((value, index) => value !== this.#inputs![index])) {
        const current = () => {
          if (!owned()) return false;
          const nextRevision = source.revision; if (!owned() || nextRevision !== revision) return false;
          const nextRecords = source.records; if (!owned() || nextRecords !== records) return false;
          const recordRevision = records.revision; return owned() && recordRevision === revision;
        };
        const checked = (signal: AbortSignal) => () => !signal.aborted && current();
        const wrapped: FlowCanvasSource['records'] = { revision,
          query: async request => {
            const reader = new SceneReader(checked(request.signal)); reader.check(); const query = records.query; reader.check();
            const raw = await Reflect.apply(query, records, [request]); reader.check();
            if (reader.field(raw, 'groups') !== undefined || reader.field(raw, 'tags') !== undefined) throw new TypeError('Unexpected flow metadata');
            return { rows: flowSourceRows(reader.field(raw, 'rows'), request.pageSize, reader), total: sourceCount(reader.field(raw, 'total')), summary: flowSourceSummary(reader.field(raw, 'summary'), reader) };
          },
          // The flow canvas never selects records by key (selection lives in `selectedNodeIds`), so
          // the page controller has no use for a lookup; reject it instead of reaching the source.
          lookup: () => Promise.reject(new TypeError('Flow records are not looked up by key')),
          locate: async (key, query, context) => {
            const reader = new SceneReader(checked(context.signal)); reader.check(); const locate = records.locate; reader.check();
            const index = await Reflect.apply(locate, records, [key, query, context]); reader.check(); return index;
          },
        };
        this.#error = undefined; this.#sceneFailure = false;
        this.#pages.bind({ source: wrapped, revision, epoch, locale: this.options.locale() }); if (!owned()) return;
        if (!this.#scene.bind({ source, epoch, locale: this.options.locale() }) || !owned()) throw new TypeError('Invalid flow scene source');
        this.#overviewRequests.setSource(source, revision); if (!owned()) return;
        this.#inputs = inputs; this.#pageInputs = undefined; this.#sceneInputs = '';
      }
      const size = this.#pageSize(), page = this.#page(size);
      const pageInputs = [this.#query, page, size];
      if (!this.#pageInputs || pageInputs.some((value, index) => value !== this.#pageInputs![index])) {
        this.#pageInputs = pageInputs; this.#missing = false;
        this.#pagePromise = this.#pages.request(this.#query, page, size);
      }
    } catch (error) {
      if (owned()) { this.#error = sourceFailure(error); this.#pages.bind(undefined); this.#scene.bind(undefined); this.#inputs = undefined; }
    } finally { this.#syncing = false; }
  }
  requestScene(): void {
    if (!this.#hasSource || !this.#inputs || this.#error) return;
    const keys = new Set<string>();
    for (const [prefix, ids] of [['node', this.host.selectedNodeIds], ['edge', this.host.selectedEdgeIds]] as const)
      for (const id of ids) { if (keys.size >= 32) break; if (id.length + 5 <= 65_536) keys.add(`${prefix}:${id}`); }
    const bounds = this.options.bounds(), includeKeys = Object.freeze([...keys]);
    const signature = JSON.stringify([this.#epoch, bounds, includeKeys]);
    if (signature === this.#sceneInputs) return;
    this.#sceneInputs = signature;
    void this.#scene.request({ mode: 'viewport', centerKey: null, bounds, includeKeys });
  }
  requestOverview(): void {
    const source = this.host.graphSource, scene = this.acceptedScene, world = this.world;
    if (!source || !scene || !world || this.#sceneFailure || this.#overviewEpoch === this.#epoch) return;
    this.#overviewEpoch = this.#epoch;
    const lease = this.#overviewRequests.begin('overview', this.options.locale()), authority = this.authority();
    if (!lease) return;
    const current = () => lease.isCurrent() && authority() && this.world === world && !this.#sceneFailure;
    this.#overviewQueued = async () => {
      try {
        if (!current()) return; const overview = source.overview; if (!current() || !overview) return;
        const raw = await Reflect.apply(overview, source, [{ ...lease.context, limit: 1024 }]);
        if (!current()) return;
        const result = flowSourceOverview(raw, world, scene.total.nodes, current);
        if (current()) { this.overview = result; this.options.invalidate(); this.options.overviewChanged(); }
      } catch { if (current()) { this.overview = null; this.options.invalidate(); this.options.overviewChanged(); } }
    };
    this.#pumpOverview();
  }
  #pumpOverview(): void {
    if (this.#overviewRunning || !this.#overviewQueued) return;
    const run = this.#overviewQueued; this.#overviewQueued = undefined; this.#overviewRunning = true;
    void run().finally(() => { this.#overviewRunning = false; this.#pumpOverview(); });
  }
  #setQuery(query: LyraGraphSourceQuery): void {
    this.#intent++; this.#query = Object.freeze(query); this.options.acceptPage(1); this.#pageInputs = undefined;
    this.sync(); this.options.invalidate();
  }
  async reveal(key: string): Promise<boolean> {
    if (!this.#hasSource || typeof key !== 'string' || key.length > 65_536 || !/^(node|edge):.+/s.test(key)) return false;
    this.#setQuery({ ...EMPTY_FLOW_QUERY, kind: key.startsWith('node:') ? 'nodes' : 'edges' });
    const authority = this.authority(), intent = this.#intent, current = () => authority() && intent === this.#intent;
    await this.#pagePromise; if (!current()) return false;
    const index = await this.#pages.locate(key); if (!current()) return false;
    if (index === null) { this.#missing = true; this.options.invalidate(); return false; }
    this.options.acceptPage(sourcePageNumberOfRecord(index, this.host.sourcePageSize));
    this.sync(); await this.#pagePromise; if (!current()) return false;
    this.options.invalidate(); await this.host.updateComplete; if (!current()) return false;
    const target = this.#recordButton(key);
    return !!target && this.#focusButton(target, current) && current();
  }

  #recordButton(key: string | undefined): HTMLButtonElement | undefined {
    for (const button of this.host.renderRoot.querySelectorAll<HTMLButtonElement>('[data-source-key]')) {
      if (button.dataset['sourceKey'] === key) return button;
    }
    return undefined;
  }

  #focusButton(button: HTMLButtonElement, current: () => boolean): boolean {
    revealInOwnScroller(button, 'nearest', motionScrollBehavior(this.host, 'auto'));
    if (!current()) return false;
    button.focus({ preventScroll: true });
    return true;
  }

  private async focusSourceRecord(
    index: number,
    direction: 1 | -1,
    total: number,
    origin: HTMLButtonElement,
  ): Promise<void> {
    const document = this.host.ownerDocument;
    if (activeFocusFromHost(this.host) !== origin) return;
    const startIntent = this.#intent;
    const authority = this.authority();
    if (!authority() || this.#intent !== startIntent) return;
    const startPage = this.host.sourcePageNumber;
    const startKey = origin.dataset['sourceKey'];
    const size = this.#pageSize();
    let intent = ++this.#intent;
    const current = () => {
      const focused = activeFocusFromHost(this.host);
      return authority() && this.#intent === intent &&
        (focused === origin || !focused || focused === document.body || focused === document.documentElement);
    };
    const load = async (page: number): Promise<boolean> => {
      if (this.host.sourcePageNumber !== page) {
        intent++;
        this.host.sourcePageNumber = page;
        if (!current() || !await this.#pagePromise) return false;
      }
      await this.host.updateComplete;
      return current() && this.host.sourcePageNumber === page && !this.#pages.state.pending;
    };

    while (index >= 0 && index < total) {
      const page = sourcePageNumberOfRecord(index, size);
      const start = sourcePageStart(page, size);
      if (!await load(page)) return;
      const buttons = this.host.renderRoot.querySelectorAll<HTMLButtonElement>('[data-source-key]');
      for (; index >= start && index < Math.min(total, start + size); index += direction) {
        const button = buttons[index % size];
        if (!button || button.disabled) continue;
        this.#focusButton(button, current);
        return;
      }
    }
    // If all remaining pages on this side were disabled, keep the starting record available.
    if (this.host.sourcePageNumber !== startPage && await load(startPage)) {
      repairUnavailableControlFocus(origin, [
        this.#recordButton(startKey),
        this.host.renderRoot.querySelector<HTMLElement>('[data-source-page]'),
      ]);
    }
  }

  async #activateSourcePager(event: Event, page: number): Promise<void> {
    const control = event.currentTarget as HTMLButtonElement;
    const ownerDocument = this.host.ownerDocument;
    const ownsFocus = activeFocusFromHost(this.host) === control;
    this.host.sourcePageNumber = page;
    if (!ownsFocus) return;
    await this.host.updateComplete;
    if (!this.host.isConnected || this.host.ownerDocument !== ownerDocument) return;
    repairUnavailableControlFocus(control, [
      ...this.host.renderRoot.querySelectorAll<HTMLButtonElement>('[data-source-page-button]'),
      this.host.renderRoot.querySelector<HTMLElement>('[data-source-page]'),
    ]);
  }

  recordStatus(): string {
    const { localize, formatNumber } = this.options;
    const { pending, error, result } = this.#pages.state;
    if (pending) return localize('loading');
    if (error || this.#error) return localize('graphSourceRecordsError');
    if (this.#missing) return localize('graphSourceRecordMissing');
    if (!result) return '';
    if (!result.total) return localize('noData');
    if (this.#query.search || this.#query.centerKey !== null) {
      return localize('flowSourceRecordMatches', undefined, { count: formatNumber(result.total) });
    }
    return graphSourceCountText((key, values) => localize(key, undefined, values), formatNumber, result.summary);
  }

  renderSceneStatus(): TemplateResult | typeof nothing {
    const state = this.#scene.state;
    const { localize } = this.options;
    if (!state.pending && !state.error && !this.#error && !this.#sceneFailure) return nothing;
    const current = this.authority();
    return html`<div part="source-status" class="source-scene-status">${localize(state.pending ? 'loading' : 'graphSourceSceneError')}${state.pending ? nothing : html`<button type="button" @click=${() => {
      if (current() && this.#scene.state === state && (state.error || this.#error || this.#sceneFailure)) this.host.requestUpdate();
    }}>${localize('retry')}</button>`}</div>`;
  }

  renderNavigator(): TemplateResult {
    const { localize, formatNumber, nodeText, edgeText } = this.options;
    const scene = this.#scene.state.scene;
    const state = this.#pages.state, query = this.#query, authority = this.authority(), error = this.#error;
    const current = () => authority() && this.#pages.state === state && this.#query === query && this.#error === error;
    const size = this.#pageSize(), page = this.#page(size), total = this.host.sourceTotal;
    const locale = this.options.locale();
    const localized = needsLocalizedNumberField(locale, this.host.ownerDocument);
    const pageLabel = localize('paginationPage');
    const pageText = localized ? formatLocaleNumber(String(page), locale) : String(page);
    const changePage = (event: Event): void => {
      const field = event.currentTarget as HTMLInputElement;
      const canonical = localized ? parseLocaleNumber(field.value, locale) : field.value;
      const number = canonical ? Number(canonical) : Number.NaN;
      const next = current() && Number.isFinite(number) ? normalizeSourcePageNumber(number, size) : page;
      field.value = localized ? formatLocaleNumber(String(next), locale) : String(next);
      if (next !== page) this.host.sourcePageNumber = next;
    };
    const stepPage = (event: KeyboardEvent): void => {
      if (!current() || shouldIgnoreNavigationKey(event)) return;
      const direction = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0;
      if (!direction) return;
      event.preventDefault();
      this.host.sourcePageNumber = normalizeSourcePageNumber(page + direction, size);
    };
    const pageInput = localized
      ? html`<input data-source-page type="text" inputmode="numeric" role="spinbutton" lang=${locale}
          aria-label=${pageLabel} aria-valuemin="1" aria-valuenow=${page} .value=${live(pageText)}
          @change=${changePage} @keydown=${stepPage}>`
      : html`<input data-source-page type="number" lang=${locale} min="1" .value=${live(pageText)} @change=${changePage}>`;
    return html`<section part="source-navigator" aria-label=${localize('graphSourceRecords')} aria-busy=${String(state.pending)}>
      <div part="source-controls"><label>${localize('graphSourceRecords')}<select data-source-kind .value=${live(query.kind)} @change=${(event: Event) => { if (current()) this.#setQuery({ ...EMPTY_FLOW_QUERY, kind: (event.target as HTMLSelectElement).value === 'edges' ? 'edges' : 'nodes' }); }}>
        <option value="nodes">${localize('graphSourceNodes')}</option><option value="edges">${localize('graphSourceEdges')}</option></select></label>
        <label>${localize('search')}<input data-source-search type="search" maxlength="65536" .value=${live(query.search)} @input=${(event: Event) => { if (current()) this.#setQuery({ ...query, search: (event.target as HTMLInputElement).value }); }}></label>
        ${query.centerKey ? html`<button type="button" @click=${() => { if (current()) this.#setQuery({ ...EMPTY_FLOW_QUERY, kind: query.kind }); }}>${localize('graphSourceAllRecords')}</button>
          <label>${localize('graphSourceDirection')}<select .value=${live(query.direction)} @change=${(event: Event) => { if (current()) this.#setQuery({ ...query, direction: (event.target as HTMLSelectElement).value as 'in' | 'out' | 'both' }); }}><option value="both">${localize('graphSourceBothDirections')}</option><option value="in">${localize('neighborDirectionIn')}</option><option value="out">${localize('neighborDirectionOut')}</option></select></label>` : nothing}
      </div>
      <p part="source-status">${this.recordStatus()}
        ${(state.error || error) && !state.pending ? html`<button type="button" @click=${() => { if (current() && (state.error || error)) this.host.requestUpdate(); }}>${localize('retry')}</button>` : nothing}</p>
      ${scene && !this.#sceneFailure ? html`<p part="source-coverage">${graphSourceCountText((key, values) => localize(key, undefined, values), formatNumber, scene.total, {
        coverage: scene.coverage, shown: { nodes: this.nodes.length, edges: this.edges.length },
      })}</p>` : nothing}
      <div part="source-records">${state.result?.rows.map((row, rowIndex) => {
        const value = row.value, rowCurrent = () => current() && !state.pending && !state.error && state.result?.rows[rowIndex] === row;
        const label = value.kind === 'node' ? nodeText(value.value) : edgeText(value.value);
        return html`<div part="source-record"><button type="button" data-source-key=${row.key} ?disabled=${value.kind === 'node' && value.value.disabled}
          @keydown=${(event: KeyboardEvent) => {
            if (!rowCurrent() || total === null || total === 0 || shouldIgnoreNavigationKey(event)) return;
            const index = sourcePageStart(page, size) + rowIndex;
            const direction = event.key === 'Home' || event.key === 'ArrowDown' ? 1 :
              event.key === 'End' || event.key === 'ArrowUp' ? -1 : null;
            if (direction === null) return;
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? total - 1 : index + direction;
            event.preventDefault();
            void this.focusSourceRecord(next, direction, total, event.currentTarget as HTMLButtonElement);
          }}
          @click=${(event: MouseEvent) => { if (!rowCurrent()) return; this.options.activate(value, event.ctrlKey || event.metaKey); }}>${label}</button>
          ${value.kind === 'node' ? html`<button type="button" @click=${() => { if (rowCurrent()) this.#setQuery({ ...EMPTY_FLOW_QUERY, kind: 'edges', centerKey: row.key }); }}>${localize('graphSourceIncidentEdges', undefined, { label })}</button>` : html`<button type="button" aria-label=${localize('flowSourceRevealSourceNode', undefined, { node: value.value.source, edge: label })} @click=${() => { if (rowCurrent()) void this.host.revealSourceKey(`node:${value.value.source}`); }}>${value.value.source}</button><button type="button" aria-label=${localize('flowSourceRevealTargetNode', undefined, { node: value.value.target, edge: label })} @click=${() => { if (rowCurrent()) void this.host.revealSourceKey(`node:${value.value.target}`); }}>${value.value.target}</button>`}</div>`;
      })}</div>
      <div part="source-controls"><button type="button" data-source-page-button ?disabled=${state.pending || page === 1} @click=${(event: Event) => { if (current()) void this.#activateSourcePager(event, page - 1); }}>${localize('previous')}</button>
        <label>${pageLabel}${pageInput}</label>
        <button type="button" data-source-page-button ?disabled=${state.pending || total === null || page * size >= total} @click=${(event: Event) => { if (current()) void this.#activateSourcePager(event, page + 1); }}>${localize('next')}</button></div>
    </section>`;
  }
}
