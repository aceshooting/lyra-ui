import { OwnedFrame } from '../../../internal/owned-timer.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import type { LyraHierarchySource, LyraHierarchyQuery, LyraHierarchyRow } from '../../../data-sources.js';
import type { HierarchySourceController } from '../../../internal/hierarchy-source-controller.js';
import { HierarchySourceHostController } from '../../../internal/lazy-hierarchy-source.js';
import { hierarchySourceStyles } from '../../../internal/hierarchy-source-view.styles.js';
import { snapshotMindMapTopics } from './mind-map-model.js';
import {
  html,
  nothing,
  svg,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { guard } from 'lit/directives/guard.js';
import { property, state, query } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { retrievalLabelOr } from '../retrieval-semantic-owner.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { finiteCount } from '../../../internal/numbers.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import {
  decimateMindMapLayout,
  createMindMapLayout,
  type LyraTopic,
  type MindMapLayoutResult,
  type PlacedTopic,
} from './mind-map-layout.js';
import { styles } from './mind-map.styles.js';
import { blankNumberConverter, optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_mindMapCollapsed, LYRA_DEFAULT_mindMapExpanded, LYRA_DEFAULT_mindMapInputLimit, LYRA_DEFAULT_mindMapLabel, LYRA_DEFAULT_mindMapLeafStatus, LYRA_DEFAULT_mindMapNodeLimit, LYRA_DEFAULT_mindMapTopicStatus } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_collapse, LYRA_DEFAULT_expand, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_treeSourceError, LYRA_DEFAULT_treeSourceSummary } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraTopic };
export type MindMapSource = LyraHierarchySource<LyraTopic, LyraHierarchyQuery>;

export interface LyraMindMapEventMap {
  'lr-topic-select': CustomEvent<{ topicId: string }>;
  'lr-topic-toggle': CustomEvent<{ topicId: string; expanded: boolean }>;
}

const DEFAULT_RING_GAP_PX = 96; // 6rem at the default 16px root font size
/** Render-scale ceiling for the currently-visible (per expand state) topic set. Above this,
 *  `decimateMindMapLayout()` keeps a deterministic, connectivity-preserving, subtree-size-weighted
 *  sample rather than rendering every node, bounding DOM node/listener count while keeping the
 *  radial layout's branch proportions representative. */
const MAX_RENDERED_MIND_MAP_NODES = 500;
const NAV_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'Enter',
  ' ',
]);

/**
 * `<lr-mind-map>` — a radial expandable topic tree (NotebookLM Mind Maps): a spatial overview of
 * a topic hierarchy where activating a topic drills in or hands the topic to the chat. Hierarchy,
 * not network — no cross-links, no force simulation, no communities, no edge labels (that's
 * `lr-graph`). Zero-dependency SVG; the radial layout is closed-form arithmetic, in its own
 * `mind-map-layout.ts` module, mirroring `lr-word-cloud`'s dependency-free precedent.
 *
 * Node-position transitions use `--lr-transition-base`, which already collapses to near-zero
 * under `prefers-reduced-motion: reduce` globally (`tokens.styles.ts`), so expansion snaps rather
 * than tweening for a reduced-motion user with no extra branching in this component.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-mind-map
 * @event lr-topic-select - A *leaf* topic was activated. `detail: { topicId }`.
 * @event lr-topic-toggle - A parent topic was activated (or auto-expanded by keyboard descent).
 * `detail: { topicId, expanded }`.
 * Provider treeSource is authoritative for topology, expansion and selection. Its complete
 * preorder navigator reaches every key. The diagram is one connected subtree of currently
 * mounted rows (at most 301), and its notice discloses clipping; it never implies a clipped parent
 * is a leaf. expandDepth and local expansion overrides apply only to legacy topics.
 *
 * @csspart source-diagram - The bounded connected subtree diagram in provider mode.
 * @csspart source-list - The complete virtualized source navigator.
 * @csspart source-row - An exact hierarchy row with global positional metadata.
 * @csspart source-toggle - A source expand, collapse or retry action.
 * @csspart source-label - A source topic label.
 * @csspart source-status - Source loading, empty and global-count status.
 * @csspart source-error - Source failure and retry status.
 * @csspart base - The wrapper.
 * @csspart svg - The single-tab-stop SVG focus target.
 * @csspart disclosure - Plus or minus on a topic with children.
 * @csspart node - A topic node group.
 * @csspart node-label - A topic's label text.
 * @csspart link - A parent-child connector.
 * @csspart focus-ring - The keyboard focus ring, drawn from the moment the svg takes focus (the
 * first placed topic is seeded as the keyboard cursor) rather than only after the first arrow key.
 * @csspart live-region - The visually hidden mirror of the latest announcement; it describes `svg`.
 * @csspart input-limit - A localized notice when the input safety boundary omits topics.
 * @csspart empty - The empty-state message, shown when `topics` is empty.
 * @csspart limit - The "showing N of M" notice, present only once the currently-visible topic
 *   count exceeds the render cap. The rendered subset is a deterministic, connectivity-preserving,
 *   subtree-size-weighted sample of the full visible set (never floating nodes with no path back
 *   to the root), so both the SVG and the parallel sr-only tree stay representative above the cap.
 *   In source mode it always shows diagram nodes shown versus the visible-preorder row count.
 * @cssprop [--lr-mind-map-ring-gap=6rem] - Radius step per depth ring. A zero, negative or unresolvable
 *   length uses the default.
 * @cssprop [--lr-mind-map-link-color=var(--lr-color-border)] - Stroke color of the links between
 *   topics.
 * @cssprop [--lr-mind-map-link-width=1.5] - Stroke width of the links, in SVG user units.
 * @cssprop [--lr-mind-map-node-fill=var(--lr-color-brand)] - Fill of a topic node's circle.
 * @cssprop [--lr-mind-map-source-block-size=20rem] - Block size of the diagram box in source mode;
 * the diagram scales to fit it and scrolls when it still overflows.
 * @cssprop [--lr-mind-map-label-halo=var(--lr-color-surface)] - Halo stroke behind topic labels so
 * neighbouring labels stay legible where they meet.
 * @cssprop [--lr-mind-map-node-hover-halo=var(--lr-color-brand-quiet)] - Stroke color of the
 * hover halo drawn around a topic node's dot, giving mouse users the same "this is clickable"
 * feedback keyboard users get from the drawn focus ring.
 * @status stable
 * @since 4.0.0
 */
