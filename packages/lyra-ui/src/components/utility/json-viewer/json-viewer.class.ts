import { prefersReducedMotion } from '../../../internal/motion.js';
import {
  detectBoundedViewport,
  hasExternalHostBlockSize,
  revealInOwnScroller,
} from '../../../internal/reveal-row.js';
import { tag } from '../../../internal/prefix.js';
import type {
  LyraVirtualList,
  LyraVirtualListIndexedSource,
} from '../../layout/virtual-list/virtual-list.class.js';
import {
  computeJsonSearch,
  EMPTY_JSON_SEARCH,
  flattenJsonRowsIfLarge,
  patchJsonFlatProjection,
  type JsonFlatProjection,
  type JsonFlatRow,
  type JsonPathSegment,
  type JsonSearchState,
  type JsonSnapshotValue,
  type JsonValueType,
} from './json-legacy-rows.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { ref } from 'lit/directives/ref.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { styleMap, type StyleInfo } from '../../../internal/style-map.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel, srOnly } from '../../../internal/a11y.js';
import { isModifiedOrComposingKey, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { chevronIcon } from '../../../internal/icons.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { finiteCount } from '../../../internal/numbers.js';
import { RovingTreeFocus } from '../../../internal/roving-tree-focus.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { viewerSearchDetail } from '../../../internal/viewer-search.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { styles } from './json-viewer.styles.js';
import type { LyraHierarchySource, LyraHierarchyQuery, LyraInspectionNode } from '../../../data-sources.js';
import type { HierarchySourceController } from '../../../internal/hierarchy-source-controller.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import type {
  HierarchySourceCopyController,
  HierarchySourceSearchController,
} from '../../../internal/hierarchy-source-search.js';
import { HierarchySourceRuntimeGate } from '../../../internal/lazy-hierarchy-source.js';
import { hierarchySourceStyles } from '../../../internal/hierarchy-source-view.styles.js';
export type JsonViewerTreeSource = LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery>;

import { sanitizeCssLength } from '../../../internal/safe-css.js';
import {
  writeClipboardText,
  type LyraClipboardWriteOutcome,
  type LyraClipboardWriteFailure,
  type LyraClipboardWriteSuccess,
} from '../../../internal/clipboard.js';
import { copyOutcome, KeyedCopyFeedback, reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_collapse, LYRA_DEFAULT_copied, LYRA_DEFAULT_copy, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_countAtLeast, LYRA_DEFAULT_expand, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_sourceSearchUnavailable, LYRA_DEFAULT_treeSourceError, LYRA_DEFAULT_treeSourceSummary, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_circularReference, LYRA_DEFAULT_copyJson, LYRA_DEFAULT_jsonArray, LYRA_DEFAULT_jsonCopyLabel, LYRA_DEFAULT_jsonItemCount, LYRA_DEFAULT_jsonKeyCount, LYRA_DEFAULT_jsonObject, LYRA_DEFAULT_jsonToggleLabel, LYRA_DEFAULT_jsonValue, LYRA_DEFAULT_jsonViewerLabel, LYRA_DEFAULT_jsonViewerLimit } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

interface RenderBudget {
  remaining: number;
  truncated: boolean;
}

const MAX_JSON_NODES = 5000;
const MAX_JSON_DEPTH = 100;
const MAX_CLIPBOARD_BYTES = 25 * 1024 * 1024;

function assertClipboardSize(text: string): string {
  if (
    text.length > MAX_CLIPBOARD_BYTES ||
    (text.length * 3 > MAX_CLIPBOARD_BYTES &&
      new TextEncoder().encode(text).byteLength > MAX_CLIPBOARD_BYTES)
  ) {
    throw new RangeError('JSON clipboard output exceeds the maximum size.');
  }
  return text;
}
const SOURCE_ROW_COPY_STOP_KEYS = new Set([
  'Enter',
  ' ',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
]);
const OMIT_JSON_SNAPSHOT = Symbol('omit-json-viewer-snapshot');

interface JsonSnapshotBudget {
  remainingNodes: number;
  remainingInspections: number;
  truncated: boolean;
}

type JsonSnapshotContainer = { readonly [key: string]: JsonSnapshotValue } | JsonSnapshotValue[];

interface JsonSnapshot {
  readonly value: JsonSnapshotValue;
  readonly truncated: boolean;
}

function isArrayContainer(value: unknown): value is readonly unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isSnapshotArray(value: JsonSnapshotValue): value is readonly JsonSnapshotValue[] {
  return Array.isArray(value);
}

/**
 * Projects the caller-owned value once through own data descriptors. Every downstream path uses
 * this frozen graph, so rendering, search, and clipboard serialization cannot invoke an accessor
 * or reread a proxy after admission. The projection preserves ordinary holes, aliases, and cycles;
 * unsafe branches and unsupported opaque leaves are omitted instead of coercing them.
 */
function snapshotJsonData(value: unknown, maxNodes: number): JsonSnapshot {
  const budget: JsonSnapshotBudget = {
    remainingNodes: maxNodes,
    // Reflection is independently bounded, but has headroom for opaque/non-enumerable own names so
    // they cannot consume the smaller admitted JSON-node budget.
    remainingInspections: maxNodes * 2,
    truncated: false,
  };
  const copies = new WeakMap<object, JsonSnapshotContainer>();
  const projected = snapshotJsonValue(value, budget, copies, 0);
  return Object.freeze({
    value: projected === OMIT_JSON_SNAPSHOT ? undefined : projected,
    truncated: budget.truncated || projected === OMIT_JSON_SNAPSHOT,
  });
}

function snapshotJsonValue(
  value: unknown,
  budget: JsonSnapshotBudget,
  copies: WeakMap<object, JsonSnapshotContainer>,
  depth: number,
): JsonSnapshotValue | typeof OMIT_JSON_SNAPSHOT {
  // Callers admit a value only while `remainingNodes` is positive (`effectiveMaxNodes` is at least 1).
  budget.remainingNodes -= 1;
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return value;
  }
  if (typeof value !== 'object') {
    budget.truncated = true;
    return OMIT_JSON_SNAPSHOT;
  }
  const source = value;
  const existing = copies.get(source);
  if (existing) return existing;
  const array = isArrayContainer(source);
  if (depth >= MAX_JSON_DEPTH) {
    budget.truncated = true;
    const shell: JsonSnapshotContainer = array ? [] : Object.create(null);
    copies.set(source, shell);
    return Object.freeze(shell);
  }
  return array
    ? snapshotJsonArray(source, budget, copies, depth)
    : snapshotJsonObject(source, budget, copies, depth);
}

function snapshotJsonArray(
  source: readonly unknown[],
  budget: JsonSnapshotBudget,
  copies: WeakMap<object, JsonSnapshotContainer>,
  depth: number,
): JsonSnapshotValue | typeof OMIT_JSON_SNAPSHOT {
  const length = getOwnDataDescriptor(source, 'length');
  if (
    length === MISSING_OWN_DATA_DESCRIPTOR ||
    length === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof length.value !== 'number' ||
    !Number.isSafeInteger(length.value) ||
    length.value < 0
  ) {
    budget.truncated = true;
    return OMIT_JSON_SNAPSHOT;
  }
  const projected: JsonSnapshotValue[] = [];
  copies.set(source, projected);
  let retainedLength = 0;
  const count = Math.min(length.value, budget.remainingInspections);
  if (count < length.value) budget.truncated = true;
  for (let index = 0; index < count; index += 1) {
    if (budget.remainingNodes <= 0 || budget.remainingInspections <= 0) {
      budget.truncated = true;
      break;
    }
    budget.remainingInspections -= 1;
    retainedLength = index + 1;
    const descriptor = getOwnDataDescriptor(source, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR) continue;
    if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
      budget.truncated = true;
      continue;
    }
    const child = snapshotJsonValue(descriptor.value, budget, copies, depth + 1);
    if (child === OMIT_JSON_SNAPSHOT) {
      budget.truncated = true;
      continue;
    }
    projected[index] = child;
  }
  projected.length = retainedLength;
  return Object.freeze(projected);
}

