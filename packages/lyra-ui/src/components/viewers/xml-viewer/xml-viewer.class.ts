import { revealInOwnScroller } from '../../../internal/reveal-row.js';
import { LegacyVirtualListHost } from '../../../internal/legacy-virtual-list-host.js';
import type { LyraVirtualListIndexedSource } from '../../layout/virtual-list/virtual-list.class.js';
import { KeyedCopyFeedback, reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { ViewerSourceHostController } from '../../../internal/viewer-source-host.js';
import { property, state } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { styleMap, type StyleInfo } from '../../../internal/style-map.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { chartTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { DocumentAnchorTargetBase as DocumentAnchorTarget } from '../../../internal/anchor-target-base.js';
import type {
  AnchorResultDetail,
  HighlightActivateDetail,
  LyraAnchor,
  LyraAnchorKind,
  LyraHighlight,
} from '../../../internal/document-anchors.js';
import {
  DEFAULT_MAX_RESOURCE_BYTES,
  resolveMaxResourceBytes,
  isResourceLimitError,
  yieldViewerTask,
} from '../../../internal/resource-loader.js';
import { chevronIcon } from '../../../internal/icons.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { RovingTreeFocus } from '../../../internal/roving-tree-focus.js';
import { finiteCount } from '../../../internal/numbers.js';
import type { LyraInspectionNode } from '../../../data-sources.js';
import { HierarchySourceHostController } from '../../../internal/lazy-hierarchy-source.js';
import { hierarchySourceStyles } from '../../../internal/hierarchy-source-view.styles.js';
import { styles } from './xml-viewer.styles.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { regionHighlightLabel } from '../region-highlight-layer.js';
import { resolveViewerSource, type LyraViewerSource } from '../viewer-source.js';
import {
  writeClipboardText,
  type LyraClipboardWriteFailure,
  type LyraClipboardWriteOutcome,
  type LyraClipboardWriteSuccess,
} from '../../../internal/clipboard.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { VIEWER_SEARCH_QUERY_LIMIT } from '../viewer-search-limits.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import {
  findParserError,
  isRenderedXmlChild,
  MAX_NODES,
  parseXmlDocument,
  preflightXml,
  resolvePath,
  validateDocumentComplexity,
  XmlDoctypeError,
  XmlSyntaxError,
  type PathSegment,
} from './xml-document-parser.js';
import {
  attrKey,
  computeXmlSearch,
  EMPTY_SEARCH,
  resolveXmlHighlights,
  type ResolvedXmlHighlight,
  type SearchState,
  type XmlHighlightResolution,
} from './xml-search.js';
import {
  XmlTreeSourceController,
  type XmlViewerTreeSource,
} from './xml-tree-source-controller.js';
import {
  flattenXmlRowsIfLarge,
  patchXmlFlatProjection,
  type XmlFlatProjection,
  type XmlFlatRow,
} from './xml-legacy-rows.js';
import { renderHighlightLimit } from '../../../internal/highlight-limit-notice.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_collapse, LYRA_DEFAULT_copied, LYRA_DEFAULT_copy, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_countAtLeast, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_expand, LYRA_DEFAULT_highlightOfTotal, LYRA_DEFAULT_highlightWithLabel, LYRA_DEFAULT_imageViewerHighlightsLimited, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_showMoreCollapsed, LYRA_DEFAULT_sourceSearchUnavailable, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_treeSourceError, LYRA_DEFAULT_treeSourceSummary, LYRA_DEFAULT_viewerSearchMatchCount } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_loadingDocument, LYRA_DEFAULT_xmlViewerChildCount, LYRA_DEFAULT_xmlViewerCopyDocument, LYRA_DEFAULT_xmlViewerCopyNode, LYRA_DEFAULT_xmlViewerLabel, LYRA_DEFAULT_xmlViewerLimit, LYRA_DEFAULT_xmlViewerParseError, LYRA_DEFAULT_xmlViewerToggleNode, LYRA_DEFAULT_xmlViewerTooManyNodes } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { XmlViewerTreeSource } from './xml-tree-source-controller.js';

const MAX_RENDERED_ROWS = 5_000;
/** Attributes rendered per element row; a localized `+N` marker counts the rest. */
const MAX_RENDERED_ATTRIBUTES = 256;
/** Nesting levels that indent a legacy row; deeper rows keep this inset so they stay on screen. */
const MAX_VISUAL_DEPTH = 32;

type XmlState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; doc: Document }
  | { kind: 'error'; message: () => string };

interface RenderBudget {
  remaining: number;
  truncated: boolean;
}

export interface LyraXmlViewerEventMap {
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-load': CustomEvent<null>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-highlight-activate': CustomEvent<HighlightActivateDetail>;
}

/** Effective XML source authority. Inline presence wins, including an empty string. */
export type LyraXmlViewerSource = LyraViewerSource<string>;

class LyraXmlViewerBase extends LyraElement<LyraXmlViewerEventMap> {}

/**
 * `<lr-xml-viewer>` — collapsible, copyable, `DOMParser`-based tree view for XML documents,
 * supporting elements with attributes, text, comments, CDATA sections, and processing instructions
 * in their original mixed-child source order. Every document type declaration is rejected before
 * `DOMParser`.
 *
 * Property-only `treeSource` takes display precedence over `xml`/`src` without parsing provider
 * records. The `xml` setter still parses synchronously; readonly `source` reports the current
 * legacy text source. Removing `treeSource` restores current inline XML or normal `src` loading.
 *
 * @csspart source-list - Source-only bounded virtual scroller.
 * @csspart source-row - Source-only flat tree item with logical hierarchy metadata.
 * @csspart source-toggle - Source-only expansion or retry action.
 * @csspart source-label - Source-only inspection text, copy and highlight content.
 * @csspart source-status - Source-only loading, empty and full-source count status.
 * @csspart source-error - Source-only projection or admission failure.
 * @csspart search-status - Unavailable or partial global provider search status.
 * @customElement lr-xml-viewer
 * @event lr-copy - The clipboard write fulfilled. `detail: { ok: true, text }`.
 * @event lr-copy-error - A clipboard write failed. `detail: { ok: false, text, reason, error }`.
 * @event lr-search-change - Fired whenever the search query, match count, or active match index changes.
 * @event lr-load - Fired after rendering a successfully parsed document. Bubbles and is composed with a `null` detail.
 * @event lr-render-error - Fired when fetching or parsing the document fails, or when `treeSource` or its code fails to load. `detail: { error }`.
 * @event lr-anchor-result - Fired after an `anchor` property assignment or a `scrollToAnchor()` call. Non-cancelable. `detail: { found }`.
 * @event lr-highlight-activate - A `highlights` entry's `[part="highlight-action"]` button was activated. Non-cancelable. `detail: { highlightId }`.
 * @csspart base - The root scroll container.
 * @csspart toolbar - The whole-document copy button row (only when `copyable`).
 * @csspart copy-button - A copy-to-clipboard button.
 * @csspart tree - The rendered node tree.
 * @csspart limit - Notice shown when the expanded tree exceeds the rendered-row limit or only the first highlights are drawn.
 * @csspart node - One element row.
 * @csspart tag - An element's tag name (`data-match`).
 * @csspart attribute - One attribute's name/value pair wrapper (`data-active`).
 * @csspart attribute-name - An attribute's name.
 * @csspart attribute-value - An attribute's value (`data-match`).
 * @csspart attribute-more - Localized `+N` count of attributes past the first 256 rendered.
 * @csspart text - A text leaf (`data-match`).
 * @csspart comment - A comment leaf.
 * @csspart cdata - A CDATA section leaf.
 * @csspart pi - A processing-instruction leaf.
 * @csspart toggle - An element's expand/collapse button.
 * @csspart toggle-placeholder - Non-interactive alignment spacer on an empty element.
 * @csspart highlight-action - Focusable button for a resolved `highlights` entry.
 * @csspart error - The error region.
 * @csspart spinner - Visible ordinary loading content.
 * @cssprop --lr-xml-viewer-action-bg - Resting background of viewer actions.
 * @cssprop --lr-xml-viewer-action-hover-bg - Hover background of viewer actions.
 * @cssprop --lr-xml-viewer-action-active-bg - Pressed background of viewer actions.
 * @cssprop [--lr-xml-viewer-active-attribute-color=var(--lr-color-brand)] - Outline color of an active attribute or node row.
 * @cssprop [--lr-xml-viewer-tag-color=var(--lr-color-brand)] - Text color of `[part="tag"]`.
 * @cssprop [--lr-xml-viewer-highlight-accent-bg=var(--lr-color-brand-quiet)] - Accent highlight row background.
 * @cssprop [--lr-xml-viewer-highlight-success-bg=var(--lr-color-success-quiet)] - Success highlight row background.
 * @cssprop [--lr-xml-viewer-highlight-warning-bg=var(--lr-color-warning-quiet)] - Warning highlight row background.
 * @cssprop [--lr-xml-viewer-highlight-danger-bg=var(--lr-color-danger-quiet)] - Danger highlight row background.
 * @cssprop [--lr-xml-viewer-highlight-neutral-bg=var(--lr-color-surface-raised)] - Neutral highlight row background.
 * @cssprop [--lr-xml-viewer-highlight-active-outline=var(--lr-color-brand)] - Outline color of the active highlight.
 * @cssprop [--lr-xml-viewer-max-height=none] - Maximum block size of the scrollable body.
 * @cssprop [--lr-xml-viewer-active-match-color=var(--lr-color-warning)] - Outline color of the active search match.
 * @cssprop [--lr-xml-viewer-match-color=var(--lr-color-warning)] - Outline color of non-active search matches.
 * @cssprop [--lr-xml-viewer-match-bg=var(--lr-color-warning-quiet)] - Background of matching tag/attribute values.
 * @cssprop [--lr-xml-viewer-attribute-name-color=var(--lr-color-chart-1)] - Syntax color of attribute names.
 * @cssprop [--lr-xml-viewer-attribute-value-color=var(--lr-color-success)] - Syntax color of attribute values.
 * @status stable
 * @since 4.0.0
 */
