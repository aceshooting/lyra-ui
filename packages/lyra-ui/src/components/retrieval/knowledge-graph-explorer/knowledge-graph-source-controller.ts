import type { ReactiveController } from 'lit';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { normalizeSourcePageNumber, normalizeSourcePageSize } from '../../../internal/source-paging.js';
import { findSourceRow } from '../../../internal/source-row.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import type { GraphSource, LyraGraph, LyraGraphNode } from '../graph/graph.class.js';
import type { LyraNeighborList } from '../neighbor-list/neighbor-list.class.js';
import { canonicalIdentityList, isNonBlankIdentity } from '../retrieval-identity.js';
import type { KnowledgeGraphIndex } from './knowledge-graph-index.js';

export interface KnowledgeGraphSourceSnapshot {
  readonly page: number;
  readonly total: number | null;
  readonly query: {
    readonly kind: string;
    readonly centerKey: string | null;
    readonly search: string;
  };
  readonly current: () => boolean;
}

interface KnowledgeGraphSourceCompositionApi {
  readonly set: (
    graph: LyraGraph,
    config:
      | {
          readonly search: string;
          readonly nodeTypes: readonly string[];
          readonly empty: boolean;
          readonly accepted: (snapshot: KnowledgeGraphSourceSnapshot) => void;
        }
      | undefined,
  ) => void;
  readonly resolve: (
    graph: LyraGraph,
    keys: readonly string[],
  ) => Promise<
    | {
        readonly records: readonly {
          readonly key: string;
          readonly value: { readonly kind: 'node'; readonly value: LyraGraphNode } | { readonly kind: 'edge'; readonly value: unknown };
        }[];
        readonly current: () => boolean;
      }
    | undefined
  >;
  readonly focus: (graph: LyraGraph, key: string) => Promise<(() => boolean) | undefined>;
}

export interface SourceFilter {
  readonly nodeTypes: readonly string[];
  readonly empty: boolean;
  readonly invalid: boolean;
}

const UNFILTERED_SOURCE: SourceFilter = Object.freeze({
  nodeTypes: Object.freeze([]),
  empty: false,
  invalid: false,
});

const INVALID_SOURCE_FILTER: SourceFilter = Object.freeze({
  nodeTypes: Object.freeze([]),
  empty: true,
  invalid: true,
});

export interface KnowledgeGraphSourceHost extends HTMLElement {
  readonly graphSource: GraphSource | undefined;
  sourcePageNumber: number;
  readonly sourcePageSize: number;
  query: string;
  hiddenTypes: readonly string[];
  readonly nodeTypes: readonly LyraNodeTypeStyle[];
  selectedNodeId: string | null;
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly updateComplete: Promise<boolean>;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
  addController(controller: ReactiveController): void;
}

export interface KnowledgeGraphSourceHooks {
  readonly queryText: () => string;
  readonly activationGeneration: () => number;
  readonly invalidateActivation: () => number;
  readonly clearInternalSelectionAssignment: () => void;
  readonly setInternalSelectedNodeId: (value: string | null) => void;
  readonly requestSelectedNodeId: (value: string | null) => boolean;
  readonly watchSelection: () => () => boolean;
  readonly watchTypeFilter: () => () => boolean;
  readonly requestHiddenTypes: (hiddenTypes: string[]) => boolean;
  readonly emitHiddenTypes: () => void;
  readonly openDetailAt: (
    id: string,
    rect: { x: number; y: number; width?: number; height?: number },
    onOpened?: () => void,
    place?: () => { x: number; y: number; width?: number; height?: number } | undefined,
  ) => void;
  readonly closePopoverSilently: () => void;
  readonly popoverOpen: () => boolean;
  readonly emitSearchChange: (detail: LyraSearchChangeDetail) => void;
  readonly bindSourceChild: (element?: Element) => void;
  readonly sourceAccepted: (snapshot: KnowledgeGraphSourceSnapshot) => void;
  readonly composition: KnowledgeGraphSourceCompositionApi;
}

/** Owns provider/source-mode binding, positive type-complement filtering, selection inspection, and source activation. */
export class KnowledgeGraphSourceController implements ReactiveController {
  sourceEpoch = 0;
  #sourceSearchVersion = 0;
  #sourceSearchIntent?: { readonly query: string; readonly version: number; readonly epoch: number };
  pendingSourceSearchInput = false;
  sourceAssigned = false;
  #sourceChildBinding?: readonly unknown[];
  sourceChild?: LyraGraph;
  #sourceInspect?: readonly unknown[];
  #sourceEntity?: LyraGraphNode;
  #sourceDetailsOpen = false;
  #sourceFilterMemo?: readonly [readonly LyraNodeTypeStyle[], readonly string[], SourceFilter];

