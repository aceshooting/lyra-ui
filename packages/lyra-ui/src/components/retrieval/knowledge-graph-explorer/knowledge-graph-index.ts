import { isRuntimeArray } from '../../../internal/object-guards.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import type { LyraEntity } from '../entity-card/entity-card.class.js';
import type {
  LyraGraphCommunity,
  LyraGraphEdge,
  LyraGraphNode,
} from '../graph/graph.class.js';
import type { LyraNeighborRow } from '../neighbor-list/neighbor-list.class.js';
import { canonicalIdentityList } from '../retrieval-identity.js';

export interface KnowledgeGraphModelSnapshot {
  readonly nodes: readonly LyraGraphNode[];
  readonly links: readonly LyraGraphEdge[];
  readonly nodeTypes: readonly LyraNodeTypeStyle[];
  readonly communities: readonly LyraGraphCommunity[];
}

export interface KnowledgeGraphModelHelpers {
  readonly normalizeGraphModel: (
    nodes: readonly LyraGraphNode[],
    edges: readonly LyraGraphEdge[],
    nodeTypes: readonly LyraNodeTypeStyle[],
    communities: readonly LyraGraphCommunity[],
  ) => KnowledgeGraphModelSnapshot;
  readonly graphLinkIdentity: (link: LyraGraphEdge) => string;
}

/** Extra `LyraEntity` fields merged in by node id for details cards and neighbor rows. */
export type LyraKnowledgeGraphEntityDetails = Pick<
  LyraEntity,
  'description' | 'properties' | 'degree'
>;

/** What drives dimming on top of search-match dimming. */
export type KnowledgeGraphHighlight = 'selection' | 'hover' | 'none';

const EMPTY_SOURCE_NODES: readonly LyraGraphNode[] = Object.freeze([]);
const EMPTY_SOURCE_EDGES: readonly LyraGraphEdge[] = Object.freeze([]);
const EMPTY_DIMMING: { readonly nodes: string[]; readonly links: string[] } = Object.freeze({
  nodes: [],
  links: [],
});

export interface KnowledgeGraphIndexInputs {
  readonly sourceMode: boolean;
  readonly nodes: readonly LyraGraphNode[];
  readonly edges: readonly LyraGraphEdge[];
  readonly nodeTypes: readonly LyraNodeTypeStyle[];
  readonly communities: readonly LyraGraphCommunity[];
  readonly hiddenTypes: readonly string[];
  readonly entityDetails: Readonly<Record<string, Readonly<LyraKnowledgeGraphEntityDetails>>>;
  readonly sourceEntity: LyraGraphNode | undefined;
}

/** Pure DOM-free indexing, search matching, neighbor lookup, and dimming projection for the explorer. */
export class KnowledgeGraphIndex {
  nodeById = new Map<string, LyraGraphNode>();
  linksByNodeId = new Map<string, LyraGraphEdge[]>();
  degreeByNodeId = new Map<string, number>();
  communityLabelById = new Map<string, string | undefined>();