export class LyraXmlViewer extends DocumentAnchorTarget(LyraXmlViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    collapse: LYRA_DEFAULT_collapse,
    copied: LYRA_DEFAULT_copied,
    copy: LYRA_DEFAULT_copy,
    copyFailed: LYRA_DEFAULT_copyFailed,
    countAtLeast: LYRA_DEFAULT_countAtLeast,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    expand: LYRA_DEFAULT_expand,
    highlightOfTotal: LYRA_DEFAULT_highlightOfTotal,
    highlightWithLabel: LYRA_DEFAULT_highlightWithLabel,
    imageViewerHighlightsLimited: LYRA_DEFAULT_imageViewerHighlightsLimited,
    loading: LYRA_DEFAULT_loading,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    showMoreCollapsed: LYRA_DEFAULT_showMoreCollapsed,
    sourceSearchUnavailable: LYRA_DEFAULT_sourceSearchUnavailable,
    treeLimit: LYRA_DEFAULT_treeLimit,
    treeSourceError: LYRA_DEFAULT_treeSourceError,
    treeSourceSummary: LYRA_DEFAULT_treeSourceSummary,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    xmlViewerChildCount: LYRA_DEFAULT_xmlViewerChildCount,
    xmlViewerCopyDocument: LYRA_DEFAULT_xmlViewerCopyDocument,
    xmlViewerCopyNode: LYRA_DEFAULT_xmlViewerCopyNode,
    xmlViewerLabel: LYRA_DEFAULT_xmlViewerLabel,
    xmlViewerLimit: LYRA_DEFAULT_xmlViewerLimit,
    xmlViewerParseError: LYRA_DEFAULT_xmlViewerParseError,
    xmlViewerToggleNode: LYRA_DEFAULT_xmlViewerToggleNode,
    xmlViewerTooManyNodes: LYRA_DEFAULT_xmlViewerTooManyNodes,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  constructor() {
    super();
    repairControlFocusOnUpdate(this, () => ['[part~="toggle"][tabindex="0"]', '[part~="highlight-action"][tabindex="0"]', '[part="base"]']
      .map((stop) => this.renderRoot.querySelector<HTMLElement>(stop)), { nearest: true });
  }

  static override styles = [LyraElement.styles, hierarchySourceStyles, chartTokens, styles, viewerLoadingStyles, srOnly];

  /** Maximum parsed document nodes, from 1 to 500,000; invalid values use 50,000. */
  @property({ converter: blankNumberConverter(50000), attribute: 'max-nodes' }) maxNodes = 50000;
  /** Maximum displayed tree rows, from 1 to 50,000; invalid values use 5,000. */
  @property({ converter: blankNumberConverter(5000), attribute: 'max-rows' }) maxRows = 5000;
  /** Maximum UTF-8 input bytes, from 1 to 262,144,000; invalid values use 26,214,400.
   * @default 26214400 */
  @property({ converter: blankNumberConverter(DEFAULT_MAX_RESOURCE_BYTES), attribute: 'max-bytes' }) maxBytes: number = DEFAULT_MAX_RESOURCE_BYTES;

  private _treeSource?: XmlViewerTreeSource;
  /** Paints the provider-backed rows from the lazily loaded hierarchy source view.
   * @renderController HierarchySourceHostController */
  private readonly treeSourceHost = new HierarchySourceHostController<LyraInspectionNode>(this, {
    registerElements: () => import('../../lr-virtual-list.js'),
    loadFailed: (error) => {
      this.sourceHost.announcements.announceAssertive(this.localize('treeSourceError'));
      this.emit('lr-render-error', { error });
    },
    source: () => this._treeSource,
    locale: () => this.effectiveLocale,
    query: () => ({ search: this.sourceController.sourceQuery, hiddenKinds: [] }),
    paintProperty: 'sourceState',
    paintOldValue: null,
    controller: (runtime, onChange) => ({
      normalize: (value, key) => runtime.search.normalizeInspectionSourceNode(value, key),
      onChange,
      accepted: () => {},
      payload: {
        maxUnits: 2_000_000,
        maxRowUnits: 327_702,
        unitsOf: (node) => node.name.length + node.path.length + (node.value?.length ?? 0) + node.kind.length,
      },
    }),
    localize: (key, values) => this.localize(key, undefined, values),
    deduplicateBinding: {
      isActiveMode: () => this.sourceController.sourceMode,
      onRebind: () => this.sourceController.onSourceRebind(),
    },
    effects: {
      includeRowErrorInStatus: true,
      announce: (text, snapshot) => {
        const error = snapshot.error || snapshot.rowError;
        if (!error && !snapshot.loading) this.sourceHost.announcements.announcePolite(text);
      },
      rowsTransition: (state, text) => this.sourceHost.announcements.transition('source-rows', state, text),
      onApplied: (message, snapshot) => this.sourceController.onEffectsApplied(message, snapshot),
    },
  });
  // @renderController XmlTreeSourceController
  private readonly sourceController = new XmlTreeSourceController(this, this.treeSourceHost, {
    locale: () => this.effectiveLocale,
    direction: () => this.effectiveDirection,
    localize: (key, fallback, values) => this.localize(key as keyof LyraLocaleStrings, fallback, values),
    searchQuery: () => this.searchQuery,
    setSearchQuery: (query) => { this.searchQuery = query; },
    activePath: () => this.activePath,
    setActivePath: (path) => { this.activePath = path; },
    activeSearchIndex: () => this.activeSearchIndex,
    setActiveSearchIndex: (index) => { this.activeSearchIndex = index; },
    effectiveMaxBytes: () => this.effectiveMaxBytes,
    yieldAnchor: () => this.yieldAnchor(),
    resetCopyFeedback: () => this.resetCopyFeedback(),
    hasCopyFeedback: () => this.copyFeedback !== undefined,
    showCopyFeedback: (key, ok) => this.copyFeedback.show(key, ok),
    copyButtonLabel: (key, rest) => this.copyButtonLabel(key, rest),
    emitCopyEvent: (outcome) => this.emitCopyEvent(outcome),
    emitSearchChange: () => this.emitSearchChange(),
    emitRenderError: (error) => this.emit('lr-render-error', { error }),
    emitHighlightActivate: (highlightId) => this.emit('lr-highlight-activate', { highlightId }),
    resolveHighlights: () => this.resolveHighlights(),
    highlightActionLabel: (highlight, index, total) => this.highlightActionLabel(highlight, index, total),
    renderAnchorLiveRegion: () => this.renderAnchorLiveRegion(),
    announce: (message) => this.sourceHost.announcements.announce(message),
    announcePolite: (message) => this.sourceHost.announcements.announcePolite(message),
    transition: (channel, state, message) => this.sourceHost.announcements.transition(channel, state, message),
  });

  protected get hierarchy() { return this.sourceController.hierarchy; }

  /** Whole-source inspection provider. Takes display precedence over xml/src.
   * @default undefined */
  @property({ attribute: false, noAccessor: true, hasChanged: () => true })
  get treeSource(): XmlViewerTreeSource | undefined { return this._treeSource; }
  set treeSource(value: XmlViewerTreeSource | undefined) {
    const previous = this._treeSource;
    this._treeSource = value;
    this.cancelPendingAnchor();
    this.sourceHost.cancel();
    if (value !== previous) this.clearActiveTarget();
    this.sourceController.invalidateSourceSearch();
    this.sourceController.syncSource(true);
    this.requestUpdate('treeSource', previous);
  }

  /** Reveals and focuses an exact provider key. Resolves false when absent, superseded, or no provider is active. */
  revealSourceKey(key: string): Promise<boolean> {
    return this.sourceController.revealSourceKey(key);
  }

  private readonly legacyVirtual = new LegacyVirtualListHost(this, {
    registerElement: () => import('../../lr-virtual-list.js'),
    isLegacyMode: () => this.treeSource === undefined,
    onVisibleRangeChange: () => {
      this.syncCursors();
      this.treeFocus.sync();
    },
    onSettled: () => this.syncCursors(),
  });
  private virtualRowIndexByPath?: ReadonlyMap<string, number>;
  private virtualProjectionCache?: {
    doc: Document;
    expandedOverrides: Map<string, boolean>;
    expandDepth: number | undefined;
    expansionSearchKey: Set<string> | null;
    maxRows: number;
    projection: XmlFlatProjection | null;
    source: LyraVirtualListIndexedSource<XmlFlatRow> | null;
    truncated: boolean;
    rowIndexByPath: ReadonlyMap<string, number> | undefined;
  };
  private pendingSingleToggle?: {
    readonly pathKey: string;
    readonly expanded: boolean;
    readonly previousOverrides: Map<string, boolean>;
    readonly nextOverrides: Map<string, boolean>;
  };
  private pendingVirtualRowRefresh = false;

  protected override getUpdateComplete(): Promise<boolean> {
    return this.legacyVirtual.settled(() => this.treeSourceHost.settled(() => super.getUpdateComplete()));
  }

  private get effectiveMaxNodes(): number { return Math.max(1, finiteCount(this.maxNodes, MAX_NODES, 500000)); }
  private get effectiveMaxRows(): number { return Math.max(1, finiteCount(this.maxRows, MAX_RENDERED_ROWS, 50000)); }
  private get effectiveMaxBytes(): number { return resolveMaxResourceBytes(this.maxBytes); }

  /** URL to fetch and parse as XML. Ignored once `xml` is set. */
  @property({ converter: declaredDefaultConverter('') }) src = '';

  /** Raw XML text to parse and render, wins over `src`. Setting this parses synchronously. */
  @property({ attribute: false })
  get xml(): string | undefined { return this._xml; }
  set xml(value: string | undefined) {
    if (value === this._xml) return;
    const old = this._xml;
    this._xml = value;
    this.inlineSource = value === undefined ? undefined : {};
    this.clearActiveTarget();
    this.requestUpdate('xml', old);
    if (value !== undefined) this.parseInline(value);
  }
  private _xml?: string;
  /** Stands for the inline text, which can be empty or equal to the address. */
  private inlineSource?: object;
  private inlineLimits?: { bytes: number; nodes: number };

  private clearActiveTarget(): void {
    this.activePath = null;
    this.activeAttr = null;
    this.extraAttr = null;
  }

  /** Readonly discriminated snapshot of the effective source authority. */
  get source(): LyraXmlViewerSource {
    return resolveViewerSource(this.src, this._xml);
  }
  set source(_value: LyraXmlViewerSource) {
    // Deliberate no-op; `source` is derived live from `src`/`xml`.
  }

  /** Display name used as the viewer's accessible label. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** Elements at or beyond this nesting depth (root = 0) start collapsed. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'expand-depth' }) expandDepth?: number;
  /** Shows copy-to-clipboard affordances: one for the whole document, plus one per element. */
  @property({ type: Boolean, reflect: true }) copyable = false;
  /** A CSS length capping the viewer's scrollable block size; invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';

  /** Mounts only the rows near the viewport of large content also while the page, or another box
   *  around the viewer, scrolls. Printing mounts every row. */
  @property({ type: Boolean, attribute: 'with-windowing', reflect: true }) withWindowing = false;

  /** Anchor kinds this component resolves via `scrollToAnchor()`. */
  override readonly anchorKinds: readonly LyraAnchorKind[] = ['node-path'];

  private childCounts = new WeakMap<Node, number>();
  @state() private xmlState: XmlState = { kind: 'idle' };
  @state() private expandedOverrides = new Map<string, boolean>();
  @state() private activePath: string | null = null;
  @state() private activeAttr: string | null = null;
  @state() private activeSearchIndex = -1;

  private searchQuery = '';
  /** The attribute an anchor names, while it lies past the rendered ones. It takes the last place on its row. */
  private extraAttr: Attr | null = null;
  private renderedHighlights = new Map<string, readonly ResolvedXmlHighlight[]>();
  private highlightCount = 0;
  private highlightTotal = 0;
  private searchState: SearchState = EMPTY_SEARCH;
  private lastSearchLocale = '';
  private pendingSearchStateEvent = false;
  private get generation(): number { return this.sourceHost.generation; }
  private readonly sourceHost = new ViewerSourceHostController<string>(this, {
    localize: this.localize.bind(this),
    initialSource: '',
    currentSource: () => this.src,
    load: (response, token) => this.readDocument(response, token),
    onError: ({ failure, message, rawError }) => {
      this.xmlState = {
        kind: 'error',
        message: rawError instanceof XmlDoctypeError || rawError instanceof XmlSyntaxError
          ? () => this.localize('xmlViewerParseError')
          : message,
      };
      this.emit('lr-render-error', { error: failure });
    },
    onDetached: () => this.releaseDetachedDocument(),
  });
  private explicitRefresh = 0;
  private highlightDeps?: unknown[];
  private treeMemo?: { deps: unknown[]; template: TemplateResult; virtualized: boolean };
  private readonly nodeElements = new Map<string, Element>();
  private readonly attributeElements = new Map<string, Element>();
  private cursorElements: (Element | undefined)[] = [];
  private readonly copyFeedback = new KeyedCopyFeedback(this);
  private previousFeedback: KeyedCopyFeedback['state'] = null;
  private copyGeneration = 0;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (!args.length && this.copyFeedback && this.copyFeedback.state !== this.previousFeedback) {
      this.previousFeedback = this.copyFeedback.state;
      super.requestUpdate();
      return;
    }
    if (this._treeSource !== undefined && args[0] === undefined) {
      this.sourceController?.invalidateSourceSearch();
      this.sourceController?.syncSource(true);
    }
    if (args[0] === undefined) this.explicitRefresh = (this.explicitRefresh ?? 0) + 1;
    super.requestUpdate(...args);
  }

  private clearLegacyTreeCaches(): void {
    this.treeMemo = undefined;
    this.virtualProjectionCache = undefined;
    this.virtualRowIndexByPath = undefined;
    this.highlightDeps = undefined;
    this.renderedHighlights = new Map();
    this.nodeElements.clear();
    this.attributeElements.clear();
    this.cursorElements = [];
  }

  private syncCursors(): void {
    if (this.xmlState.kind !== 'loaded') return;
    const next = [
      this.activePath === null ? undefined : this.nodeElements.get(this.activePath),
      this.activeAttr === null ? undefined : this.attributeElements.get(this.activeAttr),
      this.nodeElements.get(this.searchState.ordered[this.activeSearchIndex] ?? ''),
    ];
    const attributes = ['data-active', 'data-active', 'data-active-match'];
    next.forEach((element, index) => {
      if (this.cursorElements[index] !== element) this.cursorElements[index]?.removeAttribute(attributes[index]!);
      element?.setAttribute(attributes[index]!, '');
    });
    this.cursorElements = next;
  }

  private get safeExpandDepth(): number | undefined {
    return this.expandDepth === undefined ? undefined : finiteCount(this.expandDepth);
  }

  protected override anchorSource(): unknown { return this.treeSource ?? this.inlineSource ?? this.src; }

  protected override willUpdate(changed: PropertyValues): void {
    const wasSource = this.sourceController.sourceMode;
    this.sourceController.syncSource();
    super.willUpdate(changed);
    if (this.copyable) this.rowCopyLabel = this.localize('copy');
    if (this.treeSource !== undefined) {
      this.sourceController.sourceMode = true;
      this.clearLegacyTreeCaches();
      if (this._xml === undefined && this.xmlState.kind !== 'idle') {
        this.sourceHost.cancel();
        this.xmlState = { kind: 'idle' };
      }
      if ((changed.has('maxNodes') || changed.has('maxBytes')) && this._xml !== undefined && this.inlineLimitsChanged()) {
        this.parseInline(this._xml);
      }
      this.sourceController.scheduleSearch();
      return;
    }
    this.sourceController.sourceMode = false;
    if (wasSource) {
      this.resetSearchForSourceReplacement();
      if (this._xml !== undefined) this.parseInline(this._xml);
      else this.scheduleAfterUpdate(() => { void this.loadFromSrc(); });
    }
    if ((changed.has('maxNodes') || changed.has('maxBytes')) && this._xml !== undefined && this.inlineLimitsChanged()) {
      this.parseInline(this._xml);
    }
    const srcAuthority = this._xml === undefined && (changed.has('src') || changed.has('xml'));
    if (this.hasUpdated && (changed.has('xml') || srcAuthority)) this.resetCopyFeedback();
    if (srcAuthority) {
      if (changed.has('src')) this.clearActiveTarget();
      this.replaceSearchedSource();
    }
    const locale = this.effectiveLocale;
    if (this.lastSearchLocale && locale !== this.lastSearchLocale && this.xmlState.kind === 'loaded' && this.searchQuery !== '') {
      this.searchState = this.computeSearch(this.xmlState.doc);
      this.activeSearchIndex = this.searchState.ordered.length
        ? Math.min(Math.max(0, this.activeSearchIndex), this.searchState.ordered.length - 1)
        : -1;
      if (this.searchQuery !== '') this.pendingSearchStateEvent = true;
    }
    this.lastSearchLocale = locale;
    if (this.xmlState.kind !== 'loaded') this.clearLegacyTreeCaches();
  }

  private treeElement: HTMLElement | null = null;
  private readonly treeFocus = new RovingTreeFocus({
    tree: () => (this.treeElement?.isConnected ? this.treeElement : null),
    row: '[part~="node"]',
    control: '[part~="toggle"], [part~="highlight-action"], [part~="copy-button"]',
    direction: () => this.effectiveDirection,
  }, this);

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.treeFocus.sync();
    if (this.treeSource !== undefined) {
      this.sourceController.applyUpdatedEffects();
      return;
    }
    this.syncCursors();
    this.sourceHost.announceLoad(this.xmlState);
    if ((changed.has('src') || changed.has('xml') || changed.has('maxNodes') || changed.has('maxBytes')) && this._xml === undefined) {
      this.sourceHost.cancel(); // read under the previous limits
      this.scheduleAfterUpdate(() => { void this.loadFromSrc(); });
    }
    if (this.pendingSearchStateEvent) {
      this.pendingSearchStateEvent = false;
      this.emitSearchChange();
    }
    if (this.treeSource === undefined && changed.has('maxHeight')) {
      this.legacyVirtual.syncScroller();
    }
    if (this.pendingVirtualRowRefresh) {
      this.pendingVirtualRowRefresh = false;
      this.legacyVirtual.refreshRows();
    }
    if (this.isConnected && changed.has('xmlState') && this.xmlState.kind === 'loaded') this.emit('lr-load', null);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const moved = this.sourceHost.connect();
    this.sourceController.connect();
    if (this.hasUpdated && this.treeSource === undefined && this.src && this._xml === undefined && (!moved || this.xmlState.kind === 'loading')) {
      this.scheduleAfterUpdate(() => { void this.loadFromSrc(); });
    }
  }

  override disconnectedCallback(): void {
    if (this.xmlState.kind === 'loading') this.sourceHost.cancel();
    this.sourceController.disconnect();
    this.sourceHost.disconnect();
    this.resetCopyFeedback();
    super.disconnectedCallback();
    this.sourceHost.scheduleDetach();
  }

  private releaseDetachedDocument(): void {
    this.sourceHost.cancel();
    this.clearLegacyTreeCaches();
    if (this._xml === undefined) this.xmlState = { kind: 'idle' };
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sourceController.adopted();
    this.sourceHost.adopted();
    this.resetCopyFeedback();
  }

  private inlineLimitsChanged(): boolean {
    return this.inlineLimits?.bytes !== this.effectiveMaxBytes || this.inlineLimits.nodes !== this.effectiveMaxNodes;
  }

  private parseInline(raw: string): void {
    this.sourceHost.cancel();
    this.inlineLimits = { bytes: this.effectiveMaxBytes, nodes: this.effectiveMaxNodes };
    const generation = this.sourceHost.generation;
    this.replaceSearchedSource();
    try {
      this.setDoc(parseXmlDocument(raw, this.ownerDocument, this.effectiveMaxBytes, this.effectiveMaxNodes), generation);
    } catch (error) {
      this.xmlState = {
        kind: 'error',
        message: isResourceLimitError(error)
          ? () => this.localize('xmlViewerTooManyNodes')
          : () => this.localize('xmlViewerParseError'),
      };
      this.emit('lr-render-error', { error });
    }
  }

  private async loadFromSrc(): Promise<void> {
    if (this.treeSource !== undefined || this._xml !== undefined) return;
    this.replaceSearchedSource();
    this.xmlState = this.src ? { kind: 'loading' } : { kind: 'idle' };
    await this.sourceHost.begin(this.src);
  }

  private async readDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    const text = await this.sourceHost.readText(response, this.effectiveMaxBytes);
    if (this.sourceHost.isStale(token)) return;
    preflightXml(text, this.effectiveMaxBytes, this.effectiveMaxNodes, true);
    await yieldViewerTask(this.ownerDocument.defaultView, () => !this.sourceHost.isStale(token));
    if (this.sourceHost.isStale(token)) return;
    this.setDoc(parseXmlDocument(text, this.ownerDocument, this.effectiveMaxBytes, this.effectiveMaxNodes, true), token.generation);
  }

  /** Clears the search even while an earlier replacement still waits to report that it did. */
  private replaceSearchedSource(): void {
    if (this.resetSearchForSourceReplacement()) this.pendingSearchStateEvent = true;
  }

  private resetSearchForSourceReplacement(): boolean {
    if (this.treeSource !== undefined) return false;
    const changed = this.searchQuery !== ''
      || this.searchState.ordered.length > 0
      || !this.searchState.matchCountExact
      || this.activeSearchIndex !== -1;
    this.searchQuery = '';
    this.searchState = EMPTY_SEARCH;
    this.activeSearchIndex = -1;
    return changed;
  }

  private setDoc(doc: Document, generation: number): void {
    if (generation !== this.generation) return;
    const parseError = findParserError(doc);
    if (parseError) {
      this.xmlState = { kind: 'error', message: () => this.localize('xmlViewerParseError') };
      this.emit('lr-render-error', { error: new Error(parseError) });
      return;
    }
    try {
      this.childCounts = validateDocumentComplexity(doc, this.effectiveMaxNodes);
    } catch (error) {
      this.xmlState = { kind: 'error', message: () => this.localize('xmlViewerTooManyNodes') };
      this.emit('lr-render-error', { error });
      return;
    }
    this.xmlState = { kind: 'loaded', doc };
    if (this.treeSource !== undefined) return;
    const next = this.computeSearch(doc);
    this.searchState = next;
    if (this.searchQuery.trim()) {
      this.activeSearchIndex = next.ordered.length
        ? Math.min(Math.max(this.activeSearchIndex, 0), next.ordered.length - 1)
        : -1;
      this.emitSearchChange();
    }
    if (this.expandedOverrides.size) {
      let pruned: Map<string, boolean> | null = null;
      for (const key of this.expandedOverrides.keys()) {
        if (!next.paths.has(key)) {
          pruned ??= new Map(this.expandedOverrides);
          pruned.delete(key);
        }
      }
      if (pruned) this.expandedOverrides = pruned;
    }
  }

  private computeSearch(doc: Document): SearchState {
    return computeXmlSearch(doc, this.searchQuery, this.effectiveLocale, this.expandedOverrides.size > 0);
  }

  private async revealVirtualRow(rowIndex: number, isCurrent: () => boolean): Promise<boolean> {
    const list = this.legacyVirtual.list;
    if (typeof list?.scrollToIndex !== 'function') return false;
    list.scrollToIndex(rowIndex, { align: 'auto', behavior: 'auto' });
    await Promise.resolve();
    if (!isCurrent()) return false;
    await list.updateComplete;
    return isCurrent();
  }

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    if (this.treeSource !== undefined) return this.sourceController.applyAnchor(anchor);
    if (anchor.kind !== 'node-path' || this.xmlState.kind !== 'loaded' || !this.xmlState.doc.documentElement) return false;
    const resolved = resolvePath(this.xmlState.doc.documentElement, anchor.path);
    if (!resolved?.element) return false;
    const numericPath = anchor.path.filter((s): s is number => typeof s === 'number');
    this.expandAncestors(anchor.path);
    const pathKey = JSON.stringify(numericPath);
    this.activePath = pathKey;
    this.activeAttr = resolved.attr ? attrKey(pathKey, resolved.attr) : null;
    const attr = resolved.attr ? resolved.element.getAttributeNode(resolved.attr) : null;
    this.extraAttr = attr && [...resolved.element.attributes].indexOf(attr) >= MAX_RENDERED_ATTRIBUTES ? attr : null;
    const loadedState = this.xmlState;
    await this.updateComplete;
    if (!this.isConnected || this.xmlState !== loadedState || this.activePath !== pathKey) return false;
    let target = this.nodeElements.get(pathKey) ?? this.renderRoot.querySelector('[part="node"][data-active]');
    if (!target && this.legacyVirtual.list && this.virtualRowIndexByPath) {
      const rowIndex = this.virtualRowIndexByPath.get(pathKey);
      if (rowIndex !== undefined) {
        const current = () => this.isConnected && this.xmlState === loadedState && this.activePath === pathKey;
        if (!(await this.revealVirtualRow(rowIndex, current))) return false;
        this.syncCursors();
        target = this.nodeElements.get(pathKey) ?? this.renderRoot.querySelector('[part="node"][data-active]');
      }
    }
    if (!target) return false;
    // The row of so many attributes can be longer than the view.
    if (this.extraAttr) target = this.attributeElements.get(this.activeAttr!) ?? target;
    revealInOwnScroller(target, 'nearest', motionScrollBehavior(this), this.legacyVirtual.base);
    return true;
  }

  private resolveHighlights(): XmlHighlightResolution {
    return resolveXmlHighlights({
      sourceMode: this.treeSource !== undefined,
      root: this.xmlState.kind === 'loaded' ? this.xmlState.doc.documentElement : null,
      highlights: this.highlights,
      activeHighlightId: this.activeHighlightId,
      maxNodes: this.effectiveMaxNodes,
    });
  }

  private highlightActionLabel(highlight: LyraHighlight, index: number, total: number): string {
    return regionHighlightLabel(
      highlight,
      index,
      total,
      this.effectiveLocale,
      (key, values) => this.localize(key, undefined, values),
    );
  }

  private expandAncestors(path: readonly PathSegment[], includeSelf = false): void {
    let next: Map<string, boolean> | undefined;
    const expand = (key: string, depth: number): void => {
      if (this.isExpanded(key, depth)) return;
      next ??= new Map(this.expandedOverrides);
      next.set(key, true);
    };
    for (let i = 0; i < path.length; i++) {
      if (typeof path[i] === 'number') expand(JSON.stringify(path.slice(0, i)), i);
    }
    if (includeSelf) expand(JSON.stringify(path), path.length);
    if (next) this.expandedOverrides = next;
  }

  /** Case-insensitive substring search over every element's tag name, attribute names/values, and own text. */
  async search(query: string): Promise<number> {
    query = typeof query === 'string' ? query : '';
    if (this.treeSource !== undefined) return this.sourceController.search(query);
    this.searchQuery = query;
    this.searchState = this.xmlState.kind === 'loaded' ? this.computeSearch(this.xmlState.doc) : EMPTY_SEARCH;
    this.activeSearchIndex = this.searchState.ordered.length ? 0 : -1;
    this.requestUpdate();
    this.emitSearchChange();
    if (this.activeSearchIndex >= 0) await this.scrollActiveMatchIntoView();
    return this.searchState.ordered.length;
  }

  /** Advances to the next match, wrapping to the first after the last. */
  async searchNext(): Promise<boolean> {
    if (this.treeSource !== undefined) return this.sourceController.stepSearch(1);
    if (!this.searchState.ordered.length) return false;
    this.activeSearchIndex = (this.activeSearchIndex + 1) % this.searchState.ordered.length;
    this.emitSearchChange();
    await this.scrollActiveMatchIntoView();
    return true;
  }

  /** Moves to the previous match, wrapping to the last before the first. */
  async searchPrevious(): Promise<boolean> {
    if (this.treeSource !== undefined) return this.sourceController.stepSearch(-1);
    if (!this.searchState.ordered.length) return false;
    this.activeSearchIndex = (this.activeSearchIndex - 1 + this.searchState.ordered.length) % this.searchState.ordered.length;
    this.emitSearchChange();
    await this.scrollActiveMatchIntoView();
    return true;
  }

  /** Clears the search query, active match and highlights, cancels any pending anchor, and emits `lr-search-change`. */
  clearSearch(): void {
    this.yieldAnchor();
    if (this.treeSource !== undefined) {
      this.sourceController.clearSearch();
      return;
    }
    this.searchQuery = '';
    this.searchState = this.xmlState.kind === 'loaded' ? this.computeSearch(this.xmlState.doc) : EMPTY_SEARCH;
    this.activeSearchIndex = -1;
    this.requestUpdate();
    this.emitSearchChange();
  }

  private async scrollActiveMatchIntoView(): Promise<void> {
    const pathKey = this.searchState.ordered[this.activeSearchIndex];
    if (pathKey === undefined) return;
    this.expandAncestors(JSON.parse(pathKey) as PathSegment[], true);
    const loadedState = this.xmlState;
    // A newer search, a step or a clear owns the scroll position from then on.
    const current = () => this.isConnected && this.xmlState === loadedState
      && this.searchState.ordered[this.activeSearchIndex] === pathKey;
    await this.updateComplete;
    if (!current()) return;
    let active = (this.nodeElements.get(pathKey) ?? this.renderRoot.querySelector('[data-active-match]')) as HTMLElement | null;
    if (!active && this.legacyVirtual.list && this.virtualRowIndexByPath) {
      const rowIndex = this.virtualRowIndexByPath.get(pathKey);
      if (rowIndex !== undefined) {
        if (!(await this.revealVirtualRow(rowIndex, current))) return;
        this.syncCursors();
        active = (this.nodeElements.get(pathKey) ?? this.renderRoot.querySelector('[data-active-match]')) as HTMLElement | null;
      }
    }
    if (active) revealInOwnScroller(active, 'center', motionScrollBehavior(this), this.legacyVirtual.base);
  }

  private emitSearchChange(): void {
    const sourceSearch = this.sourceController.sourceSearch;
    this.emit('lr-search-change', {
      query: this.searchQuery,
      matchCount: this.treeSource !== undefined ? (sourceSearch?.count ?? 0) : this.searchState.ordered.length,
      matchCountExact: this.treeSource !== undefined
        ? this.searchQuery.length <= VIEWER_SEARCH_QUERY_LIMIT && (sourceSearch?.exact ?? true)
        : this.searchState.matchCountExact,
      activeIndex: this.activeSearchIndex,
    });
  }

  private toggleNode(pathKey: string, expanded: boolean): void {
    const previousOverrides = this.expandedOverrides;
    const next = new Map(previousOverrides);
    const nextExpanded = !expanded;
    next.set(pathKey, nextExpanded);
    this.pendingSingleToggle = this.pendingSingleToggle === undefined
      ? { pathKey, expanded: nextExpanded, previousOverrides, nextOverrides: next }
      : undefined;
    this.expandedOverrides = next;
  }

  private isExpanded(pathKey: string, depth: number): boolean {
    const override = this.expandedOverrides.get(pathKey);
    if (override !== undefined) return override;
    if (this.searchState.forceExpand.has(pathKey)) return true;
    const expandDepth = this.safeExpandDepth;
    if (expandDepth !== undefined && depth >= expandDepth) return false;
    return true;
  }

  private emitCopyEvent(outcome: LyraClipboardWriteOutcome): void {
    if (outcome.ok) this.emit('lr-copy', outcome);
    else this.emit('lr-copy-error', outcome);
  }

  private resetCopyFeedback(): void {
    this.copyGeneration++;
    this.copyFeedback.clear();
  }

  private async copyText(text: string, key: string): Promise<void> {
    if (this.treeSource !== undefined) return;
    const owner = this.isConnected ? this.ownerDocument.defaultView : null;
    const generation = ++this.copyGeneration;
    this.copyFeedback.clear();
    const outcome = await writeClipboardText(owner, text);
    if (!owner || !this.isConnected || generation !== this.copyGeneration || this.ownerDocument.defaultView !== owner) return;
    this.copyFeedback.show(key, outcome.ok);
    const { src, xml } = this;
    reportCopyOutcome({
      emit: (_name, detail) => { if (detail) this.emitCopyEvent(detail); },
      announce: (ok) => this.sourceHost.announcements.announce(this.localize(ok ? 'copied' : 'copyFailed')),
    }, outcome, () => this.isConnected && generation === this.copyGeneration && this.ownerDocument.defaultView === owner
      && this.treeSource === undefined && this.src === src && this.xml === xml);
  }

  private serializeXml(node: Node): string | null {
    const XMLSerializerCtor = this.isConnected ? this.ownerDocument.defaultView?.XMLSerializer : undefined;
    return XMLSerializerCtor ? new XMLSerializerCtor().serializeToString(node) : null;
  }

  private copySerializedXml(node: Node, key: string): void {
    const text = this.serializeXml(node);
    if (text !== null) void this.copyText(text, key);
  }

  private copyButtonLabel(key: string, rest: string): string {
    const feedback = this.copyFeedback.for(key);
    return feedback ? this.localize(feedback.ok ? 'copied' : 'copyFailed') : rest;
  }

  /** The text of every row's copy button, resolved once per render. */
  private rowCopyLabel = '';

  private renderCopyButton(getNode: () => Node, name: string, key: string): TemplateResult | typeof nothing {
    if (!this.copyable) return nothing;
    const label = this.copyButtonLabel(key, this.localize('xmlViewerCopyNode', undefined, { name }));
    return html`
      <button
        part="copy-button"
        type="button"
        aria-label=${label}
        @click=${(e: Event) => {
          e.stopPropagation();
          this.copySerializedXml(getNode(), key);
        }}
      >
        ${this.copyButtonLabel(key, this.rowCopyLabel)}
      </button>
    `;
  }

  private renderNode(el: Element, path: PathSegment[], depth: number, budget: RenderBudget): TemplateResult | typeof nothing {
    if (budget.remaining-- <= 0) {
      budget.truncated = true;
      return nothing;
    }
    const pathKey = JSON.stringify(path);
    const childCount = this.childCounts.get(el) ?? 0;
    const hasChildren = childCount > 0;
    const expanded = hasChildren && this.isExpanded(pathKey, depth);
    const indentStyle: StyleInfo = { 'padding-inline-start': `calc(${Math.min(depth, MAX_VISUAL_DEPTH)} * var(--lr-space-l))` };
    let elementIndex = 0;
    const childRows: Array<TemplateResult | typeof nothing> = [];
    if (expanded) {
      for (let node = el.firstChild; node; node = node.nextSibling) {
        if (!isRenderedXmlChild(node)) continue;
        if (budget.remaining <= 0) {
          budget.truncated = true;
          break;
        }
        if (node.nodeType === Node.ELEMENT_NODE) {
          childRows.push(this.renderNode(node as Element, [...path, elementIndex++], depth + 1, budget));
          continue;
        }
        budget.remaining--;
        if (node.nodeType === Node.TEXT_NODE) {
          childRows.push(html`<div part="text" class="row" style=${styleMap(indentStyle)} ?data-match=${this.searchState.textMatches.has(pathKey)}>${node.textContent}</div>`);
          continue;
        }
        if (node.nodeType === Node.COMMENT_NODE) {
          childRows.push(html`<div part="comment" class="row" style=${styleMap(indentStyle)}>&lt;!--${node.textContent}--&gt;</div>`);
          continue;
        }
        if (node.nodeType === Node.CDATA_SECTION_NODE) {
          childRows.push(html`<div part="cdata" class="row" style=${styleMap(indentStyle)}>&lt;![CDATA[${node.textContent}]]&gt;</div>`);
          continue;
        }
        childRows.push(html`<div part="pi" class="row" style=${styleMap(indentStyle)}>&lt;?${(node as ProcessingInstruction).target} ${node.textContent}?&gt;</div>`);
      }
    }

    return html`${this.renderElementRow(el, pathKey, depth, childCount, expanded)}${childRows}`;
  }

  private renderLoadedTree(doc: Document, capped: boolean): { template: TemplateResult; virtualized: boolean } {
    const deps = [
      doc, this.searchState, this.expandedOverrides, this.expandDepth, this.copyable,
      this.copyFeedback.state, this.renderedHighlights, this.activeHighlightId, this.strings,
      this.effectiveLocale, lyraLocaleCatalogVersion(this.renderMessageLocale), this.explicitRefresh, this.effectiveMaxRows, capped, this.extraAttr,
    ];
    if (this.treeMemo && deps.every((value, index) => value === this.treeMemo!.deps[index])) {
      return { template: this.treeMemo.template, virtualized: this.treeMemo.virtualized };
    }
    const previousSource = this.virtualProjectionCache?.source ?? null;
    const built = this.buildLoadedTree(doc, capped);
    const nextSource = built.virtualized ? (this.virtualProjectionCache?.source ?? null) : null;
    if (!built.virtualized || previousSource !== nextSource) {
      this.nodeElements.clear();
      this.attributeElements.clear();
      this.pendingVirtualRowRefresh = false;
    } else if (nextSource !== null) {
      this.pendingVirtualRowRefresh = true;
    }
    this.treeMemo = { deps, template: built.template, virtualized: built.virtualized };
    return built;
  }

  private renderElementAttributes(el: Element, pathKey: string): TemplateResult[] | typeof nothing {
    const attrCount = el.attributes.length;
    if (attrCount === 0) return nothing;
    const limit = Math.min(attrCount, MAX_RENDERED_ATTRIBUTES);
    const rendered = new Array<TemplateResult>(limit);
    for (let index = 0; index < limit; index += 1) {
      const a = index === limit - 1 && this.extraAttr?.ownerElement === el ? this.extraAttr : el.attributes[index]!;
      const key = attrKey(pathKey, a.name);
      let boundAttr: Element | undefined;
      rendered[index] = html` <span part="attribute"
        ${ref((element) => {
          if (element) {
            boundAttr = element;
            this.attributeElements.set(key, element);
          } else if (boundAttr && this.attributeElements.get(key) === boundAttr) {
            this.attributeElements.delete(key);
          }
        })}
        ?data-active=${this.activeAttr === key}
        ><span part="attribute-name">${a.name}</span>="<span
          part="attribute-value"
          ?data-match=${this.searchState.attrMatches.has(key)}
          >${a.value}</span
        >"</span
      >`;
    }
    return rendered;
  }

  private renderElementRow(
    el: Element,
    pathKey: string,
    depth: number,
    childCount: number,
    expanded: boolean,
  ): TemplateResult {
    const hasChildren = childCount > 0;
    const indentStyle: StyleInfo = { 'padding-inline-start': `calc(${Math.min(depth, MAX_VISUAL_DEPTH)} * var(--lr-space-l))` };
    const isMatch = this.searchState.matches.has(pathKey);
    const activeMatchKey = this.searchState.ordered[this.activeSearchIndex];
    const entries = this.renderedHighlights.get(pathKey);
    const tint = entries?.[0]?.highlight;
    const toggleLabel = el.tagName;
    let boundNode: Element | undefined;
    return html`
      <div
        part="node"
        ${ref((element) => {
          if (element) {
            boundNode = element;
            this.nodeElements.set(pathKey, element);
          } else if (boundNode && this.nodeElements.get(pathKey) === boundNode) {
            this.nodeElements.delete(pathKey);
          }
        })}
        class="row"
        style=${styleMap(indentStyle)}
        ?data-active=${this.activePath === pathKey}
        ?data-match=${isMatch}
        ?data-active-match=${isMatch && pathKey === activeMatchKey}
        data-highlight=${tint ? (tint.tone ?? 'accent') : nothing}
        ?data-active-highlight=${tint !== undefined && tint.id === this.activeHighlightId}
      >
        ${hasChildren
          ? html`<button
              part="toggle"
              type="button"
              aria-expanded=${expanded ? 'true' : 'false'}
              aria-label=${this.localize('xmlViewerToggleNode', undefined, { name: toggleLabel })}
              @click=${() => this.toggleNode(pathKey, expanded)}
            >
              <span class="chevron">${chevronIcon()}</span>
            </button>`
          : html`<span part="toggle-placeholder" aria-hidden="true"></span>`}
        <span class="syntax"
          >&lt;<span part="tag" ?data-match=${this.searchState.tagMatches.has(pathKey)}>${el.tagName}</span
          >${this.renderElementAttributes(el, pathKey)}${el.attributes.length > MAX_RENDERED_ATTRIBUTES
            ? html` <span part="attribute-more">${this.localize('showMoreCollapsed', undefined, {
                count: getPlainNumberFormat(this.effectiveLocale).format(el.attributes.length - MAX_RENDERED_ATTRIBUTES),
              })}</span>`
            : nothing}&gt;</span
        >
        ${!expanded && hasChildren
          ? html`<span class="preview">${this.localize('xmlViewerChildCount', undefined, {
              count: getPlainNumberFormat(this.effectiveLocale).format(childCount),
              pluralCount: childCount,
            })}</span>`
          : nothing}
        ${entries?.map(({ highlight, index, total }) => html`<button
              part="highlight-action"
              type="button"
              data-highlight-id=${highlight.id}
              aria-label=${this.highlightActionLabel(highlight, index, total)}
              @click=${(e: Event) => {
                e.stopPropagation();
                this.emit('lr-highlight-activate', { highlightId: highlight.id });
              }}
            >
              ${normalizeLabel(highlight.label) ?? this.highlightActionLabel(highlight, index, total)}
            </button>`)}
        ${this.renderCopyButton(() => el, toggleLabel, pathKey)}
      </div>
    `;
  }

  private renderVirtualRow = (row: XmlFlatRow): TemplateResult => {
    if (row.kind === 'element') {
      return this.renderElementRow(row.element, row.pathKey, row.depth, row.childCount, row.expanded);
    }
    const indentStyle: StyleInfo = { 'padding-inline-start': `calc(${Math.min(row.depth, MAX_VISUAL_DEPTH)} * var(--lr-space-l))` };
    if (row.kind === 'text') {
      return html`<div part="text" class="row" style=${styleMap(indentStyle)} ?data-match=${this.searchState.textMatches.has(row.parentPathKey)}>${row.node.textContent}</div>`;
    }
    if (row.kind === 'comment') {
      return html`<div part="comment" class="row" style=${styleMap(indentStyle)}>&lt;!--${row.node.textContent}--&gt;</div>`;
    }
    if (row.kind === 'cdata') {
      return html`<div part="cdata" class="row" style=${styleMap(indentStyle)}>&lt;![CDATA[${row.node.textContent}]]&gt;</div>`;
    }
    return html`<div part="pi" class="row" style=${styleMap(indentStyle)}>&lt;?${(row.node as ProcessingInstruction).target} ${row.node.textContent}?&gt;</div>`;
  };

  private buildLoadedTree(doc: Document, capped: boolean): { template: TemplateResult; virtualized: boolean } {
    const maxRows = this.effectiveMaxRows;
    if (capped) {
      const expansionSearchKey = this.safeExpandDepth === undefined
        ? null
        : (this.searchState.forceExpand.size > 0 ? this.searchState.forceExpand : null);
      let cached = this.virtualProjectionCache;
      if (
        !cached
        || cached.doc !== doc
        || cached.expandedOverrides !== this.expandedOverrides
        || cached.expandDepth !== this.expandDepth
        || cached.expansionSearchKey !== expansionSearchKey
        || cached.maxRows !== maxRows
      ) {
        const isExpanded = (pathKey: string, depth: number): boolean => this.isExpanded(pathKey, depth);
        const pendingToggle = this.pendingSingleToggle;
        this.pendingSingleToggle = undefined;
        const patched =
          cached?.projection != null
          && pendingToggle !== undefined
          && cached.doc === doc
          && cached.expandDepth === this.expandDepth
          && cached.expansionSearchKey === expansionSearchKey
          && cached.maxRows === maxRows
          && cached.expandedOverrides === pendingToggle.previousOverrides
          && this.expandedOverrides === pendingToggle.nextOverrides
            ? patchXmlFlatProjection(cached.projection, pendingToggle.pathKey, pendingToggle.expanded, maxRows, this.childCounts, isExpanded)
            : undefined;
        const projected = patched !== undefined ? patched : flattenXmlRowsIfLarge(doc.documentElement, maxRows, this.childCounts, isExpanded);
        const source: LyraVirtualListIndexedSource<XmlFlatRow> | null = projected
          ? {
              count: projected.rows.length,
              itemAt: (index) => projected.rows[index]!,
              keyAt: (index) => projected.rows[index]!.key,
              indexOfKey: (key) => (typeof key === 'string' ? (projected.rowIndexByKey.get(key) ?? -1) : -1),
            }
          : null;
        cached = {
          doc,
          expandedOverrides: this.expandedOverrides,
          expandDepth: this.expandDepth,
          expansionSearchKey,
          maxRows,
          projection: projected,
          source,
          truncated: projected?.truncated ?? false,
          rowIndexByPath: projected?.rowIndexByPath,
        };
        this.virtualProjectionCache = cached;
      } else {
        this.pendingSingleToggle = undefined;
      }
      if (cached && cached.source !== null) {
        this.legacyVirtual.ensure(doc);
        this.virtualRowIndexByPath = cached.rowIndexByPath;
        return {
          virtualized: true,
          template: html`<div part="tree" ${ref((element) => { this.treeElement = (element as HTMLElement | undefined) ?? null; })}
            @focusin=${this.treeFocus.onFocusIn} @keydown=${this.treeFocus.onKeyDown}><lr-virtual-list
              class="legacy-virtual-list"
              row-projection="light"
              row-height="auto"
              .source=${cached.source}
              .renderItem=${this.renderVirtualRow}
              .overscan=${6}
              @lr-visible-range-change=${this.legacyVirtual.onRangeChange}
              @lr-virtual-scroll=${this.legacyVirtual.stopInternalEvent}
              @lr-load-more=${this.legacyVirtual.stopInternalEvent}
              ${ref(this.legacyVirtual.bindList)}
            ></lr-virtual-list></div>${cached.truncated
            ? html`<p part="limit">${this.localize('xmlViewerLimit', undefined, {
                count: getPlainNumberFormat(this.effectiveLocale).format(maxRows),
              })}</p>`
            : nothing}`,
        };
      }
    } else {
      this.pendingSingleToggle = undefined;
    }
    this.virtualRowIndexByPath = undefined;
    const budget: RenderBudget = { remaining: maxRows, truncated: false };
    const tree = this.renderNode(doc.documentElement, [], 0, budget);
    return {
      virtualized: false,
      template: html`<div part="tree" ${ref((element) => { this.treeElement = (element as HTMLElement | undefined) ?? null; })}
        @focusin=${this.treeFocus.onFocusIn} @keydown=${this.treeFocus.onKeyDown}>${tree}</div>${budget.truncated
        ? html`<p part="limit">${this.localize('xmlViewerLimit', undefined, {
            count: getPlainNumberFormat(this.effectiveLocale).format(maxRows),
          })}</p>`
        : nothing}`,
    };
  }

  override render(): TemplateResult {
    if (this.treeSource !== undefined) {
      viewerSemanticRole(this, null);
      return this.sourceController.render();
    }
    const maxHeight = sanitizeCssLength(this.maxHeight);
    const label = viewerSemanticLabel(this, normalizeLabel(this.name) ?? this.localize('xmlViewerLabel'));
    const state = this.xmlState;
    const highlightDeps = [state, this.highlights, this.activeHighlightId, this.effectiveMaxNodes];
    if (!this.highlightDeps || highlightDeps.some((value, index) => value !== this.highlightDeps![index])) {
      this.highlightDeps = highlightDeps;
      const highlights = this.resolveHighlights();
      this.renderedHighlights = highlights.byPath;
      this.highlightCount = highlights.shown;
      this.highlightTotal = highlights.total;
    }
    const viewport = this.legacyVirtual.detectViewport(
      state.kind === 'loaded' && Boolean(state.doc.documentElement),
      Boolean(maxHeight),
      '--lr-xml-viewer-max-height',
      this.withWindowing,
    );
    const loadedTree = state.kind === 'loaded' && state.doc.documentElement
      // Without the list element the whole tree is rendered instead, up to the same row limit.
      ? this.renderLoadedTree(state.doc, viewport.bounded && !this.legacyVirtual.unavailableFor(state.doc))
      : null;
    const baseClass = this.legacyVirtual.baseClass(Boolean(loadedTree?.virtualized), viewport) ?? nothing;
    return html`
      <div
        part="base"
        class=${baseClass}
        ${ref(this.legacyVirtual.bindBase)}
        role=${viewerSemanticRole(this, 'region') ?? nothing}
        style=${styleMap(maxHeight ? { '--lr-xml-viewer-max-height': maxHeight } : {})}
        aria-label=${label ?? nothing}
        aria-busy=${state.kind === 'loading' ? 'true' : 'false'}
      >
        ${this.copyable && state.kind === 'loaded'
          ? html`
              <div part="toolbar">
                <button
                  part="copy-button"
                  type="button"
                  aria-label=${this.copyButtonLabel('document', this.localize('xmlViewerCopyDocument'))}
                  @click=${() => this.copySerializedXml(state.doc, 'document')}
                >
                  ${this.copyButtonLabel('document', this.localize('copy'))}
                </button>
              </div>
            `
          : nothing}
        ${loadedTree
          ? loadedTree.template
          : state.kind === 'loading'
            ? renderViewerLoading(this.localize('loadingDocument'))
            : state.kind === 'error'
              ? html`<div part="error">${state.message()}</div>`
              : html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeDocument') })}</p>`}
        ${loadedTree ? renderHighlightLimit(this, this.highlightCount, this.highlightTotal) : nothing}${this.renderAnchorLiveRegion()}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-xml-viewer': LyraXmlViewer;
  }
}
