import { snapshotStructuredData, isSnapshotArrayIndex as isArrayIndex, type SnapshotStructure } from '../../../internal/structured-snapshot.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property } from 'lit/decorators.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { srOnly } from '../../../internal/a11y.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { finiteCount } from '../../../internal/numbers.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { isolateText, ltrIsolate } from '../../../internal/bidi.js';
import { styles } from './schema-viewer.styles.js';
import { overallSemanticLabel } from '../semantic-owner.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_schemaViewerCircular, LYRA_DEFAULT_schemaViewerEmpty, LYRA_DEFAULT_schemaViewerIssueError, LYRA_DEFAULT_schemaViewerIssueInfo, LYRA_DEFAULT_schemaViewerIssueLimit, LYRA_DEFAULT_schemaViewerIssueWarning, LYRA_DEFAULT_schemaViewerLabel, LYRA_DEFAULT_schemaViewerLimit, LYRA_DEFAULT_schemaViewerType } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_schemaViewerRequired } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface JsonSchemaNode {
  readonly $ref?: string;
  readonly type?: string | readonly string[];
  readonly title?: string;
  readonly description?: string;
  readonly properties?: Readonly<Record<string, JsonSchemaNode>>;
  readonly items?: JsonSchemaNode | readonly JsonSchemaNode[];
  readonly required?: readonly string[];
  readonly enum?: readonly unknown[];
  readonly const?: unknown;
  readonly default?: unknown;
  readonly examples?: readonly unknown[];
  readonly oneOf?: readonly JsonSchemaNode[];
  readonly anyOf?: readonly JsonSchemaNode[];
  readonly allOf?: readonly JsonSchemaNode[];
  readonly [key: string]: unknown;
}
export interface SchemaValidationIssue {
  path: string;
  message: string;
  severity?: 'error' | 'warning' | 'info';
}
export interface LyraJsonSchemaViewerEventMap {
  'lr-schema-select': CustomEvent<
    LyraEventDetailSnapshot<{ schemaPath: string; schema: JsonSchemaNode }>
  >;
}

interface SchemaRenderBudget {
  remaining: number;
  truncated: boolean;
  /**
   * Every node path along the chain from the schema root to a resolvable `selectedPath`
   * (inclusive), reserved ahead of the ordinary depth-first walk so a controlled selection
   * landing outside the first `MAX_RENDERED_SCHEMA_NODES` DFS-visited nodes still renders. Empty
   * when there is no selection, or it doesn't resolve to a real, in-bounds node.
   */
  reservedPaths: ReadonlySet<string>;
}

const MAX_RENDERED_SCHEMA_NODES = 500;
const MAX_RENDERED_SCHEMA_ISSUES = 500;
const MAX_SCHEMA_DEPTH = 100;
const MAX_CONSTRAINT_VALUES = 50;
const MAX_CONSTRAINT_VALUE_CHARACTERS = 1_000;
const MAX_CONSTRAINT_OBJECT_NODES = 50;
/** Leading positions probed one by one before a mostly empty array is read through its own keys. */
const MAX_CONSTRAINT_INDEX_PROBES = 1_000;

const requiredMembershipCache = new WeakMap<readonly unknown[], ReadonlySet<string>>();

function requiredSetFor(requiredKeys: readonly unknown[]): ReadonlySet<string> {
  let cached = requiredMembershipCache.get(requiredKeys);
  if (!cached) {
    const membership = new Set<string>();
    for (const key of Object.keys(requiredKeys)) {
      if (!isArrayIndex(key)) continue;
      const entry = requiredKeys[Number(key)];
      if (typeof entry === 'string') membership.add(entry);
    }
    cached = membership;
    requiredMembershipCache.set(requiredKeys, cached);
  }
  return cached;
}

const presentIndexCache = new WeakMap<readonly unknown[], readonly number[]>();