  #normalizedGraphModel?: KnowledgeGraphModelSnapshot;
  #normalizedGraphSources?: readonly [
    readonly LyraGraphNode[],
    readonly LyraGraphEdge[],
    readonly LyraNodeTypeStyle[],
    readonly LyraGraphCommunity[],
  ];
  #hiddenTypeSetMemo?: readonly [readonly string[], ReadonlySet<string>];
  #searchHaystackMemo?: readonly [KnowledgeGraphModelSnapshot, string, readonly (readonly string[])[]];
  #matchesMemo?: [string, string, KnowledgeGraphModelSnapshot, readonly string[], LyraGraphNode[] | undefined];
  #dimmingMemo?: { key: readonly unknown[]; nodes: string[]; links: string[] };

  constructor(private readonly helpers: KnowledgeGraphModelHelpers) {}

  graphModel(inputs: Pick<KnowledgeGraphIndexInputs, 'sourceMode' | 'nodes' | 'edges' | 'nodeTypes' | 'communities'>): KnowledgeGraphModelSnapshot {
    const nodes = inputs.sourceMode ? EMPTY_SOURCE_NODES : inputs.nodes;
    const edges = inputs.sourceMode ? EMPTY_SOURCE_EDGES : inputs.edges;
    const sources = this.#normalizedGraphSources;
    if (
      !sources
      || sources[0] !== nodes
      || sources[1] !== edges
      || sources[2] !== inputs.nodeTypes
      || sources[3] !== inputs.communities
    ) {
      this.#normalizedGraphSources = [nodes, edges, inputs.nodeTypes, inputs.communities];
      this.#normalizedGraphModel = this.helpers.normalizeGraphModel(nodes, edges, inputs.nodeTypes, inputs.communities);
    }
    return this.#normalizedGraphModel!;
  }

  hiddenTypeSet(hiddenTypes: readonly string[]): ReadonlySet<string> {
    const hidden = canonicalIdentityList(hiddenTypes);
    if (this.#hiddenTypeSetMemo?.[0] !== hidden) {
      this.#hiddenTypeSetMemo = [hidden, new Set(hidden)];
    }
    return this.#hiddenTypeSetMemo[1];
  }

  rebuild(inputs: Pick<KnowledgeGraphIndexInputs, 'sourceMode' | 'nodes' | 'edges' | 'nodeTypes' | 'communities'>): void {
    const model = this.graphModel(inputs);
    this.nodeById = new Map(model.nodes.map((node) => [node.id, node]));
    this.communityLabelById = new Map(model.communities.map((community) => [community.id, community.label]));
    const linksByNodeId = new Map<string, LyraGraphEdge[]>();
    const degrees = new Map<string, number>();
    const add = (id: string, link: LyraGraphEdge): void => {
      const adjacent = linksByNodeId.get(id);
      if (adjacent) adjacent.push(link);
      else linksByNodeId.set(id, [link]);
      degrees.set(id, (degrees.get(id) ?? 0) + 1);
    };
    for (const link of model.links) {
      add(link.source, link);
      if (link.target !== link.source) add(link.target, link);
    }
    this.linksByNodeId = linksByNodeId;
    this.degreeByNodeId = degrees;
  }

  /** Releases all indexed maps and memoized projections on confirmed disconnect. */
  clear(): void {
    this.nodeById.clear();
    this.linksByNodeId.clear();
    this.degreeByNodeId.clear();
    this.communityLabelById.clear();
    this.#normalizedGraphModel = undefined;
    this.#normalizedGraphSources = undefined;
    this.#hiddenTypeSetMemo = undefined;
    this.#searchHaystackMemo = undefined;
    this.#matchesMemo = undefined;
    this.#dimmingMemo = undefined;
  }

  isVisibleGraphNode(node: LyraGraphNode, hiddenTypes: readonly string[]): boolean {
    return node.type == null || !this.hiddenTypeSet(hiddenTypes).has(node.type);
  }

  isVisibleNode(id: string, hiddenTypes: readonly string[]): boolean {
    const node = this.nodeById.get(id);
    return !!node && this.isVisibleGraphNode(node, hiddenTypes);
  }

  canActivateNode(
    id: string,
    hasUpdated: boolean,
    inputs: Pick<KnowledgeGraphIndexInputs, 'sourceMode' | 'nodes' | 'edges' | 'nodeTypes' | 'communities' | 'hiddenTypes'>,
  ): boolean {
    const node = this.nodeById.get(id);
    if (node) return this.isVisibleGraphNode(node, inputs.hiddenTypes);
    return !hasUpdated && this.graphModel(inputs).nodes.length === 0;
  }

  nodeLabel(id: string, sourceMode: boolean, sourceEntity: LyraGraphNode | undefined): string {
    const node = sourceMode ? (sourceEntity?.id === id ? sourceEntity : undefined) : this.nodeById.get(id);
    return node?.label || node?.accessibleLabel || id;
  }

  entityFor(id: string, inputs: Pick<KnowledgeGraphIndexInputs, 'sourceMode' | 'sourceEntity' | 'entityDetails'>): LyraEntity | undefined {
    const node = inputs.sourceMode
      ? (inputs.sourceEntity?.id === id ? inputs.sourceEntity : undefined)
      : this.nodeById.get(id);
    if (!node) return undefined;
    const records = inputs.entityDetails;
    const entry = records !== null && typeof records === 'object' && Object.hasOwn(records, id) ? records[id] : undefined;
    const details = entry !== null && typeof entry === 'object' ? entry : undefined;
    return {
      id: node.id,
      label: node.label || node.accessibleLabel || node.id,
      type: node.type,
      communityId: node.communityId,
      description: details?.description,
      properties: details?.properties,
      degree: details?.degree ?? (inputs.sourceMode ? undefined : (this.degreeByNodeId.get(node.id) ?? 0)),
    };
  }

  communityLabelFor(communityId: string | undefined): string {
    if (!communityId) return '';
    return this.communityLabelById.get(communityId) ?? communityId;
  }

  neighborRowsFor(
    id: string,
    inputs: Pick<KnowledgeGraphIndexInputs, 'sourceMode' | 'sourceEntity' | 'entityDetails' | 'hiddenTypes'>,
  ): LyraNeighborRow[] {
    const rows: LyraNeighborRow[] = [];
    for (const link of this.linksByNodeId.get(id) ?? []) {
      if (link.source === id) {
        const node = this.entityFor(link.target, inputs);
        if (node && this.isVisibleNode(link.target, inputs.hiddenTypes)) {
          rows.push({ relation: link.label ?? '', direction: 'out', node });
        }
      } else if (link.target === id) {
        const node = this.entityFor(link.source, inputs);
        if (node && this.isVisibleNode(link.source, inputs.hiddenTypes)) {
          rows.push({ relation: link.label ?? '', direction: 'in', node });
        }
      }
    }
    return rows;
  }

  #foldedHaystacks(model: KnowledgeGraphModelSnapshot, locale: string): readonly (readonly string[])[] {
    if (this.#searchHaystackMemo?.[0] === model && this.#searchHaystackMemo[1] === locale) {
      return this.#searchHaystackMemo[2];
    }
    const folded: (readonly string[])[] = new Array(model.nodes.length);
    for (let i = 0; i < model.nodes.length; i++) {
      const node = model.nodes[i]!;
      const names: string[] = [];
      if (typeof node.label === 'string' && node.label !== '') names.push(foldSearchText(node.label, locale));
      if (typeof node.accessibleLabel === 'string' && node.accessibleLabel !== '') names.push(foldSearchText(node.accessibleLabel, locale));
      if (typeof node.id === 'string' && node.id !== '') names.push(foldSearchText(node.id, locale));
      folded[i] = names;
    }
    this.#searchHaystackMemo = [model, locale, folded];
    return folded;
  }

  matchingNodes(
    query: string,
    locale: string,
    inputs: Pick<KnowledgeGraphIndexInputs, 'sourceMode' | 'nodes' | 'edges' | 'nodeTypes' | 'communities' | 'hiddenTypes'>,
  ): LyraGraphNode[] | undefined {
    if (inputs.sourceMode) return undefined;
    const model = this.graphModel(inputs);
    const hidden = canonicalIdentityList(inputs.hiddenTypes);
    const memo = this.#matchesMemo;
    if (memo?.[0] === query && memo[1] === locale && memo[2] === model && memo[3] === hidden) {
      return memo[4];
    }
    const needle = prepareNeedle(query, locale);
    let matches: LyraGraphNode[] | undefined;
    if (needle) {
      const hiddenTypes = hidden.length ? new Set(hidden) : undefined;
      const haystacks = this.#foldedHaystacks(model, locale);
      matches = [];
      for (let i = 0; i < model.nodes.length; i++) {
        const node = model.nodes[i]!;
        if (hiddenTypes && node.type != null && hiddenTypes.has(node.type)) continue;
        const names = haystacks[i]!;
        for (let j = 0; j < names.length; j++) {
          if (names[j]!.includes(needle)) {
            matches.push(node);
            break;
          }
        }
      }
    }
    this.#matchesMemo = [query, locale, model, hidden, matches];
    return matches;
  }

  #neighborIdsOf(id: string): Set<string> {
    const ids = new Set<string>();
    for (const link of this.linksByNodeId.get(id) ?? []) {
      if (link.source === id) ids.add(link.target);
      else if (link.target === id) ids.add(link.source);
    }
    return ids;
  }

  dimmingProjection(options: {
    readonly inputs: Pick<KnowledgeGraphIndexInputs, 'sourceMode' | 'nodes' | 'edges' | 'nodeTypes' | 'communities' | 'hiddenTypes'>;
    readonly highlight: KnowledgeGraphHighlight;
    readonly query: string;
    readonly locale: string;
    readonly selectedNodeId: string | null;
    readonly hoveredNodeId: string | null;
  }): { readonly nodes: string[]; readonly links: string[] } {
    if (options.inputs.sourceMode) return EMPTY_DIMMING;
    const model = this.graphModel(options.inputs);
    const matches = this.matchingNodes(options.query, options.locale, options.inputs);
    const focus = matches
      ? null
      : options.selectedNodeId ?? (options.highlight === 'hover' ? options.hoveredNodeId : null);
    const key = [model, options.highlight, matches, focus];
    if (this.#dimmingMemo && key.every((value, index) => value === this.#dimmingMemo!.key[index])) {
      return this.#dimmingMemo;
    }
    let nodes: string[] = [];
    if (options.highlight !== 'none') {
      const keep = matches
        ? new Set(matches.map((node) => node.id))
        : focus
          ? this.#neighborIdsOf(focus)
          : undefined;
      if (focus) keep!.add(focus);
      if (keep) nodes = model.nodes.filter((node) => !keep.has(node.id)).map((node) => node.id);
    }
    const dimmed = new Set(nodes);
    const links = dimmed.size
      ? model.links
        .filter((link) => dimmed.has(link.source) || dimmed.has(link.target))
        .map((link) => this.helpers.graphLinkIdentity(link))
      : [];
    this.#dimmingMemo = { key, nodes, links };
    return this.#dimmingMemo;
  }

  static hasPathElements<T>(path: unknown): path is readonly T[] {
    return isRuntimeArray(path) && path.length > 0;
  }
}