function snapshotJsonObject(
  source: object,
  budget: JsonSnapshotBudget,
  copies: WeakMap<object, JsonSnapshotContainer>,
  depth: number,
): JsonSnapshotValue | typeof OMIT_JSON_SNAPSHOT {
  const projected = Object.create(null) as Record<string, JsonSnapshotValue>;
  copies.set(source, projected);
  try {
    // Object.keys()/for-in resolve every key's enumerability first, which lets one hostile Proxy
    // descriptor trap abort its later valid siblings before getOwnDataDescriptor() can contain it.
    // The own-key list crosses only [[OwnPropertyKeys]]; individual descriptor reads below stay
    // bounded and independently fail closed.
    const keys = Object.getOwnPropertyNames(source);
    for (const key of keys) {
      if (budget.remainingInspections <= 0) {
        budget.truncated = true;
        break;
      }
      budget.remainingInspections -= 1;
      const descriptor = getOwnDataDescriptor(source, key);
      if (descriptor === MISSING_OWN_DATA_DESCRIPTOR) continue;
      if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR || !descriptor.enumerable) {
        if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) budget.truncated = true;
        continue;
      }
      if (budget.remainingNodes <= 0) {
        budget.truncated = true;
        break;
      }
      const child = snapshotJsonValue(descriptor.value, budget, copies, depth + 1);
      if (child === OMIT_JSON_SNAPSHOT) {
        budget.truncated = true;
        continue;
      }
      Object.defineProperty(projected, key, {
        value: child,
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
    return Object.freeze(projected);
  } catch {
    copies.delete(source);
    budget.truncated = true;
    return OMIT_JSON_SNAPSHOT;
  }
}

/** A bounded prefix of the owned snapshot; source descriptors were checked at admission. */
function entriesOf(
  value: JsonSnapshotValue,
  limit: number,
): {
  entries: [JsonPathSegment, JsonSnapshotValue][];
  truncated: boolean;
  total: number;
  exact: boolean;
} {
  const entries: [JsonPathSegment, JsonSnapshotValue][] = [];
  if (isSnapshotArray(value)) {
    const total = value.length;
    const count = Math.min(total, limit);
    for (let index = 0; index < count; index += 1) {
      // Frozen arrays still inherit Array.prototype. A hole must not read an inherited getter.
      entries.push([index, Object.hasOwn(value, index) ? value[index] : undefined]);
    }
    return { entries, truncated: total > count, total, exact: true };
  }
  // Only containers reach this helper, so anything that is not an array is an owned record.
  const record = value as Record<string, JsonSnapshotValue>;
  let total = 0;
  for (const key in record) {
    total += 1;
    if (entries.length < limit) entries.push([key, record[key]!]);
  }
  return { entries, truncated: total > entries.length, total, exact: true };
}

/** O(1) non-empty check for an owned container snapshot without allocating `Object.keys()`. */
function hasContainerEntries(value: JsonSnapshotValue): boolean {
  if (isSnapshotArray(value)) return value.length > 0;
  for (const _key in value as Record<string, JsonSnapshotValue>) return true;
  return false;
}

/** The entry count of an owned container snapshot. */
function containerSize(value: JsonSnapshotValue): number {
  if (isSnapshotArray(value)) return value.length;
  return Object.keys(value as Record<string, JsonSnapshotValue>).length;
}

function valueType(value: JsonSnapshotValue): JsonValueType {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (isSnapshotArray(value)) return 'array';
  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return t;
  if (t === 'object') return 'object';
  // BigInt is admitted and displayed as its decimal string.
  return 'string';
}

/** How a scalar row places its key and value; see `LyraJsonViewer.layout`. */
export type LyraJsonViewerLayout = 'auto' | 'inline' | 'stacked';

const JSON_VIEWER_LAYOUT = literalSetConverter<LyraJsonViewerLayout>(['auto', 'inline', 'stacked'], 'auto');

/** Positions right after a key separator, or between a lower-case letter and an upper-case one. */
const KEY_BREAK_POINT = /(?<=[_\-./:@])(?=.)|(?<=\p{Ll})(?=\p{Lu})/u;

/**
 * A key label with a `<wbr>` line-break opportunity after each separator and at each camelCase
 * hump, so a long key such as `monthly_contribution_amount` wraps between its words rather than
 * mid-word. `overflow-wrap: anywhere` stays the last resort for a single overlong segment. The
 * text content, and with it search and copy, is unchanged.
 */
function keyWithBreaks(label: string): unknown {
  const segments = label.split(KEY_BREAK_POINT);
  if (segments.length < 2) return label;
  return segments.map((segment, index) => (index === 0 ? segment : html`<wbr>${segment}`));
}

function formatPrimitive(value: JsonSnapshotValue, type: JsonValueType): string {
  if (type === 'string' && typeof value === 'string') return JSON.stringify(value);
  return String(value);
}

export interface LyraJsonViewerEventMap {
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
}
/**
 * `<lr-json-viewer>` — a collapsible, copyable tree view for an arbitrary
 * JSON-serializable value (object/array/string/number/boolean/null/
 * undefined). Serves as the fallback renderer wherever a raw payload (tool
 * call arguments, a tool result, an API response) needs inspecting without a
 * bespoke view.
 *
 * Expand/collapse state is keyed by structural path (not by object identity),
 * so it survives a `data` reassignment that keeps the same shape -- e.g. a
 * streaming tool result reassigned as a fresh object per patch.
 * Imperative search-cursor changes are appended to the shared light-DOM polite announcement sink;
 * initial/reconnect state and changes while the host is accessibility-hidden are silent, and the
 * shadow tree retains only an `aria-hidden` text mirror.
 *
 * Property-only treeSource displays a complete provider hierarchy without admitting data. Source
 * rows use own-descriptor closed inspection records (65,536 units per field); the shared cache,
 * staging, focused row and projection state share a 2,000,000-unit envelope. Over-budget records
 * fail closed. Source search counts global nodes, not separate key/value occurrences, and retains
 * at most 10,000 hits regardless of maxNodes. Partial or unavailable search is never exact.
 * Provider copy returns a complete node/subtree/document within 25 MiB UTF-8; mounted rows are
 * never serialized as a substitute. maxHeight constrains the source scroller; source expansion is
 * provider-owned. Removing treeSource restores the current data value.
 *
 * Keyboard: the data tree is one Tab stop (the last focused control, else the first). ArrowUp and
 * ArrowDown move between rows, keeping to the same kind of control where the row has one;
 * ArrowLeft and ArrowRight move between a row's toggle and copy button (visual, because the tree keeps left-to-right row order under RTL); Home
 * and End reach the first and last row. Enter and Space activate the focused button.
 *
 * @customElement lr-json-viewer
 * @event lr-copy - Clipboard writing from the top-level or per-node action fulfilled. The frozen
 *   shared outcome detail is `{ ok: true, text }`.
 * @event lr-copy-error - Clipboard writing failed. The frozen shared outcome detail is
 *   `{ ok: false, text, reason, error }`.
 * @event lr-search-change - Fired whenever the search query, match count, or active-match cursor
 *   changes -- from `runSearch()`/`searchNext()`/`searchPrevious()`/`clearSearch()`, or a direct
 *   `query`/`data` property write. `detail: { query, matchCount, matchCountExact, activeIndex }`;
 *   `matchCountExact=false` means the bounded count is a known lower bound.
 * @cssprop --lr-json-viewer-toggle-hover-bg - Hover fill of the toggle control.
 * @cssprop --lr-json-viewer-toggle-hover-color - Hover text color of the toggle control.
 * @cssprop --lr-json-viewer-toggle-active-bg - Active fill of the toggle control.
 * @cssprop --lr-json-viewer-toggle-active-color - Active text color of the toggle control.
 * @cssprop --lr-json-viewer-copy-hover-bg - Hover fill of the copy control.
 * @cssprop --lr-json-viewer-copy-hover-color - Hover text color of the copy control.
 * @cssprop --lr-json-viewer-copy-active-bg - Active fill of the copy control.
 * @cssprop --lr-json-viewer-copy-active-color - Active text color of the copy control.
 * @csspart base - The root scroll container; respects `max-height`.
 * @csspart toolbar - The wrapper around the top-level copy button (only rendered when `copyable`).
 * @csspart tree - The wrapper around the rendered node tree.
 * @csspart row - A single structural JSON row (opening/value rows and closing-delimiter rows).
 * @csspart key - An object property key or array index label.
 * @csspart value - A primitive value's text -- carries `data-type` (`string`/`number`/`boolean`/`null`/`undefined`, or `circular` for a self-reference marker in place of a re-visited container's subtree) for per-type coloring, `data-match` while it matches `query`, and `data-active` while it is the current `searchNext()`/`searchPrevious()` cursor position.
 * @csspart bracket - A `{`, `}`, `[`, or `]` delimiter.
 * @csspart toggle - A container node's expand/collapse button (hidden, but present for row alignment, on leaf/empty nodes),
 *   named `Toggle {label}` (`jsonToggleLabel`) in both states while `aria-expanded` reports the state.
 * @csspart copy-button - A copy-to-clipboard button -- the top-level one (in `toolbar`, labelled "Copy JSON to clipboard") or a per-node one (only rendered when `copyable`; labelled with its own key/type, e.g. "Copy age", so assistive tech can tell rows apart).
 * @csspart source-list - Source-only bounded virtual scroller.
 * @csspart source-row - Source-only flat tree item with logical hierarchy metadata.
 * @csspart source-toggle - Source-only expand/collapse or retry action.
 * @csspart source-label - Source-only inspection content with key/value/copy-button parts.
 * @csspart source-status - Source-only loading, empty, and full-source count status.
 * @csspart source-error - Source-only projection or row admission failure.
 * @csspart search-status - Unavailable or partial global source search status.
 * @csspart limit - Localized notice shown when the depth/node traversal budget truncates rendering or search.
 * @cssprop [--lr-json-viewer-max-height=none] - Cap on `[part="base"]`'s block size, past which the
 *   viewer scrolls internally. The `maxHeight` property sets this token inline on `[part="base"]`.
 * @cssprop [--lr-json-viewer-font=var(--lr-font-mono)] - Font family used for the rendered tree.
 * @cssprop [--lr-json-viewer-match-bg=var(--lr-color-warning-quiet)] - Background (and
 *   surrounding box-shadow) of a key/value that currently matches `query`.
 * @cssprop [--lr-json-viewer-row-hover-bg=var(--lr-color-brand-quiet)] - Hover background for a
 *   structural row.
 * @cssprop [--lr-json-viewer-active-outline=var(--lr-focus-ring-color)] - Outline color for the
 *   current imperative search match.
 * @cssprop [--lr-json-viewer-string-color=var(--lr-color-success)] - String value color.
 * @cssprop [--lr-json-viewer-number-color=var(--lr-color-brand)] - Number value color.
 * @cssprop [--lr-json-viewer-boolean-color=var(--lr-color-warning)] - Boolean value color.
 * @cssprop [--lr-json-viewer-null-color=var(--lr-color-text-quiet)] - Null, undefined, and
 *   circular-reference marker color.
 * @cssprop --lr-icon-button-bg - Resting background of the icon-only action buttons.
 * @cssprop --lr-icon-button-border - Resting border of the icon-only action buttons.
 * @cssprop --lr-icon-button-color - Resting foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-radius - Corner radius of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the icon-only action buttons.
 * @status stable
 * @since 4.0.0
 */
export class LyraJsonViewer extends LyraElement<LyraJsonViewerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    circularReference: LYRA_DEFAULT_circularReference,
    collapse: LYRA_DEFAULT_collapse,
    copied: LYRA_DEFAULT_copied,
    copy: LYRA_DEFAULT_copy,
    copyFailed: LYRA_DEFAULT_copyFailed,
    copyJson: LYRA_DEFAULT_copyJson,
    countAtLeast: LYRA_DEFAULT_countAtLeast,
    expand: LYRA_DEFAULT_expand,
    jsonArray: LYRA_DEFAULT_jsonArray,
    jsonCopyLabel: LYRA_DEFAULT_jsonCopyLabel,
    jsonItemCount: LYRA_DEFAULT_jsonItemCount,
    jsonKeyCount: LYRA_DEFAULT_jsonKeyCount,
    jsonObject: LYRA_DEFAULT_jsonObject,
    jsonToggleLabel: LYRA_DEFAULT_jsonToggleLabel,
    jsonValue: LYRA_DEFAULT_jsonValue,
    jsonViewerLabel: LYRA_DEFAULT_jsonViewerLabel,
    jsonViewerLimit: LYRA_DEFAULT_jsonViewerLimit,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    sourceSearchUnavailable: LYRA_DEFAULT_sourceSearchUnavailable,
    treeSourceError: LYRA_DEFAULT_treeSourceError,
    treeSourceSummary: LYRA_DEFAULT_treeSourceSummary,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, hierarchySourceStyles, styles, srOnly];
  private _treeSource?: JsonViewerTreeSource;
  private sourceMode = false;
  private copyIntent = 0;
  private sourceSearchIntent = 0;
  private sourceBinding?: { source: JsonViewerTreeSource | undefined; query: string; locale: string };
  private sourceAnnouncement?: string;
  private provider?: HierarchySourceController<LyraInspectionNode>;
  private searchController?: HierarchySourceSearchController;
  private copyController?: HierarchySourceCopyController;
  // Source mode loads its provider controller, search/copy helpers, view and virtualized list on first use.
  /** Paints the provider-backed rows from the lazily loaded hierarchy source view.
   * @renderController HierarchySourceRuntimeGate */
  private readonly sourceRuntime = new HierarchySourceRuntimeGate(this, () => import('../../lr-virtual-list.js'));
  private get hierarchy(): HierarchySourceController<LyraInspectionNode> | undefined {
    const runtime = this.sourceRuntime.runtime;
    return runtime && (this.provider ??= new runtime.controller.HierarchySourceController(this, {
      normalize: (value, key) => runtime.search.normalizeInspectionSourceNode(value, key),
      onChange: () => this.requestUpdate('sourceState', null), accepted: () => {}, deferDisconnect: true,
      payload: { maxUnits: 2_000_000, maxRowUnits: 327_702,
        unitsOf: node => node.name.length + node.path.length + (node.value?.length ?? 0) + node.kind.length },
    }));
  }

  private get sourceSearch(): HierarchySourceSearchController | undefined {
    const runtime = this.sourceRuntime.runtime;
    const control = this.hierarchy;
    return runtime && control ? (this.searchController ??= new runtime.search.HierarchySourceSearchController({
      host: this,
      control,
      source: () => this.treeSource,
      query: () => this.query,
      cursor: () => this.activeSearchIndex,
      setCursor: (index) => { this.activeSearchIndex = index; },
      changed: () => this.requestUpdate('sourceSearchResult', null),
      emitChange: () => this.emitSearchChange(),
    })) : undefined;
  }

  private get sourceCopy(): HierarchySourceCopyController | undefined {
    const runtime = this.sourceRuntime.runtime;
    const control = this.hierarchy;
    return runtime && control ? (this.copyController ??= new runtime.search.HierarchySourceCopyController({
      host: this,
      control,
      source: () => this.treeSource,
      sinks: {
        clearFeedback: () => this.copyFeedback.clear(),
        feedback: (key, ok) => this.copyFeedback.show(key, ok),
        message: (ok) => this.localize(ok ? 'copied' : 'copyFailed'),
        announce: (message) => this.searchAnnouncementSink.announcePolite(message),
        emit: (outcome) => this.emitCopyEvent(outcome),
      },
    })) : undefined;
  }

  /** Whole-source inspection provider. Takes display precedence over data; maxNodes and expandDepth
   * apply only to legacy data. Reassign, including the same identity, or requestUpdate() to refresh.
   * Source search returns at most 10,000 global node hits, independent of maxNodes.
   * @default undefined */
  @property({ attribute: false })
  get treeSource(): JsonViewerTreeSource | undefined { return this._treeSource; }
  set treeSource(value: JsonViewerTreeSource | undefined) {
    const previous = this._treeSource;
    this._treeSource = value;
    this.invalidateSourceSearch();
    this.requestUpdate('treeSource', previous);
    this.syncSource(true);
  }

  /** Reveals and focuses an exact provider key; compact keys can address arbitrarily deep nodes.
   * Resolves false when absent, superseded, or no provider is active. */
  revealSourceKey(key: string): Promise<boolean> {
    this.searchController?.supersedeSteps();
    const source = this._treeSource;
    return this.sourceRuntime.reveal(key, () => source !== undefined && this._treeSource === source, () => this.hierarchy, () => this.syncSource());
  }

  private baseElement: HTMLElement | null = null;
  private legacyVirtualList: LyraVirtualList | null = null;
  private legacyVirtualListLoad?: Promise<void>;
  private virtualRowIndexByPath?: ReadonlyMap<string, number>;
  private virtualScroller: Element | undefined;
  private hostHadExternalBlockSize = false;
  private virtualProjectionCache?: {
    dataSnapshot: JsonSnapshotValue;
    dataSnapshotTruncated: boolean;
    expandedOverrides: Map<string, boolean>;
    expandDepth: number | undefined;
    expansionSearchKey: Set<string> | null;
    maxNodes: number;
    projection: JsonFlatProjection | null;
    source: LyraVirtualListIndexedSource<JsonFlatRow> | null;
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

  private ensureLegacyVirtualList(): void {
    if (customElements.get(tag('virtual-list')) || this.legacyVirtualListLoad) return;
    const load = import('../../lr-virtual-list.js').then(() => {
      if (this.legacyVirtualListLoad === load) this.legacyVirtualListLoad = undefined;
      if (this.isConnected) this.requestUpdate();
    }, () => {
      if (this.legacyVirtualListLoad === load) this.legacyVirtualListLoad = undefined;
    });
    this.legacyVirtualListLoad = load;
  }

  private resolveLegacyVirtualScroller(): Element | Window | undefined {
    return this.virtualScroller ?? this.baseElement ?? this.ownerDocument.defaultView ?? undefined;
  }

  private readonly stopInternalListEvent = (event: Event): void => {
    event.stopPropagation();
  };

  private readonly onVirtualRangeChange = (event: Event): void => {
    event.stopPropagation();
    queueMicrotask(() => {
      if (!this.isConnected || this.treeSource !== undefined) return;
      this.syncActiveMatch();
      this.treeFocus.sync();
    });
  };

  private readonly bindBaseElement = (element: Element | undefined): void => {
    this.baseElement = (element as HTMLElement | undefined) ?? null;
    if (this.legacyVirtualList) {
      this.legacyVirtualList.scrollElement = this.resolveLegacyVirtualScroller();
    }
  };

  private readonly bindLegacyVirtualList = (element: Element | undefined): void => {
    this.legacyVirtualList = (element as LyraVirtualList | undefined) ?? null;
    if (this.legacyVirtualList) {
      this.legacyVirtualList.scrollElement = this.resolveLegacyVirtualScroller();
    }
  };

  protected override async getUpdateComplete(): Promise<boolean> {
    const result = await this.sourceRuntime.settled(() => super.getUpdateComplete());
    if (this.legacyVirtualListLoad) {
      await this.legacyVirtualListLoad;
      await super.getUpdateComplete();
    }
    if (this.legacyVirtualList?.updateComplete) {
      await this.legacyVirtualList.updateComplete;
      if (this.treeSource === undefined) this.syncActiveMatch();
    }
    return result;
  }

  private syncSource(force = false): void {
    const source = this.treeSource;
    const binding = this.sourceBinding;
    if (source === undefined && !this.sourceMode && binding?.source === undefined) return;
    const query = this.query ?? '';
    const locale = this.effectiveLocale;
    if (source !== undefined && !this.sourceRuntime.runtime) {
      this.sourceRuntime.request(() => this.treeSource !== undefined);
      return;
    }
    if (!force && binding && binding.source === source && binding.query === query && binding.locale === locale) return;
    const control = source === undefined ? this.provider : this.hierarchy;
    if (!control) return;
    // A caller can already be waiting for this first binding to load.
    if (binding) this.invalidateSourceSearch();
    control.update(source, locale, force, { search: query, hiddenKinds: [] });
    if (source === this.treeSource && query === (this.query ?? '') && locale === this.effectiveLocale)
      this.sourceBinding = { source, query, locale };
  }
  private invalidateSourceSearch(): void {
    this.sourceSearchIntent += 1;
    this.searchController?.invalidate();
    this.copyController?.invalidate();
    this.copyIntent += 1;
    if (this.activeSearchIndex !== undefined && (this._treeSource !== undefined || this.sourceMode)) this.activeSearchIndex = -1;
    this.copyFeedback?.clear();
  }
  private sourceSummary(): string {
    const control = this.hierarchy;
    const summary = control && this.sourceRuntime.runtime!.summary.hierarchySourceSummary(control.projection, this.effectiveLocale);
    return summary ? this.localize('treeSourceSummary', undefined, summary) : '';
  }
  private readonly onSourceRowCopyKeyDown = (event: KeyboardEvent): void => {
    const backKey = this.effectiveDirection === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === backKey && !event.shiftKey && !shouldIgnoreNavigationKey(event)) {
      const row = (event.currentTarget as Element | null)?.closest<HTMLElement>('[part~="source-row"]');
      if (row) {
        event.preventDefault();
        event.stopPropagation();
        row.focus();
        return;
      }
    }
    if (SOURCE_ROW_COPY_STOP_KEYS.has(event.key)) event.stopPropagation();
  };

  private readonly onSourceShellKeyDown = (event: KeyboardEvent): void => {
    // The row's own navigation has already claimed these arrows, so only modifiers and composition
    // stop the hand-off to the copy button.
    if (event.shiftKey || isModifiedOrComposingKey(event)) return;
    const target = event.target as HTMLElement | null;
    if (!target || !target.matches('[part~="source-row"]')) return;
    const forwardKey = this.effectiveDirection === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    if (event.key !== 'F2' && (event.key !== forwardKey || target.hasAttribute('aria-expanded'))) return;
    // F2 is this hand-off's own key, so another handler that already took it wins.
    if (event.key === 'F2' && event.defaultPrevented) return;
    const copyButton = target.querySelector<HTMLButtonElement>('[part="copy-button"]');
    if (!copyButton || copyButton.disabled) return;
    event.preventDefault();
    copyButton.focus();
  };

  private sourceCopyButton(node?: LyraInspectionNode): TemplateResult | typeof nothing {
    const runtime = this.sourceRuntime.runtime;
    const control = this.hierarchy;
    if (!runtime || !control || !this.copyable || !runtime.search.hasHierarchySourceCopy(() => this.treeSource)) return nothing;
    const source = this.treeSource;
    const epoch = control.epoch;
    const key = node?.path ?? null;
    const projection = control.projection;
    const label = node ? this.localize('jsonCopyLabel', undefined, { label: node.name }) : this.localize('copyJson');
    return html`<button part="copy-button" type="button" tabindex=${node ? '-1' : nothing}
      aria-label=${this.copyLabel(key ?? 'toolbar', label)}
      @keydown=${node ? this.onSourceRowCopyKeyDown : nothing}
      @click=${(event: Event) => {
        event.stopPropagation();
        const button = event.currentTarget as HTMLButtonElement;
        if (button.isConnected && button.getRootNode() === this.renderRoot && !control.loading &&
          projection === control.projection && source === this.treeSource && epoch === control.epoch)
          void this.sourceCopy?.copy(key, runtime.search.hierarchyCopyScope(node?.kind), MAX_CLIPBOARD_BYTES, key ?? 'toolbar');
      }}>${this.copyLabel(key ?? 'toolbar', this.localize('copy'))}</button>`;
  }
  private renderSourceNode(node: LyraInspectionNode): TemplateResult {
    const search = this.sourceSearch;
    const match = Boolean(search?.isMatch(node.path));
    const active = Boolean(search?.isActive(node.path));
    return html`<span part="key" ?data-match=${match} ?data-active=${active} aria-current=${active ? 'true' : 'false'}>${node.name}</span><span aria-hidden="true">:</span><span
      part="value" data-type=${node.kind === 'scalar' ? 'string' : node.kind} ?data-match=${match} ?data-active=${active} aria-current=${active ? 'true' : 'false'}>${node.value ?? node.kind}</span>${this.sourceCopyButton(node)}`;
  }
  private renderSource(): TemplateResult {
    const runtime = this.sourceRuntime.runtime;
    const control = this.hierarchy;
    const search = this.sourceSearch;
    if (!runtime || !control || !search) return html``;
    const partial = !search.exact && Boolean(this.query);
    const count = search.count;
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return html`<div class="source-shell" style=${styleMap(maxHeight ? { '--lr-json-viewer-max-height': maxHeight } : {})} @keydown=${this.onSourceShellKeyDown}>
      ${this.copyable && runtime.search.hasHierarchySourceCopy(() => this.treeSource) ? html`<div part="toolbar">${this.sourceCopyButton()}</div>` : nothing}
      ${runtime.view.hierarchySourceView(control, {
        label: hostAriaLabel(this) ?? this.localize('jsonViewerLabel'), rtl: () => this.effectiveDirection === 'rtl', multiple: false,
        loading: this.localize('loading'), error: this.localize('treeSourceError'), empty: this.localize('noData'),
        retry: this.localize('retry'), expand: this.localize('expand'), collapse: this.localize('collapse'), summary: this.sourceSummary(),
        name: node => node.name, content: node => this.renderSourceNode(node), select: () => {},
      })}
      ${partial ? html`<div part="search-status">${search.unavailable ? this.localize('sourceSearchUnavailable') :
        this.localize('viewerSearchMatchCount', undefined, { count: this.localize('countAtLeast', undefined, { count: getNumberFormat(this.effectiveLocale).format(count) }), pluralCount: count })}</div>` : nothing}
    </div>`;
  }

  /** Maximum admitted, searched and rendered nodes, from 1 to 50,000; invalid values use 5,000. */
  @property({ converter: blankNumberConverter(5000), attribute: 'max-nodes' }) maxNodes = 5000;
  private get effectiveMaxNodes(): number {
    return Math.max(1, finiteCount(this.maxNodes, MAX_JSON_NODES, 50000));
  }
  /** The value to render. Any JSON-serializable value, plus `undefined`. */
  @property({ attribute: false }) data: unknown;
  /** Nodes at or beyond this nesting depth (root = 0) start collapsed, so only the levels above it
   *  start expanded. Omit/undefined: nothing auto-collapses. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'expand-depth' })
  expandDepth?: number;
  /** A CSS length (e.g. `"20rem"`); once set, the viewer scrolls internally past this height
   * instead of growing the page. Invalid values are ignored. */
  @property({ attribute: 'max-height' }) maxHeight = '';
  /**
   * How a scalar row places its key and value.
   *
   * `'auto'` (the default) keeps them side by side while the viewer's own inline size is at least
   * 30rem and switches to the stacked layout below that, through a container query on the
   * viewer's allocation, not the viewport. `'stacked'` always puts the value on its own line under
   * its key and tightens rows: leaf rows lose the icon-button-sized floor their hidden toggle
   * spacer otherwise imposes, and lines use the snug line height. Real expand/collapse toggles keep
   * their full hit area. `'inline'` keeps the side-by-side row at every width. Unknown values
   * fall back to `'auto'`. Applies to the `data` tree; `treeSource` rows keep their fixed
   * virtualized layout.
   */
  @property({ converter: JSON_VIEWER_LAYOUT }) layout: LyraJsonViewerLayout = 'auto';
  /** Shows copy-to-clipboard affordances: one for the whole value, plus one per node. */
  @property({ type: Boolean, reflect: true }) copyable = false;
  /** Removing the attribute clears search without changing its null readback. Case- and accent-insensitive substring match against keys/values; matches are highlighted and their ancestors auto-expanded. See also `runSearch()`/`searchNext()`/`searchPrevious()`/`clearSearch()` for imperative, cursor-navigable search built on top of this property. */
  @property() query = '';
  /**
   * Per-path (`JSON.stringify(path)`) explicit expand/collapse, overriding
   * the `expandDepth`/search defaults once a node's toggle has been used.
   * Pruned in `willUpdate()` (to the paths still reachable in the tree)
   * whenever `data` changes, so a long-lived instance bound to reshaping
   * data -- this component's own stated streaming use case -- doesn't
   * accumulate one entry per path ever toggled for the life of the instance.
   */
  @state() private expandedOverrides = new Map<string, boolean>();

  /** Index into `searchState.orderedMatches` of the current `searchNext()`/`searchPrevious()` cursor; `-1` before any navigation. */
  @state() private activeSearchIndex = -1;

  /** Memoized result of the last `computeSearch()` walk -- see `willUpdate()`. */
  private searchState: JsonSearchState = EMPTY_JSON_SEARCH;
  private searchLocale = '';
  /** Descriptor-safe, frozen data graph admitted on the most recent `data` write. */
  private dataSnapshot: JsonSnapshotValue = undefined;
  private dataSnapshotTruncated = false;
  private explicitRefresh = 0;
  private treeMemo?: { deps: unknown[]; tree: TemplateResult; limited: boolean; virtualized: boolean };
  private readonly matchElements = new Map<string, Element>();
  private activeMatchElement?: Element;

  private previousFeedback: KeyedCopyFeedback['state'] = null;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    // A feedback repaint must preserve the provider's active search and clipboard request.
    if (!args.length && this.copyFeedback && this.copyFeedback.state !== this.previousFeedback) {
      this.previousFeedback = this.copyFeedback.state;
      super.requestUpdate();
      return;
    }
    if (args[0] === undefined) this.explicitRefresh = (this.explicitRefresh ?? 0) + 1;
    super.requestUpdate(...args);
    if (this._treeSource !== undefined && (args[0] === undefined || args[0] === 'query')) {
      this.invalidateSourceSearch();
      this.syncSource(args[0] === undefined);
    }
  }

  private syncActiveMatch(): void {
    const match = this.searchState.orderedMatches[this.activeSearchIndex];
    const next = match ? this.matchElements.get(`${match.kind}:${match.pathKey}`) : undefined;
    if (this.activeMatchElement !== next) {
      this.activeMatchElement?.removeAttribute('data-active');
      this.activeMatchElement?.setAttribute('aria-current', 'false');
    }
    next?.setAttribute('data-active', '');
    next?.setAttribute('aria-current', 'true');
    this.activeMatchElement = next;
  }

  private readonly searchAnnouncementSink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private searchAnnouncementsArmed = false;
  private searchAnnouncementGeneration = 0;
  private readonly copyFeedback = new KeyedCopyFeedback(this, { deferDisconnect: true });


  override connectedCallback(): void {
    super.connectedCallback();
    // A same-task DOM move keeps the loaded tree, search and copy state.
    if (this.detached.cancel()) return;
    this.sourceBinding = undefined;
    if (this.hasUpdated && (this._treeSource !== undefined || this.sourceMode)) {
      this.requestUpdate('sourceReconnect', null);
    }
    this.searchAnnouncementsArmed = false;
    const generation = ++this.searchAnnouncementGeneration;
    // A cursor move initiated while detached may leave its Lit update pending until this
    // connection. Let that update settle as reconnect baseline before later moves become live.
    void this.updateComplete.then(() => {
      if (this.isConnected && generation === this.searchAnnouncementGeneration) {
        this.searchAnnouncementsArmed = true;
      }
    });
  }

  private hadInteractiveControls = false;
  private treeElement: HTMLElement | null = null;
  private readonly treeFocus = new RovingTreeFocus({
    tree: () => (this.treeElement?.isConnected ? this.treeElement : null),
    row: '[part~="row"]',
    control: '[part~="toggle"], [part~="copy-button"]',
    // [part="tree"] keeps left-to-right row order under RTL, so arrows stay visual.
    direction: () => 'ltr',
  });
  /** Keeps the capped-height tree body keyboard-scrollable while it overflows. Skips eager layout
   *  measurement on an empty default mount until data, a height cap, or a tree source is present. */
  private readonly scrollRegions = trackScrollRegions(this, () => {
    if (this.dataSnapshot === undefined && !this.maxHeight && this._treeSource === undefined) return [];
    const body = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    return body ? [{ el: body, name: hostAriaLabel(this) ?? this.localize('jsonViewerLabel') }] : [];
  });

  private readonly detached = new DeferredTeardown(() => {
    this.invalidateSourceSearch();
    this.sourceBinding = undefined;
    this.copyFeedback.clear();
    this.searchAnnouncementGeneration += 1;
    this.searchAnnouncementsArmed = false;
  });

  override disconnectedCallback(): void {
    this.detached.schedule();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.detached.flush();
    this.copyFeedback.clear();
    this.invalidateSourceSearch();
    this.sourceBinding = undefined;
    this.provider?.adopted();
    this.searchAnnouncementSink.adopted();
    this.sourceAnnouncement = undefined;
    super.adoptedCallback();
    this.scrollRegions.sync();
  }

  /** `expandDepth`, normalized to a finite non-negative integer when set -- `undefined`
   *  (nothing auto-collapses) is left as-is, since it's a meaningful, intentional value, not an
   *  invalid one. A raw `NaN` (e.g. an invalid `expand-depth` attribute) would otherwise make
   *  every `depth >= expandDepth` comparison false, silently disabling auto-collapse instead of
   *  falling back to a sane depth. */
  private get safeExpandDepth(): number | undefined {
    return this.expandDepth === undefined ? undefined : finiteCount(this.expandDepth);
  }

  private previewText(type: 'object' | 'array', count: number, exact = true): string {
    const formattedCount = getNumberFormat(this.effectiveLocale).format(count);
    const localizedCount = exact ? formattedCount : this.localize('countAtLeast', undefined, { count: formattedCount });
    if (type === 'array') {
      return this.localize('jsonItemCount', undefined, {
        count: localizedCount,
        pluralCount: count,
      });
    }
    return this.localize('jsonKeyCount', undefined, {
      count: localizedCount,
      pluralCount: count,
    });
  }

  private isExpanded(pathKey: string, depth: number, forceExpand: Set<string>): boolean {
    const override = this.expandedOverrides.get(pathKey);
    if (override !== undefined) return override;
    if (forceExpand.has(pathKey)) return true;
    const expandDepth = this.safeExpandDepth;
    if (expandDepth !== undefined && depth >= expandDepth) return false;
    return true;
  }

  private toggleNode(pathKey: string, currentlyExpanded: boolean): void {
    const previousOverrides = this.expandedOverrides;
    const next = new Map(previousOverrides);
    const expanded = !currentlyExpanded;
    next.set(pathKey, expanded);
    this.pendingSingleToggle = this.pendingSingleToggle === undefined
      ? { pathKey, expanded, previousOverrides, nextOverrides: next }
      : undefined;
    this.expandedOverrides = next;
  }

  private emitCopyEvent(outcome: LyraClipboardWriteOutcome): void {
    if (outcome.ok) this.emit('lr-copy', outcome);
    else this.emit('lr-copy-error', outcome);
  }

  private reportCopyOutcome(key: string, outcome: LyraClipboardWriteOutcome, current: () => boolean): void {
    this.copyFeedback.show(key, outcome.ok);
    reportCopyOutcome({
      announce: ok => {
        const message = this.localize(ok ? 'copied' : 'copyFailed');
        if (current()) this.searchAnnouncementSink.announcePolite(message);
      },
      emit: (_name, detail) => { if (detail) this.emitCopyEvent(detail); },
    }, outcome, current);
  }

  private copyLabel(key: string, rest: string): string {
    const feedback = this.copyFeedback.for(key);
    return feedback ? this.localize(feedback.ok ? 'copied' : 'copyFailed') : rest;
  }

  private async copy(value: JsonSnapshotValue, key: string): Promise<void> {
    if (this.treeSource !== undefined) return;
    const intent = ++this.copyIntent;
    const current = () => this.treeSource === undefined && intent === this.copyIntent;
    this.copyFeedback.clear();
    let text = '';
    try {
      text = value === undefined ? 'undefined' : this.stringifyForClipboard(value);
    } catch (error) {
      if (this.isConnected && current()) {
        this.reportCopyOutcome(key, copyOutcome('failure', { text, error }), current);
      }
      return;
    }
    if (!current()) return;
    const owner = this.isConnected ? this.ownerDocument.defaultView : null;
    const outcome = await writeClipboardText(owner, text);
    if (!current() || !this.isConnected || this.ownerDocument.defaultView !== owner) return;
    this.reportCopyOutcome(key, outcome, current);
  }

  /**
   * `JSON.stringify()` throws on a value reachable from itself through a cycle -- data this
   * component explicitly supports rendering (`renderNode()`'s own ancestors-stack leaf marker).
   * The replacer below tracks the same "is this value already one of the containers I'm
   * currently nested inside" check via `this`, which `JSON.stringify` binds to the holder
   * object/array currently being serialized on every replacer call: truncating `stack` back to
   * the holder's depth before testing membership means only a genuine ancestor collapses to the
   * localized circular-reference marker, not an unrelated value that merely appears twice (a
   * "diamond" reference is not a cycle).
   */
  private stringifyForClipboard(value: JsonSnapshotValue): string {
    const circularMarker = this.localize('circularReference');
    const maxVisits = Math.max(MAX_JSON_NODES * 4, this.effectiveMaxNodes * 4);
    const stack: unknown[] = [];
    let visits = 0;
    let estimatedBytes = 0;
    const chargeBytes = (bytes: number): void => {
      estimatedBytes += bytes;
      if (estimatedBytes > MAX_CLIPBOARD_BYTES) {
        throw new RangeError('JSON clipboard output exceeds the maximum size.');
      }
    };
    const serialized = JSON.stringify(
      value,
      function (this: unknown, key: string, v: unknown) {
        visits += 1;
        if (visits > maxVisits) {
          throw new RangeError('JSON clipboard serialization exceeded the node budget.');
        }
        const isRoot = visits === 1;
        if (v === undefined) {
          if (!isRoot && Array.isArray(this)) chargeBytes(4);
          return v;
        }
        if (!isRoot && !Array.isArray(this)) {
          chargeBytes(key.length + 4);
        }
        if (typeof v === 'bigint') {
          const text = v.toString();
          chargeBytes(text.length + 2);
          return text;
        }
        if (typeof v === 'string') {
          chargeBytes(v.length + 2);
          return v;
        }
        if (typeof v === 'number') {
          chargeBytes(Number.isFinite(v) ? String(v).length : 4);
          return v;
        }
        if (typeof v === 'boolean') {
          chargeBytes(v ? 4 : 5);
          return v;
        }
        if (v === null || typeof v !== 'object') {
          chargeBytes(4);
          return v;
        }
        const holderIndex = stack.indexOf(this);
        stack.length = holderIndex + 1;
        if (stack.includes(v)) {
          chargeBytes(circularMarker.length + 2);
          return circularMarker;
        }
        stack.push(v);
        chargeBytes(2);
        return v;
      },
      2,
    );
    if (serialized !== undefined) return assertClipboardSize(serialized);
    // Realm-installed serialization hooks can suppress an array's JSON result. Its fallback
    // coercion still crosses the array prototype, unlike admitted primitive display values.
    let fallback: string;
    try {
      fallback = formatPrimitive(value, valueType(value));
    } catch {
      return '';
    }
    return assertClipboardSize(fallback);
  }

  private computeSearch(): JsonSearchState {
    return computeJsonSearch({
      root: this.dataSnapshot,
      query: this.query ?? '',
      locale: this.effectiveLocale,
      maxNodes: this.effectiveMaxNodes,
      maxDepth: MAX_JSON_DEPTH,
      dataSnapshotTruncated: this.dataSnapshotTruncated,
      tracksPaths: this.expandedOverrides.size > 0,
      valueType,
      formatPrimitive,
      entriesOf,
    });
  }

  /** The text of every row's copy button, resolved once per render. */
  private rowCopyLabel = '';

  private renderCopyButton(
    value: JsonSnapshotValue,
    label: string,
    pathKey: string,
  ): TemplateResult | typeof nothing {
    if (!this.copyable) return nothing;
    return html`
      <button
        part="copy-button"
        type="button"
        aria-label=${this.copyLabel(
          pathKey,
          this.localize('jsonCopyLabel', undefined, { label }),
        )}
        @click=${(e: Event) => {
          e.stopPropagation();
          void this.copy(value, pathKey);
        }}
      >
        ${this.copyLabel(pathKey, this.rowCopyLabel)}
      </button>
    `;
  }

  private renderNode(
    value: JsonSnapshotValue,
    path: JsonPathSegment[],
    keyLabel: string | undefined,
    depth: number,
    search: JsonSearchState,
    ancestors: WeakSet<object>,
    budget: RenderBudget,
  ): TemplateResult {
    budget.remaining -= 1;
    const pathKey = JSON.stringify(path);
    const type = valueType(value);
    // A container value already on the current recursion path (i.e. `data`
    // self-references, directly or through a longer cycle) gets rendered as
    // a leaf marker instead of recursing again -- recursing would blow the
    // stack instead of degrading gracefully.
    const isCircular = (type === 'object' || type === 'array') && ancestors.has(value as object);
    const isContainer = (type === 'object' || type === 'array') && !isCircular;
    // The container's own size decides whether it has entries; only an expanded container slices
    // children out of the shared render budget, so a collapsed one never reports truncation.
    const total = isContainer ? containerSize(value) : 0;
    const hasEntries = total > 0;
    const withinDepthBudget = depth < MAX_JSON_DEPTH;
    if (hasEntries && !withinDepthBudget) budget.truncated = true;
    const toggleable = hasEntries && withinDepthBudget;
    const expanded = hasEntries && withinDepthBudget && this.isExpanded(pathKey, depth, search.forceExpand);
    const entrySlice = isContainer && expanded
      ? entriesOf(value, Math.max(0, budget.remaining))
      : { entries: [], truncated: false, total, exact: true };
    const entries = entrySlice.entries;
    if (entrySlice.truncated) budget.truncated = true;
    const entryCountExact = entrySlice.exact && !this.dataSnapshotTruncated;
    const indentStyle: StyleInfo = { 'padding-inline-start': `calc(${depth} * var(--lr-space-l))` };
    const closeBracket = type === 'array' ? ']' : '}';

    // Computed eagerly -- in this same synchronous call, rather than left for
    // lit-html's `repeat` directive to invoke lazily during commit -- so the
    // `ancestors.add()`/`.delete()` pair below brackets exactly the values on
    // the real recursive descent through *this* subtree, regardless of
    // whenever lit-html itself gets around to resolving the directive.
    let childRows: TemplateResult[] = [];
    const renderedEntries: [JsonPathSegment, unknown][] = [];
    if (isContainer && expanded) {
      ancestors.add(value as object);
      for (const [key, child] of entries) {
        if (budget.remaining <= 0) {
          budget.truncated = true;
          break;
        }
        renderedEntries.push([key, child]);
        childRows.push(this.renderNode(child, [...path, key], String(key), depth + 1, search, ancestors, budget));
      }
      ancestors.delete(value as object);
    }

    const headRow = this.renderVirtualJsonRow({
      kind: 'head',
      key: pathKey,
      pathKey,
      labelPath: keyLabel === undefined ? undefined : path.map(String).join('.'),
      keyLabel,
      value,
      type,
      depth,
      isCircular,
      isContainer,
      toggleable,
      expanded,
      hasEntries,
      total: entrySlice.total,
      entryCountExact,
    });

    // Always returned from this one call site, with a single conditional
    // hole for the children block -- switching between *returning headRow
    // bare* and *wrapping it in a bigger template* (two different template
    // shapes at the same tree position) would make lit-html tear down and
    // recreate the whole subtree on every expand/collapse instead of
    // patching in place, destroying the toggle button's DOM identity (and
    // with it, real DOM focus) on every click.
    return html`
      <div role="listitem">
        ${headRow}
        ${isContainer && expanded
          ? html`
              <div class="children" role="list">
                ${repeat(
                  renderedEntries,
                  ([k]) => JSON.stringify([...path, k]),
                  (_entry, i) => childRows[i],
                )}
              </div>
              <div class="row" part="row" style=${styleMap(indentStyle)}>
                <span class="toggle-space" aria-hidden="true"></span>
                <span part="bracket">${closeBracket}</span>
              </div>
            `
          : nothing}
      </div>
    `;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.copyable) this.rowCopyLabel = this.localize('copy');
    const wasSource = this.sourceMode;
    this.syncSource();
    if (this.treeSource !== undefined) {
      if (!this.sourceMode) {
        this.sourceMode = true; this.dataSnapshot = undefined; this.dataSnapshotTruncated = false;
        this.searchState = EMPTY_JSON_SEARCH; this.treeMemo = undefined; this.virtualProjectionCache = undefined;
        this.matchElements.clear(); this.activeMatchElement = undefined; this.expandedOverrides.clear();
      }
      this.sourceSearch?.schedule();
      return;
    }
    this.sourceMode = false;
    if (wasSource) { this.sourceAnnouncement = undefined; this.invalidateSourceSearch(); }
    if (wasSource || !this.hasUpdated || changed.has('data') || changed.has('maxNodes')) {
      this.copyIntent++;
      if (this.copyFeedback.state !== null) this.copyFeedback.clear();
      const raw = this.data;
      if (
        raw === undefined ||
        raw === null ||
        typeof raw === 'string' ||
        typeof raw === 'number' ||
        typeof raw === 'boolean' ||
        typeof raw === 'bigint'
      ) {
        this.dataSnapshot = raw;
        this.dataSnapshotTruncated = false;
      } else {
        const snapshot = snapshotJsonData(raw, this.effectiveMaxNodes);
        this.dataSnapshot = snapshot.value;
        this.dataSnapshotTruncated = snapshot.truncated;
      }
    }
    const hasQuery = Boolean(this.query);
    const isPrimitiveSnapshot = this.dataSnapshot === null || typeof this.dataSnapshot !== 'object';
    if (!hasQuery && isPrimitiveSnapshot && this.expandedOverrides.size === 0) {
      this.searchState = this.dataSnapshotTruncated
        ? { ...EMPTY_JSON_SEARCH, truncated: true }
        : EMPTY_JSON_SEARCH;
      if (this.hasUpdated && (wasSource || changed.has('data') || changed.has('query') || changed.has('maxNodes'))) {
        this.activeSearchIndex = -1;
        this.scheduleAfterUpdate(() => this.emitSearchChange(), 'lr-search-change');
      }
      return;
    }
    const locale = this.effectiveLocale;
    if (wasSource || !this.hasUpdated || changed.has('data') || changed.has('query') || changed.has('maxNodes') || locale !== this.searchLocale) {
      this.searchLocale = locale;
      const next = this.computeSearch();
      if (!this.hasUpdated || changed.has('data') || changed.has('maxNodes')) {
        let pruned: Map<string, boolean> | null = null;
        for (const key of this.expandedOverrides.keys()) {
          if (!next.paths.has(key)) {
            pruned ??= new Map(this.expandedOverrides);
            pruned.delete(key);
          }
        }
        if (pruned) this.expandedOverrides = pruned;
      }
      this.searchState = next;
      if (this.hasUpdated) {
        this.activeSearchIndex = -1;
        this.scheduleAfterUpdate(() => this.emitSearchChange(), 'lr-search-change');
      }
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const hasInteractiveControls =
      this.treeSource !== undefined ||
      this.copyable ||
      (this.dataSnapshot !== null && typeof this.dataSnapshot === 'object');
    if (hasInteractiveControls || this.hadInteractiveControls) {
      this.hadInteractiveControls = hasInteractiveControls;
      this.treeFocus.sync();
    }
    if (this.treeSource !== undefined) {
      const runtime = this.sourceRuntime.runtime;
      const control = this.hierarchy;
      if (!runtime || !control) return;
      const source = this.treeSource;
      const binding = this.sourceBinding;
      const snapshot = runtime.summary.captureHierarchySourceEffects(this, control,
        () => source === this.treeSource && binding === this.sourceBinding);
      const message = runtime.summary.applyHierarchySourceEffects({ ...snapshot, error: snapshot.error || snapshot.rowError }, {
        errorText: () => this.localize('treeSourceError'),
        loadingText: () => this.localize('loading'),
        summary: () => this.sourceSummary(),
        announce: (text) => this.searchAnnouncementSink.announcePolite(text),
      }, this.sourceAnnouncement);
      if (message !== undefined) this.sourceAnnouncement = message;
      return;
    }
    if (this.treeSource === undefined && this.legacyVirtualList && changed.has('maxHeight')) {
      this.legacyVirtualList.scrollElement = this.resolveLegacyVirtualScroller();
    }
    if (this.pendingVirtualRowRefresh) {
      this.pendingVirtualRowRefresh = false;
      this.legacyVirtualList?.requestUpdate('renderItem', null);
    }
    this.syncActiveMatch();
    if (this.searchAnnouncementsArmed && changed.has('activeSearchIndex')) {
      this.searchAnnouncementSink.announcePolite(this.activeSearchAnnouncement());
    }
  }

  private emitSearchChange(): void {
    this.emit('lr-search-change', viewerSearchDetail(
      this.query ?? '',
      this.treeSource !== undefined ? (this.sourceSearch?.count ?? 0) : this.searchState.orderedMatches.length,
      this.treeSource !== undefined ? (this.sourceSearch?.exact ?? true) : !this.searchState.truncated,
      this.activeSearchIndex,
    ));
  }

  private revealActiveMatch(): void {
    const match = this.searchState.orderedMatches[this.activeSearchIndex]!;
    // Every `pathKey` is the `JSON.stringify` of a path array written by this class's search pass.
    const path = JSON.parse(match.pathKey) as unknown[];
    let next: Map<string, boolean> | null = null;
    for (let depth = 0; depth < path.length; depth++) {
      const ancestorKey = JSON.stringify(path.slice(0, depth));
      if (this.isExpanded(ancestorKey, depth, this.searchState.forceExpand)) continue;
      next ??= new Map(this.expandedOverrides);
      next.set(ancestorKey, true);
    }
    if (next) this.expandedOverrides = next;
  }

  private activeSearchAnnouncement(): string {
    const total = this.searchState.orderedMatches.length;
    if (this.activeSearchIndex < 0 || total === 0) return '';
    const numberFormat = getNumberFormat(this.effectiveLocale);
    return this.localize('viewerSearchActiveMatch', undefined, {
      current: numberFormat.format(this.activeSearchIndex + 1),
      total: this.searchState.truncated ? this.localize('countAtLeast', undefined, { count: numberFormat.format(total) }) : numberFormat.format(total),
    });
  }

  /**
   * Sets the declarative `query` property and awaits the recompute -- the resolved count is the
   * number of matches (also `searchState.orderedMatches.length` / rendered `[data-match]` spans).
   *
   * Source mode accepts at most 4,096 query units and returns the retained global node-hit count,
   * up to 10,000 independently of maxNodes. Its cursor remains -1 until navigation.
   */
  async runSearch(query: string): Promise<number> {
    if (this.treeSource !== undefined) {
      const source = this.treeSource;
      const previousIntent = this.sourceSearchIntent;
      this.query = query;
      if (previousIntent === this.sourceSearchIntent) this.invalidateSourceSearch();
      this.syncSource();
      if (!this.sourceRuntime.runtime) {
        const bootIntent = this.sourceSearchIntent;
        const loaded = await this.sourceRuntime.ensure(() => this.treeSource === source && this.sourceSearchIntent === bootIntent);
        if (!loaded || this.treeSource !== source || this.sourceSearchIntent !== bootIntent) return 0;
        this.syncSource();
      }
      const search = this.sourceSearch!;
      const currentIntent = search.generation;
      this.requestUpdate('sourceSearchIntent', null);
      await this.updateComplete;
      if (currentIntent !== search.generation) return 0;
      return search.task;
    }
    this.query = query;
    await this.updateComplete;
    return this.searchState.orderedMatches.length;
  }

  /** Advances the cursor to the next match (wrapping), revealing collapsed ancestors and
   *  scrolling the selected match into view. Resolves `false` with no match to move to. */
  async searchNext(): Promise<boolean> {
    if (this.treeSource !== undefined) return this.sourceSearch?.step(1) ?? false;
    const total = this.searchState.orderedMatches.length;
    if (total === 0) return false;
    this.activeSearchIndex = (this.activeSearchIndex + 1) % total;
    this.revealActiveMatch();
    this.emitSearchChange();
    await this.scrollActiveMatchIntoView();
    return true;
  }

  /** Moves the cursor to the previous match (wrapping), starting at the last result when unset,
   *  revealing collapsed ancestors and
   *  scrolling the selected match into view. Resolves `false` with no match to move to. */
  async searchPrevious(): Promise<boolean> {
    if (this.treeSource !== undefined) return this.sourceSearch?.step(-1) ?? false;
    const total = this.searchState.orderedMatches.length;
    if (total === 0) return false;
    this.activeSearchIndex = this.activeSearchIndex < 0 ? total - 1 : (this.activeSearchIndex - 1 + total) % total;
    this.revealActiveMatch();
    this.emitSearchChange();
    await this.scrollActiveMatchIntoView();
    return true;
  }

  /** Resets `query` to `''`, clearing all matches and the cursor. */
  clearSearch(): void {
    if (this.treeSource !== undefined) { this.provider?.cancelSearch(); this.invalidateSourceSearch(); this.requestUpdate('sourceSearchIntent', null); }
    this.query = '';
  }

  private scrollIntent = 0;

  private async scrollActiveMatchIntoView(): Promise<void> {
    const intent = ++this.scrollIntent;
    await this.updateComplete;
    if (!this.isConnected || intent !== this.scrollIntent) return;
    const match = this.searchState.orderedMatches[this.activeSearchIndex];
    const behavior = prefersReducedMotion(this) ? 'auto' : 'smooth';
    if (match && this.legacyVirtualList && this.virtualRowIndexByPath && !this.matchElements.get(`${match.kind}:${match.pathKey}`)) {
      const rowIndex = this.virtualRowIndexByPath.get(match.pathKey);
      if (rowIndex !== undefined) {
        this.legacyVirtualList.scrollToIndex(rowIndex, { align: 'auto', behavior: 'auto' });
        await Promise.resolve();
        if (!this.isConnected || intent !== this.scrollIntent) return;
        await this.legacyVirtualList.updateComplete;
        if (!this.isConnected || intent !== this.scrollIntent) return;
        this.syncActiveMatch();
      }
    }
    const el = this.activeMatchElement ?? this.renderRoot.querySelector('[data-active]');
    const body = this.baseElement ?? this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    if (body) body.style.scrollBehavior = behavior;
    if (el && body && (body.scrollHeight > body.clientHeight || body.scrollWidth > body.clientWidth)) {
      revealInOwnScroller(el, 'nearest', behavior, body);
    }
  }

  private renderVirtualJsonRow = (row: JsonFlatRow): TemplateResult => {
    const indentStyle: StyleInfo = { 'padding-inline-start': `calc(${row.depth} * var(--lr-space-l))` };
    if (row.kind === 'close') {
      return html`<div class="row" part="row" style=${styleMap(indentStyle)}><span class="toggle-space" aria-hidden="true"></span><span part="bracket">${row.closeBracket}</span></div>`;
    }
    const {
      pathKey,
      labelPath,
      keyLabel,
      value,
      type,
      isCircular,
      isContainer,
      toggleable,
      expanded,
      hasEntries,
      total,
      entryCountExact,
    } = row;
    const activeMatch = this.searchState.orderedMatches[this.activeSearchIndex];
    const toggleLabel =
      labelPath ??
      (type === 'array'
        ? this.localize('jsonArray')
        : type === 'object'
        ? this.localize('jsonObject')
        : this.localize('jsonValue'));
    const openBracket = type === 'array' ? '[' : '{';
    const closeBracket = type === 'array' ? ']' : '}';
    const keyMatched = this.searchState.keyMatches.has(pathKey);
    const valueMatched = this.searchState.valueMatches.has(pathKey);
    const keyMatchId = `key:${pathKey}`;
    const valueMatchId = `value:${pathKey}`;
    let boundKey: Element | undefined;
    let boundValue: Element | undefined;
    return html`
      <div class=${toggleable || this.copyable ? 'row has-control' : 'row'} part="row" style=${styleMap(indentStyle)}>
        <button
          part="toggle"
          type="button"
          tabindex=${toggleable ? nothing : '-1'}
          ?hidden=${!toggleable}
          aria-hidden=${toggleable ? nothing : 'true'}
          aria-expanded=${toggleable ? (expanded ? 'true' : 'false') : nothing}
          aria-label=${toggleable
            ? this.localize('jsonToggleLabel', undefined, { label: toggleLabel })
            : nothing}
          @click=${() => toggleable && this.toggleNode(pathKey, expanded)}
        >
          ${toggleable ? html`<span class="chevron">${chevronIcon()}</span>` : nothing}
        </button>
        ${keyLabel !== undefined
          ? html`<span
                part="key"
                ${keyMatched
                  ? ref((element) => {
                      if (element) {
                        boundKey = element;
                        this.matchElements.set(keyMatchId, element);
                      } else if (boundKey && this.matchElements.get(keyMatchId) === boundKey) {
                        this.matchElements.delete(keyMatchId);
                      }
                    })
                  : nothing}
                ?data-match=${keyMatched}
                ?data-active=${!!activeMatch && activeMatch.pathKey === pathKey && activeMatch.kind === 'key'}
                aria-current=${activeMatch && activeMatch.pathKey === pathKey && activeMatch.kind === 'key'
                  ? 'true'
                  : 'false'}
                >${keyWithBreaks(keyLabel)}</span
              ><span class="colon">:</span>`
          : nothing}
        ${isCircular
          ? html`
              <span part="bracket">${openBracket}</span>
              <span part="value" data-type="circular">${this.localize('circularReference')}</span>
              <span part="bracket">${closeBracket}</span>
            `
          : isContainer
          ? html`
              <span part="bracket">${openBracket}</span>
              ${hasEntries && !expanded
                ? html`<span class="preview">${this.previewText(type as 'object' | 'array', total, entryCountExact)}</span>`
                : nothing}
              ${!expanded ? html`<span part="bracket">${closeBracket}</span>` : nothing}
            `
          : html`<span
              part="value"
              ${valueMatched
                ? ref((element) => {
                    if (element) {
                      boundValue = element;
                      this.matchElements.set(valueMatchId, element);
                    } else if (boundValue && this.matchElements.get(valueMatchId) === boundValue) {
                      this.matchElements.delete(valueMatchId);
                    }
                  })
                : nothing}
              data-type=${type}
              ?data-match=${valueMatched}
              ?data-active=${!!activeMatch && activeMatch.pathKey === pathKey && activeMatch.kind === 'value'}
              aria-current=${activeMatch && activeMatch.pathKey === pathKey && activeMatch.kind === 'value'
                ? 'true'
                : 'false'}
              >${formatPrimitive(value, type)}</span
            >`}
        ${this.renderCopyButton(value, toggleLabel, pathKey)}
      </div>
    `;
  };

  override render(): TemplateResult {
    if (this.treeSource !== undefined) return this.renderSource();
    const maxHeight = sanitizeCssLength(this.maxHeight);
    if (!this.hasUpdated && !maxHeight) {
      this.hostHadExternalBlockSize = hasExternalHostBlockSize(this);
    }
    const isContainerSnapshot = this.dataSnapshot !== null && typeof this.dataSnapshot === 'object';
    const viewport = isContainerSnapshot
      ? detectBoundedViewport(
          this,
          this.baseElement,
          Boolean(maxHeight),
          '--lr-json-viewer-max-height',
          this.hostHadExternalBlockSize,
        )
      : { bounded: false, hostHeightBounded: false, hostMaxBounded: false, scroller: undefined };
    this.virtualScroller = viewport.scroller;
    if (this.legacyVirtualList) {
      this.legacyVirtualList.scrollElement = this.resolveLegacyVirtualScroller();
    }
    const capped = viewport.bounded;
    const deps = [this.dataSnapshot, this.searchState, this.expandedOverrides, this.expandDepth,
      this.copyable, this.copyFeedback.state, this.strings, this.effectiveLocale,
      this.renderMessageLocale,
      lyraLocaleCatalogVersion(this.renderMessageLocale), this.explicitRefresh, this.effectiveMaxNodes, capped];
    let memo = this.treeMemo;
    if (!memo || deps.some((value, index) => value !== memo!.deps[index])) {
      const previousSource = this.virtualProjectionCache?.source ?? null;
      let virtualized = false;
      let tree: TemplateResult;
      let limited = false;
      if (capped && isContainerSnapshot) {
        const expansionSearchKey = this.safeExpandDepth === undefined
          ? null
          : (this.searchState.forceExpand.size > 0 ? this.searchState.forceExpand : null);
        const maxNodes = this.effectiveMaxNodes;
        let cached = this.virtualProjectionCache;
        if (
          !cached
          || cached.dataSnapshot !== this.dataSnapshot
          || cached.dataSnapshotTruncated !== this.dataSnapshotTruncated
          || cached.expandedOverrides !== this.expandedOverrides
          || cached.expandDepth !== this.expandDepth
          || cached.expansionSearchKey !== expansionSearchKey
          || cached.maxNodes !== maxNodes
        ) {
          const flattenDeps = {
            maxNodes,
            maxDepth: MAX_JSON_DEPTH,
            dataSnapshotTruncated: this.dataSnapshotTruncated,
            isExpanded: (pathKey: string, depth: number) => this.isExpanded(pathKey, depth, this.searchState.forceExpand),
            valueType,
            hasEntries: hasContainerEntries,
            containerSize,
            entriesOf,
          };
          const pendingToggle = this.pendingSingleToggle;
          this.pendingSingleToggle = undefined;
          const patched =
            cached?.projection != null
            && pendingToggle !== undefined
            && cached.dataSnapshot === this.dataSnapshot
            && cached.dataSnapshotTruncated === this.dataSnapshotTruncated
            && cached.expandDepth === this.expandDepth
            && cached.expansionSearchKey === expansionSearchKey
            && cached.maxNodes === maxNodes
            && cached.expandedOverrides === pendingToggle.previousOverrides
            && this.expandedOverrides === pendingToggle.nextOverrides
              ? patchJsonFlatProjection(cached.projection, pendingToggle.pathKey, pendingToggle.expanded, flattenDeps)
              : undefined;
          const projected = patched !== undefined ? patched : flattenJsonRowsIfLarge(this.dataSnapshot, flattenDeps);
          const source: LyraVirtualListIndexedSource<JsonFlatRow> | null = projected
            ? {
                count: projected.rows.length,
                itemAt: (index) => projected.rows[index]!,
                keyAt: (index) => projected.rows[index]!.key,
                indexOfKey: (key) => (typeof key === 'string' ? (projected.rowIndexByKey.get(key) ?? -1) : -1),
              }
            : null;
          cached = {
            dataSnapshot: this.dataSnapshot,
            dataSnapshotTruncated: this.dataSnapshotTruncated,
            expandedOverrides: this.expandedOverrides,
            expandDepth: this.expandDepth,
            expansionSearchKey,
            maxNodes,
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
          virtualized = true;
          this.ensureLegacyVirtualList();
          this.virtualRowIndexByPath = cached.rowIndexByPath;
          if (previousSource !== cached.source) {
            this.matchElements.clear();
            this.pendingVirtualRowRefresh = false;
          } else {
            this.pendingVirtualRowRefresh = true;
          }
          tree = html`<lr-virtual-list
            class="legacy-virtual-list"
            row-projection="light"
            row-height="auto"
            .source=${cached.source}
            .renderItem=${this.renderVirtualJsonRow}
            .overscan=${6}
            aria-label=${hostAriaLabel(this) ?? this.localize('jsonViewerLabel')}
            @lr-visible-range-change=${this.onVirtualRangeChange}
            @lr-virtual-scroll=${this.stopInternalListEvent}
            @lr-load-more=${this.stopInternalListEvent}
            ${ref(this.bindLegacyVirtualList)}
          ></lr-virtual-list>`;
          limited = cached.truncated || this.searchState.truncated || this.dataSnapshotTruncated;
        }
      } else {
        this.pendingSingleToggle = undefined;
      }
      if (!virtualized) {
        this.pendingVirtualRowRefresh = false;
        this.matchElements.clear();
        this.virtualRowIndexByPath = undefined;
        const budget: RenderBudget = { remaining: this.effectiveMaxNodes, truncated: false };
        tree = this.renderNode(this.dataSnapshot, [], undefined, 0, this.searchState, new WeakSet(), budget);
        limited = budget.truncated || this.searchState.truncated || this.dataSnapshotTruncated;
      }
      memo = { deps, tree: tree!, limited, virtualized };
      this.treeMemo = memo;
    }
    const { tree, limited, virtualized } = memo;
    const baseClass = virtualized && viewport.hostHeightBounded
      ? 'host-height-bounded'
      : virtualized && viewport.hostMaxBounded
        ? 'host-max-bounded'
        : nothing;
    return html`
      <div
        part="base"
        class=${baseClass}
        ${ref(this.bindBaseElement)}
        style=${styleMap(maxHeight ? { '--lr-json-viewer-max-height': maxHeight } : {})}
      >
        ${this.copyable
          ? html`<div part="toolbar">
              <button
                part="copy-button"
                type="button"
                aria-label=${this.copyLabel('toolbar', this.localize('copyJson'))}
                @click=${() => void this.copy(this.dataSnapshot, 'toolbar')}
              >
                ${this.copyLabel('toolbar', this.localize('copy'))}
              </button>
            </div>`
          : nothing}
        <div part="tree" role=${virtualized ? nothing : 'list'} ${ref(element => { this.treeElement = (element as HTMLElement | undefined) ?? null; })}
          @focusin=${this.treeFocus.onFocusIn} @keydown=${this.treeFocus.onKeyDown} data-layout=${JSON_VIEWER_LAYOUT.normalize(this.layout)} aria-label=${virtualized ? nothing : (hostAriaLabel(this) ?? nothing)}>${tree}</div>
        ${limited
          ? html`<p part="limit">${this.localize('jsonViewerLimit', undefined, {
              count: getNumberFormat(this.effectiveLocale).format(this.effectiveMaxNodes),
              depth: getNumberFormat(this.effectiveLocale).format(MAX_JSON_DEPTH),
            })}</p>`
          : nothing}
        <span class="sr-only" aria-hidden="true">${this.activeSearchAnnouncement()}</span>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-json-viewer': LyraJsonViewer;
  }
}
