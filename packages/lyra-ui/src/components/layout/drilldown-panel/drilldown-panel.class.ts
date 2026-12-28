export type {} from '../breadcrumb/breadcrumb.class.js';
export type {} from '../breadcrumb/breadcrumb-item.class.js';
export type {} from '../tab-group/tab-group.class.js';
export type {} from '../tab-group/tab.class.js';
export type {} from '../tab-group/tab-panel.class.js';
export type {} from '../../forms/button/button.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { isCrossRealmPlainRecord, isRuntimeArray } from '../../../internal/object-guards.js';
import { literalSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { collectFocusableElements } from '../../../internal/focus-navigation.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import type { LyraEntity } from '../../retrieval/entity-card/entity-card.class.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
export type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { styles } from './drilldown-panel.styles.js';
import type {
  LyraTabGroup,
  LyraTabGroupEventMap,
} from '../tab-group/tab-group.class.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_drilldownDocuments, LYRA_DEFAULT_drilldownEmpty, LYRA_DEFAULT_drilldownRuns, LYRA_DEFAULT_drilldownUntitledNode } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_entityCardPropertiesLimit, LYRA_DEFAULT_items, LYRA_DEFAULT_next, LYRA_DEFAULT_noData, LYRA_DEFAULT_paginationLabel, LYRA_DEFAULT_paginationSummary, LYRA_DEFAULT_previous, LYRA_DEFAULT_provenanceEntities, LYRA_DEFAULT_sourceListDefaultLabel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraDrilldownCategory =
  | 'evidence'
  | 'documents'
  | 'entities'
  | 'runs';

/** One immutable citation/source excerpt in a drilldown node. */
export interface LyraDrilldownEvidenceItem {
  readonly evidenceId: string;
  readonly title: string;
  readonly page?: string | number;
  readonly href?: string;
  readonly excerpt?: string;
  readonly full?: string;
}

/** One immutable document reference in a drilldown node. */
export interface LyraDrilldownDocument {
  readonly documentId: string;
  readonly name: string;
  readonly mimeType?: string;
  readonly uri?: string;
  readonly version?: string;
}

/** One immutable entity record in a drilldown node. */
export interface LyraDrilldownEntity {
  readonly entityId: string;
  readonly label: string;
  readonly type?: string;
  readonly description?: string;
  readonly properties?: Readonly<Record<string, string | number>>;
  readonly degree?: number;
  readonly communityId?: string;
}

/** One immutable level of the controlled drilldown path. */
export interface LyraDrilldownNode {
  readonly nodeId: string;
  readonly label: string;
  readonly evidence?: readonly LyraDrilldownEvidenceItem[];
  readonly documents?: readonly LyraDrilldownDocument[];
  readonly entities?: readonly LyraDrilldownEntity[];
}

/** `detail` for `lr-drilldown-navigate`. */
export interface LyraDrilldownNavigateDetail {
  readonly nodeId: string;
  readonly index: number;
}

/** `detail` for the controlled `lr-drilldown-category-change` request. */
export interface LyraDrilldownCategoryChangeDetail {
  readonly nodeId: string;
  readonly category: LyraDrilldownCategory;
  readonly previousCategory: LyraDrilldownCategory;
}

export interface LyraDrilldownEvidenceExpandDetail {
  readonly nodeId: string;
  readonly evidenceId: string;
  readonly expanded: boolean;
}

export interface LyraDrilldownEvidenceOpenDetail {
  readonly nodeId: string;
  readonly evidenceId: string;
  readonly href?: string;
}

export interface LyraDrilldownDocumentDownloadDetail {
  readonly nodeId: string;
  readonly documentId: string;
  readonly src: string;
  readonly filename: string;
}

export interface LyraDrilldownDocumentRenderErrorDetail {
  readonly nodeId: string;
  readonly documentId: string;
  readonly error: unknown;
}

export interface LyraDrilldownDocumentHighlightActivateDetail {
  readonly nodeId: string;
  readonly documentId: string;
  readonly highlightId: string;
}

export interface LyraDrilldownEntityActivateDetail {
  readonly nodeId: string;
  readonly entityId: string;
}

export interface LyraDrilldownPanelEventMap {
  'lr-drilldown-navigate': CustomEvent<LyraDrilldownNavigateDetail>;
  'lr-drilldown-category-change': CustomEvent<LyraDrilldownCategoryChangeDetail>;
  'lr-drilldown-evidence-expand': CustomEvent<LyraDrilldownEvidenceExpandDetail>;
  'lr-drilldown-evidence-open': CustomEvent<LyraDrilldownEvidenceOpenDetail>;
  'lr-drilldown-document-download': CustomEvent<LyraDrilldownDocumentDownloadDetail>;
  'lr-drilldown-document-render-error': CustomEvent<LyraDrilldownDocumentRenderErrorDetail>;
  'lr-drilldown-document-highlight-activate': CustomEvent<LyraDrilldownDocumentHighlightActivateDetail>;
  'lr-drilldown-entity-activate': CustomEvent<LyraDrilldownEntityActivateDetail>;
}

interface DrilldownCategoryDefinition {
  readonly key: LyraDrilldownCategory;
  readonly label: string;
}

type DrilldownFocusRegion = 'breadcrumb' | 'tabs' | 'content';

interface DrilldownFocusRepair {
  readonly region: DrilldownFocusRegion;
  /** The pager button that takes focus when the pressed one disables itself. */
  readonly pager?: 'previous' | 'next';
}

interface NormalizedCollection<T> {
  readonly items: readonly T[];
  readonly sourceCount: number;
}

interface NormalizedNode {
  readonly node: LyraDrilldownNode;
  readonly sourceCounts: Readonly<
    Record<'evidence' | 'documents' | 'entities', number>
  >;
}

interface NormalizedPath {
  readonly path: readonly LyraDrilldownNode[];
  readonly sourceCount: number;
  readonly categorySourceCounts: ReadonlyMap<
    string,
    Readonly<Record<'evidence' | 'documents' | 'entities', number>>
  >;
}

const MAX_PATH_NODES = 256;
const MAX_CATEGORY_ITEMS = 1_000;
const MAX_NODE_TYPES = 256;
const MAX_ENTITY_PROPERTIES = 128;
/** Admitted entities of which only the first properties were read. */
const LIMITED_ENTITIES = new WeakSet<object>();
const MAX_ID_LENGTH = 256;
const MAX_LABEL_LENGTH = 4_096;
const MAX_TEXT_LENGTH = 65_536;
const MAX_URL_LENGTH = 8_192;
const ACTIVE_PAGE_SIZE = 8;

/** Each data-gated child registers the first time its category renders. */
const DRILLDOWN_CHILDREN = {
  'source-card': () => import('../../lr-source-card.js'),
  'document-preview': () => import('../../lr-document-preview.js'),
  'entity-card': () => import('../../lr-entity-card.js'),
};

const EMPTY_PATH: readonly LyraDrilldownNode[] = Object.freeze([]);
/** Entity-card projections keyed by their deeply frozen source entity, so an unrelated re-render
 *  hands every card the same value and the cards skip their own update. */
const ENTITY_CARD_VALUES = new WeakMap<LyraDrilldownEntity, LyraEntity>();
const EMPTY_TYPES: readonly LyraNodeTypeStyle[] = Object.freeze([]);

function safeArrayLength(value: unknown): number {
  // A revoked proxy throws from `Array.isArray`; it reads as an empty collection instead.
  return isRuntimeArray(value) ? readOwnArrayLength(value) ?? 0 : 0;
}

function boundedString(value: unknown, maxLength: number): string | undefined {
  return typeof value === 'string' && value.length <= maxLength
    ? value
    : undefined;
}

function domainId(value: unknown): string | undefined {
  const id = boundedString(value, MAX_ID_LENGTH);
  return id && id === id.trim() ? id : undefined;
}

function optionalString(
  record: Record<string, unknown>,
  key: string,
  maxLength = MAX_TEXT_LENGTH
): string | undefined {
  return boundedString(readOwnDataValue(record, key), maxLength);
}

function normalizeUniqueCollection<T>(
  value: unknown,
  limit: number,
  normalize: (candidate: unknown) => readonly [string, T] | undefined,
  startIndex = 0
): NormalizedCollection<T> {
  const sourceCount = safeArrayLength(value);
  if (!isRuntimeArray(value) || sourceCount === 0) {
    return { items: Object.freeze([]), sourceCount };
  }

  const items: T[] = [];
  const seen = new Set<string>();
  const end = Math.min(sourceCount, startIndex + limit);
  for (let index = startIndex; index < end; index += 1) {
    const normalized = normalize(readOwnDataValue(value, index));
    if (!normalized || seen.has(normalized[0])) continue;
    seen.add(normalized[0]);
    items.push(normalized[1]);
  }
  return { items: Object.freeze(items), sourceCount };
}

function normalizeEvidence(
  candidate: unknown
): readonly [string, LyraDrilldownEvidenceItem] | undefined {
  if (!isCrossRealmPlainRecord(candidate)) return undefined;
  const evidenceId = domainId(readOwnDataValue(candidate, 'evidenceId'));
  const title = boundedString(
    readOwnDataValue(candidate, 'title'),
    MAX_LABEL_LENGTH
  );
  if (!evidenceId || title === undefined) return undefined;

  const rawPage = readOwnDataValue(candidate, 'page');
  const page =
    typeof rawPage === 'number' && Number.isFinite(rawPage)
      ? rawPage
      : boundedString(rawPage, MAX_LABEL_LENGTH);
  // Each optional field is read once: a second descriptor read could disagree with the first.
  const href = optionalString(candidate, 'href', MAX_URL_LENGTH);
  const excerpt = optionalString(candidate, 'excerpt');
  const full = optionalString(candidate, 'full');
  const item = Object.freeze({
    evidenceId,
    title,
    ...(page !== undefined ? { page } : {}),
    ...(href !== undefined ? { href } : {}),
    ...(excerpt !== undefined ? { excerpt } : {}),
    ...(full !== undefined ? { full } : {}),
  });
  return [evidenceId, item];
}

function normalizeDocument(
  candidate: unknown
): readonly [string, LyraDrilldownDocument] | undefined {
  if (!isCrossRealmPlainRecord(candidate)) return undefined;
  const documentId = domainId(readOwnDataValue(candidate, 'documentId'));
  const name = boundedString(readOwnDataValue(candidate, 'name'), MAX_LABEL_LENGTH);
  if (!documentId || name === undefined) return undefined;
  const mimeType = optionalString(candidate, 'mimeType', MAX_LABEL_LENGTH);
  const uri = optionalString(candidate, 'uri', MAX_URL_LENGTH);
  const version = optionalString(candidate, 'version', MAX_LABEL_LENGTH);
  const document = Object.freeze({
    documentId,
    name,
    ...(mimeType !== undefined ? { mimeType } : {}),
    ...(uri !== undefined ? { uri } : {}),
    ...(version !== undefined ? { version } : {}),
  });
  return [documentId, document];
}

function normalizeProperties(
  value: unknown
): { properties?: Readonly<Record<string, string | number>>; limited: boolean } {
  if (!isCrossRealmPlainRecord(value)) return { limited: false };
  let keys: string[];
  let limited: boolean;
  try {
    const names = Object.getOwnPropertyNames(value);
    limited = names.length > MAX_ENTITY_PROPERTIES;
    keys = names.slice(0, MAX_ENTITY_PROPERTIES);
  } catch {
    return { limited: false };
  }
  const properties: Record<string, string | number> = {};
  // Defined rather than assigned, so an own `__proto__` key (as `JSON.parse` produces) stays data
  // instead of reaching the prototype setter.
  const define = (key: string, entry: string | number): void => {
    Object.defineProperty(properties, key, { value: entry, enumerable: true, configurable: true, writable: true });
  };
  for (const key of keys) {
    if (!key || key.length > MAX_ID_LENGTH) continue;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, key);
    } catch {
      continue;
    }
    if (!descriptor || !descriptor.enumerable || !('value' in descriptor)) {
      continue;
    }
    const entry = descriptor.value;
    if (typeof entry === 'number' && Number.isFinite(entry)) {
      define(key, entry);
    } else {
      const text = boundedString(entry, MAX_TEXT_LENGTH);
      if (text !== undefined) define(key, text);
    }
  }
  if (Object.keys(properties).length === 0) return { limited };
  return { properties: Object.freeze(properties), limited };
}