export class LyraMindMap extends LyraElement<LyraMindMapEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    collapse: LYRA_DEFAULT_collapse,
    expand: LYRA_DEFAULT_expand,
    loading: LYRA_DEFAULT_loading,
    mindMapCollapsed: LYRA_DEFAULT_mindMapCollapsed,
    mindMapExpanded: LYRA_DEFAULT_mindMapExpanded,
    mindMapInputLimit: LYRA_DEFAULT_mindMapInputLimit,
    mindMapLabel: LYRA_DEFAULT_mindMapLabel,
    mindMapLeafStatus: LYRA_DEFAULT_mindMapLeafStatus,
    mindMapNodeLimit: LYRA_DEFAULT_mindMapNodeLimit,
    mindMapTopicStatus: LYRA_DEFAULT_mindMapTopicStatus,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    treeSourceError: LYRA_DEFAULT_treeSourceError,
    treeSourceSummary: LYRA_DEFAULT_treeSourceSummary,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, hierarchySourceStyles, styles, srOnly];
  static override get observedAttributes(): string[] {
    return [...new Set([...super.observedAttributes, 'dir', 'lang'])];
  }

  private _treeSource?: MindMapSource;
  private readonly sourceViewAuthority = new WeakMap<object, () => boolean>();
  private sourceDiagramScheduled = false;
  private sourceDiagramRows = new Map<string, LyraHierarchyRow<LyraTopic>>();
  private sourceDiagramCurrent: () => boolean = () => false;
  private sourceDiagramContext = '';

  constructor() {
    super();
    trackScrollRegions(this, () => {
      const el = this.renderRoot.querySelector<HTMLElement>('[part="source-diagram"]');
      return [el && { el, name: normalizeLabel(this.label) ?? this.localize('mindMapLabel') }];
    });
  }
  // Source mode loads its provider controller, view and virtualized list on first use.
  /** Paints the provider-backed rows from the lazily loaded hierarchy source view.
   * @renderController HierarchySourceHostController */
  private readonly sourceHost = new HierarchySourceHostController<LyraTopic>(this, {
    registerElements: () => import('../../lr-virtual-list.js'),
    loadFailed: () => { this.announcementSink.announceAssertive(this.localize('treeSourceError')); },
    source: () => this._treeSource,
    locale: () => this.effectiveLocale,
    paintProperty: 'sourcePaint',
    wrap: (_runtime, source) => this.wrapSource(source),
    onPaintChange: () => {
      if (this._treeSource !== undefined) this.clearSourceDiagram();
    },
    controller: (runtime, onChange) => ({
      normalize: (value, key) => {
        const { hierarchyField, hierarchyKey, hierarchyText } = runtime.controller;
        const current = this.sourceAuthority();
        const field = (name: string) => {
          if (!current()) throw new Error('Topic source changed');
          const result = hierarchyField(value, name);
          if (!current()) throw new Error('Topic source changed');
          return result;
        };
        const id = hierarchyKey(field('id'));
        if (id !== key) throw new TypeError('Topic key mismatch');
        return Object.freeze({ id, label: hierarchyText(field('label')) });
      },
      payload: { maxUnits: 2_000_000, maxRowUnits: 65_536, unitsOf: topic => topic.id.length + topic.label.length },
      onChange,
      accepted: (action, row, _state, current) => {
        if (!current() || this.treeSource === undefined) return;
        if (action.type === 'toggle') this.emit('lr-topic-toggle', { topicId: action.key, expanded: action.expanded });
        else if (action.type === 'select' && row?.childCount === 0) this.emit('lr-topic-select', { topicId: action.key });
      },
    }),
  });
  private get sourceControl(): HierarchySourceController<LyraTopic> | undefined {
    return this.sourceHost.control;
  }

  /** Complete immutable provider preorder. Four 100-row pages and one focused row are retained;
   * at most 301 navigator rows mount. The diagram shows one connected subtree from those rows,
   * with provider child counts and expansion metadata. Nested value.children is never read.
   * Reassign even the same source or call requestUpdate() to refresh. Unset restores topics.
   * @default undefined */
  @property({ attribute: false })
  get treeSource(): MindMapSource | undefined { return this._treeSource; }
  set treeSource(value: MindMapSource | undefined) {
    const old = this._treeSource; this._treeSource = value;
    this.sourceHost.invalidate({ clearWrapper: true });
    // The keyboard cursor names a topic of the previous model; the next focus seeds a fresh one.
    if (old !== value) this.focusedId = null;
    this.clearSourceDiagram(); this.sourceHost.sync(true);
    this.layoutInvalidated = true; this.requestUpdate('treeSource', old);
  }

  /** Reveal and focus any full-source key without emitting a topic event. */
  revealSourceKey(key: string): Promise<boolean> {
    return this.sourceHost.reveal(key);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return this.sourceHost.settled(() => super.getUpdateComplete());
  }

  private sourceAuthority(): () => boolean {
    const source = this.treeSource, version = this.sourceHost.version, owner = this.ownerDocument;
    const control = this.sourceHost.existingControl;
    const epoch = control?.epoch, projection = control?.projection;
    const accepted = projection ? this.sourceViewAuthority.get(projection.rows) : undefined;
    const owned = () => this.isConnected && this.ownerDocument === owner && this.sourceHost.isCurrentBinding(source, version) &&
      this.sourceHost.existingControl?.epoch === epoch && this.sourceHost.existingControl?.projection === projection &&
      (source === undefined || (this.sourceHost.existingControl !== undefined && !this.sourceHost.existingControl.loading));
    return () => owned() && (source === undefined || Boolean(accepted?.())) && owned();
  }
  private wrapSource(source: MindMapSource): MindMapSource {
    const host = this;
    const wrapper: MindMapSource = {
      get revision() { return source.revision; },
      async project(request) {
        const version = host.sourceHost.version, owner = host.ownerDocument;
        const owned = () => host.isConnected && host.ownerDocument === owner &&
          host.sourceHost.isCurrentBinding(source, version) &&
          host.sourceHost.wrapper === wrapper && !request.signal.aborted;
        const current = () => {
          if (!owned()) return false;
          try { const revision = source.revision; return owned() && revision === request.revision; }
          catch { return false; }
        };
        const check = () => { if (!current()) throw new Error('Topic source changed'); };
        check(); const project = source.project; check();
        const result = await project.call(source, request); check();
        const rows = result.rows; check();
        if (rows === null || typeof rows !== 'object') throw new TypeError('Invalid topic source rows');
        host.sourceViewAuthority.set(rows, current);
        return result;
      },
    };
    return wrapper;
  }
  private clearSourceDiagram(): void {
    this.sourceDiagramRows = new Map(); this.sourceDiagramCurrent = () => false;
    this.sourceDiagramContext = '';
    this.cachedLayout = { placed: [], links: [], width: 0, height: 0, centerX: 0, centerY: 0 };
  }
  override requestUpdate(name?: PropertyKey, oldValue?: unknown): void {
    if (this._treeSource !== undefined && name === undefined) {
      this.sourceHost.invalidate({ clearWrapper: true });
      this.clearSourceDiagram(); this.sourceHost.sync(true);
    }
    super.requestUpdate(name, oldValue);
  }
  private selectSourceRow(row: LyraHierarchyRow<LyraTopic>): void {
    const control = this.sourceControl;
    if (!control || row.disabled || control.loading || control.error) return;
    const current = this.sourceAuthority();
    const index = control.adapter.indexOfKey?.(row.key);
    if (!current() || typeof index !== 'number' || index < 0) return;
    const slot = control.slot(index);
    if (!current() || slot.state !== 'ready' || slot.value !== row) return;
    void control.project(row.childCount ? { type: 'toggle', key: row.key, expanded: !row.expanded } :
      { type: 'select', key: row.key, selected: true, scope: 'item' }, true, row);
  }
  private scheduleSourceDiagram(): void {
    if (this.sourceDiagramScheduled) return;
    this.sourceDiagramScheduled = true;
    queueMicrotask(() => {
      this.sourceDiagramScheduled = false;
      const control = this.sourceControl;
      if (this.treeSource === undefined || !this.isConnected || !control) return;
      const current = this.sourceAuthority();
      const rows = new Map<string, LyraHierarchyRow<LyraTopic>>();
      if (!control.loading && !control.error) for (const element of control.list?.projectedRows ?? []) {
        if (rows.size === 301) break;
        const key = element.querySelector<HTMLElement>('[data-source-key]')?.dataset['sourceKey'];
        if (!key) continue;
        const slot = control.slot(Number(element.dataset['rowIndex']));
        if (!current()) return;
        if (slot.state === 'ready' && slot.value.key === key) rows.set(key, slot.value);
      }
      const previous = this.sourceDiagramRows;
      const root = [...rows.values()].find(row => row.parentKey === null || !rows.has(row.parentKey));
      const connected = new Map<string, LyraHierarchyRow<LyraTopic>>();
      const topics = new Map<string, LyraTopic & { children: LyraTopic[] }>();
      if (root) for (const row of rows.values()) {
        if (row !== root && (!row.parentKey || !connected.has(row.parentKey))) continue;
        const topic = { id: row.key, label: row.value.label, children: [] as LyraTopic[] };
        connected.set(row.key, row); topics.set(row.key, topic);
        if (row !== root) topics.get(row.parentKey!)!.children.push(topic);
      }
      const hubLabel = retrievalLabelOr(this.label, this.localize('mindMapLabel'));
      const direction = this.effectiveDirection;
      const context = `${hubLabel}\u0000${direction}`;
      if (!this.layoutInvalidated && context === this.sourceDiagramContext && connected.size === previous.size && [...connected].every(([key, row]) => previous.get(key) === row) && this.sourceDiagramCurrent()) return;
      const layout = createMindMapLayout(root ? [topics.get(root.key)!] : [])(hubLabel, {
        ringGap: this.ringGapPx(), rtl: direction === 'rtl', isExpanded: id => connected.get(id)!.expanded,
      });
      if (!current()) return;
      this.sourceDiagramRows = connected; this.sourceDiagramCurrent = current;
      this.sourceDiagramContext = context;
      // One source root lays out without a synthetic hub, so every placed id is a connected row.
      this.cachedLayout = { ...layout, placed: layout.placed.map(node => {
        const row = connected.get(node.id)!;
        return { ...node, hasChildren: Boolean(row.childCount), childCount: row.childCount, expanded: row.expanded };
      }) };
      this.layoutInvalidated = false;
      this.requestUpdate('sourceDiagram', false);
    });
  }

  private _topics: readonly LyraTopic[] = Object.freeze([]);
  private topicsSource: unknown = this._topics;
  private inputTruncated = false;

  /** A single root sits at the center; multiple roots hang off an implicit center hub whose
   *  visible text is `label`. A tree too large for one collection snapshot keeps its first
   *  50,000 inspected positions, shallowest first, with at most 64 descendant levels, as
   *  descriptor-safe `{ id, label, children }` records. A separate input notice reports omitted
   *  branches without counting descendants beyond the boundary. */
  @property({ attribute: false })
  get topics(): readonly LyraTopic[] {
    return this._topics;
  }
  set topics(value: readonly LyraTopic[]) {
    if (Object.is(value, this.topicsSource) || Object.is(value, this._topics)) return;
    const previous = this._topics;
    const snapshot = snapshotMindMapTopics(value);
    this.topicsSource = value;
    this._topics = snapshot.topics;
    this.inputTruncated = snapshot.truncated;
    this.requestUpdate('topics', previous);
  }
  /** Accessible name for the SVG group *and* the implicit hub's text; falls back to the localized
   *  `mindMapLabel` when omitted. An explicitly empty override stays empty. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Initial expansion depth (root + first ring). Expansion state is component-managed
   *  afterward, keyed by topic id, and survives `topics` reassignment. */
  @property({ converter: blankNumberConverter(1), attribute: 'expand-depth' }) expandDepth = 1;

  @query('[part="svg"]') private svgEl?: SVGSVGElement;

  /** Explicit user overrides only -- the default (`depth < expandDepth`) is computed at read time
   *  in `isExpanded()`, so a user can override in either direction without losing the override on
   *  a later `topics` reassignment that reintroduces the same id. */
  @state() private expandedOverrides = new Map<string | null, boolean>();
  private hubId: string | null = null;
  @state() private focusedId: string | null = null;
  @state() private liveText = '';

  private cachedLayout: MindMapLayoutResult = {
    placed: [],
    links: [],
    width: 0,
    height: 0,
    centerX: 0,
    centerY: 0,
  };
  /** The currently-visible (per expand state) topic count before `MAX_RENDERED_MIND_MAP_NODES`
   *  decimation -- the "of M" half of the truncation notice. */
  private totalTopicCount = 0;
  private topicsTruncated = false;
  private resizeObserver?: ResizeObserver;
  private resizeObserverDocument?: Document;
  private readonly resizeFrame = new OwnedFrame(this);
  private ownerRealmGeneration = 0;
  private observedSize = '';
  private layoutInvalidated = true;
  private layoutContext = '';
  private readonly announcementSink = new AnnouncementSinkController(this, { eager: ['polite'] });

  override connectedCallback(): void {
    super.connectedCallback();
    this.layoutInvalidated = true;
    this.armResizeObserver();
  }

  private armResizeObserver(): void {
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument?.defaultView;
    if (!this.isConnected || !ownerWindow?.ResizeObserver) return;
    if (this.resizeObserver && this.resizeObserverDocument === ownerDocument)
      return;
    this.resetResizeWork();
    const generation = this.ownerRealmGeneration;
    const observer = new ownerWindow.ResizeObserver((entries) => {
      if (
        this.resizeObserver !== observer ||
        this.resizeObserverDocument !== ownerDocument ||
        this.ownerRealmGeneration !== generation ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument
      ) {
        return;
      }
      const rect = entries[0]?.contentRect;
      const size = rect ? `${rect.width}:${rect.height}` : '';
      if (size && size === this.observedSize) return;
      this.observedSize = size;
      this.resizeFrame.schedule(() => {
        this.layoutInvalidated = true;
        this.requestUpdate('layout', false);
      });
    });
    this.resizeObserver = observer;
    this.resizeObserverDocument = ownerDocument;
    observer.observe(this);
  }

  override disconnectedCallback(): void {
    this.sourceHost.invalidate(); this.clearSourceDiagram();
    this.resetResizeWork();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcementSink.adopted();
    this.sourceHost.adopted();
    this.sourceHost.invalidate(); this.clearSourceDiagram();
    this.resetResizeWork();
  }

  private resetResizeWork(): void {
    this.ownerRealmGeneration += 1;
    this.resizeFrame.cancel();
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.resizeObserverDocument = undefined;
    this.observedSize = '';
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null
  ): void {
    super.attributeChangedCallback(name, oldValue, value);
    if ((name === 'dir' || name === 'lang') && oldValue !== value) {
      this.layoutInvalidated = true;
      this.requestUpdate('layout', false);
    }
  }

  /** `expandDepth`, normalized to a finite non-negative integer (falling back to the property's own
   *  default of `1`) -- a raw `NaN` (e.g. an invalid `expand-depth` attribute) would otherwise make
   *  every `depth < expandDepth` comparison false, silently collapsing every ring instead of just
   *  falling back to the default. */
  private get effectiveExpandDepth(): number {
    return finiteCount(this.expandDepth, 1);
  }

  private isExpanded(id: string, depth: number): boolean {
    // The first retained topic is the root unless layout inserted an implicit
    // hub. Its generated id belongs only to this layout, never to stored state.
    const hub = depth === 0 && id !== this.topics[0]?.id;
    return this.expandedOverrides.get(hub ? null : id) ?? depth < this.effectiveExpandDepth;
  }

  /** Resolves `--lr-mind-map-ring-gap` to a real used pixel value for whatever unit it carries --
   *  a live root/host font-size read for rem/em (a hardcoded `* 16` gets ring spacing wrong on any
   *  page whose root font-size isn't the browser default 16px), delegated to the shared
   *  `resolveCssTokenLength()` so every unit-resolving component agrees on what a length means. A value
   *  with no usable pixel length (including a percentage with no base) falls back to the default
   *  gap rather than being read as raw pixels. CSS math uses the host's theme scope. */
  private ringGapPx(): number {
    // A server DOM shim has no document or style; the default gap keeps that render from throwing.
    const ownerWindow = this.ownerDocument?.defaultView;
    const hostStyle: CSSStyleDeclaration | undefined = ownerWindow?.getComputedStyle(this) ?? this.style;
    if (typeof hostStyle?.getPropertyValue !== 'function') return DEFAULT_RING_GAP_PX;
    const raw =
      hostStyle.getPropertyValue('--lr-mind-map-ring-gap').trim() ||
      hostStyle.getPropertyValue('--_lr-mind-map-ring-gap').trim();
    const gap = resolveCssTokenLength(raw, { host: this });
    // Zero or a negative length would stack topics on the hub or flip the rings.
    return gap !== undefined && Number.isFinite(gap) && gap > 0 ? gap : DEFAULT_RING_GAP_PX;
  }

  private laidOutInputs?: readonly unknown[];
  private layoutInputs(): readonly unknown[] {
    return [this.topics, this.expandDepth, this.expandedOverrides, this.label, this.strings, this.effectiveLocale];
  }
  private topicLayout?: { source: readonly LyraTopic[]; compute: ReturnType<typeof createMindMapLayout> };
  private relayout(): void {
    if (this.topicLayout?.source !== this.topics) this.topicLayout = { source: this.topics, compute: createMindMapLayout(this.topics) };
    const hubLabel = retrievalLabelOr(this.label, this.localize('mindMapLabel'));
    const fullLayout = this.topicLayout.compute(hubLabel, {
      ringGap: this.ringGapPx(),
      rtl: this.effectiveDirection === 'rtl',
      isExpanded: (id, depth) => this.isExpanded(id, depth),
    });
    const rootId = fullLayout.placed[0]?.id ?? null;
    const wasHub = this.focusedId !== null && this.focusedId === this.hubId;
    this.hubId = rootId === this.topics[0]?.id ? null : rootId;
    if (wasHub) this.focusedId = rootId;
    this.laidOutInputs = this.layoutInputs();
    const decimated = decimateMindMapLayout(
      fullLayout.placed,
      fullLayout.links,
      MAX_RENDERED_MIND_MAP_NODES
    );
    this.totalTopicCount = decimated.totalCount;
    this.topicsTruncated = decimated.truncated;
    this.cachedLayout = {
      ...fullLayout,
      placed: [...decimated.placed],
      links: [...decimated.links],
    };
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.sourceHost.sync();
    // Discard the previous model's description silently. Only user gestures
    // should publish a new announcement.
    if (changed.has('topics') || changed.has('treeSource') || changed.has('label') ||
        changed.has('expandDepth') || changed.has('strings') || changed.has('locale')) this.liveText = '';
    if (this.treeSource !== undefined) {
      if (changed.has('label') || changed.has('strings') || changed.has('locale')) this.layoutInvalidated = true;
      if (this.sourceControl) this.scheduleSourceDiagram();
      return;
    }
    if (this.hasUpdated && changed.has('topics') && this.inputTruncated)
      this.announcementSink.announcePolite(this.localize('mindMapInputLimit'));
    if (this.topics.length === 0) {
      if (this.cachedLayout.placed.length > 0 || this.laidOutInputs !== undefined) {
        this.cachedLayout = { placed: [], links: [], width: 0, height: 0, centerX: 0, centerY: 0 };
        this.totalTopicCount = 0;
        this.topicsTruncated = false;
        this.laidOutInputs = undefined;
        this.layoutContext = '';
        this.focusedId = null;
        this.hubId = null;
      }
      this.layoutInvalidated = false;
      return;
    }
    const hubLabel = retrievalLabelOr(this.label, this.localize('mindMapLabel'));
    // The ring gap is re-read only by a relayout (connect, resize, dir/lang, structural change).
    const context = `${hubLabel}\u0000${this.effectiveDirection === 'rtl' ? 'rtl' : 'ltr'}`;
    const structuralChange =
      changed.has('topics') ||
      changed.has('expandDepth') ||
      changed.has('expandedOverrides') ||
      changed.has('label') ||
      changed.has('strings') ||
      changed.has('locale');
    if (
      this.layoutInvalidated ||
      (structuralChange && (!this.laidOutInputs || this.layoutInputs().some((value, index) => value !== this.laidOutInputs![index]))) ||
      context !== this.layoutContext
    ) {
      this.relayout();
      this.layoutContext = context;
      this.layoutInvalidated = false;
      if (
        this.focusedId &&
        !this.cachedLayout.placed.some((topic) => topic.id === this.focusedId)
      ) {
        this.focusedId = this.cachedLayout.placed[0]?.id ?? null;
        this.liveText = '';
      }
    }
  }

  private setAnnouncement(text: string): void {
    this.liveText = text;
    this.announcementSink.announcePolite(text);
  }

  /** Local-topics toggle. Source mode never reaches this: `activate()` routes source rows first
   *  and the source keydown path delegates to the hierarchy controller. */
  private toggle(node: PlacedTopic, announce = true): void {
    const expanded = !this.isExpanded(node.id, node.depth);
    const next = new Map(this.expandedOverrides);
    next.set(node.id === this.hubId ? null : node.id, expanded);
    this.expandedOverrides = next;
    this.emit('lr-topic-toggle', { topicId: node.id, expanded });
    if (announce) {
      this.setAnnouncement(
        this.localize(
          expanded ? 'mindMapExpanded' : 'mindMapCollapsed',
          undefined,
          { label: node.label }
        )
      );
    }
  }

  private activate(node: PlacedTopic): void {
    if (this.treeSource !== undefined) {
      const row = this.sourceDiagramRows.get(node.id);
      if (row && this.sourceDiagramCurrent()) this.selectSourceRow(row);
      return;
    }
    if (node.hasChildren) this.toggle(node);
    else this.emit('lr-topic-select', { topicId: node.id });
  }

  /** Id and parent lookups for the current layout, rebuilt only when the layout changes. */
  private layoutIndex(): { byId: Map<string, PlacedTopic>; childrenByParent: Map<string | null, PlacedTopic[]> } {
    const layout = this.cachedLayout;
    let index = this.layoutIndexMemo;
    if (index?.layout !== layout) {
      const byId = new Map(layout.placed.map((p) => [p.id, p]));
      const childrenByParent = new Map<string | null, PlacedTopic[]>();
      for (const topic of layout.placed) {
        const siblings = childrenByParent.get(topic.parentId);
        if (siblings) siblings.push(topic);
        else childrenByParent.set(topic.parentId, [topic]);
      }
      index = { layout, byId, childrenByParent };
      this.layoutIndexMemo = index;
    }
    return index;
  }

  /** `node` is placed in the current layout, so its parent's list holds at least `node` itself. */
  private siblingsOf(node: PlacedTopic): readonly PlacedTopic[] {
    return this.layoutIndex().childrenByParent.get(node.parentId)!;
  }

  private childrenOf(id: string): readonly PlacedTopic[] {
    return this.layoutIndex().childrenByParent.get(id) ?? [];
  }

  private announce(node: PlacedTopic): void {
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    this.setAnnouncement(
      node.hasChildren
        ? this.localize('mindMapTopicStatus', undefined, {
            label: node.label,
            level: numberFormat.format(node.depth + 1),
            // The topic's own children, so a collapsed or sampled branch reports its real size.
            count: numberFormat.format(node.childCount),
          })
        : this.localize('mindMapLeafStatus', undefined, {
            label: node.label,
            level: numberFormat.format(node.depth + 1),
          })
    );
  }

  private focusNodeById(id: string): void {
    this.focusedId = id;
    const node = this.layoutIndex().byId.get(id);
    if (node) this.announce(node);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(e)) return;
    if (this.treeSource !== undefined) {
      if (!this.sourceDiagramCurrent()) return;
      const row = this.sourceDiagramRows.get(this.focusedId ?? '') ?? this.sourceDiagramRows.values().next().value;
      if (!row) return;
      const control = this.sourceControl;
      if (!control) return;
      // The adapter also resolves a focused row pinned outside the loaded window.
      const index = control.adapter.indexOfKey?.(row.key);
      if (typeof index === 'number' && index >= 0) control.keydown(e, row, index, this.effectiveDirection === 'rtl', selected => this.selectSourceRow(selected));
      return;
    }
    const placed = this.cachedLayout.placed;
    if (placed.length === 0 || !NAV_KEYS.has(e.key)) return;
    e.preventDefault();
    if (this.focusedId === null) {
      this.focusNodeById(placed[0]!.id);
      return;
    }
    const current = this.layoutIndex().byId.get(this.focusedId);
    if (!current) return;

    if (e.key === 'Enter' || e.key === ' ') {
      if (!e.repeat) this.activate(current);
      return;
    }
    if (e.key === 'ArrowUp') {
      if (current.parentId) this.focusNodeById(current.parentId);
      return;
    }
    if (e.key === 'ArrowDown') {
      if (!current.hasChildren) return;
      // The destination topic status is the useful announcement for this single gesture.
      const expanding = !this.isExpanded(current.id, current.depth);
      if (expanding) {
        this.toggle(current, false);
        this.relayout();
      }
      const child = this.childrenOf(current.id)[0];
      if (child) this.focusNodeById(child.id);
      // Above the render cap a branch can expand with none of its children sampled into view.
      else if (expanding) this.setAnnouncement(this.localize('mindMapExpanded', undefined, { label: current.label }));
      return;
    }
    const rtl = this.effectiveDirection === 'rtl';
    const forwardKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    if (
      e.key === forwardKey ||
      e.key === backwardKey ||
      e.key === 'Home' ||
      e.key === 'End'
    ) {
      const siblings = this.siblingsOf(current);
      const index = siblings.findIndex((s) => s.id === current.id);
      let next = index;
      if (e.key === forwardKey) next = Math.min(siblings.length - 1, index + 1);
      else if (e.key === backwardKey) next = Math.max(0, index - 1);
      else if (e.key === 'Home') next = 0;
      else next = siblings.length - 1;
      const target = siblings[next];
      if (target) this.focusNodeById(target.id);
    }
  };

  // The first Tab needs a visible topic focus ring before any arrow key is pressed.
  private onFocusIn = (): void => {
    if (this.focusedId !== null) return;
    const first = this.cachedLayout.placed[0];
    if (first) this.focusedId = first.id;
  };

  private onNodeClick(node: PlacedTopic): void {
    if (this.treeSource !== undefined) { this.activate(node); return; }
    this.focusedId = node.id;
    this.svgEl?.focus();
    // Parent activation announces the resulting disclosure state.
    if (!node.hasChildren) this.announce(node);
    this.activate(node);
  }

  private connectorControlPoint(
    from: PlacedTopic,
    to: PlacedTopic
  ): { x: number; y: number } {
    const layout = this.cachedLayout;
    const parentR = Math.hypot(
      from.x - layout.centerX,
      from.y - layout.centerY
    );
    const dir = this.effectiveDirection === 'rtl' ? -1 : 1;
    return {
      x: layout.centerX + dir * parentR * Math.sin(to.angle),
      y: layout.centerY - parentR * Math.cos(to.angle),
    };
  }

  private renderSemanticNode(
    node: PlacedTopic,
    childrenByParent: Map<string | null, PlacedTopic[]>
  ): TemplateResult {
    const children = childrenByParent.get(node.id) ?? [];
    return html`
      <div
        role="treeitem"
        aria-level=${node.depth + 1}
        aria-expanded=${node.hasChildren
          ? node.expanded
            ? 'true'
            : 'false'
          : nothing}
      >
        <span>${node.label}</span>
        ${children.length
          ? html`<div role="group">
              ${children.map((child) =>
                this.renderSemanticNode(child, childrenByParent)
              )}
            </div>`
          : nothing}
      </div>
    `;
  }

  private renderInputLimit(): TemplateResult | typeof nothing {
    return this.inputTruncated
      ? html`<p part="input-limit" role="note">${this.localize('mindMapInputLimit')}</p>`
      : nothing;
  }

  override render(): TemplateResult {
    if (this.treeSource === undefined) return this.renderDiagram();
    const control = this.sourceControl;
    if (!control) return this.sourceHost.loadNotice(this.localize('treeSourceError'), this.localize('retry'));
    const projection = control.projection;
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    return html`${this.sourceHost.renderView({
      label: retrievalLabelOr(this.label, this.localize('mindMapLabel')), rtl: () => this.effectiveDirection === 'rtl', multiple: false,
      loading: this.localize('loading'), error: this.localize('treeSourceError'), empty: this.localize('noData'),
      retry: this.localize('retry'), expand: this.localize('expand'), collapse: this.localize('collapse'),
      summary: projection ? this.localize('treeSourceSummary', undefined, {
        visible: numberFormat.format(projection.rows.count), total: numberFormat.format(projection.total),
        pluralCount: projection.total,
      }) : '', content: topic => { this.scheduleSourceDiagram(); return topic.label; }, name: topic => topic.label,
      select: row => this.selectSourceRow(row),
    })}<div part="source-diagram">${this.renderDiagram()}</div>
      <p part="limit" role="note">${this.localize('mindMapNodeLimit', undefined, {
        shown: numberFormat.format(this.cachedLayout.placed.length),
        total: numberFormat.format(projection?.rows.count ?? 0),
      })}</p>`;
  }

  private layoutIndexMemo?: {
    layout: MindMapLayoutResult;
    byId: Map<string, PlacedTopic>;
    childrenByParent: Map<string | null, PlacedTopic[]>;
  };

  private nodeClickIfCurrent(node: PlacedTopic, sourceMode: boolean): void {
    if (sourceMode && !this.sourceDiagramCurrent()) return;
    if (!this.isConnected) return;
    this.onNodeClick(node);
  }

  private renderDiagram(): TemplateResult {
    const sourceMode = this.treeSource !== undefined;
    const current = this.sourceAuthority();
    const layout = this.cachedLayout;
    if (layout.placed.length === 0) {
      if (sourceMode) return html``;
      return html`<div part="base">
        <div part="empty">${this.localize('noData')}</div>
        ${this.renderInputLimit()}
      </div>`;
    }
    // A host aria-label names the complete component. The interactive SVG keeps
    // a purpose-specific name and the parallel semantic tree is unnamed so each
    // representation has one distinct semantic owner.
    const ariaLabel = retrievalLabelOr(this.label, this.localize('mindMapLabel'));
    const { byId, childrenByParent } = this.layoutIndex();
    const focused = this.focusedId ? byId.get(this.focusedId) : undefined;
    return html`
      <div part="base">
        <svg
          part="svg"
          role="group"
          aria-label=${ariaLabel}
          aria-describedby="mind-map-live"
          tabindex="0"
          viewBox="0 0 ${layout.width} ${layout.height}"
          @keydown=${(event: KeyboardEvent) => { if (current()) this.onKeyDown(event); }}
          @focusin=${this.onFocusIn}
        >
          ${guard([layout, sourceMode], () => svg`${layout.links.map((link) => {
            const from = byId.get(link.fromId)!;
            const to = byId.get(link.toId)!;
            const control = this.connectorControlPoint(from, to);
            return svg`<path part="link" d="M ${from.x} ${from.y} Q ${control.x} ${control.y} ${to.x} ${to.y}" fill="none"></path>`;
          })}`)}
          ${guard([layout, sourceMode], () => svg`${layout.placed.map(
            (node) => svg`
              <g part="node" data-id=${node.id} style=${styleMap({ transform: `translate(${node.x}px, ${node.y}px)` })} @click=${() =>
              this.nodeClickIfCurrent(node, sourceMode)}>
                <line
                  class="node-hit"
                  x1="-0.5"
                  y1="0"
                  x2="0.5"
                  y2="0"
                  aria-hidden="true"
                  focusable="false"
                  vector-effect="non-scaling-stroke"
                ></line>
                <circle r=${node.hasChildren ? 6 : 4} aria-hidden="true"></circle>
                ${node.hasChildren ? svg`<path part="disclosure" aria-hidden="true" d=${node.expanded ? 'M-2 0h4' : 'M-2 0h4M0 -2v4'}></path>` : nothing}
                <text part="node-label" aria-hidden="true" text-anchor="middle" dy="-8">${
                  node.label
                }</text>
              </g>
            `
          )}`)}
          ${focused
            ? svg`<circle part="focus-ring" cx=${focused.x} cy=${focused.y} r="10"></circle>`
            : nothing}
        </svg>
        ${sourceMode ? nothing : this.renderInputLimit()}
        ${!sourceMode && this.topicsTruncated
          ? html`<p part="limit" role="note">${this.localize('mindMapNodeLimit', undefined, {
                shown: this.formatLocaleNumber(layout.placed.length),
                total: this.formatLocaleNumber(this.totalTopicCount),
              })}</p>`
          : nothing}
        ${sourceMode ? nothing : guard([layout, this.effectiveLocale, this.strings], () => html`<div class="sr-only" role="tree">
          ${(childrenByParent.get(null) ?? []).map((topic) =>
            this.renderSemanticNode(topic, childrenByParent)
          )}
        </div>
        `)}
        <div id="mind-map-live" part="live-region" class="sr-only">
          ${this.liveText}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-mind-map': LyraMindMap;
  }
}