  constructor(
    private readonly host: KnowledgeGraphSourceHost,
    private readonly index: KnowledgeGraphIndex,
    private readonly hooks: KnowledgeGraphSourceHooks,
  ) {
    host.addController(this);
  }

  hostConnected(): void {}

  get sourceEntity(): LyraGraphNode | undefined {
    return this.#sourceEntity;
  }

  set sourceEntity(value: LyraGraphNode | undefined) {
    if (this.#sourceEntity === value) return;
    const old = this.#sourceEntity;
    this.#sourceEntity = value;
    this.host.requestUpdate('sourceEntity', old);
  }

  get sourceDetailsOpen(): boolean {
    return this.#sourceDetailsOpen;
  }

  set sourceDetailsOpen(value: boolean) {
    if (this.#sourceDetailsOpen === value) return;
    const old = this.#sourceDetailsOpen;
    this.#sourceDetailsOpen = value;
    this.host.requestUpdate('sourceDetailsOpen', old);
  }

  get sourceFilter(): SourceFilter {
    const hidden = canonicalIdentityList(this.host.hiddenTypes);
    if (!hidden.length) return UNFILTERED_SOURCE;
    const memo = this.#sourceFilterMemo;
    if (memo?.[0] === this.host.nodeTypes && memo[1] === hidden) return memo[2];
    const catalog = canonicalIdentityList(
      isRuntimeArray(this.host.nodeTypes) ? this.host.nodeTypes.map((type) => type?.id) : [],
    );
    let units = 0;
    let filter: SourceFilter;
    if (catalog.length > 500 || catalog.some((type) => type.length > 65_536 || (units += type.length) > 2_000_000)) {
      filter = INVALID_SOURCE_FILTER;
    } else {
      const hiddenSet = this.index.hiddenTypeSet(this.host.hiddenTypes);
      const types = catalog.filter((type) => !hiddenSet.has(type));
      filter = Object.freeze({ nodeTypes: types, empty: types.length === 0, invalid: false });
    }
    this.#sourceFilterMemo = [this.host.nodeTypes, hidden, filter];
    return filter;
  }

  get sourceTotal(): number | null {
    return this.host.graphSource === undefined || this.sourceFilter.invalid
      ? null
      : this.sourceFilter.empty
        ? 0
        : this.sourceChild?.graphSource === this.host.graphSource
          ? this.sourceChild.sourceTotal
          : null;
  }

  sourceCurrent(): () => boolean {
    const source = this.host.graphSource;
    const epoch = this.sourceEpoch;
    const generation = this.hooks.activationGeneration();
    const owner = this.host.ownerDocument;
    let revision: unknown;
    try {
      revision = source?.revision;
    } catch {
      return () => false;
    }
    return () => {
      try {
        return source?.revision === revision
          && this.host.graphSource === source
          && this.sourceEpoch === epoch
          && this.hooks.activationGeneration() === generation
          && this.host.isConnected
          && this.host.ownerDocument === owner;
      } catch {
        return false;
      }
    };
  }

  readonly sourceAccepted = (snapshot: KnowledgeGraphSourceSnapshot): void => {
    if (!snapshot.current() || this.host.graphSource === undefined || this.sourceChild?.graphSource !== this.host.graphSource) {
      return;
    }
    if (this.host.sourcePageNumber !== snapshot.page) this.host.sourcePageNumber = snapshot.page;
    this.host.requestUpdate('sourcePaint', null);
    const intent = this.#sourceSearchIntent;
    if (
      !this.sourceFilter.invalid
      && intent
      && intent.epoch === this.sourceEpoch
      && intent.version === this.#sourceSearchVersion
      && intent.query === this.host.query
      && snapshot.query.kind === 'nodes'
      && snapshot.query.centerKey === null
      && snapshot.query.search === intent.query
      && snapshot.total !== null
      && snapshot.current()
    ) {
      this.#sourceSearchIntent = undefined;
      const detail = {
        query: intent.query,
        matchCount: intent.query.trim() ? snapshot.total : 0,
        matchCountExact: true,
        activeIndex: -1,
      };
      if (snapshot.current()) this.hooks.emitSearchChange(detail);
    }
    if (snapshot.current()) this.inspectSourceSelection();
  };

  /** Source, page size, search and types that the graph shows. */
  #shown?: readonly unknown[];
  #shownAtDisconnect?: readonly unknown[];

  readonly bindSourceChild = (element?: Element): void => {
    const graph = element as LyraGraph | undefined;
    if (!graph) {
      if (this.sourceChild) this.hooks.composition.set(this.sourceChild, undefined);
      this.sourceChild = undefined;
      this.#sourceChildBinding = undefined;
      return;
    }
    const added = this.sourceChild !== graph;
    this.sourceChild = graph;
    const size = normalizeSourcePageSize(this.host.sourcePageSize);
    const page = normalizeSourcePageNumber(this.host.sourcePageNumber, size);
    if (graph.sourcePageSize !== size) graph.sourcePageSize = size;
    // Later pages reach the graph when they are assigned; a new search has its own first page there.
    if (added && graph.sourcePageNumber !== page) graph.sourcePageNumber = page;
    if (this.host.graphSource === undefined) {
      this.hooks.composition.set(graph, undefined);
      if (graph.graphSource !== undefined) graph.graphSource = undefined;
      this.#sourceChildBinding = undefined;
      return;
    }
    const filter = this.sourceFilter;
    const search = this.hooks.queryText().slice(0, 65_536);
    const shown = [this.host.graphSource, size, search, filter.empty, ...filter.nodeTypes];
    const before = this.#shownAtDisconnect;
    this.#shownAtDisconnect = undefined;
    this.hooks.composition.set(graph, {
      search,
      nodeTypes: filter.nodeTypes,
      empty: filter.empty,
      accepted: this.hooks.sourceAccepted,
    });
    this.#shown = shown;
    // The same records are shown again after a reconnect, so the page stays too.
    if (before?.length === shown.length && before.every((value, index) => value === shown[index]) &&
      graph.sourcePageNumber !== page) graph.sourcePageNumber = page;
    const binding = [graph, this.host.graphSource, this.sourceEpoch];
    if (!this.#sourceChildBinding || binding.some((value, index) => value !== this.#sourceChildBinding![index])) {
      this.#sourceChildBinding = binding;
      graph.graphSource = this.host.graphSource;
    }
    this.inspectSourceSelection();
  };

  inspectSourceSelection(): void {
    const graph = this.sourceChild;
    const id = this.host.selectedNodeId;
    if (!graph || this.host.graphSource === undefined || this.sourceFilter.empty || !id) return;
    const signature = [graph, this.host.graphSource, this.sourceEpoch, id];
    if (this.#sourceInspect && signature.every((value, index) => value === this.#sourceInspect![index])) return;
    this.#sourceInspect = signature;
    const current = this.sourceCurrent();
    void this.hooks.composition.resolve(graph, [`node:${id}`]).then((result) => {
      if (!result || !result.current() || !current() || this.host.selectedNodeId !== id) {
        if (this.#sourceInspect === signature) this.#sourceInspect = undefined;
        return;
      }
      const record = result.records.find((row) => row.key === `node:${id}`);
      if (!record || record.value.kind !== 'node') {
        this.host.selectedNodeId = null;
        return;
      }
      this.sourceEntity = record.value.value;
    });
  }

  async revealSourceKey(key: string): Promise<boolean> {
    if (this.host.graphSource === undefined) return false;
    this.host.query = '';
    this.host.hiddenTypes = [];
    const current = this.sourceCurrent();
    await this.host.updateComplete;
    if (!current()) return false;
    const revealed = await this.sourceChild?.revealSourceKey(key);
    return current() && revealed === true;
  }

  closeSourceDetails(closePopover = true): void {
    this.sourceDetailsOpen = false;
    const neighbors = this.host.renderRoot?.querySelector<LyraNeighborList>('[part="detail-neighbors"]');
    if (neighbors?.graphSource !== undefined) neighbors.graphSource = undefined;
    if (closePopover) this.hooks.closePopoverSilently();
  }

  onRequestUpdate(name: PropertyKey | undefined): void {
    if (name === 'graphSource' || name === undefined) {
      this.sourceEpoch++;
      this.#sourceInspect = undefined;
      this.sourceEntity = undefined;
      this.closeSourceDetails();
      this.#sourceSearchIntent = undefined;
      this.hooks.clearInternalSelectionAssignment();
      this.hooks.invalidateActivation();
      if (this.sourceChild?.graphSource !== undefined) this.sourceChild.graphSource = undefined;
    }
    if (name === 'query') {
      const fromUserInput = this.pendingSourceSearchInput;
      this.pendingSourceSearchInput = false;
      this.#sourceSearchVersion += 1;
      this.#sourceSearchIntent = fromUserInput && this.host.graphSource !== undefined
        ? { query: this.host.query, version: this.#sourceSearchVersion, epoch: this.sourceEpoch }
        : undefined;
    }
    if (
      this.host.graphSource !== undefined
      && (name === 'hiddenTypes' || name === 'nodeTypes' || (name === 'selectedNodeId' && !this.sourceAssigned))
    ) {
      this.hooks.invalidateActivation();
      this.#sourceInspect = undefined;
      this.closeSourceDetails();
      if (name === 'selectedNodeId') {
        this.sourceEntity = undefined;
        this.hooks.clearInternalSelectionAssignment();
      }
    }
    if (
      this.host.graphSource !== undefined
      && this.sourceChild
      && ['query', 'hiddenTypes', 'nodeTypes'].includes(String(name))
    ) {
      this.hooks.bindSourceChild(this.sourceChild);
    }
  }

  async activateSourceEntity(id: string): Promise<void> {
    if (!isNonBlankIdentity(id) || id.length + 5 > 65_536 || this.sourceFilter.empty) return;
    const graph = this.sourceChild;
    if (!graph) return;
    const key = `node:${id}`;
    this.hooks.invalidateActivation();
    const resolving = this.sourceCurrent();
    await this.host.updateComplete;
    if (!resolving() || this.sourceChild !== graph) return;
    const result = await this.hooks.composition.resolve(graph, [key]);
    if (!resolving() || !result?.current()) return;
    const record = result.records.find((row) => row.key === key);
    if (!record || record.value.kind !== 'node') return;

    // A listener can change anything while it is asked, so nothing is written before both answers. What
    // was there before the first question tells what is newer: a source or selection ends this
    // activation, a search or type filter stays.
    const { graphSource } = this.host;
    const epoch = this.sourceEpoch;
    const search = this.hooks.queryText();
    const sameTypeFilter = this.hooks.watchTypeFilter();
    const sameSelection = this.hooks.watchSelection();
    const unchanged = (): boolean => this.sourceEpoch === epoch && this.sourceChild === graph && sameSelection();
    // The filters may be what leaves the entity out of the list.
    const outside = graph.view === 'list' && !findSourceRow(graph.renderRoot, key);
    if (!this.hooks.requestSelectedNodeId(id) || !unchanged()) return;
    const showTypes = outside && this.sourceFilter !== UNFILTERED_SOURCE && sameTypeFilter() && this.hooks.requestHiddenTypes([]);
    if (!unchanged()) return;

    if (outside && search && this.hooks.queryText() === search) {
      this.pendingSourceSearchInput = true;
      try {
        this.host.query = '';
      } finally {
        this.pendingSourceSearchInput = false;
      }
    }
    if (showTypes) this.host.hiddenTypes = [];
    const { hiddenTypes } = this.host;
    this.sourceEntity = record.value.value;
    this.#sourceInspect = [graph, graphSource, epoch, id];
    this.hooks.setInternalSelectedNodeId(id);
    if (showTypes && this.host.graphSource === graphSource && this.host.hiddenTypes === hiddenTypes) this.hooks.emitHiddenTypes();
    if (this.sourceEpoch !== epoch || this.host.selectedNodeId !== id) return;

    const current = this.sourceCurrent();
    await this.host.updateComplete;
    if (!current()) return;
    const focused = await this.hooks.composition.focus(graph, key);
    await graph.updateComplete;
    if (!current() || !focused?.() || this.host.selectedNodeId !== id) return;
    const place = (): { x: number; y: number; width: number; height: number } | undefined => {
      if (!current() || !focused()) return undefined;
      const target = graph.view === 'list' ? findSourceRow(graph.renderRoot, key) : undefined;
      const position = graph.view !== 'list' ? graph.getNodeScreenPosition(id) : undefined;
      if (graph.view === 'list' ? !target : !position) return undefined;
      const bounds = (target ?? graph).getBoundingClientRect();
      return {
        x: bounds.left + (position?.x ?? bounds.width / 2),
        y: bounds.top + (position?.y ?? bounds.height / 2),
        width: 0,
        height: 0,
      };
    };
    const rect = place();
    if (!rect) return;
    this.hooks.openDetailAt(id, rect, () => {
      if (current() && focused() && this.hooks.popoverOpen()) this.sourceDetailsOpen = true;
    }, place);
  }

  clearInspect(): void {
    this.#sourceInspect = undefined;
  }

  disconnect(): void {
    this.sourceEpoch++;
    this.#sourceInspect = undefined;
    this.#sourceDetailsOpen = false;
    this.#sourceSearchIntent = undefined;
    if (this.sourceChild) this.hooks.composition.set(this.sourceChild, undefined);
    this.#shownAtDisconnect = this.#shown;
    this.#sourceChildBinding = undefined;
  }

  adopted(): void {
    this.sourceEpoch++;
    this.#sourceInspect = undefined;
    this.#sourceDetailsOpen = false;
    this.#sourceChildBinding = undefined;
  }
}