function normalizeEntity(
  candidate: unknown
): readonly [string, LyraDrilldownEntity] | undefined {
  if (!isCrossRealmPlainRecord(candidate)) return undefined;
  const entityId = domainId(readOwnDataValue(candidate, 'entityId'));
  const label = boundedString(
    readOwnDataValue(candidate, 'label'),
    MAX_LABEL_LENGTH
  );
  if (!entityId || label === undefined) return undefined;
  const rawDegree = readOwnDataValue(candidate, 'degree');
  const degree =
    typeof rawDegree === 'number' && Number.isFinite(rawDegree)
      ? Math.max(0, Math.floor(rawDegree))
      : undefined;
  const { properties, limited } = normalizeProperties(readOwnDataValue(candidate, 'properties'));
  const type = optionalString(candidate, 'type', MAX_ID_LENGTH);
  const description = optionalString(candidate, 'description');
  const communityId = optionalString(candidate, 'communityId', MAX_ID_LENGTH);
  const entity = Object.freeze({
    entityId,
    label,
    ...(type !== undefined ? { type } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(properties ? { properties } : {}),
    ...(degree !== undefined ? { degree } : {}),
    ...(communityId !== undefined ? { communityId } : {}),
  });
  if (limited) LIMITED_ENTITIES.add(entity);
  return [entityId, entity];
}

function normalizeNode(candidate: unknown): NormalizedNode | undefined {
  if (!isCrossRealmPlainRecord(candidate)) return undefined;
  const nodeId = domainId(readOwnDataValue(candidate, 'nodeId'));
  const label = boundedString(
    readOwnDataValue(candidate, 'label'),
    MAX_LABEL_LENGTH
  );
  if (!nodeId || label === undefined) return undefined;

  const evidence = normalizeUniqueCollection(
    readOwnDataValue(candidate, 'evidence'),
    MAX_CATEGORY_ITEMS,
    normalizeEvidence
  );
  const documents = normalizeUniqueCollection(
    readOwnDataValue(candidate, 'documents'),
    MAX_CATEGORY_ITEMS,
    normalizeDocument
  );
  const entities = normalizeUniqueCollection(
    readOwnDataValue(candidate, 'entities'),
    MAX_CATEGORY_ITEMS,
    normalizeEntity
  );
  const node = Object.freeze({
    nodeId,
    label,
    ...(evidence.items.length > 0 ? { evidence: evidence.items } : {}),
    ...(documents.items.length > 0 ? { documents: documents.items } : {}),
    ...(entities.items.length > 0 ? { entities: entities.items } : {}),
  });
  return {
    node,
    sourceCounts: Object.freeze({
      evidence: evidence.sourceCount,
      documents: documents.sourceCount,
      entities: entities.sourceCount,
    }),
  };
}

function normalizePath(value: unknown): NormalizedPath {
  const sourceCount = safeArrayLength(value);
  if (!isRuntimeArray(value) || sourceCount === 0) {
    return {
      path: EMPTY_PATH,
      sourceCount,
      categorySourceCounts: new Map(),
    };
  }
  const startIndex = Math.max(0, sourceCount - MAX_PATH_NODES);
  const path: LyraDrilldownNode[] = [];
  const seen = new Set<string>();
  const categorySourceCounts = new Map<
    string,
    Readonly<Record<'evidence' | 'documents' | 'entities', number>>
  >();
  for (let index = startIndex; index < sourceCount; index += 1) {
    const normalized = normalizeNode(readOwnDataValue(value, index));
    if (!normalized || seen.has(normalized.node.nodeId)) continue;
    seen.add(normalized.node.nodeId);
    path.push(normalized.node);
    categorySourceCounts.set(normalized.node.nodeId, normalized.sourceCounts);
  }
  return {
    path: Object.freeze(path),
    sourceCount,
    categorySourceCounts,
  };
}

function normalizeNodeType(
  candidate: unknown
): readonly [string, LyraNodeTypeStyle] | undefined {
  if (!isCrossRealmPlainRecord(candidate)) return undefined;
  const id = domainId(readOwnDataValue(candidate, 'id'));
  const label = boundedString(
    readOwnDataValue(candidate, 'label'),
    MAX_LABEL_LENGTH
  );
  if (!id || label === undefined) return undefined;
  const rawShape = readOwnDataValue(candidate, 'shape');
  const shape =
    rawShape === 'circle' || rawShape === 'square' || rawShape === 'diamond'
      ? rawShape
      : undefined;
  const color = optionalString(candidate, 'color', MAX_LABEL_LENGTH);
  return [
    id,
    Object.freeze({
      id,
      label,
      ...(color !== undefined ? { color } : {}),
      ...(shape !== undefined ? { shape } : {}),
    }),
  ];
}

function normalizeTypes(value: unknown): readonly LyraNodeTypeStyle[] {
  return normalizeUniqueCollection(value, MAX_NODE_TYPES, normalizeNodeType)
    .items;
}

const ACTIVE_CATEGORY = literalSetConverter<LyraDrilldownCategory | ''>(
  ['', 'evidence', 'documents', 'entities', 'runs'],
  '',
);

function normalizeCategory(value: unknown): LyraDrilldownCategory | '' {
  return ACTIVE_CATEGORY.normalize(value);
}

/**
 * `<lr-drilldown-panel>` — a controlled navigation and category shell for related evidence,
 * documents, entities, and host-rendered agent runs.
 *
 * `path` is normalized into a bounded, clone-owned, deeply frozen snapshot. Nodes use `nodeId`,
 * evidence uses `evidenceId`, documents use `documentId`, and entities use `entityId`; invalid or
 * later duplicate identities are ignored. Activating a non-current breadcrumb emits a frozen
 * `lr-drilldown-navigate` request and never mutates `path`.
 *
 * `activeCategory` is controlled too. The first available category is the fallback while the
 * property is empty or unavailable. A tab interaction emits `lr-drilldown-category-change`, then
 * restores the authored category unless the host accepts the request by assigning the property.
 * Only the effective category's children are mounted. Its records are paged eight at a time, so a
 * document category owns at most eight simultaneous `lr-document-preview` resource lifecycles;
 * replacement, paging, category changes, and disconnect remove obsolete previews and let each
 * preview abort its owner-realm fetch. A localized range reports every bounded page and any input
 * omitted by the schema ceiling.
 *
 * Events from composed source cards, document previews, entity cards, and tabs do not leak raw.
 * Each supported child event is either contained or translated to a drilldown event carrying the
 * current `nodeId` plus its domain item identity. Events from consumer-owned `runs` slot content
 * remain consumer-owned and continue bubbling normally.
 *
 * The host's `strings` overrides are forwarded to every composed breadcrumb, tab group, source card,
 * document preview and entity card. When an update removes or disables the focused control, focus
 * moves to the current crumb, the active tab, the first focusable content control, or the panel.
 *
 * @customElement lr-drilldown-panel
 * @slot runs - Host-rendered agent-run content for the current node's Agent runs category.
 * @event lr-drilldown-navigate - Frozen breadcrumb request detail `{ nodeId, index }`.
 * @event lr-drilldown-category-change - Frozen controlled request detail `{ nodeId, category, previousCategory }`.
 * @event lr-drilldown-evidence-expand - Correlated evidence expansion detail.
 * @event lr-drilldown-evidence-open - Correlated evidence activation detail.
 * @event lr-drilldown-document-download - Correlated document download detail.
 * @event lr-drilldown-document-render-error - Correlated document render failure detail.
 * @event lr-drilldown-document-highlight-activate - Correlated document highlight detail.
 * @event lr-drilldown-entity-activate - Correlated entity activation detail.
 * @cssprop [--lr-drilldown-panel-gap=var(--lr-space-m)] - Gap between the breadcrumb and content.
 * @cssprop [--lr-drilldown-panel-category-gap=var(--lr-space-s)] - Gap between category items.
 * @cssprop [--lr-drilldown-panel-pagination-gap=var(--lr-space-xs)] - Gap between pagination controls.
 * @csspart base - The root wrapper.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart breadcrumb - The nested breadcrumb trail.
 * @csspart breadcrumb-item - One nested breadcrumb item.
 * @csspart breadcrumb-button - A non-current breadcrumb's clickable label.
 * @csspart content - The current category content or empty state.
 * @csspart tabs - The nested tab group when multiple categories are available.
 * @csspart category - The mounted active category wrapper.
 * @csspart evidence-item - One nested source card.
 * @csspart document-item - One nested document preview.
 * @csspart entity-item - One nested entity card.
 * @csspart pagination - Controls and range summary for a bounded category page.
 * @csspart pagination-summary - The localized visible range.
 * @csspart previous-button - The previous-page button.
 * @csspart next-button - The next-page button.
 * @csspart limit - A localized range reporting schema-truncated input.
 * @csspart empty - The empty state.
 * @status stable
 * @since 4.1.0
 */
export class LyraDrilldownPanel extends LyraElement<LyraDrilldownPanelEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    drilldownDocuments: LYRA_DEFAULT_drilldownDocuments,
    drilldownEmpty: LYRA_DEFAULT_drilldownEmpty,
    drilldownRuns: LYRA_DEFAULT_drilldownRuns,
    drilldownUntitledNode: LYRA_DEFAULT_drilldownUntitledNode,
    entityCardPropertiesLimit: LYRA_DEFAULT_entityCardPropertiesLimit,
    items: LYRA_DEFAULT_items,
    next: LYRA_DEFAULT_next,
    noData: LYRA_DEFAULT_noData,
    paginationLabel: LYRA_DEFAULT_paginationLabel,
    paginationSummary: LYRA_DEFAULT_paginationSummary,
    previous: LYRA_DEFAULT_previous,
    provenanceEntities: LYRA_DEFAULT_provenanceEntities,
    sourceListDefaultLabel: LYRA_DEFAULT_sourceListDefaultLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    withoutFocusButton: 'withoutFocus',
  };

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];

  private effectivePath: readonly LyraDrilldownNode[] = EMPTY_PATH;
  #pathSource?: WeakRef<object>;
  private pathSourceCount = 0;
  private pathRevision = 0;
  private categorySourceCounts: ReadonlyMap<
    string,
    Readonly<Record<'evidence' | 'documents' | 'entities', number>>
  > = new Map();

  /** Full host-owned breadcrumb trail. Assigning snapshots valid records into bounded immutable
   * storage; invalid records and later duplicate `nodeId` values are ignored. */
  @property({ attribute: false })
  get path(): readonly LyraDrilldownNode[] {
    return this.effectivePath;
  }
  set path(value: readonly LyraDrilldownNode[]) {
    const previous = this.effectivePath;
    if (value === previous || (isRuntimeArray(value) && this.#pathSource?.deref() === value)) return;
    this.#pathSource = isRuntimeArray(value) ? new WeakRef(value) : undefined;
    const normalized = normalizePath(value);
    this.effectivePath = normalized.path;
    this.pathSourceCount = normalized.sourceCount;
    this.categorySourceCounts = normalized.categorySourceCounts;
    this.pathRevision += 1;
    this.requestUpdate('path', previous);
  }

  readonly #types = new SnapshotProperty<readonly LyraNodeTypeStyle[]>(EMPTY_TYPES, (value) => normalizeTypes(value));

  /** Immutable node-type styling forwarded to entity cards. Invalid and duplicate entries are
   * ignored. This is structurally identical to the graph/entity node-style vocabulary. */
  @property({ attribute: false })
  get types(): readonly LyraNodeTypeStyle[] {
    return this.#types.read();
  }
  set types(value: readonly LyraNodeTypeStyle[]) {
    this.#types.assign(this, 'types', value);
  }

  /** Host-owned active category. Empty or unavailable values resolve to the first populated
   * category without changing the authored value. An unknown value is stored, and a present
   * attribute rewritten, as the empty value. User interaction emits a request only. */
  @property({ attribute: 'active-category', reflect: true, converter: ACTIVE_CATEGORY })
  activeCategory: LyraDrilldownCategory | '' = '';

  /** Forwarded to every nested entity card. */
  @property({ attribute: 'community-label', converter: declaredDefaultConverter('') }) communityLabel = '';

  /** Hides the built-in focus action of every nested entity card, for pages with no graph.
   *  Forwarded to each card as its own `withoutFocus`. */
  @property({ type: Boolean, reflect: true, attribute: 'without-focus' })
  withoutFocus = false;
  /** Hides the focus action of every nested entity card. @deprecated Use `without-focus`. */
  @property({ type: Boolean, attribute: 'without-focus-button' })
  withoutFocusButton = false;

  /** Accessible name forwarded to the current category owner. `null` leaves a tab strip unnamed
   * and uses the category label for a sole region; an explicit empty string is preserved. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @state() private categoryPage = 0;

  private pageContext = '';
  private readonly slotPresence = new SlotPresenceController(this, { observeLightDom: true });
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private announcementsArmed = false;
  private announcedLimits = new Map<string, string>();

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  override disconnectedCallback(): void {
    this.announcementsArmed = false;
    this.announcedLimits.clear();
    this.pendingFocusRepair = undefined;
    this.focusGeneration += 1;
    super.disconnectedCallback();
  }

  private get currentNode(): LyraDrilldownNode | undefined {
    return this.effectivePath[this.effectivePath.length - 1];
  }

  private categoriesFor(
    node: LyraDrilldownNode
  ): readonly DrilldownCategoryDefinition[] {
    const categories: DrilldownCategoryDefinition[] = [];
    if ((node.evidence?.length ?? 0) > 0) {
      categories.push({
        key: 'evidence',
        label: this.localize('sourceListDefaultLabel'),
      });
    }
    if ((node.documents?.length ?? 0) > 0) {
      categories.push({
        key: 'documents',
        label: this.localize('drilldownDocuments'),
      });
    }
    if ((node.entities?.length ?? 0) > 0) {
      categories.push({
        key: 'entities',
        label: this.localize('provenanceEntities'),
      });
    }
    if (this.slotPresence.has('runs')) {
      categories.push({
        key: 'runs',
        label: this.localize('drilldownRuns'),
      });
    }
    return categories;
  }

  private resolvedCategory(
    categories: readonly DrilldownCategoryDefinition[]
  ): LyraDrilldownCategory | undefined {
    return (
      categories.find((category) => category.key === this.activeCategory)
        ?.key ?? categories[0]?.key
    );
  }

  /** The region that held focus before an update, repaired once the update has rendered. */
  private pendingFocusRepair?: DrilldownFocusRepair;
  /** Bumped by every focus hand-off and by disconnect, so only the latest one may move focus. */
  private focusGeneration = 0;

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // Any update may unmount the focused control: a pushed or shortened path, a category switch,
    // a category or run slot going away, or a page or pager that no longer exists.
    if (this.hasUpdated && !this.pendingFocusRepair && this.matches(':focus-within')) {
      const focused = shadowFocusTarget(this);
      const region: DrilldownFocusRegion = focused?.closest('[part="breadcrumb"]')
        ? 'breadcrumb'
        : focused?.closest('[part="tabs"]') && !focused.closest('[part~="category"]')
          ? 'tabs'
          : 'content';
      this.pendingFocusRepair = { region };
    }
    const node = this.currentNode;
    const categories = node ? this.categoriesFor(node) : [];
    const active = this.resolvedCategory(categories) ?? '';
    const context = `${this.pathRevision}:${node?.nodeId ?? ''}:${active}`;
    if (context !== this.pageContext) {
      this.pageContext = context;
      this.categoryPage = 0;
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    ensureLazyChildren(this, 'drilldown-panel', true);
    ensureLazyChildren(this, DRILLDOWN_CHILDREN, true);
    const nextLimits = new Map(this.currentLimitAnnouncements());
    if (this.announcementsArmed) {
      for (const [key, text] of nextLimits) {
        if (this.announcedLimits.get(key) !== text) {
          this.announcements.announcePolite(text);
        }
      }
    }
    this.announcedLimits = nextLimits;
    this.announcementsArmed = true;
    const repair = this.pendingFocusRepair;
    this.pendingFocusRepair = undefined;
    if (repair) void this.repairFocus(repair);
  }

  /** Composed children re-render after this update (an activated crumb turns into the current
   *  label, a pager disables itself), so focus is checked once they have settled. A no-op while the
   *  focused control survives, or once focus has moved outside the panel on purpose. */
  private async repairFocus(repair: DrilldownFocusRepair): Promise<void> {
    const generation = ++this.focusGeneration;
    if (this.renderRoot.querySelector(':not(:defined)')) {
      await this.updateComplete;
      if (!this.isConnected || generation !== this.focusGeneration) return;
    }
    const children = this.renderRoot.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>(
      '[part="breadcrumb-item"], [part="tabs"], [part="previous-button"], [part="next-button"], [part="entity-item"], [part="evidence-item"], [part="document-item"]'
    );
    await Promise.all(Array.from(children, (child) => child.updateComplete ?? Promise.resolve()));
    if (!this.isConnected || generation !== this.focusGeneration) return;
    // Re-read the tree: a later update may have replaced it while the children settled.
    restoreComposedFocus(this, true, this.focusRepairTarget(repair));
  }

  private focusRepairTarget(repair: DrilldownFocusRepair): HTMLElement | null {
    const query = (selector: string) => this.renderRoot.querySelector<HTMLElement>(selector);
    const base = query('[part="base"]');
    if (repair.pager) {
      const partner = query(`[part="${repair.pager}-button"]`) as HTMLElementTagNameMap['lr-button'] | null;
      if (partner && !partner.disabled) return partner;
    }
    if (repair.region === 'breadcrumb') return query('[part="breadcrumb-item"][current]') ?? base;
    const tabs = query('[part="tabs"]');
    if (repair.region === 'tabs' && tabs) return collectFocusableElements(tabs)[0] ?? base;
    const content = query('[part="content"]');
    return (content && collectFocusableElements(content)[0]) ?? base;
  }

  private navigateTo(node: LyraDrilldownNode, index: number): void {
    this.emit(
      'lr-drilldown-navigate',
      Object.freeze({ nodeId: node.nodeId, index })
    );
  }

  /** Only the owned tab group's own events stop here; a tab group inside a category reaches
   *  consumer ancestors. */
  private stopOwnedEvent = (event: Event): void => {
    if (event.target === event.currentTarget) event.stopPropagation();
  };

  private onCategoryShow = (
    event: LyraTabGroupEventMap['lr-tab-show']
  ): void => {
    if (event.target !== event.currentTarget) return;
    event.stopPropagation();
    const node = this.currentNode;
    if (!node) return;
    const categories = this.categoriesFor(node);
    const previousCategory = this.resolvedCategory(categories);
    const category = normalizeCategory(event.detail.name);
    const tabGroup = event.currentTarget as LyraTabGroup;
    if (
      !previousCategory ||
      !category ||
      !categories.some((candidate) => candidate.key === category)
    ) {
      tabGroup.active = previousCategory ?? '';
      return;
    }
    if (category !== previousCategory) {
      this.emit(
        'lr-drilldown-category-change',
        Object.freeze({
          nodeId: node.nodeId,
          category,
          previousCategory,
        })
      );
    }
    tabGroup.active = this.resolvedCategory(categories) ?? '';
  };

  private onEvidenceExpand(
    nodeId: string,
    evidenceId: string,
    event: CustomEvent<{ expanded: boolean }>
  ): void {
    event.stopPropagation();
    this.emit(
      'lr-drilldown-evidence-expand',
      Object.freeze({ nodeId, evidenceId, expanded: event.detail.expanded })
    );
  }

  private onEvidenceOpen(
    nodeId: string,
    item: LyraDrilldownEvidenceItem,
    event: Event
  ): void {
    event.stopPropagation();
    this.emit(
      'lr-drilldown-evidence-open',
      Object.freeze({
        nodeId,
        evidenceId: item.evidenceId,
        ...(item.href !== undefined ? { href: item.href } : {}),
      })
    );
  }

  private onDocumentDownload(
    nodeId: string,
    document: LyraDrilldownDocument,
    event: CustomEvent<{ src: string; filename: string }>
  ): void {
    event.stopPropagation();
    this.emit(
      'lr-drilldown-document-download',
      Object.freeze({
        nodeId,
        documentId: document.documentId,
        src: event.detail.src,
        filename: event.detail.filename,
      })
    );
  }

  private onDocumentRenderError(
    nodeId: string,
    documentId: string,
    event: CustomEvent<{ error: unknown }>
  ): void {
    event.stopPropagation();
    this.emit(
      'lr-drilldown-document-render-error',
      Object.freeze({ nodeId, documentId, error: event.detail.error })
    );
  }

  private onDocumentHighlightActivate(
    nodeId: string,
    documentId: string,
    event: CustomEvent<{ highlightId: string }>
  ): void {
    event.stopPropagation();
    this.emit(
      'lr-drilldown-document-highlight-activate',
      Object.freeze({ nodeId, documentId, highlightId: event.detail.highlightId })
    );
  }

  /** Bound to `lr-entity-select` on every nested `lr-entity-card`, translated into exactly one
   *  `lr-drilldown-entity-activate`. */
  private onEntityActivate(
    nodeId: string,
    entityId: string,
    event: CustomEvent<{ entityId: string }>
  ): void {
    event.stopPropagation();
    this.emit(
      'lr-drilldown-entity-activate',
      Object.freeze({ nodeId, entityId })
    );
  }

  private renderEvidence(
    nodeId: string,
    items: readonly LyraDrilldownEvidenceItem[]
  ): TemplateResult {
    return html`${repeat(
      items,
      (item) => item.evidenceId,
      (item) => html`<lr-source-card
          part="evidence-item"
          source-id=${item.evidenceId}
          heading=${item.title}
          .page=${item.page}
          href=${item.href ?? nothing}
          .strings=${this.strings}
          @lr-toggle=${(event: CustomEvent<{ expanded: boolean }>) =>
            this.onEvidenceExpand(nodeId, item.evidenceId, event)}
          @lr-open=${(event: Event) => this.onEvidenceOpen(nodeId, item, event)}
        >${item.excerpt
            ? html`<span slot="excerpt">${item.excerpt}</span>`
            : nothing}${item.full ? html`<span slot="full">${item.full}</span>` : nothing}</lr-source-card>`
    )}`;
  }

  private renderDocuments(
    nodeId: string,
    documents: readonly LyraDrilldownDocument[]
  ): TemplateResult {
    return html`${repeat(
      documents,
      (document) => document.documentId,
      (document) => html`<lr-document-preview
          part="document-item"
          src=${document.uri ?? ''}
          mime-type=${document.mimeType ?? ''}
          filename=${document.name}
          .strings=${this.strings}
          @lr-download=${(
            event: CustomEvent<{ src: string; filename: string }>
          ) => this.onDocumentDownload(nodeId, document, event)}
          @lr-render-error=${(event: CustomEvent<{ error: unknown }>) =>
            this.onDocumentRenderError(nodeId, document.documentId, event)}
          @lr-highlight-activate=${(event: CustomEvent<{ highlightId: string }>) =>
            this.onDocumentHighlightActivate(
              nodeId,
              document.documentId,
              event
            )}
        ></lr-document-preview>`
    )}`;
  }

  private entityCardValue(entity: LyraDrilldownEntity): LyraEntity {
    const cached = ENTITY_CARD_VALUES.get(entity);
    if (cached) return cached;
    const value: LyraEntity = Object.freeze({
      id: entity.entityId,
      label: entity.label,
      ...(entity.type !== undefined ? { type: entity.type } : {}),
      ...(entity.description !== undefined
        ? { description: entity.description }
        : {}),
      ...(entity.properties !== undefined
        ? { properties: entity.properties as Record<string, string | number> }
        : {}),
      ...(entity.degree !== undefined ? { degree: entity.degree } : {}),
      ...(entity.communityId !== undefined
        ? { communityId: entity.communityId }
        : {}),
    });
    ENTITY_CARD_VALUES.set(entity, value);
    return value;
  }

  private renderEntities(
    nodeId: string,
    entities: readonly LyraDrilldownEntity[]
  ): TemplateResult {
    return html`${repeat(
      entities,
      (entity) => entity.entityId,
      (entity) => html`<lr-entity-card
          part="entity-item"
          .entity=${this.entityCardValue(entity)}
          .strings=${this.strings}
          .types=${this.types}
          .communityLabel=${this.communityLabel}
          .withoutFocus=${this.withoutFocus}
          @lr-entity-select=${(event: CustomEvent<{ entityId: string }>) =>
            this.onEntityActivate(nodeId, entity.entityId, event)}
        ></lr-entity-card>${LIMITED_ENTITIES.has(entity)
          ? html`<p part="limit">${this.localize('entityCardPropertiesLimit', undefined, {
              count: this.formatLocaleNumber(MAX_ENTITY_PROPERTIES),
            })}</p>`
          : nothing}`
    )}`;
  }

  private rangeSummary(
    start: number,
    end: number,
    total: number,
    itemLabel: string
  ): string {
    return this.localize('paginationSummary', undefined, {
      start: this.formatLocaleNumber(start),
      end: this.formatLocaleNumber(end),
      total: this.formatLocaleNumber(total),
      itemLabel,
    });
  }

  private changePage(delta: number, total: number, label: string): void {
    const lastPage = Math.max(0, Math.ceil(total / ACTIVE_PAGE_SIZE) - 1);
    const page = Math.min(lastPage, Math.max(0, this.categoryPage + delta));
    if (page === this.categoryPage) return;
    // The pressed button disables itself on the first or last page, and its partner may itself be
    // disabled until this render enables it (a two-page category), so focus moves once the
    // render has settled.
    const [leaving, staying] = delta > 0 ? (['next', 'previous'] as const) : (['previous', 'next'] as const);
    const button = (side: string) =>
      this.renderRoot.querySelector<HTMLElementTagNameMap['lr-button']>(`[part="${side}-button"]`);
    const handOff = page === (delta > 0 ? lastPage : 0) && shadowFocusTarget(this) === button(leaving);
    if (handOff) this.pendingFocusRepair = { region: 'content', pager: staying };
    this.categoryPage = page;
    this.announcements.announcePolite(
      this.rangeSummary(page * ACTIVE_PAGE_SIZE + 1, Math.min(total, (page + 1) * ACTIVE_PAGE_SIZE), total, label)
    );
  }

  private currentLimitAnnouncements(): ReadonlyArray<
    readonly [string, string]
  > {
    const announcements: Array<readonly [string, string]> = [];
    // Only with a rendered trail: a bounded tail holding no valid node renders the empty state.
    if (this.effectivePath.length > 0 && this.pathSourceCount > MAX_PATH_NODES) {
      announcements.push(['path', this.pathLimitSummary()]);
    }

    const node = this.currentNode;
    if (!node) return announcements;
    const categories = this.categoriesFor(node);
    const category = categories.find(
      (candidate) => candidate.key === this.resolvedCategory(categories)
    );
    if (!category || category.key === 'runs') return announcements;
    const items = node[category.key]!;
    const sourceCount =
      this.categorySourceCounts.get(node.nodeId)?.[category.key] ??
      items.length;
    if (sourceCount > MAX_CATEGORY_ITEMS) {
      announcements.push([
        `${node.nodeId}:${category.key}`,
        this.rangeSummary(1, items.length, sourceCount, category.label),
      ]);
    }
    return announcements;
  }

  private pathLimitSummary(): string {
    return this.rangeSummary(
      this.pathSourceCount - MAX_PATH_NODES + 1,
      this.pathSourceCount,
      this.pathSourceCount,
      this.localize('items', undefined, { count: this.pathSourceCount })
    );
  }

  private renderPage<T>(
    node: LyraDrilldownNode,
    category: Exclude<LyraDrilldownCategory, 'runs'>,
    label: string,
    items: readonly T[],
    renderItems: (page: readonly T[]) => TemplateResult
  ): TemplateResult {
    const lastPage = Math.max(
      0,
      Math.ceil(items.length / ACTIVE_PAGE_SIZE) - 1
    );
    const page = Math.min(this.categoryPage, lastPage);
    const startIndex = page * ACTIVE_PAGE_SIZE;
    const visible = items.slice(startIndex, startIndex + ACTIVE_PAGE_SIZE);
    const sourceCount =
      this.categorySourceCounts.get(node.nodeId)?.[category] ?? items.length;
    const hasPages = items.length > ACTIVE_PAGE_SIZE;
    const wasLimited = sourceCount > MAX_CATEGORY_ITEMS;
    // Bound flush: an inherited preserving white-space would render indentation as line boxes.
    return html`${renderItems(visible)}${hasPages
        ? html`<nav
            part="pagination"
            aria-label=${this.localize('paginationLabel')}
          ><span part="pagination-summary"
              >${this.rangeSummary(
                startIndex + 1,
                startIndex + visible.length,
                items.length,
                label
              )}</span
            ><lr-button
              .strings=${this.strings}
              part="previous-button"
              size="s"
              ?disabled=${page === 0}
              @click=${() => this.changePage(-1, items.length, label)}
              >${this.localize('previous')}</lr-button
            ><lr-button
              .strings=${this.strings}
              part="next-button"
              size="s"
              ?disabled=${page === lastPage}
              @click=${() => this.changePage(1, items.length, label)}
              >${this.localize('next')}</lr-button
            ></nav>`
        : nothing}${wasLimited
        ? html`<p part="limit">${this.rangeSummary(1, items.length, sourceCount, label)}</p>`
        : nothing}`;
  }

  private renderCategory(
    node: LyraDrilldownNode,
    category: DrilldownCategoryDefinition
  ): TemplateResult {
    switch (category.key) {
      case 'evidence':
        return this.renderPage(
          node,
          category.key,
          category.label,
          node.evidence!,
          (items) => this.renderEvidence(node.nodeId, items)
        );
      case 'documents':
        return this.renderPage(
          node,
          category.key,
          category.label,
          node.documents!,
          (documents) => this.renderDocuments(node.nodeId, documents)
        );
      case 'entities':
        return this.renderPage(
          node,
          category.key,
          category.label,
          node.entities!,
          (entities) => this.renderEntities(node.nodeId, entities)
        );
      case 'runs':
        return html`<slot name="runs"></slot>`;
    }
  }

  private renderBreadcrumb(): TemplateResult | typeof nothing {
    if (this.effectivePath.length === 0) return nothing;
    const lastIndex = this.effectivePath.length - 1;
    return html`<lr-breadcrumb part="breadcrumb" .strings=${this.strings}
        >${repeat(
          this.effectivePath,
          (node) => node.nodeId,
          (node, index) => {
            const isCurrent = index === lastIndex;
            const label = node.label.trim() === ''
              ? this.localize('drilldownUntitledNode')
              : node.label;
            return isCurrent
              ? html`<lr-breadcrumb-item part="breadcrumb-item" current tabindex="-1" .strings=${this.strings}
                  >${label}</lr-breadcrumb-item
                >`
              : html`<lr-breadcrumb-item
                  part="breadcrumb-item"
                  exportparts="base: breadcrumb-button"
                  .strings=${this.strings}
                  @click=${() => this.navigateTo(node, index)}
                  >${label}</lr-breadcrumb-item
                >`;
          }
        )}</lr-breadcrumb
      >${this.pathSourceCount > MAX_PATH_NODES
        ? html`<p part="limit">${this.pathLimitSummary()}</p>`
        : nothing}`;
  }

  private renderContent(): TemplateResult {
    const node = this.currentNode;
    if (!node) {
      return html`<lr-empty
        part="empty"
        heading=${this.localize('drilldownEmpty')}
      ></lr-empty>`;
    }
    const categories = this.categoriesFor(node);
    const active = this.resolvedCategory(categories);
    if (!active) {
      return html`<lr-empty
        part="empty"
        heading=${this.localize('noData')}
      ></lr-empty>`;
    }
    // An explicitly empty host `aria-label` opts out; blank or whitespace values never name it.
    // A non-empty host attribute wins over an empty `accessibleLabel` property.
    const authoredLabel = hostAriaLabel(this);
    const optedOut = authoredLabel === '' ||
      (authoredLabel === null && !this.hasAttribute('aria-label') && this.accessibleLabel === '');
    const accessibleLabel = resolveAccessibleName(this);
    if (categories.length === 1) {
      const only = categories[0]!;
      return html`<div
        part="category"
        role="region"
        aria-label=${optedOut ? '' : resolveAccessibleName(this, only.label) ?? nothing}
      >${this.renderCategory(node, only)}</div>`;
    }
    return html`<lr-tab-group
        part="tabs"
        activation="manual"
        aria-label=${optedOut ? '' : accessibleLabel ?? nothing}
        .active=${active}
        .strings=${this.strings}
        @lr-activate=${this.stopOwnedEvent}
        @lr-tab-group-select-request=${this.stopOwnedEvent}
        @lr-tab-hide=${this.stopOwnedEvent}
        @lr-tab-show=${this.onCategoryShow}
      >${repeat(
          categories,
          (category) => category.key,
          (category) => html`<lr-tab panel=${category.key} .strings=${this.strings}
            >${category.label}</lr-tab
          >`
        )}${repeat(
          categories,
          (category) => category.key,
          (category) => html`<lr-tab-panel
            name=${category.key}
            part="category"
            ?active=${category.key === active}
          >${category.key === active
              ? this.renderCategory(node, category)
              : nothing}</lr-tab-panel>`
        )}</lr-tab-group
      >`;
  }

  override render(): TemplateResult {
    return html`<div part="base" tabindex="-1"
      >${renderMissingNotice(this)}${this.renderBreadcrumb()}<div part="content">${this.renderContent()}</div></div
    >`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-drilldown-panel': LyraDrilldownPanel;
  }
}