/**
 * The first present indices of a frozen snapshot array, one more than can be shown so a caller can
 * tell that it stopped early. A dense array fills the list from its leading positions without
 * listing its keys. A mostly empty one is then read through its own keys, which costs its entries
 * (bounded by the schema snapshot) rather than its length. Cached, because many nodes may share one
 * array and every selection renders them all again.
 */
function presentIndices(items: readonly unknown[]): readonly number[] {
  const cached = presentIndexCache.get(items);
  if (cached) return cached;
  const indices: number[] = [];
  const probes = Math.min(items.length, MAX_CONSTRAINT_INDEX_PROBES);
  for (let index = 0; index < probes && indices.length <= MAX_CONSTRAINT_VALUES; index++) {
    if (Object.hasOwn(items, index)) indices.push(index);
  }
  if (items.length > probes && indices.length <= MAX_CONSTRAINT_VALUES) {
    for (const key of Object.keys(items)) {
      if (!isArrayIndex(key) || Number(key) < probes) continue;
      indices.push(Number(key));
      if (indices.length > MAX_CONSTRAINT_VALUES) break;
    }
  }
  presentIndexCache.set(items, indices);
  return indices;
}

/**
 * Formats the own entries of `items` in index order, skipping holes. `admit` gates each present
 * entry and never accepts more than `MAX_CONSTRAINT_VALUES`; the scan reports truncation when it
 * stops early.
 */
function scanConstraintEntries(
  items: readonly unknown[],
  admit: (count: number) => boolean,
  format: (value: unknown) => string
): { values: string[]; truncated: boolean } {
  const values: string[] = [];
  for (const index of presentIndices(items)) {
    if (!admit(values.length)) return { values, truncated: true };
    values.push(format(items[index]));
  }
  return { values, truncated: false };
}

function formatConstraintList(items: readonly unknown[]): string {
  const { values, truncated } = scanConstraintEntries(
    items,
    (count) => count < MAX_CONSTRAINT_VALUES,
    constraintValue
  );
  return `[${values.join(', ')}${
    truncated ? (values.length > 0 ? ', …' : '…') : ''
  }]`;
}

function constraintValue(value: unknown): string {
  const seen = new Set<object>();
  let remaining = MAX_CONSTRAINT_OBJECT_NODES;
  const visit = (candidate: unknown, depth: number): string => {
    if (remaining-- <= 0) return '…';
    if (candidate === null) return 'null';
    if (typeof candidate === 'string')
      return JSON.stringify(
        candidate.slice(0, MAX_CONSTRAINT_VALUE_CHARACTERS)
      );
    if (typeof candidate === 'number' || typeof candidate === 'boolean')
      return String(candidate);
    if (typeof candidate === 'bigint') return `${candidate.toString()}n`;
    if (candidate === undefined) return 'undefined';
    if (typeof candidate !== 'object') return String(candidate);
    if (seen.has(candidate)) return '[Circular]';
    if (depth >= 3) return Array.isArray(candidate) ? '[…]' : '{…}';
    seen.add(candidate);
    let result: string;
    if (Array.isArray(candidate)) {
      const { values, truncated } = scanConstraintEntries(
        candidate as readonly unknown[],
        (count) => count < MAX_CONSTRAINT_VALUES && remaining > 0,
        (entry) => visit(entry, depth + 1)
      );
      result = `[${values.join(', ')}${
        truncated ? (values.length > 0 ? ', …' : '…') : ''
      }]`;
    } else {
      const record = candidate as Record<string, unknown>;
      const entries: string[] = [];
      let truncated = false;
      for (const key in record) {
        if (!Object.hasOwn(record, key)) continue;
        if (entries.length >= MAX_CONSTRAINT_VALUES || remaining <= 0) {
          truncated = true;
          break;
        }
        entries.push(`${JSON.stringify(key)}: ${visit(record[key], depth + 1)}`);
      }
      result = `{${entries.join(', ')}${
        truncated ? (entries.length > 0 ? ', …' : '…') : ''
      }}`;
    }
    seen.delete(candidate);
    return result.slice(0, MAX_CONSTRAINT_VALUE_CHARACTERS);
  };
  return visit(value, 0);
}

