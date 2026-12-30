import { html, isServer, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { eventOptions, property, query, state } from 'lit/decorators.js';
import { isRtl } from '../../../internal/rtl.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { SettledAnnouncements } from '../../../internal/settled-announcement.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { bdi } from '../../../internal/bidi.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { projectStringList } from '../../../internal/data-descriptors.js';
import { chevronIcon, closeIcon, fitIcon, minusIcon, plusIcon, searchIcon } from '../../../internal/icons.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { isRovingTargetAvailable, isRovingTargetFocusable } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { nestedInteractiveTarget } from '../../../internal/nested-interactive.js';
import { finiteCount, finiteInteger, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { armClickSuppression, capturePointer, consumeSuppressedClick, releasePointer } from '../../../internal/pointer-capture.js';
import { safeMediaSrcFor } from '../../../internal/safe-url.js';
import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { verticalOrientationConverter } from '../../../internal/shared-unions.js';
import { styleMap } from '../../../internal/style-map.js';
import { frameConverter, type LyraFrame } from '../../../internal/variants.js';
import { wheelPanDelta, wheelZoomDelta, wheelZoomFactor } from '../../../internal/wheel-zoom.js';
import {
  computeOrgChartLayout,
  DEFAULT_LAYOUT_METRICS,
  type OrgChartLayout,
  type OrgChartPositionedNode,
} from './org-chart-layout.js';
import {
  ancestorsOfNode,
  collectVisibleEntries,
  computeSearchAndCollapsed,
  deriveInitialCollapsedKeys,
  normalizeOrgChartModel,
  resolveOrgChartTreeKey,
  type LyraOrgChartDottedLink,
  type LyraOrgChartEventMap,
  type LyraOrgChartNode,
  type LyraOrgChartNodeRenderer,
  type LyraOrgChartNodeRole,
  type LyraOrgChartNodeStatus,
  type LyraOrgChartOrientation,
  type LyraOrgChartRenderContext,
  type LyraOrgChartSearchDetail,
  type LyraOrgChartSelectDetail,
  type LyraOrgChartToggleDetail,
  type LyraOrgChartZoomDetail,
  type OrgChartEntry,
  type OrgChartModel,
} from './org-chart-model.js';
import { styles } from './org-chart.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_orgChartAssistantRole, LYRA_DEFAULT_orgChartBranchCollapsed, LYRA_DEFAULT_orgChartBranchExpanded, LYRA_DEFAULT_orgChartCollapseAll, LYRA_DEFAULT_orgChartCollapseBranch, LYRA_DEFAULT_orgChartDescendantCount, LYRA_DEFAULT_orgChartDottedReportTo, LYRA_DEFAULT_orgChartEmpty, LYRA_DEFAULT_orgChartExpandAll, LYRA_DEFAULT_orgChartExpandBranch, LYRA_DEFAULT_orgChartLabel, LYRA_DEFAULT_orgChartLimit, LYRA_DEFAULT_orgChartMinimapLabel, LYRA_DEFAULT_orgChartMinimapViewport, LYRA_DEFAULT_orgChartNodeSelected, LYRA_DEFAULT_orgChartSearchLabel, LYRA_DEFAULT_orgChartSearchPlaceholder, LYRA_DEFAULT_orgChartStatusActive, LYRA_DEFAULT_orgChartStatusAway, LYRA_DEFAULT_orgChartStatusBusy, LYRA_DEFAULT_orgChartStatusOffline, LYRA_DEFAULT_orgChartStatusOpen, LYRA_DEFAULT_orgChartZoomAnnouncement, LYRA_DEFAULT_zoomToFit } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_clear, LYRA_DEFAULT_pdfViewerCurrentZoom, LYRA_DEFAULT_resetZoom, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches, LYRA_DEFAULT_zoomControls, LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Upper bound of `maxNodes`, and so of the keys that can name a node. */
const MAX_NODES = 10_000;

export type {
  LyraFrame,
  LyraOrgChartDottedLink,
  LyraOrgChartEventMap,
  LyraOrgChartNode,
  LyraOrgChartNodeRenderer,
  LyraOrgChartNodeRole,
  LyraOrgChartNodeStatus,
  LyraOrgChartOrientation,
  LyraOrgChartRenderContext,
  LyraOrgChartSearchDetail,
  LyraOrgChartSelectDetail,
  LyraOrgChartToggleDetail,
  LyraOrgChartZoomDetail,
};

const TEXT_FIELD_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false" i]), [role="textbox"], [role="searchbox"], [role="combobox"], [role="slider"], [role="spinbutton"]';
const DRAG_THRESHOLD_PX = 4;
const PAN_MARGIN_PX = 48;
const DEFAULT_VIEWPORT_WIDTH = 640;
const DEFAULT_VIEWPORT_HEIGHT = 480;

/**
 * A peer-free org chart for reporting hierarchies with vertical and horizontal tidy tree layouts.
 * Supports RTL horizontal layout, branch-shoulder assistant placement,
 * orthogonal solid and dotted-line connectors, collapsible branches with localized descendant
 * counts, built-in search filtering, bounded pan/zoom/fit controls, an optional click-to-pan
 * overview minimap, and full WAI-ARIA tree keyboard navigation.
 *
 * Accepts nested `children` or flat `parentId` node arrays, single roots or multi-root forests,
 * and breaks duplicate ids and cycles deterministically within bounded node and depth limits.
 * Supply `renderNode` to customize each person/role card's visual body while keeping selection,
 * branch disclosure, and keyboard navigation intact.
 *
 * @customElement lr-org-chart
 * @summary Peer-free org chart for reporting hierarchies with vertical and horizontal tidy layouts, assistants, dotted links, search, pan/zoom, minimap, and RTL keyboard tree navigation.
 * @slot start - Toolbar content before the search field and built-in controls.
 * @slot end - Toolbar content after the built-in controls.
 * @slot empty - Custom empty-state content shown when `nodes` has no valid entries.
 * @event lr-select - Fired when a node card is selected by click or keyboard Enter/Space. Detail: `{ key, node }`.
 * @event lr-toggle - Fired when a branch is expanded or collapsed. Detail: `{ key, expanded, node }`.
 * @event lr-zoom-change - Fired when zoom changes via controls, wheel, keyboard, or zoom methods. Detail: `{ zoom }`.
 * @event lr-search-change - Fired when the user edits or clears the built-in search input. Detail: `{ query, matchCount }`.
 * @csspart base - Outer wrapper container (`frame="card"` or `frame="plain"`).
 * @csspart toolbar - Top bar holding slots, search field, and built-in controls.
 * @csspart search - Wrapper around the search field and clear button.
 * @csspart search-input - Native search field filtering matching people or roles.
 * @csspart search-clear - Icon button clearing the active search query.
 * @csspart match-count - Readout showing the localized search match count.
 * @csspart controls - Group holding zoom, fit, and expand/collapse buttons.
 * @csspart zoom-out - Zoom-out icon button.
 * @csspart zoom-reset - Reset-zoom button displaying the current zoom percentage.
 * @csspart zoom-in - Zoom-in icon button.
 * @csspart fit-button - Fit-to-view icon button.
 * @csspart expand-all - Expand-all button.
 * @csspart collapse-all - Collapse-all button.
 * @csspart limit - Localized notice when `maxNodes`, `maxDepth`, or an input limit omits nodes, and another when
 *   the input limit omits `dottedLinks`.
 * @csspart viewport - Interactive pan/zoom viewport frame.
 * @csspart canvas - Transformed coordinate layer holding connectors and cards.
 * @csspart tree - Semantic `role="tree"` container holding visible cards.
 * @csspart connectors - SVG layer drawing orthogonal hierarchy, assistant, and dotted-line paths.
 * @csspart connector - One orthogonal connector path (`connector-assistant` and `connector-dotted` are added by kind).
 * @csspart connector-label - Label of a dotted-line link that has one, centered on its path.
 * @csspart card - Interactive `role="treeitem"` person/role card (`card-selected`, `card-assistant`, `card-match`, `card-dimmed`, and `card-disabled` are added by state).
 * @csspart card-header - Header row inside the default card holding the avatar and identity text.
 * @csspart avatar - Circular avatar image or initials badge.
 * @csspart name - Person or role name.
 * @csspart title - Job title or role subtitle.
 * @csspart department - Department or team label.
 * @csspart status - Presence or role availability status indicator.
 * @csspart badge - Optional badge or assistant role pill.
 * @csspart toggle - Branch collapse/expand button on parent cards.
 * @csspart toggle-icon - Rotating disclosure chevron wrapper inside the toggle button.
 * @csspart descendant-count - Localized descendant count readout inside the toggle button.
 * @csspart minimap - Optional overview minimap overlay (`with-minimap`).
 * @csspart minimap-svg - Interactive overview SVG supporting click-to-pan.
 * @csspart minimap-node - Scaled node rectangle inside the minimap.
 * @csspart minimap-viewport - Visible viewport indicator rectangle inside the minimap.
 * @csspart empty - Empty-state surface shown when no valid nodes exist.
 * @cssprop [--lr-org-chart-bg=var(--lr-color-surface-container-low)] - Viewport canvas background.
 * @cssprop [--lr-org-chart-block-size=var(--lr-size-30rem)] - Preferred block size of the viewport.
 * @cssprop [--lr-org-chart-min-block-size=var(--lr-size-18rem)] - Minimum block size of the viewport.
 * @cssprop [--lr-org-chart-card-bg=var(--lr-color-surface)] - Resting card background.
 * @cssprop [--lr-org-chart-card-hover-bg] - Hovered card background; pressed cards deepen from it.
 * @cssprop [--lr-org-chart-card-border=var(--lr-color-border)] - Resting card border color.
 * @cssprop [--lr-org-chart-card-selected-bg=var(--lr-color-brand-quiet)] - Selected card background.
 * @cssprop [--lr-org-chart-card-selected-border=var(--lr-color-brand)] - Selected card border color.
 * @cssprop [--lr-org-chart-card-assistant-border=var(--lr-color-border-strong)] - Dashed border color for assistant cards.
 * @cssprop [--lr-org-chart-match-border=var(--lr-color-warning)] - Border color for search-matched cards.
 * @cssprop [--lr-org-chart-match-bg=var(--lr-color-warning-quiet)] - Fill color for search-matched cards.
 * @cssprop [--lr-org-chart-connector-color=var(--lr-color-border-strong)] - Solid hierarchy and assistant connector stroke.
 * @cssprop [--lr-org-chart-dotted-connector-color=var(--lr-color-brand)] - Dotted-line reporting connector stroke.
 * @cssprop [--lr-org-chart-control-hover-bg=var(--lr-color-brand-quiet)] - Hover fill for toolbar and toggle buttons; press derives from it.
 * @cssprop [--lr-org-chart-minimap-inline-size=var(--lr-size-12rem)] - Minimap inline size.
 * @cssprop [--lr-org-chart-minimap-block-size=var(--lr-size-8rem)] - Minimap block size.
 * @cssprop [--lr-org-chart-minimap-bg=var(--lr-color-surface)] - Minimap surface background.
 * @cssprop [--lr-org-chart-minimap-hover-bg=var(--lr-color-brand-quiet)] - Minimap hover background.
 * @cssprop [--lr-org-chart-minimap-viewport-color=var(--lr-color-brand)] - Minimap visible-viewport stroke and tint.
 * @cssprop --lr-icon-button-bg - Resting background of the toolbar and search-clear icon buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the toolbar and search-clear icon buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the toolbar and search-clear icon buttons.
 * @cssprop --lr-icon-button-border - Resting border of the toolbar and search-clear icon buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of the toolbar and search-clear icon buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of the toolbar and search-clear icon buttons.
 * @cssprop --lr-icon-button-color - Resting foreground color of the toolbar and search-clear icon buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground color of the toolbar and search-clear icon buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground color of the toolbar and search-clear icon buttons.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius)] - Corner radius of the toolbar and search-clear icon buttons.
 * @status experimental
 * @since unreleased
 */
export class LyraOrgChart extends LyraElement<LyraOrgChartEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    clear: LYRA_DEFAULT_clear,
    orgChartAssistantRole: LYRA_DEFAULT_orgChartAssistantRole,
    orgChartBranchCollapsed: LYRA_DEFAULT_orgChartBranchCollapsed,
    orgChartBranchExpanded: LYRA_DEFAULT_orgChartBranchExpanded,
    orgChartCollapseAll: LYRA_DEFAULT_orgChartCollapseAll,
    orgChartCollapseBranch: LYRA_DEFAULT_orgChartCollapseBranch,
    orgChartDescendantCount: LYRA_DEFAULT_orgChartDescendantCount,
    orgChartDottedReportTo: LYRA_DEFAULT_orgChartDottedReportTo,
    orgChartEmpty: LYRA_DEFAULT_orgChartEmpty,
    orgChartExpandAll: LYRA_DEFAULT_orgChartExpandAll,
    orgChartExpandBranch: LYRA_DEFAULT_orgChartExpandBranch,
    orgChartLabel: LYRA_DEFAULT_orgChartLabel,
    orgChartLimit: LYRA_DEFAULT_orgChartLimit,
    orgChartMinimapLabel: LYRA_DEFAULT_orgChartMinimapLabel,
    orgChartMinimapViewport: LYRA_DEFAULT_orgChartMinimapViewport,
    orgChartNodeSelected: LYRA_DEFAULT_orgChartNodeSelected,
    orgChartSearchLabel: LYRA_DEFAULT_orgChartSearchLabel,
    orgChartSearchPlaceholder: LYRA_DEFAULT_orgChartSearchPlaceholder,
    orgChartStatusActive: LYRA_DEFAULT_orgChartStatusActive,
    orgChartStatusAway: LYRA_DEFAULT_orgChartStatusAway,
    orgChartStatusBusy: LYRA_DEFAULT_orgChartStatusBusy,
    orgChartStatusOffline: LYRA_DEFAULT_orgChartStatusOffline,
    orgChartStatusOpen: LYRA_DEFAULT_orgChartStatusOpen,
    orgChartZoomAnnouncement: LYRA_DEFAULT_orgChartZoomAnnouncement,
    pdfViewerCurrentZoom: LYRA_DEFAULT_pdfViewerCurrentZoom,
    resetZoom: LYRA_DEFAULT_resetZoom,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
    zoomControls: LYRA_DEFAULT_zoomControls,
    zoomIn: LYRA_DEFAULT_zoomIn,
    zoomOut: LYRA_DEFAULT_zoomOut,
    zoomToFit: LYRA_DEFAULT_zoomToFit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['nodes', 'dottedLinks']);
  protected static override readonly identityCollectionProperties = Object.freeze(['nodes']);
  protected static override readonly immutableEventDetails = Object.freeze(['lr-select', 'lr-toggle']);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-select': Object.freeze(['node']),
    'lr-toggle': Object.freeze(['node']),
  });

  static override styles = [LyraElement.styles, srOnly, styles];

  /** Organization hierarchy nodes (nested `children`, flat `parentId`, single root, or multi-root forest). */
  @property({ attribute: false }) nodes: readonly LyraOrgChartNode[] = [];

  /** Explicit dotted-line reporting links in addition to per-node `secondaryManagerIds`. */
  @property({ attribute: false }) dottedLinks: readonly LyraOrgChartDottedLink[] = [];

  /** Layout direction: `'vertical'` (top-down, default) or `'horizontal'` (inline-start to inline-end, mirrored in RTL). */
  @property({ reflect: true, converter: verticalOrientationConverter })
  orientation: LyraOrgChartOrientation = 'vertical';

  /** Container framing treatment (`'card'` or `'plain'`). */
  @property({ reflect: true, converter: frameConverter })
  frame: LyraFrame = 'card';

  /** Selected node id (reflected to `selected-key`). */
  @property({ attribute: 'selected-key', reflect: true, converter: declaredDefaultConverter('') })
  selectedKey = '';

  /** Active search filter string highlighting matching people or roles.
   *  @default '' */
  @property({ converter: declaredDefaultConverter('') })
  get query(): string {
    return this._query;
  }
  set query(value: string) {
    if (value !== this._query) this.searchClosed = new Set();
    this._query = value;
  }
  private _query = '';

  /** Initial expanded depth when `collapsedKeys` is not explicitly set (e.g. `1` keeps roots expanded and collapses level 1+). */
  @property({ attribute: 'default-expanded-depth', converter: blankNumberConverter(undefined) })
  defaultExpandedDepth?: number;

  /** Current zoom scale (reflected to `zoom`), clamped to `[minZoom, maxZoom]`. */
  @property({ reflect: true, converter: blankNumberConverter(1) })
  zoom = 1;

  /** Minimum allowed zoom scale (attribute `min-zoom`, default `0.25`). */
  @property({ attribute: 'min-zoom', converter: blankNumberConverter(0.25) })
  minZoom = 0.25;

  /** Maximum allowed zoom scale (attribute `max-zoom`, default `2.5`). */
  @property({ attribute: 'max-zoom', converter: blankNumberConverter(2.5) })
  maxZoom = 2.5;

  /** Zoom step applied by `zoomIn()` / `zoomOut()` (attribute `zoom-step`, default `0.2`). */
  @property({ attribute: 'zoom-step', converter: blankNumberConverter(0.2) })
  zoomStep = 0.2;

  /** Maximum admitted nodes (attribute `max-nodes`, default `1000`, capped at `10000`). */
  @property({ attribute: 'max-nodes', converter: blankNumberConverter(1000) })
  maxNodes = 1000;

  /** Maximum tree depth (attribute `max-depth`, default `32`, capped at `64`). */
  @property({ attribute: 'max-depth', converter: blankNumberConverter(32) })
  maxDepth = 32;

  /** Hides the built-in zoom, fit, and expand/collapse toolbar controls. */
  @property({ type: Boolean, attribute: 'without-controls', reflect: true })
  withoutControls = false;

  /** Hides the built-in search input from the toolbar while keeping `query` filtering active. */
  @property({ type: Boolean, attribute: 'without-search', reflect: true })
  withoutSearch = false;

  /** Displays an interactive overview minimap overlay with click-to-pan navigation. */
  @property({ type: Boolean, attribute: 'with-minimap', reflect: true })
  withMinimap = false;

  /** Accessible label fallback for `role="tree"`; a host `aria-label` takes precedence. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Optional custom card body renderer `(node, context) => TemplateResult | unknown`. */
  @property({ attribute: false }) renderNode?: LyraOrgChartNodeRenderer;

  private collapsedSet: Set<string> = new Set();
  private collapsedControlled = false;
  private collapseModel?: OrgChartModel;
  private collapseDepth?: number;

  /** Currently collapsed branch keys. Assigning replaces the active collapsed set. */
  @property({ attribute: false })
  get collapsedKeys(): readonly string[] {
    return Object.freeze([...this.collapsedSet]);
  }
  set collapsedKeys(value: readonly string[]) {
    const next = new Set<string>();
    for (const key of projectStringList(value, MAX_NODES) ?? []) {
      if (key.trim()) next.add(key.trim());
    }
    this.collapsedControlled = true;
    this.collapseModel = undefined;
    const previous = this.collapsedKeys;
    // A host that turns a toggle down gets the card back where it was.
    if (this.toggledId === undefined) this.setCollapsed(next);
    else this.keepCardInPlace(() => this.setCollapsed(next));
    this.requestUpdate('collapsedKeys', previous);
  }

  /** A branch closed during a search stays closed while the set still lists it, so a host can write
   *  back the keys it read. One that left the set is open, and closing it later shows its matches. */
  private setCollapsed(next: Set<string>): void {
    this.collapsedSet = next;
    const closed = [...this.searchClosed].filter((key) => next.has(key));
    if (closed.length < this.searchClosed.size) this.searchClosed = new Set(closed);
  }

  /** Apply defaults once, even when a branch method runs before the next render. */
  private syncCollapsed(model: OrgChartModel): void {
    if (this.collapsedControlled) return;
    const depth = this.safeDefaultExpandedDepth;
    const previous = depth === this.collapseDepth ? this.collapseModel : undefined;
    if (model === previous) return;

    const next = new Set<string>();
    if (previous) {
      for (const key of this.collapsedSet) {
        if (model.byId.has(key)) next.add(key);
      }
    }
    for (const key of deriveInitialCollapsedKeys(model, depth)) {
      if (!previous?.byId.has(key)) next.add(key);
    }
    this.setCollapsed(next);
    this.collapseModel = model;
    this.collapseDepth = depth;
  }

  @state() private activeKey: string | null = null;
  @state() private panX = 0;
  @state() private panY = 0;
  @state() private failedAvatars: ReadonlySet<string> = new Set();

  @query('[part="viewport"]') private viewportEl?: HTMLElement;

  private viewportWidth = 0;
  private viewportHeight = 0;
  /** The zoom at a `fit()` that waits for the viewport to have a size. Another zoom is a newer request. */
  private fitZoom?: number | undefined;
  private readonly announcements = new AnnouncementSinkController(this);
  private readonly settled = new SettledAnnouncements((message) => this.announcements.announcePolite(message));
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot?.querySelector<HTMLElement>('[role="tree"]') ?? null,
    () => {
      return [...this.renderRoot?.querySelectorAll('[part="limit"]') ?? []];
    },
  );
  private readonly viewportObserver = new OwnedResizeObserver(this, () => this.measureViewport(true));
  /** Heights of the cards whose content needs more than the standard height. */
  @state() private cardHeights: ReadonlyMap<string, number> = new Map();
  private readonly cardObserver = new OwnedResizeObserver(this, (entries) => this.measureCards(entries));
  private readonly observedCards = new Set<HTMLElement>();
  private observedLayout?: OrgChartLayout | undefined;

  private isMounting = true;
  private lastSearchAnnouncement = '';
  private pendingZoomEmit?: number;
  /** The zoom before the change that has not been announced yet. */
  private announcedZoom?: number | undefined;
  private pendingFocusKey: string | null = null;
  private focusGeneration = 0;
  /** The card that holds focus as a render starts, and the element in it that has it. */
  private focusedBefore?: { readonly card: HTMLElement; readonly target: HTMLElement };
  private dragPan?: {
    readonly pointerId: number;
    readonly startClientX: number;
    readonly startClientY: number;
    readonly startPanX: number;
    readonly startPanY: number;
    readonly dirSign: 1 | -1;
    readonly orientation: LyraOrgChartOrientation;
    readonly card: OrgChartPositionedNode | undefined;
    moved: boolean;
  };
  private readonly panClickKey = nextId('org-chart-pan');
  private disarmPanClick?: () => void;
  /** Swallows the click a finished pan synthesises before any card, link or button content sees it. */
  private readonly panClickGuard = {
    capture: true,
    handleEvent: (event: Event): void => { consumeSuppressedClick(event, this.panClickKey); },
  };
  /** Branches closed while a search holds them open; a new query reveals its matches again. */
  private searchClosed: ReadonlySet<string> = new Set();
  /** The zoom and the layout that the current pan belongs to. */
  private panZoom?: number;
  private panLayout?: OrgChartLayout;
  /** Whether the first view was placed, by the initial root placement or by any pan. */
  private viewPlaced = false;
  /** The branch toggled last. Its card keeps its place on screen while the layout around it changes. */
  private toggledId?: string;
  /** The layout that the pan belongs to; new people can already have another one. */
  private placedLayout?: OrgChartLayout;

  private readonly modelMemo = createInputMemo(
    (
      nodes: readonly unknown[],
      dottedLinks: readonly unknown[],
      maxNodes: number,
      maxDepth: number,
    ): OrgChartModel => normalizeOrgChartModel(nodes, dottedLinks, maxNodes, maxDepth),
  );

  private readonly searchMemo = createInputMemo(
    (model: OrgChartModel, collapsed: ReadonlySet<string>, query: string, closed: ReadonlySet<string>) =>
      computeSearchAndCollapsed(model, collapsed, query, closed),
  );

  private readonly layoutMemo = createInputMemo(
    (
      model: OrgChartModel,
      collapsed: ReadonlySet<string>,
      orientation: LyraOrgChartOrientation,
      heights: ReadonlyMap<string, number>,
    ): OrgChartLayout => computeOrgChartLayout(model, collapsed, orientation, DEFAULT_LAYOUT_METRICS, heights),
  );

  constructor() {
    super();
    repairControlFocusOnUpdate(this, () => [
      this.renderRoot.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]'),
      this.renderRoot.querySelector<HTMLElement>('[part="search-input"]'),
      this.renderRoot.querySelector<HTMLElement>('[part="zoom-reset"]'),
    ]);
  }

  /** Number of nodes matching the current non-empty `query` (`0` when `query` is blank). */
  get matchCount(): number {
    return this.searchState.matches.size;
  }

  /** Whether input normalization omitted malformed, duplicate, cyclic, over-depth, or over-limit nodes. */
  get dataTruncated(): boolean {
    return this.model.truncated || this.omittedNodes > 0;
  }

  /** Nodes that the collection limit left out before the model saw them. */
  private get omittedNodes(): number {
    const limit = publicCollectionTruncation(this, 'nodes');
    return limit ? limit.source - limit.retained : 0;
  }

  private get safeMaxNodes(): number {
    return Math.max(1, finiteCount(this.maxNodes, 1000, MAX_NODES));
  }

  private get safeMaxDepth(): number {
    return finiteInteger(this.maxDepth, 32, 1, 64);
  }

  private get safeMinZoom(): number {
    return finiteRange(this.minZoom, 0.25, 0.1, 4);
  }

  private get safeMaxZoom(): number {
    return finiteRange(this.maxZoom, 2.5, this.safeMinZoom, 8);
  }

  private get safeZoomStep(): number {
    return finiteRange(this.zoomStep, 0.2, 0.05, 1);
  }

  private get safeZoom(): number {
    return finiteRange(this.zoom, 1, this.safeMinZoom, this.safeMaxZoom);
  }

  private get safeDefaultExpandedDepth(): number | undefined {
    return this.defaultExpandedDepth === undefined
      ? undefined
      : finiteInteger(this.defaultExpandedDepth, 0, 0, 64);
  }

  private get model(): OrgChartModel {
    return this.modelMemo(
      this.nodes as readonly unknown[],
      this.dottedLinks as readonly unknown[],
      this.safeMaxNodes,
      this.safeMaxDepth,
    );
  }

  private get searchState(): { readonly effectiveCollapsed: ReadonlySet<string>; readonly matches: ReadonlySet<string> } {
    return this.searchMemo(this.model, this.collapsedSet, this.query, this.searchClosed);
  }

  private get layout(): OrgChartLayout {
    return this.layoutMemo(this.model, this.searchState.effectiveCollapsed, this.orientation, this.cardHeights);
  }

  private get effectiveViewportWidth(): number {
    return this.viewportWidth > 0 ? this.viewportWidth : DEFAULT_VIEWPORT_WIDTH;
  }

  private get effectiveViewportHeight(): number {
    return this.viewportHeight > 0 ? this.viewportHeight : DEFAULT_VIEWPORT_HEIGHT;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.viewportEl) this.viewportObserver.observe(this.viewportEl);
    this.cardObserver.resume();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.cancelPointerPan();
    this.viewportObserver.disconnect();
    this.cardObserver.disconnect();
    this.pendingZoomEmit = undefined;
    this.announcedZoom = undefined;
    this.focusGeneration += 1;
    this.pendingFocusKey = null;
    this.disarmPanClick?.();
    this.disarmPanClick = undefined;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.hostDescription.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);

    const clampedZoom = this.safeZoom;
    if (clampedZoom !== this.zoom) {
      if (this.fitZoom === this.zoom) this.fitZoom = clampedZoom;
      this.zoom = clampedZoom;
    }

    const model = this.model;
    this.syncCollapsed(model);
    if (changed.has('nodes') || changed.has('defaultExpandedDepth') || changed.has('maxNodes') || changed.has('maxDepth')) {
      if (this.failedAvatars.size > 0) this.failedAvatars = new Set();
    }

    if (changed.has('selectedKey') && this.selectedKey && model.byId.has(this.selectedKey)) {
      const selected = model.byId.get(this.selectedKey)!;
      if (!selected.disabled) this.activeKey = selected.id;
    }

    // The keys act on the focused person, so the tab stop stays there whatever changes around it.
    this.focusedBefore = this.pendingFocusKey ? undefined : this.focusedCard();
    const focusedKey = this.focusedBefore?.card.dataset['nodeId'];
    if (focusedKey && model.byId.get(focusedKey)?.disabled === false) this.activeKey = focusedKey;

    this.ensureValidActiveKey();
    // A branch often gets its people once it is opened.
    if (changed.has('nodes') && this.toggledId !== undefined) this.keepCardInPlace(() => {});
    this.placedLayout = this.layout;
    this.keepView();

    if (!this.isMounting && changed.has('query')) {
      this.announceSearchCount();
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (!isServer && this.viewportEl) {
      this.viewportObserver.observe(this.viewportEl);
      this.measureViewport(false);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const wasMounting = this.isMounting;
    this.isMounting = false;

    if (!isServer && this.viewportEl) {
      this.viewportObserver.observe(this.viewportEl);
      this.measureViewport(false);
    }

    if (!isServer) this.observeCards();

    if (!this.viewPlaced) this.scheduleAfterUpdate(() => this.placeInitialView(), 'initial-view');

    this.restoreCardFocus();

    const pendingFocus = this.pendingFocusKey;
    if (pendingFocus) {
      this.pendingFocusKey = null;
      const gen = this.focusGeneration;
      this.scheduleAfterUpdate(() => {
        if (gen !== this.focusGeneration) return;
        this.centerOnNode(pendingFocus);
        this.focusCardElement(pendingFocus);
        this.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }, 'focus-node');
    }

    const zoomToEmit = this.pendingZoomEmit;
    this.pendingZoomEmit = undefined;
    if (!wasMounting && this.isConnected && zoomToEmit !== undefined && zoomToEmit === this.zoom) {
      this.settled.after(
        'zoom',
        () => this.emit('lr-zoom-change', { zoom: zoomToEmit }),
        // A zoom that a listener asked for through a method has its own event, and is spoken then.
        () => this.pendingZoomEmit === undefined && this.safeZoom !== this.announcedZoom
          ? this.localize('orgChartZoomAnnouncement', undefined, {
              percent: this.formatLocaleNumber(Math.round(this.safeZoom * 100)),
            })
          : undefined,
      );
    }
    if (this.pendingZoomEmit === undefined) this.announcedZoom = undefined;
  }

  // ---- Public methods -------------------------------------------------------------------------

  /** Expands all ancestors of `key`, centers the viewport on that node, and focuses its treeitem. */
  focusNode(key: string): boolean {
    const normalized = typeof key === 'string' ? key.trim() : '';
    const entry = normalized ? this.model.byId.get(normalized) : undefined;
    if (!entry || entry.disabled) return false;

    this.focusGeneration += 1;
    this.pendingFocusKey = null;
    const wasCollapsed = ancestorsOfNode(this.model, entry.id).some((id) => this.collapsedSet.has(id));
    this.expandTo(entry.id);
    this.activeKey = entry.id;
    this.centerOnNode(entry.id);

    const card = this.cardElement(entry.id);
    if (card && !wasCollapsed && isRovingTargetAvailable(card, this)) {
      card.focus({ preventScroll: true });
      this.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else {
      this.pendingFocusKey = entry.id;
      this.requestUpdate();
    }
    return true;
  }

  /** Expands every parent branch in the chart. */
  expandAll(): void {
    this.syncCollapsed(this.model);
    if (this.collapsedSet.size === 0) return;
    this.setCollapsed(new Set());
    this.requestUpdate('collapsedKeys');
  }

  /** Collapses every parent branch in the chart, also those that a search holds open. */
  collapseAll(): void {
    this.syncCollapsed(this.model);
    const next = new Set<string>();
    for (const entry of this.model.ordered) {
      if (entry.children.length > 0) next.add(entry.id);
    }
    this.collapsedSet = next;
    this.searchClosed = next;
    this.ensureValidActiveKey();
    this.requestUpdate('collapsedKeys');
  }

  /** Expands every ancestor along the path to `key`. Returns `false` when `key` is absent. */
  expandTo(key: string): boolean {
    const normalized = typeof key === 'string' ? key.trim() : '';
    if (!normalized || !this.model.byId.has(normalized)) return false;
    this.syncCollapsed(this.model);
    const ancestors = ancestorsOfNode(this.model, normalized);
    let changed = false;
    const next = new Set(this.collapsedSet);
    for (const ancestorId of ancestors) {
      if (next.delete(ancestorId)) changed = true;
    }
    if (changed) {
      this.setCollapsed(next);
      this.requestUpdate('collapsedKeys');
    }
    return true;
  }

  /** Raises `zoom` by one `zoomStep`, clamped to `maxZoom`. */
  zoomIn(): void {
    this.applyZoom(this.safeZoom + this.safeZoomStep, true);
  }

  /** Lowers `zoom` by one `zoomStep`, clamped to `minZoom`. */
  zoomOut(): void {
    this.applyZoom(this.safeZoom - this.safeZoomStep, true);
  }

  /** Resets `zoom` to `1` (within `[minZoom, maxZoom]`) and returns to the opening view: the start edge, or the
   *  first root centered when a wide (`horizontal`: tall) chart would leave it cut off. */
  resetZoom(): void {
    this.cancelPointerPan();
    this.syncCollapsed(this.model);
    this.applyZoom(1, false, null);
    this.fitZoom = undefined;
    this.viewPlaced = false;
    this.panX = 0;
    this.panY = 0;
    this.placeInitialView();
  }

  /** Fits the entire visible layout inside the viewport and centers it. */
  fit(): void {
    this.cancelPointerPan();
    this.syncCollapsed(this.model);
    const layout = this.layout;
    if (layout.width <= 0 || layout.height <= 0) return;
    const viewport = this.isConnected ? this.viewportEl : null;
    this.viewPlaced = Boolean(viewport?.clientWidth && viewport.clientHeight);
    this.fitZoom = this.viewPlaced ? undefined : this.zoom;
    if (!this.viewPlaced) return;
    this.measureViewport(false);
    const vw = this.effectiveViewportWidth;
    const vh = this.effectiveViewportHeight;
    const pad = DEFAULT_LAYOUT_METRICS.padding;
    const availW = Math.max(1, vw - pad);
    const availH = Math.max(1, vh - pad);
    const rawScale = Math.min(availW / layout.width, availH / layout.height, 1);
    const nextZoom = Math.round(finiteRange(rawScale, 1, this.safeMinZoom, this.safeMaxZoom) * 100) / 100;
    this.panX = Math.round((vw - layout.width * nextZoom) / 2);
    this.panY = Math.round((vh - layout.height * nextZoom) / 2);
    this.applyZoom(nextZoom, false, null);
  }

  /** Focuses the active roving treeitem card. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    const target = this.activeKey ? this.cardElement(this.activeKey) : null;
    target?.focus(options);
  }

  /** Blurs the active treeitem card. */
  override blur(): void {
    const target = this.activeKey ? this.cardElement(this.activeKey) : null;
    target?.blur();
  }

  /** Activates the active treeitem card. */
  override click(): void {
    if (deferClick(this)) return;
    const target = this.activeKey ? this.cardElement(this.activeKey) : null;
    target?.click();
  }

  // ---- Internal helpers -----------------------------------------------------------------------

  private measureViewport(notify: boolean): void {
    const viewport = this.viewportEl;
    if (!viewport) return;
    const w = viewport.clientWidth;
    const h = viewport.clientHeight;
    const changed = (w > 0 && w !== this.viewportWidth) || (h > 0 && h !== this.viewportHeight);
    if (changed) this.cancelPointerPan();
    if (w > 0) this.viewportWidth = w;
    if (h > 0) this.viewportHeight = h;
    if (notify && changed && this.withMinimap) this.requestUpdate();
    if (!notify) return;
    this.placeInitialView();
    this.leaveEmptyView();
  }

  /** Watches the cards of a new layout. */
  private observeCards(): void {
    if (this.observedLayout === this.layout) return;
    this.observedLayout = this.layout;
    const cards = new Set(this.renderRoot.querySelectorAll<HTMLElement>('[role="treeitem"][data-node-id]'));
    for (const card of this.observedCards) {
      if (cards.has(card)) continue;
      this.cardObserver.unobserve(card);
      this.observedCards.delete(card);
    }
    for (const card of cards) {
      if (this.observedCards.has(card)) continue;
      this.observedCards.add(card);
      this.cardObserver.observe(card);
    }
  }

  /** Makes room for cards that are taller than the standard height, such as custom content. */
  private measureCards(entries: readonly ResizeObserverEntry[]): void {
    const heights = new Map(this.cardHeights);
    let changed = false;
    for (const { target } of entries) {
      const id = (target as HTMLElement).dataset['nodeId'];
      const height = (target as HTMLElement).offsetHeight;
      if (!id || height === 0) continue;
      const measured = height > DEFAULT_LAYOUT_METRICS.cardHeight ? height : undefined;
      if (heights.get(id) === measured) continue;
      changed = true;
      if (measured === undefined) heights.delete(id);
      else heights.set(id, measured);
    }
    if (!changed) return;
    for (const id of heights.keys()) if (!this.model.byId.has(id)) heights.delete(id);
    this.keepCardInPlace(() => { this.cardHeights = heights; });
  }

  /** The branch toggled last, or else the first card in view, stays where it is while `change` moves the others. */
  private keepCardInPlace(change: () => void): void {
    const from = this.placedLayout ?? this.layout;
    const toggled = this.toggledId === undefined ? undefined : from.byId.get(this.toggledId);
    const anchor = !this.viewPlaced ? undefined
      : toggled && this.isInView(toggled, false) ? toggled
      : from.nodes.find((placed) => this.isInView(placed, false));
    change();
    this.placedLayout = this.layout;
    const moved = anchor && this.layout.byId.get(anchor.entry.id);
    if (!moved || (moved.x === anchor.x && moved.y === anchor.y)) return;
    this.cancelPointerPan();
    const zoom = this.safeZoom;
    this.setPan(this.panX - (moved.x - anchor.x) * zoom, this.panY - (moved.y - anchor.y) * zoom, zoom);
  }

  /** Centers the first root across the chart when the first measured view would leave it cut off. */
  private placeInitialView(): void {
    const firstRoot = this.model.roots[0];
    const root = firstRoot && this.layout.byId.get(firstRoot.id);
    if (this.viewPlaced || !root || this.viewportWidth <= 0 || this.viewportHeight <= 0) return;
    if (this.fitZoom === this.zoom) {
      this.fit();
      return;
    }
    this.fitZoom = undefined;
    this.viewPlaced = true;
    const zoom = this.safeZoom;
    if (this.orientation === 'vertical') {
      if ((root.x + root.width) * zoom <= this.viewportWidth) return;
      this.setPan(this.viewportWidth / 2 - (root.x + root.width / 2) * zoom, 0, zoom);
    } else {
      if ((root.y + root.height) * zoom <= this.viewportHeight) return;
      this.setPan(0, this.viewportHeight / 2 - (root.y + root.height / 2) * zoom, zoom);
    }
  }

  private cardElements(): ReadonlyMap<string, HTMLElement> {
    const cards = new Map<string, HTMLElement>();
    if (!this.hasUpdated) return cards;
    for (const card of this.renderRoot.querySelectorAll<HTMLElement>('[role="treeitem"][data-node-id]')) {
      const id = card.dataset['nodeId']!;
      if (!cards.has(id)) cards.set(id, card);
    }
    return cards;
  }

  private cardElement(id: string): HTMLElement | null {
    return this.cardElements().get(id) ?? null;
  }

  private focusedCard(): { readonly card: HTMLElement; readonly target: HTMLElement } | undefined {
    if (!this.hasUpdated) return undefined;
    const target = (this.renderRoot as ShadowRoot).activeElement as HTMLElement | null;
    const card = target?.closest<HTMLElement>('[role="treeitem"][data-node-id]');
    return target && card ? { card, target } : undefined;
  }

  /** Moving a card in the document drops its focus. A removed or disabled card passes it to the tab stop. */
  private restoreCardFocus(): void {
    const before = this.focusedBefore;
    this.focusedBefore = undefined;
    if (!before || this.pendingFocusKey || !this.isConnected) return;
    const { card, target } = before;
    const { body, documentElement } = this.ownerDocument;
    const active = activeFocusFromHost(this);
    const lost = active === null || active === body || active === documentElement;
    if (card.isConnected && card.getAttribute('aria-disabled') !== 'true') {
      if (lost) (target.isConnected ? target : card).focus({ preventScroll: true });
    } else if (lost || active === card) {
      if (this.activeKey) this.focusCardElement(this.activeKey);
      else this.renderRoot.querySelector<HTMLElement>('[part="search-input"]')?.focus({ preventScroll: true });
    }
  }

  private focusCardElement(id: string): void {
    const card = this.cardElement(id);
    // The chart moves its own view. A browser scroll would add an offset that no pan knows about.
    if (card && isRovingTargetAvailable(card, this)) card.focus({ preventScroll: true });
  }

  /** Tells whether the keys can go to a person. It looks the cards up once, so use it before the next render. */
  private navigable(): (id: string) => boolean {
    let cards: ReadonlyMap<string, HTMLElement> | undefined;
    return (id) => {
      const entry = this.model.byId.get(id);
      if (!entry || entry.disabled) return false;
      // The record says whether the person is disabled; before a render the card can still show the old state.
      const el = (cards ??= this.cardElements()).get(id);
      return el ? isRovingTargetFocusable(el, this) : true;
    };
  }

  private ensureValidActiveKey(): void {
    const visible = collectVisibleEntries(this.model, this.searchState.effectiveCollapsed);
    const navigable = this.navigable();
    if (
      this.activeKey &&
      visible.some((entry) => entry.id === this.activeKey && navigable(entry.id))
    ) {
      return;
    }
    const firstNavigable = visible.find((entry) => navigable(entry.id));
    this.activeKey = firstNavigable ? firstNavigable.id : null;
  }

  private clampPan(x: number, y: number, zoom: number): { readonly x: number; readonly y: number } {
    const layout = this.layout;
    const vw = this.effectiveViewportWidth;
    const vh = this.effectiveViewportHeight;
    const scaledW = layout.width * zoom;
    const scaledH = layout.height * zoom;
    const minX = Math.min(PAN_MARGIN_PX - scaledW, vw - scaledW - PAN_MARGIN_PX);
    const maxX = Math.max(vw - PAN_MARGIN_PX, PAN_MARGIN_PX);
    const minY = Math.min(PAN_MARGIN_PX - scaledH, vh - scaledH - PAN_MARGIN_PX);
    const maxY = Math.max(vh - PAN_MARGIN_PX, PAN_MARGIN_PX);
    return {
      x: finiteRange(x, 0, minX, maxX),
      y: finiteRange(y, 0, minY, maxY),
    };
  }

  private setPan(x: number, y: number, zoom = this.safeZoom): void {
    this.viewPlaced = true;
    const clamped = this.clampPan(x, y, zoom);
    this.panX = Math.round(clamped.x);
    this.panY = Math.round(clamped.y);
  }

  private centerOnNode(id: string): void {
    const placed = this.layout.byId.get(id);
    if (!placed) return;
    const zoom = this.safeZoom;
    this.cancelPointerPan();
    const cx = placed.x + placed.width / 2;
    const cy = placed.y + placed.height / 2;
    this.setPan(this.effectiveViewportWidth / 2 - cx * zoom, this.effectiveViewportHeight / 2 - cy * zoom, zoom);
  }

  /** Whether the card is inside the viewport: wholly, or with any part of it. */
  private isInView({ x, y, width, height }: OrgChartPositionedNode, wholly: boolean): boolean {
    const zoom = this.safeZoom;
    const left = x * zoom + this.panX;
    const top = y * zoom + this.panY;
    const right = left + width * zoom;
    const bottom = top + height * zoom;
    const vw = this.effectiveViewportWidth;
    const vh = this.effectiveViewportHeight;
    return wholly
      ? left >= 0 && top >= 0 && right <= vw && bottom <= vh
      : right > 0 && bottom > 0 && left < vw && top < vh;
  }

  /** Follows a `zoom` written by the application and keeps a changed chart in view. */
  private keepView(): void {
    const { zoom, layout, panZoom, panLayout } = this;
    if (this.dragPan) this.checkPointerPan(layout, this.effectiveDirection === 'rtl');
    this.panZoom = zoom;
    this.panLayout = layout;
    if (!this.viewPlaced || this.dragPan) return;
    if (panZoom !== undefined && panZoom !== zoom) this.anchorPan(panZoom, zoom);
    if (layout !== panLayout) this.leaveEmptyView();
  }

  /** Centers the active card when the chart or the viewport changed so that no card is in view. */
  private leaveEmptyView(): void {
    const { nodes } = this.layout;
    if (!this.viewPlaced || this.dragPan || nodes.some((placed) => this.isInView(placed, false))) return;
    const target = this.activeKey ?? nodes[0]?.entry.id;
    if (target) this.centerOnNode(target);
  }

  /** Keeps the content at `anchor` (the viewport centre by default) in place while the zoom changes. */
  private anchorPan(from: number, to: number, anchor?: { readonly x: number; readonly y: number }): void {
    this.cancelPointerPan();
    const { x, y } = anchor ?? { x: this.effectiveViewportWidth / 2, y: this.effectiveViewportHeight / 2 };
    this.setPan(x - ((x - this.panX) / from) * to, y - ((y - this.panY) / from) * to, to);
  }

  /** `anchor` null leaves the pan to the caller. */
  private applyZoom(target: number, quantize: boolean, anchor?: { readonly x: number; readonly y: number } | null): void {
    const min = this.safeMinZoom;
    const max = this.safeMaxZoom;
    const step = this.safeZoomStep;
    const current = this.safeZoom;
    const stepped = quantize ? Math.round(Math.round(target / step) * step * 100) / 100 : Math.round(target * 100) / 100;
    const next = Math.min(max, Math.max(min, finiteNumber(stepped, current)));
    if (next === current) return;

    if (anchor !== null) this.anchorPan(current, next, anchor);
    this.panZoom = next;
    if (this.isConnected) {
      this.announcedZoom ??= current;
      this.pendingZoomEmit = next;
    }
    this.zoom = next;
  }

  private toggleBranch(id: string): void {
    const entry = this.model.byId.get(id);
    if (!entry || entry.children.length === 0 || entry.disabled) return;
    const next = new Set(this.collapsedSet);
    const closed = new Set(this.searchClosed);
    // The displayed state decides: a search shows a collapsed branch open when it holds a match.
    const willExpand = this.searchState.effectiveCollapsed.has(id);
    if (willExpand) {
      next.delete(id);
      closed.delete(id);
    } else {
      next.add(id);
      closed.add(id);
    }
    this.toggledId = id;
    this.keepCardInPlace(() => {
      this.collapsedSet = next;
      this.searchClosed = closed;
    });
    this.ensureValidActiveKey();
    this.requestUpdate('collapsedKeys');
    this.settled.after(
      `branch:${id}`,
      () => this.emit('lr-toggle', { key: entry.id, expanded: willExpand, node: entry.node }),
      () => this.searchState.effectiveCollapsed.has(id) === willExpand
        ? undefined
        : this.localize(willExpand ? 'orgChartBranchExpanded' : 'orgChartBranchCollapsed', undefined, {
            name: entry.name,
          }),
    );
  }

  /** Reports branches that changed together, after all of them did: a listener may write `collapsedKeys`. */
  private emitToggles(ids: Iterable<string>, expanded: boolean): void {
    for (const id of ids) {
      const entry = this.model.byId.get(id);
      if (entry?.children.length) this.emit('lr-toggle', { key: entry.id, expanded, node: entry.node });
    }
  }

  private onExpandAllClick = (): void => {
    const opened = this.collapsedSet;
    this.expandAll();
    this.emitToggles(opened, true);
  };

  private onCollapseAllClick = (): void => {
    const { effectiveCollapsed } = this.searchState;
    this.collapseAll();
    this.emitToggles([...this.collapsedSet].filter((id) => !effectiveCollapsed.has(id)), false);
    // A listener that stored the branches one at a time must not reopen the matches of a search.
    this.searchClosed = this.collapsedSet;
  };

  private selectNode(id: string): void {
    const entry = this.model.byId.get(id);
    if (!entry || entry.disabled) return;
    this.activeKey = entry.id;
    this.selectedKey = entry.id;
    this.settled.after(
      'selection',
      () => this.emit('lr-select', { key: entry.id, node: entry.node }),
      () => {
        const selected = this.model.byId.get(this.selectedKey);
        return selected && !selected.disabled
          ? this.localize('orgChartNodeSelected', undefined, { name: selected.name })
          : undefined;
      },
    );
  }

  private announceSearchCount(): void {
    const trimmed = this.query.trim();
    if (!trimmed) {
      this.lastSearchAnnouncement = '';
      return;
    }
    const count = this.searchState.matches.size;
    const token = `${trimmed}:${count}`;
    if (token === this.lastSearchAnnouncement) return;
    this.lastSearchAnnouncement = token;
    const message =
      count === 0
        ? this.localize('viewerSearchNoMatches')
        : this.localize('viewerSearchMatchCount', undefined, {
            count: this.formatLocaleNumber(count),
            pluralCount: count,
          });
    this.announcements.announcePolite(message);
  }

  private onAvatarError(id: string, src: string): void {
    const key = `${id}\0${src}`;
    if (this.failedAvatars.has(key)) return;
    const next = new Set(this.failedAvatars);
    next.add(key);
    this.failedAvatars = next;
  }

  // ---- Input event handlers -------------------------------------------------------------------

  private onSearchInput = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement;
    this.query = input.value;
    const matchCount = this.searchState.matches.size;
    this.emit('lr-search-change', { query: this.query, matchCount });
  };

  private onSearchClear = (): void => {
    this.query = '';
    this.emit('lr-search-change', { query: '', matchCount: 0 });
    this.renderRoot.querySelector<HTMLInputElement>('[part="search-input"]')?.focus();
  };

  /** The control of a custom card body, or the card's own toggle, that the event came from. */
  private controlInCard(event: Event): Element | null {
    return nestedInteractiveTarget(event, (target) =>
      target === this.viewportEl ||
      ((target as Partial<HTMLElement>).dataset?.['nodeId'] !== undefined &&
        (target as Element).getAttribute('role') === 'treeitem'));
  }

  private onCardClick = (entry: OrgChartEntry, event: MouseEvent): void => {
    if (entry.disabled || event.defaultPrevented || this.controlInCard(event)) return;
    this.selectNode(entry.id);
    this.focusCardElement(entry.id);
  };

  private onCardFocus = (entry: OrgChartEntry): void => {
    if (entry.disabled) return;
    this.activeKey = entry.id;
    // Only the keyboard can reach a card that is out of view.
    const placed = this.layout.byId.get(entry.id);
    if (placed && !this.isInView(placed, false)) this.centerOnNode(entry.id);
  };

  /** Turns a scroll the browser made for focus, or for a text search, into a pan. */
  private onViewportScroll = (event: Event): void => {
    const viewport = event.currentTarget as HTMLElement;
    const { scrollLeft, scrollTop } = viewport;
    if (scrollLeft === 0 && scrollTop === 0) return;
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
    const focused = this.focusedCard()?.card;
    const placed = focused && this.layout.byId.get(focused.dataset['nodeId']!);
    this.cancelPointerPan();
    if (!placed) this.setPan(this.panX - scrollLeft * (this.effectiveDirection === 'rtl' ? -1 : 1), this.panY - scrollTop);
    else if (!this.isInView(placed, true)) this.centerOnNode(placed.entry.id);
  };

  private onToggleClick = (entry: OrgChartEntry, event: MouseEvent): void => {
    event.stopPropagation();
    this.toggleBranch(entry.id);
  };

  private onTreeKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
    const control = this.controlInCard(event);
    if (control) {
      // The toggle keeps focus after a mouse click, so the arrow keys still work from it.
      const ownToggle = control.closest('.card-footer') !== null && control.matches('[part="toggle"]');
      if (!ownToggle || event.key === 'Enter' || event.key === ' ') return;
    }

    // Zoom shortcuts on the tree surface.
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      this.zoomIn();
      return;
    }
    if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      this.zoomOut();
      return;
    }
    if (event.key === '0') {
      event.preventDefault();
      this.resetZoom();
      return;
    }

    const card = (event.target as Element).closest<HTMLElement>('[role="treeitem"][data-node-id]');
    const currentId = card?.dataset['nodeId'] ?? this.activeKey;
    if (!currentId) return;
    const visible = collectVisibleEntries(this.model, this.searchState.effectiveCollapsed);
    const action = resolveOrgChartTreeKey({
      key: event.key,
      currentId,
      orientation: this.orientation,
      isRtl: this.effectiveDirection === 'rtl',
      model: this.model,
      collapsed: this.searchState.effectiveCollapsed,
      visible,
      isNavigable: this.navigable(),
    });
    if (!action) return;

    event.preventDefault();
    switch (action.type) {
      case 'focus':
        this.activeKey = action.id;
        this.centerOnNode(action.id);
        this.focusCardElement(action.id);
        break;
      case 'select':
        this.selectNode(action.id);
        break;
      case 'expand':
      case 'collapse':
        this.toggleBranch(action.id);
        break;
      case 'expand-siblings': {
        const next = new Set(this.collapsedSet);
        for (const id of action.ids) next.delete(id);
        this.toggledId = currentId;
        this.keepCardInPlace(() => this.setCollapsed(next));
        this.requestUpdate('collapsedKeys');
        this.emitToggles(action.ids, true);
        break;
      }
    }
  };

  private onViewportPointerDown = (event: PointerEvent): void => {
    if (event.defaultPrevented || event.button !== 0 || this.dragPan) return;
    const target = event.target as Element | null;
    if (target?.closest('[part="minimap"], [part="toggle"]')) return;
    // A drag inside a text field selects its text.
    if (this.controlInCard(event)?.matches(TEXT_FIELD_SELECTOR)) return;
    // Capture waits for the drag threshold: a captured press sends its click to the viewport, never
    // to the card, link or button under the pointer.
    const id = target?.closest<HTMLElement>('[role="treeitem"][data-node-id]')?.dataset['nodeId'];
    this.dragPan = {
      card: id ? this.layout.byId.get(id) : undefined,
      orientation: this.orientation,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startPanX: this.panX,
      startPanY: this.panY,
      dirSign: this.effectiveDirection === 'rtl' ? -1 : 1,
      moved: false,
    };
  };

  private onViewportPointerMove = (event: PointerEvent): void => {
    const pan = this.dragPan;
    if (!pan || pan.pointerId !== event.pointerId) return;
    const dx = event.clientX - pan.startClientX;
    const dy = event.clientY - pan.startClientY;
    if (!pan.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      pan.moved = true;
      const viewport = event.currentTarget as HTMLElement;
      capturePointer(viewport, event.pointerId);
      viewport.setAttribute('data-panning', '');
    }
    if (!pan.moved) return;
    this.setPan(pan.startPanX + dx * pan.dirSign, pan.startPanY + dy);
  };

  /** A press that leaves before the threshold keeps its drag, so its release is never missed. */
  private onViewportPointerLeave = (event: PointerEvent): void => {
    if (this.dragPan?.pointerId === event.pointerId) {
      capturePointer(event.currentTarget as HTMLElement, event.pointerId);
    }
  };

  private onViewportPointerEnd = (event: PointerEvent): void => {
    const pan = this.dragPan;
    if (!pan || pan.pointerId !== event.pointerId) return;
    if (pan.moved && event.type === 'pointerup') {
      // A release can precede both the next render and the resize notification.
      this.measureViewport(false);
      if (this.isUpdatePending) this.syncCollapsed(this.model);
      this.checkPointerPan(this.layout, isRtl(this));
      if (!this.dragPan) return;
      const view = this.ownerDocument.defaultView;
      if (view) this.disarmPanClick = armClickSuppression(view, this.panClickKey);
    }
    this.endPointerPan();
  };

  private checkPointerPan(layout: OrgChartLayout, rtl: boolean): void {
    const pan = this.dragPan;
    if (!pan) return;
    // Live changes to other people can leave the canvas and the pressed card in place.
    const card = pan.card;
    const current = card && layout.byId.get(card.entry.id);
    const cardChanged = card && (!current || current.x !== card.x || current.y !== card.y ||
      current.width !== card.width || current.height !== card.height);
    if (
      !layout.nodes.length || cardChanged || this.panZoom !== this.zoom || pan.orientation !== this.orientation ||
      pan.dirSign !== (rtl ? -1 : 1) ||
      layout.width !== this.panLayout?.width || layout.height !== this.panLayout?.height
    ) {
      this.cancelPointerPan();
    }
  }

  /** Restore the pre-drag view before another operation positions the chart. */
  private cancelPointerPan(): void {
    const pan = this.dragPan;
    if (!pan) return;
    this.panX = pan.startPanX;
    this.panY = pan.startPanY;
    this.endPointerPan();
  }

  private endPointerPan(): void {
    const pan = this.dragPan;
    if (!pan) return;
    this.dragPan = undefined;
    const viewport = this.viewportEl;
    if (viewport) {
      viewport.removeAttribute('data-panning');
      releasePointer(viewport, pan.pointerId);
    }
  }

  @eventOptions({ passive: false })
  private onViewportWheel(event: WheelEvent): void {
    const viewport = event.currentTarget as HTMLElement;
    if (event.ctrlKey || event.metaKey) {
      const delta = wheelZoomDelta(event, viewport.clientHeight);
      if (delta === 0) return;
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const isRtl = this.effectiveDirection === 'rtl';
      const anchorX = isRtl ? rect.right - event.clientX : event.clientX - rect.left;
      const anchorY = event.clientY - rect.top;
      this.applyZoom(this.safeZoom * wheelZoomFactor(delta), false, { x: anchorX, y: anchorY });
      return;
    }
    const { x, y } = wheelPanDelta(event, viewport.clientWidth, viewport.clientHeight);
    if (x === 0 && y === 0) return;
    event.preventDefault();
    this.cancelPointerPan();
    const dirSign = this.effectiveDirection === 'rtl' ? -1 : 1;
    this.setPan(this.panX - x * dirSign, this.panY - y);
  }

  private onMinimapClick = (event: MouseEvent): void => {
    const svgEl = event.currentTarget as SVGSVGElement;
    const layout = this.layout;
    const rect = svgEl.getBoundingClientRect();
    if (layout.width <= 0 || layout.height <= 0 || rect.width <= 0 || rect.height <= 0) return;

    const isRtl = this.effectiveDirection === 'rtl';
    // `xMidYMid meet` scales both axes alike and centers the drawing between two empty bands.
    const scale = Math.min(rect.width / layout.width, rect.height / layout.height);
    const offsetX = (isRtl ? rect.right - event.clientX : event.clientX - rect.left) - (rect.width - layout.width * scale) / 2;
    const offsetY = event.clientY - rect.top - (rect.height - layout.height * scale) / 2;
    const contentX = finiteRange(offsetX / scale, layout.width / 2, 0, layout.width);
    const contentY = finiteRange(offsetY / scale, layout.height / 2, 0, layout.height);
    this.cancelPointerPan();
    const zoom = this.safeZoom;
    this.setPan(this.effectiveViewportWidth / 2 - contentX * zoom, this.effectiveViewportHeight / 2 - contentY * zoom, zoom);
  };

  // ---- Rendering ------------------------------------------------------------------------------

  private localizedStatus(status: LyraOrgChartNodeStatus): string {
    switch (status) {
      case 'active': return this.localize('orgChartStatusActive');
      case 'away': return this.localize('orgChartStatusAway');
      case 'busy': return this.localize('orgChartStatusBusy');
      case 'offline': return this.localize('orgChartStatusOffline');
      case 'open': return this.localize('orgChartStatusOpen');
    }
  }

  private formatDescendantCount(count: number): string {
    return this.localize('orgChartDescendantCount', undefined, {
      count: this.formatLocaleNumber(count),
      pluralCount: count,
    });
  }

  private cardAssistiveSuffix(entry: OrgChartEntry): string {
    const segments: string[] = [];
    if (entry.descendantCount > 0) segments.push(this.formatDescendantCount(entry.descendantCount));
    const dottedManagers = this.model.dottedManagersByTarget.get(entry.id);
    if (dottedManagers?.length) {
      for (const { name, label } of dottedManagers) {
        segments.push(this.localize('orgChartDottedReportTo', undefined, { name }));
        if (label) segments.push(label);
      }
    }
    return segments.join(', ');
  }

  private renderCardBody(entry: OrgChartEntry): TemplateResult {
    const safeAvatar = entry.avatar ? safeMediaSrcFor(this, entry.avatar) : null;
    const avatarFailed = safeAvatar !== null && this.failedAvatars.has(`${entry.id}\0${safeAvatar}`);
    const statusText = entry.statusLabel || (entry.status ? this.localizedStatus(entry.status) : '');

    return html`
      <div part="card-header">
        <span part="avatar" aria-hidden="true">
          ${safeAvatar && !avatarFailed
            ? html`<img
                src=${safeAvatar}
                alt=""
                draggable="false"
                @error=${() => this.onAvatarError(entry.id, safeAvatar)}
              />`
            : entry.initials}
        </span>
        <div class="card-identity">
          <span part="name">${bdi(entry.name)}</span>
          ${entry.title ? html`<span part="title">${bdi(entry.title)}</span>` : nothing}
        </div>
      </div>
      ${entry.department || statusText || entry.badge || entry.isAssistant
        ? html`<div class="card-meta">
            ${entry.department ? html`<span part="department">${bdi(entry.department)}</span>` : nothing}
            ${statusText
              ? html`<span part="status" data-status=${entry.status ?? nothing}>
                  <span class="status-dot" aria-hidden="true"></span>${bdi(statusText)}
                </span>`
              : nothing}
            ${entry.isAssistant
              ? html`<span part="badge">${this.localize('orgChartAssistantRole')}</span>`
              : nothing}
            ${entry.badge ? html`<span part="badge">${bdi(entry.badge)}</span>` : nothing}
          </div>`
        : nothing}
    `;
  }

  private renderCard(placed: OrgChartPositionedNode): TemplateResult {
    const { entry, x, y, width } = placed;
    const hasChildren = entry.children.length > 0;
    const expanded = hasChildren && !this.searchState.effectiveCollapsed.has(entry.id);
    const selected = this.selectedKey === entry.id;
    const hasQuery = this.query.trim().length > 0;
    const matched = hasQuery && this.searchState.matches.has(entry.id);
    const dimmed = hasQuery && !matched;
    const isActive = this.activeKey === entry.id && !entry.disabled;

    const cardPart = [
      'card',
      selected ? 'card-selected' : '',
      entry.isAssistant ? 'card-assistant' : '',
      matched ? 'card-match' : '',
      dimmed ? 'card-dimmed' : '',
      entry.disabled ? 'card-disabled' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const context: LyraOrgChartRenderContext = Object.freeze({
      key: entry.id,
      depth: entry.depth,
      selected,
      expanded,
      hasChildren,
      descendantCount: entry.descendantCount,
      directReportCount: entry.directReportCount,
      isAssistant: entry.isAssistant,
      matched,
      dimmed,
      disabled: entry.disabled,
      orientation: this.orientation,
      toggle: () => this.toggleBranch(entry.id),
      select: () => this.selectNode(entry.id),
    });

    const toggleTitle = hasChildren
      ? this.localize(expanded ? 'orgChartCollapseBranch' : 'orgChartExpandBranch', undefined, {
          name: entry.name,
        })
      : '';

    const assistiveSuffix = this.cardAssistiveSuffix(entry);

    return html`
      <div
        part=${cardPart}
        role="treeitem"
        data-node-id=${entry.id}
        data-role=${entry.isAssistant ? 'assistant' : 'member'}
        tabindex=${isActive ? '0' : '-1'}
        aria-level=${String(entry.depth + 1)}
        aria-posinset=${String(entry.posInSet)}
        aria-setsize=${String(entry.setSize)}
        aria-selected=${selected ? 'true' : 'false'}
        aria-expanded=${hasChildren ? (expanded ? 'true' : 'false') : nothing}
        aria-disabled=${entry.disabled ? 'true' : nothing}
        aria-label=${entry.accessibleLabel || nothing}
        style=${styleMap({
          'inset-inline-start': `${x}px`,
          'inset-block-start': `${y}px`,
          'inline-size': `${width}px`,
          'min-block-size': `${DEFAULT_LAYOUT_METRICS.cardHeight}px`,
        })}
        @click=${(event: MouseEvent) => this.onCardClick(entry, event)}
        @focus=${() => this.onCardFocus(entry)}
      >
        ${this.renderNode ? this.renderNode(entry.node, context) : this.renderCardBody(entry)}
        ${assistiveSuffix ? html`<span class="sr-only">, ${assistiveSuffix}</span>` : nothing}
        ${hasChildren
          ? html`<div class="card-footer">
              <button
                part="toggle"
                type="button"
                tabindex="-1"
                aria-hidden="true"
                data-expanded=${expanded ? 'true' : 'false'}
                title=${toggleTitle}
                ?disabled=${entry.disabled}
                @click=${(event: MouseEvent) => this.onToggleClick(entry, event)}
              >
                <span part="toggle-icon" aria-hidden="true">${chevronIcon()}</span>
                <span part="descendant-count">${this.formatDescendantCount(entry.descendantCount)}</span>
              </button>
            </div>`
          : nothing}
      </div>
    `;
  }

  private renderToolbar(hasNodes: boolean): TemplateResult | typeof nothing {
    const zoom = this.safeZoom;
    const zoomPercent = this.localize('pdfViewerCurrentZoom', undefined, {
      percent: this.formatLocaleNumber(Math.round(zoom * 100)),
    });
    const hasQuery = this.query.trim().length > 0;
    const matchCount = this.searchState.matches.size;
    const matchText =
      matchCount === 0
        ? this.localize('viewerSearchNoMatches')
        : this.localize('viewerSearchMatchCount', undefined, {
            count: this.formatLocaleNumber(matchCount),
            pluralCount: matchCount,
          });

    return html`
      <div part="toolbar">
        <div class="toolbar-start">
          <slot name="start"></slot>
          ${this.withoutSearch
            ? nothing
            : html`<div part="search">
                <span class="search-glyph" aria-hidden="true">${searchIcon()}</span>
                <input
                  part="search-input"
                  type="search"
                  .value=${live(this.query)}
                  aria-label=${this.localize('orgChartSearchLabel')}
                  placeholder=${this.localize('orgChartSearchPlaceholder')}
                  @input=${this.onSearchInput}
                />
                ${this.query
                  ? html`<button
                      part="search-clear"
                      type="button"
                      aria-label=${this.localize('clear')}
                      @click=${this.onSearchClear}
                    >${closeIcon()}</button>`
                  : nothing}
              </div>
              ${hasQuery ? html`<span part="match-count">${matchText}</span>` : nothing}`}
        </div>
        <div class="toolbar-end">
          ${this.withoutControls
            ? nothing
            : html`<div part="controls" role="group" aria-label=${this.localize('zoomControls')}>
                <button
                  part="zoom-out"
                  type="button"
                  aria-label=${this.localize('zoomOut')}
                  ?disabled=${!hasNodes || zoom <= this.safeMinZoom}
                  @click=${() => this.zoomOut()}
                >${minusIcon()}</button>
                <button
                  part="zoom-reset"
                  type="button"
                  ?disabled=${!hasNodes}
                  @click=${() => this.resetZoom()}
                >
                  <span class="sr-only">${this.localize('resetZoom')} </span><span>${zoomPercent}</span>
                </button>
                <button
                  part="zoom-in"
                  type="button"
                  aria-label=${this.localize('zoomIn')}
                  ?disabled=${!hasNodes || zoom >= this.safeMaxZoom}
                  @click=${() => this.zoomIn()}
                >${plusIcon()}</button>
                <button
                  part="fit-button"
                  type="button"
                  aria-label=${this.localize('zoomToFit')}
                  ?disabled=${!hasNodes}
                  @click=${() => this.fit()}
                >${fitIcon()}</button>
                <button
                  part="expand-all"
                  type="button"
                  ?disabled=${!hasNodes}
                  @click=${this.onExpandAllClick}
                >${this.localize('orgChartExpandAll')}</button>
                <button
                  part="collapse-all"
                  type="button"
                  ?disabled=${!hasNodes}
                  @click=${this.onCollapseAllClick}
                >${this.localize('orgChartCollapseAll')}</button>
              </div>`}
          <slot name="end"></slot>
        </div>
      </div>
    `;
  }

  private renderMinimap(layout: OrgChartLayout): TemplateResult | typeof nothing {
    if (!this.withMinimap || layout.nodes.length === 0) return nothing;
    const zoom = this.safeZoom;
    const visX = -this.panX / zoom;
    const visY = -this.panY / zoom;
    const visW = this.effectiveViewportWidth / zoom;
    const visH = this.effectiveViewportHeight / zoom;

    return html`
      <div part="minimap" role="region" aria-label=${this.localize('orgChartMinimapLabel')}>
        <svg
          part="minimap-svg"
          viewBox="0 0 ${layout.width} ${layout.height}"
          preserveAspectRatio="xMidYMid meet"
          aria-label=${this.localize('orgChartMinimapViewport')}
          @click=${this.onMinimapClick}
        >
          ${layout.nodes.map(
            (placed) => svg`<rect
              part="minimap-node"
              ?data-selected=${this.selectedKey === placed.entry.id}
              x=${placed.x}
              y=${placed.y}
              width=${placed.width}
              height=${placed.height}
              rx="4"
            ></rect>`,
          )}
          <rect
            part="minimap-viewport"
            x=${visX}
            y=${visY}
            width=${visW}
            height=${visH}
          ></rect>
        </svg>
      </div>
    `;
  }

  override render(): TemplateResult {
    const model = this.model;
    const layout = this.layout;
    const hasNodes = layout.nodes.length > 0;
    const linksCut = hasNodes && publicCollectionTruncation(this, 'dottedLinks');
    const treeLabel = resolveAccessibleName(this, this.label, this.localize('orgChartLabel'));
    const dirSign = this.effectiveDirection === 'rtl' ? -1 : 1;
    const zoom = this.safeZoom;

    return html`
      <div part="base">
        ${this.renderToolbar(hasNodes)}
        ${model.limitReached || this.omittedNodes > 0
          ? html`<p id="org-chart-limit" part="limit">
              ${this.localize('orgChartLimit', undefined, {
                count: this.formatLocaleNumber(model.ordered.length),
                total: this.formatLocaleNumber(model.sourceCount + this.omittedNodes),
              })}
            </p>`
          : nothing}
        ${linksCut
          ? html`<p id="org-chart-links-limit" part="limit">${this.localize('chartInputLimit')}</p>`
          : nothing}
        ${!hasNodes
          ? html`<div part="empty"><slot name="empty">${this.localize('orgChartEmpty')}</slot></div>`
          : html`<div
              part="viewport"
              @pointerdown=${this.onViewportPointerDown}
              @pointermove=${this.onViewportPointerMove}
              @pointerleave=${this.onViewportPointerLeave}
              @pointerup=${this.onViewportPointerEnd}
              @pointercancel=${this.onViewportPointerEnd}
              @lostpointercapture=${this.onViewportPointerEnd}
              @click=${this.panClickGuard}
              @wheel=${this.onViewportWheel}
              @scroll=${this.onViewportScroll}
            >
              <div
                part="canvas"
                style=${styleMap({
                  'inline-size': `${layout.width}px`,
                  'block-size': `${layout.height}px`,
                  transform: `translate(${this.panX * dirSign}px, ${this.panY}px) scale(${zoom})`,
                })}
              >
                <div
                  part="tree"
                  role="tree"
                  aria-label=${treeLabel ?? nothing}
                  @keydown=${this.onTreeKeyDown}
                >
                  <svg
                    part="connectors"
                    aria-hidden="true"
                    viewBox="0 0 ${layout.width} ${layout.height}"
                  >
                    ${layout.connectors.map((connector) => {
                      const connectorPart =
                        connector.kind === 'dotted'
                          ? 'connector connector-dotted'
                          : connector.kind === 'assistant'
                            ? 'connector connector-assistant'
                            : 'connector';
                      return svg`<path
                        part=${connectorPart}
                        data-from=${connector.from}
                        data-to=${connector.to}
                        data-kind=${connector.kind}
                        d=${connector.path}
                      ></path>`;
                    })}
                  </svg>
                  ${layout.connectors.map((connector) =>
                    connector.label && connector.labelAt
                      ? html`<span
                          part="connector-label"
                          aria-hidden="true"
                          style=${styleMap({
                            'inset-inline-start': `${connector.labelAt.x}px`,
                            'inset-block-start': `${connector.labelAt.y}px`,
                          })}
                        >${bdi(connector.label)}</span>`
                      : nothing,
                  )}
                  ${repeat(layout.nodes, (placed) => placed.entry.id, (placed) => this.renderCard(placed))}
                </div>
              </div>
              ${this.renderMinimap(layout)}
            </div>`}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-org-chart': LyraOrgChart;
  }
}