function isReadonlyArray<Value>(
  value: Value | readonly Value[] | undefined
): value is readonly Value[] {
  return Array.isArray(value);
}

/** Structural maps and tuples are containers, while their children consume schema nodes.
 * Their depth follows schema nesting rather than counting the intervening map/array twice. */
function schemaStructure(depth: number): SnapshotStructure {
  return {
    shape: 'record',
    depth,
    child: (key, value) => {
      const structural = key === 'properties' || key === 'items' || key === 'allOf' || key === 'anyOf' || key === 'oneOf';
      if (structural && depth >= MAX_SCHEMA_DEPTH) return undefined;
      if (key === 'properties') return {
        shape: 'record', depth: depth + 1, container: false,
        child: () => schemaStructure(depth + 1),
      };
      let array = false;
      try { array = Array.isArray(value); } catch { /* The walker rejects revoked proxies. */ }
      if (key === 'allOf' || key === 'anyOf' || key === 'oneOf' || (key === 'items' && array)) return {
        shape: 'array', depth: depth + 1, container: false,
        child: (index) => isArrayIndex(index) ? schemaStructure(depth + 1) : { depth: depth + 1 },
      };
      if (key === 'items') return schemaStructure(depth + 1);
      return { depth: depth + 1 };
    },
  };
}

function snapshotSchema(value: unknown): JsonSchemaNode | null {
  const snapshot = snapshotStructuredData(value, {
    profile: 'schema', structure: schemaStructure(0),
  });
  return (snapshot.value as JsonSchemaNode | undefined) ?? null;
}

/**
 * `<lr-json-schema-viewer>` — a recursive, selectable JSON Schema inspector with required-state,
 * constraints, composition branches, `$ref` display, validation issues, cycle protection, and a
 * configurable depth ceiling. It does not resolve remote references or validate values.
 *
 * Public schema records and issue collections take bounded, clone-owned readonly snapshots.
 * Schema records recursively copy supported own data fields without invoking accessors; unsupported
 * or unsafe branches are omitted while valid siblings remain. Create and reassign a new record or
 * array after changes; mutating the assigned value does not update the view.
 *
 * @customElement lr-json-schema-viewer
 * The tree is one tab stop; ArrowUp/ArrowDown and Home/End move between node triggers.
 *
 * @event lr-schema-select - A schema node was activated. `detail: { schemaPath, schema }`.
 * @csspart base - The named schema region.
 * @csspart tree - The recursive schema tree.
 * @csspart node - One schema node.
 * @csspart node-selected - The selected schema node.
 * @csspart node-trigger - A schema-node activation button.
 * @csspart name - Property/branch name.
 * @csspart type - Schema type badge.
 * @csspart required - Required badge.
 * @csspart description - Caller-supplied schema description.
 * @csspart constraints - Recognized schema constraints.
 * @csspart issue - One caller-supplied validation issue.
 * @csspart limit - Resource-ceiling status shown when additional nodes are omitted.
 * @csspart issue-limit - Resource-ceiling status shown when additional validation issues are omitted.
 * @csspart empty - The empty state.
 * @cssprop [--lr-json-schema-viewer-selected-border-color=var(--lr-color-brand)] - Selected node branch.
 * @cssprop [--lr-json-schema-viewer-selected-bg=var(--lr-color-brand-quiet)] - Selected node trigger background and the base for its hover and press colors.
 * @cssprop [--lr-json-schema-viewer-max-indent=var(--lr-size-12rem)] - Maximum visual indentation;
 *   complete JSON Pointer paths and selection semantics remain unchanged at deeper levels.
 * @cssprop [--lr-json-schema-viewer-error-border-color=var(--lr-color-danger)] - Error issue border.
 * @cssprop [--lr-json-schema-viewer-error-bg=var(--lr-color-danger-quiet)] - Error issue background.
 * @cssprop [--lr-json-schema-viewer-warning-border-color=var(--lr-color-warning)] - Warning issue border.
 * @cssprop [--lr-json-schema-viewer-warning-bg=var(--lr-color-warning-quiet)] - Warning issue background.
 * @cssprop [--lr-json-schema-viewer-info-border-color=var(--lr-color-brand)] - Info issue border.
 * @cssprop [--lr-json-schema-viewer-info-bg=var(--lr-color-brand-quiet)] - Info issue background.
 * @status stable
 * @since 9.0.0
 */
export class LyraJsonSchemaViewer extends LyraElement<LyraJsonSchemaViewerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    schemaViewerCircular: LYRA_DEFAULT_schemaViewerCircular,
    schemaViewerEmpty: LYRA_DEFAULT_schemaViewerEmpty,
    schemaViewerIssueError: LYRA_DEFAULT_schemaViewerIssueError,
    schemaViewerIssueInfo: LYRA_DEFAULT_schemaViewerIssueInfo,
    schemaViewerIssueLimit: LYRA_DEFAULT_schemaViewerIssueLimit,
    schemaViewerIssueWarning: LYRA_DEFAULT_schemaViewerIssueWarning,
    schemaViewerLabel: LYRA_DEFAULT_schemaViewerLabel,
    schemaViewerLimit: LYRA_DEFAULT_schemaViewerLimit,
    schemaViewerRequired: LYRA_DEFAULT_schemaViewerRequired,
    schemaViewerType: LYRA_DEFAULT_schemaViewerType,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'issues',
  ]);

  static override styles = [LyraElement.styles, srOnly, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-schema-select',
  ]);
  /** The selected node already belongs to the frozen schema snapshot, so it crosses by identity. */
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-schema-select': Object.freeze(['schema']),
  });
  private schemaValue: JsonSchemaNode | null = null;
  /** Last caller-assigned schema: a parent re-committing the same binding is not a change. */
  private lastSchemaInput: unknown = null;
  private focusStopPath: string | null = null;

  /** Clone-owned recursive schema snapshot. Reassign a new record after changing any branch.
   *  Bounded and depth-clamped by {@link snapshotSchema}; a malformed branch is omitted
   *  without discarding admitted siblings. A runtime non-array `required` keyword is absent. */
  @property({ attribute: false })
  get schema(): JsonSchemaNode | null {
    return this.schemaValue;
  }
  set schema(value: JsonSchemaNode | null) {
    if (value === this.schemaValue || value === this.lastSchemaInput) return;
    this.lastSchemaInput = value;
    const previous = this.schemaValue;
    this.schemaValue = snapshotSchema(value);
    this.requestUpdate('schema', previous);
  }
  /** Validation issues rendered in an issues list; the rendered count is capped. */
  @property({ attribute: false }) issues: readonly SchemaValidationIssue[] = [];
  /** Controlled JSON Pointer selection. `null` means no selection; the empty
   *  string is the valid JSON Pointer for the schema root. */
  @property({ attribute: 'selected-path' }) selectedPath: string | null = null;
  /** Requested nesting depth, clamped to 100 to keep recursive template construction stack-safe. */
  @property({ converter: blankNumberConverter(20), attribute: 'max-depth' }) maxDepth = 20;
  /** Accessible name of the viewer region. It renders no visible heading, so an empty value
   *  falls back to the localized `schemaViewerLabel` default rather than leaving the region
   *  unnamed; a host `aria-label` remains authoritative. */
  @property() label = '';
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private previousNodeLimitText = '';
  private previousIssueLimitText = '';
  private suppressNextLimitAnnouncement = true;
  private focusWasInside = false;

  override connectedCallback(): void {
    super.connectedCallback();
    // A reconnected or adopted component first snapshots the limits already visible in its new
    // context. They are resting content, not fresh transitions caused after that connection.
    if (this.hasUpdated) {
      this.suppressNextLimitAnnouncement = true;
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.focusWasInside = false;
    this.suppressNextLimitAnnouncement = true;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    this.focusWasInside = captureComposedFocusRepair(this, this) !== null;
  }

  protected override updated(_changed: PropertyValues<this>): void {
    super.updated(_changed);
    this.syncFocusStop();
    if (this.focusWasInside) {
      restoreComposedFocus(
        this,
        true,
        this.renderRoot.querySelector<HTMLElement>('[part~="node-trigger"][tabindex="0"]')
      );
    }
    const nodeText =
      this.renderRoot.querySelector('[part="limit"]')?.textContent?.trim() ??
      '';
    const issueText =
      this.renderRoot
        .querySelector('[part="issue-limit"]')
        ?.textContent?.trim() ?? '';
    if (!this.suppressNextLimitAnnouncement) {
      if (nodeText && nodeText !== this.previousNodeLimitText)
        this.announcements.announcePolite(nodeText);
      if (issueText && issueText !== this.previousIssueLimitText)
        this.announcements.announcePolite(issueText);
    }
    this.previousNodeLimitText = nodeText;
    this.previousIssueLimitText = issueText;
    this.suppressNextLimitAnnouncement = false;
  }

  private nodeTriggers(): HTMLElement[] {
    return Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[part~="node-trigger"]'));
  }

  /** The tab stop: the last focused trigger, else the selected node, else the root. */
  private syncFocusStop(): void {
    const triggers = this.nodeTriggers();
    const stop =
      triggers.find((trigger) => trigger.dataset['path'] === this.focusStopPath) ??
      triggers.find((trigger) => trigger.dataset['path'] === this.selectedPath) ??
      triggers[0];
    for (const trigger of triggers) trigger.tabIndex = trigger === stop ? 0 : -1;
  }

  private onTreeFocusIn = (event: FocusEvent): void => {
    const trigger = (event.target as Element | null)?.closest<HTMLElement>('[part~="node-trigger"]');
    if (!trigger) return;
    // The tree has no slots, so the trigger is one of ours, and each renders data-path.
    this.focusStopPath = trigger.dataset['path']!;
    this.syncFocusStop();
  };

  private onTreeKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return;
    const triggers = this.nodeTriggers();
    const current = (event.target as Element | null)?.closest<HTMLElement>('[part~="node-trigger"]');
    const index = current ? triggers.indexOf(current) : -1;
    if (index < 0) return;
    const next = resolveListMove(event, { count: triggers.length, current: index, orientation: 'vertical', wrap: false, clamp: true });
    const target = next === null ? undefined : triggers[next];
    if (!target) return;
    event.preventDefault();
    target.focus();
  };

  private pointerSegment(value: string): string {
    return value.replace(/~/g, '~0').replace(/\//g, '~1');
  }

  private decodePointerSegment(segment: string): string {
    return segment.replace(/~1/g, '/').replace(/~0/g, '~');
  }

  /**
   * Walks `this.selectedPath`'s JSON Pointer segments through `this.schema`, following the same
   * `properties`/`allOf`/`anyOf`/`oneOf`/`items` traversal `renderNode()`'s child collection uses
   * and the same `maxDepth` bound, to resolve the full ancestor chain from the schema root down to
   * the selected node. Returns every path along that chain (root first) when the selection
   * resolves to a real, in-bounds node; an empty set when there is no selection, it doesn't
   * resolve, or it lies past `maxDepth` -- nothing to reserve, matching prior behavior.
   */
  private resolvedSelectionPathChain(): ReadonlySet<string> {
    const selectedPath = this.selectedPath;
    const root = this.schema;
    if (selectedPath == null || !root || typeof root !== 'object') return new Set();
    if (selectedPath === '') return new Set(['']);
    if (!selectedPath.startsWith('/')) return new Set();

    const segments = selectedPath.split('/').slice(1);
    const maxDepth = finiteCount(this.maxDepth, 20, MAX_SCHEMA_DEPTH);
    const chain = new Set<string>(['']);
    const visited = new Set<object>([root]);
    let node: JsonSchemaNode = root;
    let path = '';
    let depth = 0;
    let index = 0;

    while (index < segments.length) {
      if (depth >= maxDepth) return new Set();
      const kind = segments[index];
      let next: JsonSchemaNode | undefined;
      let nextPath: string | undefined;
      let consumed = 0;
      if (kind === 'properties') {
        const keySegment = segments[index + 1];
        if (keySegment !== undefined) {
          const key = this.decodePointerSegment(keySegment);
          const properties = node.properties;
          const candidate = properties && typeof properties === 'object' && Object.hasOwn(properties, key) ? properties[key] : undefined;
          if (candidate) {
            next = candidate;
            nextPath = `${path}/properties/${keySegment}`;
            consumed = 2;
          }
        }
      } else if (kind === 'allOf' || kind === 'anyOf' || kind === 'oneOf') {
        const idxSegment = segments[index + 1];
        if (idxSegment !== undefined && isArrayIndex(idxSegment)) {
          const list = node[kind];
          const candidate = Array.isArray(list) ? list[Number(idxSegment)] : undefined;
          if (candidate) {
            next = candidate;
            nextPath = `${path}/${kind}/${idxSegment}`;
            consumed = 2;
          }
        }
      } else if (kind === 'items') {
        if (isReadonlyArray(node.items)) {
          const idxSegment = segments[index + 1];
          if (idxSegment !== undefined && isArrayIndex(idxSegment)) {
            const candidate = node.items[Number(idxSegment)];
            if (candidate) {
              next = candidate;
              nextPath = `${path}/items/${idxSegment}`;
              consumed = 2;
            }
          }
        } else if (node.items) {
          next = node.items;
          nextPath = `${path}/items`;
          consumed = 1;
        }
      }
      if (!next || nextPath === undefined || visited.has(next)) return new Set();
      visited.add(next);
      node = next;
      path = nextPath;
      chain.add(path);
      depth += 1;
      index += consumed;
    }
    return path === selectedPath ? chain : new Set();
  }

  private constraints(schema: JsonSchemaNode): string[] {
    const keys = [
      'format',
      'pattern',
      'minimum',
      'maximum',
      'minLength',
      'maxLength',
      'minItems',
      'maxItems',
      'minProperties',
      'maxProperties',
    ];
    const rows = keys.flatMap((key) =>
      schema[key] == null ? [] : [`${key}: ${constraintValue(schema[key])}`]
    );
    if (Array.isArray(schema.enum)) {
      rows.push(`enum: ${formatConstraintList(schema.enum)}`);
    }
    if (Object.prototype.hasOwnProperty.call(schema, 'const'))
      rows.push(`const: ${constraintValue(schema.const)}`);
    if (Object.prototype.hasOwnProperty.call(schema, 'default'))
      rows.push(`default: ${constraintValue(schema.default)}`);
    if (Array.isArray(schema.examples)) {
      rows.push(`examples: ${formatConstraintList(schema.examples)}`);
    }
    if (typeof schema.$ref === 'string' && schema.$ref)
      rows.push(
        `$ref: ${schema.$ref.slice(0, MAX_CONSTRAINT_VALUE_CHARACTERS)}`
      );
    return rows;
  }

  private renderNode(
    name: string,
    schema: JsonSchemaNode,
    path: string,
    required: boolean,
    depth: number,
    ancestors: Set<object>,
    budget: SchemaRenderBudget,
    issuesByPath: ReadonlyMap<string, readonly SchemaValidationIssue[]>
  ): TemplateResult | typeof nothing {
    // Selected ancestors were already debited from the shared budget.
    const reserved = budget.reservedPaths.has(path);
    if (!reserved) {
      if (budget.remaining <= 0) {
        budget.truncated = true;
        return nothing;
      }
      budget.remaining--;
    }
    const selected = path === this.selectedPath;
    if (ancestors.has(schema)) {
      return html`<li part="node" style=${styleMap({ '--_lr-schema-depth': `${depth}` })}>
        <p part="description">${this.localize('schemaViewerCircular')}</p>
      </li>`;
    }
    const nextAncestors = new Set(ancestors).add(schema);
    const type = isReadonlyArray(schema.type)
      ? schema.type.filter((entry) => typeof entry === 'string').join(' | ')
      : typeof schema.type === 'string'
        ? schema.type
        : schema.properties ? 'object' : '';
    const constraints = this.constraints(schema);
    const issues = issuesByPath.get(path) ?? [];
    const children: Array<{
      name: string;
      node: JsonSchemaNode;
      path: string;
      required: boolean;
    }> = [];
    // Keep scanning for the reserved child after the shared budget runs out.
    let pendingReservedChild = budget.reservedPaths.has(path) && path !== this.selectedPath;
    let unreservedChildren = 0;
    const requiredKeys = Array.isArray(schema.required) ? schema.required : undefined;
    let requiredMembership: ReadonlySet<string> | undefined;
    const addChild = (child: {
      name: string;
      node: JsonSchemaNode;
      path: string;
      required: boolean;
    }, requiredKey?: string): boolean => {
      if (pendingReservedChild && budget.reservedPaths.has(child.path)) {
        pendingReservedChild = false;
      } else if (unreservedChildren >= budget.remaining) {
        budget.truncated = true;
        return pendingReservedChild;
      } else {
        unreservedChildren += 1;
      }
      // Resolve membership only for admitted properties; index each frozen required array lazily once.
      if (requiredKey !== undefined && requiredKeys) {
        child.required = (requiredMembership ??= requiredSetFor(requiredKeys)).has(requiredKey);
      }
      children.push(child);
      return true;
    };
    if (depth < finiteCount(this.maxDepth, 20, MAX_SCHEMA_DEPTH)) {
      const properties = schema.properties ?? {};
      for (const key in properties) {
        if (!Object.prototype.hasOwnProperty.call(properties, key)) continue;
        const node = properties[key];
        if (!node) continue;
        if (
          !addChild({
            name: key,
            node,
            path: `${path}/properties/${this.pointerSegment(key)}`,
            required: false,
          }, key)
        )
          break;
      }
      for (const keyword of ['allOf', 'anyOf', 'oneOf'] as const) {
        const nodes = schema[keyword] ?? [];
        for (const key of Object.keys(nodes)) {
          if (!isArrayIndex(key)) continue;
          const index = Number(key);
          const node = nodes[index];
          if (!node) continue;
          if (
            !addChild({
              name: `${keyword}[${index}]`,
              node,
              path: `${path}/${keyword}/${index}`,
              required: false,
            })
          )
            break;
        }
      }
      if (isReadonlyArray(schema.items)) {
        for (const key of Object.keys(schema.items)) {
          if (!isArrayIndex(key)) continue;
          const index = Number(key);
          const node = schema.items[index];
          if (!node) continue;
          if (
            !addChild({
              name: `items[${index}]`,
              node,
              path: `${path}/items/${index}`,
              required: false,
            })
          )
            break;
        }
      } else if (schema.items) {
        addChild({
          name: 'items',
          node: schema.items,
          path: `${path}/items`,
          required: false,
        });
      }
    }
    // Rendered eagerly, before this node's template, so the shared budget is debited in document
    // order; `repeat()` would defer the child renders until commit.
    const renderedChildren = children.map((child) => [child.path, this.renderNode(
      child.name, child.node, child.path, child.required, depth + 1, nextAncestors, budget, issuesByPath,
    )] as const);
    const nodePart = selected ? 'node node-selected' : 'node';
    return html`
      <li part=${nodePart} style=${styleMap({ '--_lr-schema-depth': `${depth}` })}>
        <button
          part="node-trigger"
          type="button"
          tabindex="-1"
          data-path=${path}
          aria-pressed=${selected ? 'true' : 'false'}
          @click=${() =>
            this.emit('lr-schema-select', { schemaPath: path, schema })}
        >
          <strong part="name">${isolateText(name, 'ltr')}</strong>
          ${type
            ? html`<lr-badge part="type" variant="neutral"
                >${this.localize('schemaViewerType', undefined, {
                  type: ltrIsolate(type),
                })}</lr-badge
              >`
            : nothing}
          ${required
            ? html`<lr-badge part="required" variant="danger"
                >${this.localize('schemaViewerRequired')}</lr-badge
              >`
            : nothing}
        </button>
        ${typeof schema.description === 'string' && schema.description
          ? html`<p part="description">${schema.description}</p>`
          : nothing}
        ${constraints.length
          ? html`<ul part="constraints">
              ${constraints.map((row) => html`<li>${isolateText(row, 'ltr')}</li>`)}
            </ul>`
          : nothing}
        ${issues.map(
          (issue) =>
            html`<p part="issue" data-severity=${issue.severity ?? 'error'}>
              <span class="sr-only">${this.issueSeverityLabel(issue.severity)}</span>
              ${issue.message}
            </p>`
        )}
        ${children.length
          ? html`<ul>
              ${repeat(renderedChildren, ([childPath]) => childPath, ([, template]) => template)}
            </ul>`
          : nothing}
      </li>
    `;
  }

  private issueSeverityLabel(severity: SchemaValidationIssue['severity']): string {
    if (severity === 'warning') return this.localize('schemaViewerIssueWarning');
    if (severity === 'info') return this.localize('schemaViewerIssueInfo');
    return this.localize('schemaViewerIssueError');
  }

  override render(): TemplateResult {
    const label = overallSemanticLabel(
      this,
      normalizeLabel(this.label) ?? this.localize('schemaViewerLabel')
    );
    if (!this.schema || typeof this.schema !== 'object') {
      return html`<section part="base" aria-label=${label ?? nothing}>
        <lr-empty
          part="empty"
          heading=${this.localize('schemaViewerEmpty')}
        ></lr-empty>
      </section>`;
    }
    const reservedPaths = this.resolvedSelectionPathChain();
    const budget: SchemaRenderBudget = {
      remaining: Math.max(0, MAX_RENDERED_SCHEMA_NODES - reservedPaths.size),
      truncated: false,
      reservedPaths,
    };
    const issueList = Array.isArray(this.issues) ? this.issues : [];
    const issuesByPath = new Map<string, SchemaValidationIssue[]>();
    const visibleIssueCount = Math.min(
      issueList.length,
      MAX_RENDERED_SCHEMA_ISSUES
    );
    for (let index = 0; index < visibleIssueCount; index++) {
      const issue = issueList[index];
      if (!issue || typeof issue !== 'object') continue;
      const pathIssues = issuesByPath.get(issue.path) ?? [];
      pathIssues.push(issue);
      issuesByPath.set(issue.path, pathIssues);
    }
    const tree = this.renderNode(
      (typeof this.schema.title === 'string' && this.schema.title) || '$',
      this.schema,
      '',
      false,
      0,
      new Set(),
      budget,
      issuesByPath
    );
    return html`
      <section part="base" aria-label=${label ?? nothing}>
        <ul part="tree" @focusin=${this.onTreeFocusIn} @keydown=${this.onTreeKeyDown}>${tree}</ul>
        ${budget.truncated
          ? html`<p part="limit" role="note">${this.localize('schemaViewerLimit', undefined, {
                count: getNumberFormat(this.effectiveLocale).format(MAX_RENDERED_SCHEMA_NODES),
              })}</p>`
          : nothing}
        ${issueList.length > MAX_RENDERED_SCHEMA_ISSUES
          ? html`<p part="issue-limit" role="note">${this.localize('schemaViewerIssueLimit', undefined, {
                count: getNumberFormat(this.effectiveLocale).format(MAX_RENDERED_SCHEMA_ISSUES),
              })}</p>`
          : nothing}
      </section>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-json-schema-viewer': LyraJsonSchemaViewer;
  }
}
