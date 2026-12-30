import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property } from 'lit/decorators.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { finiteCount } from '../../../internal/numbers.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { isolateText, ltrIsolate } from '../../../internal/bidi.js';
import { styles } from './schema-viewer.styles.js';
import {
  ANY_SCHEMA,
  MAX_SCHEMA_DEPTH,
  NO_SCHEMA,
  isBooleanSchema,
  snapshotSchema,
} from './schema-viewer-snapshot.js';
import { requiredList } from './schema-viewer-values.js';
import type { JsonSchemaNode } from './schema-viewer-types.js';
import {
  collectOmittedKeywords,
  constraintRows,
  isUnconstrained,
  readKeyword,
  resolveSchemaReference,
  schemaChildren,
  schemaTypeText,
  selectionPathChain,
  type SchemaChild,
} from './schema-viewer-keywords.js';
import { overallSemanticLabel } from '../semantic-owner.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_schemaViewerAnyValue, LYRA_DEFAULT_schemaViewerCircular, LYRA_DEFAULT_schemaViewerDepthLimit, LYRA_DEFAULT_schemaViewerEmpty, LYRA_DEFAULT_schemaViewerIncomplete, LYRA_DEFAULT_schemaViewerIssueError, LYRA_DEFAULT_schemaViewerLabel, LYRA_DEFAULT_schemaViewerLimit, LYRA_DEFAULT_schemaViewerNoValue, LYRA_DEFAULT_schemaViewerOmittedKeywords, LYRA_DEFAULT_schemaViewerType } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_schemaViewerIssueInfo, LYRA_DEFAULT_schemaViewerIssueLimit, LYRA_DEFAULT_schemaViewerIssueWarning, LYRA_DEFAULT_schemaViewerRequired, LYRA_DEFAULT_showMoreCollapsed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { JsonSchemaNode } from './schema-viewer-types.js';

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
/** Direct children named on a node at the depth ceiling. */
const MAX_NAMED_HIDDEN_CHILDREN = 100;
/** The resource-ceiling notices below the tree, in announcement order. */
const NOTICE_PARTS = ['limit', 'issue-limit', 'incomplete'] as const;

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
 * Whatever part of a schema has no place in the tree is named instead of left out silently: see the
 * `omitted-keywords`, `depth-limit`, `limit` and `incomplete` parts. The boolean sub-schemas `true`
 * and `false` are nodes that accept any value or no value.
 *
 * The tree is one tab stop; ArrowUp/ArrowDown and Home/End move between node triggers.
 *
 * @customElement lr-json-schema-viewer
 * @event lr-schema-select - A schema node was activated. `detail: { schemaPath, schema }`.
 * @csspart base - The named schema region.
 * @csspart tree - The recursive schema tree.
 * @csspart node - One schema node.
 * @csspart node-selected - The selected schema node.
 * @csspart node-trigger - A schema-node activation button.
 * @csspart name - Property/branch name. A property whose name reads like a branch shows as `properties/name`.
 * @csspart type - Badge with the stated schema type, or with what a `true` or `false` schema, or a reference to one, accepts. A node can have both.
 * @csspart required - Required badge.
 * @csspart description - Caller-supplied schema description.
 * @csspart constraints - Recognized schema constraints, identity keywords (`title`, `$id`, `$schema`, `$comment`) and required names without a matching property.
 * @csspart omitted-keywords - Accessible notice listing keywords present on a node that are not rendered in the schema tree.
 * @csspart depth-limit - Notice on a node at the depth ceiling that names its nested schemas, which are not rendered.
 * @csspart issue - One caller-supplied validation issue.
 * @csspart issue-path - The path of an issue that belongs to no rendered node; these issues follow the tree.
 * @csspart limit - Resource-ceiling status shown when additional nodes are omitted.
 * @csspart issue-limit - Resource-ceiling status shown when additional validation issues are omitted.
 * @csspart incomplete - Status shown when parts of the assigned schema were too large or unreadable and were left out.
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
    schemaViewerAnyValue: LYRA_DEFAULT_schemaViewerAnyValue,
    schemaViewerCircular: LYRA_DEFAULT_schemaViewerCircular,
    schemaViewerDepthLimit: LYRA_DEFAULT_schemaViewerDepthLimit,
    schemaViewerEmpty: LYRA_DEFAULT_schemaViewerEmpty,
    schemaViewerIncomplete: LYRA_DEFAULT_schemaViewerIncomplete,
    schemaViewerIssueError: LYRA_DEFAULT_schemaViewerIssueError,
    schemaViewerIssueInfo: LYRA_DEFAULT_schemaViewerIssueInfo,
    schemaViewerIssueLimit: LYRA_DEFAULT_schemaViewerIssueLimit,
    schemaViewerIssueWarning: LYRA_DEFAULT_schemaViewerIssueWarning,
    schemaViewerLabel: LYRA_DEFAULT_schemaViewerLabel,
    schemaViewerLimit: LYRA_DEFAULT_schemaViewerLimit,
    schemaViewerNoValue: LYRA_DEFAULT_schemaViewerNoValue,
    schemaViewerOmittedKeywords: LYRA_DEFAULT_schemaViewerOmittedKeywords,
    schemaViewerRequired: LYRA_DEFAULT_schemaViewerRequired,
    schemaViewerType: LYRA_DEFAULT_schemaViewerType,
    showMoreCollapsed: LYRA_DEFAULT_showMoreCollapsed,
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
  private schemaIncomplete = false;
  /** Last caller-assigned schema: a parent re-committing the same binding is not a change. */
  private lastSchemaInput: unknown = null;
  private focusStopPath: string | null = null;

  /** Clone-owned recursive schema snapshot. Reassign a new record after changing any branch.
   *  Bounded and depth-clamped; a malformed branch is omitted from the snapshot and named in the
   *  view, without discarding admitted siblings. A non-array `required` lists no names. The
   *  schemas `true` and `false` are accepted and read back as `{}` and `{ not: {} }`. */
  @property({ attribute: false })
  get schema(): JsonSchemaNode | null {
    return this.schemaValue;
  }
  set schema(value: JsonSchemaNode | boolean | null) {
    if (value === this.lastSchemaInput || (value !== null && value === this.schemaValue)) return;
    this.lastSchemaInput = value;
    const previous = this.schemaValue;
    const snapshot = snapshotSchema(value);
    this.schemaValue = snapshot.schema;
    this.requestUpdate('schema', previous);
    if (snapshot.incomplete !== this.schemaIncomplete) {
      // An unusable schema can replace an empty one without changing the snapshot.
      this.schemaIncomplete = snapshot.incomplete;
      this.requestUpdate();
    }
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
  @property({ converter: declaredDefaultConverter('') }) label = '';
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private previousNotices: readonly string[] = [];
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
    const notices = NOTICE_PARTS.map(
      (part) => this.renderRoot.querySelector(`[part="${part}"]`)?.textContent?.trim() ?? ''
    );
    if (!this.suppressNextLimitAnnouncement) {
      notices.forEach((text, index) => {
        if (text && text !== this.previousNotices[index]) this.announcements.announcePolite(text);
      });
    }
    this.previousNotices = notices;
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

  private renderNode(
    name: string,
    schema: JsonSchemaNode,
    path: string,
    required: boolean,
    depth: number,
    ancestors: Set<object>,
    budget: SchemaRenderBudget,
    issuesByPath: Map<string, readonly SchemaValidationIssue[]>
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
    const issues = issuesByPath.get(path) ?? [];
    // Issues still in the map after the walk belong to no rendered node.
    issuesByPath.delete(path);
    const requiredBadge = required
      ? html`<lr-badge part="required" variant="danger"
          >${this.localize('schemaViewerRequired')}</lr-badge
        >`
      : nothing;
    if (ancestors.has(schema)) {
      return html`<li part="node" style=${styleMap({ '--_lr-schema-depth': `${depth}` })}>
        <p part="description"><strong part="name">${isolateText(name, 'ltr')}</strong> ${requiredBadge} ${this.localize('schemaViewerCircular')}</p>
        ${issues.map((issue) => this.renderIssue(issue))}
      </li>`;
    }
    const own = isBooleanSchema(schema) ? ANY_SCHEMA : schema;
    const nextAncestors = new Set(ancestors);
    if (!isBooleanSchema(schema)) nextAncestors.add(schema);
    const root = this.schema;
    const { target: refTarget, circular: refCircular, hops } = resolveSchemaReference(
      root,
      own,
      nextAncestors,
    );
    for (const hop of hops) {
      if (!isBooleanSchema(hop.schema)) nextAncestors.add(hop.schema);
    }
    const target = isBooleanSchema(refTarget) ? undefined : refTarget;
    const typeText = schemaTypeText(own, target);
    const types = typeText ? [this.localize('schemaViewerType', undefined, { type: ltrIsolate(typeText) })] : [];
    const accepts = isBooleanSchema(schema) ? schema : refTarget;
    // A `false` target rules every value out, whatever else the node states beside its reference.
    if (accepts === NO_SCHEMA) types.push(this.localize('schemaViewerNoValue'));
    else if (accepts === ANY_SCHEMA && isUnconstrained(own)
      && hops.slice(0, -1).every((hop) => isBooleanSchema(hop.schema) || isUnconstrained(hop.schema))) types.push(this.localize('schemaViewerAnyValue'));
    const maxDepth = this.effectiveMaxDepth;
    const childrenShown = depth < maxDepth;
    const constraints = constraintRows(own, target, {
      titleIsName: depth === 0 && Boolean(own.title),
      childrenShown,
    });
    const description = (readKeyword('description', own, target) as string | undefined) ?? '';
    const omitted = collectOmittedKeywords(own, target, hops);
    const requiredKeys = readKeyword('required', own, target) as readonly unknown[] | undefined;
    const children: Array<SchemaChild & { readonly required: boolean }> = [];
    const hiddenNames: string[] = [];
    // Keep scanning for the reserved child after the shared budget runs out.
    let pendingReservedChild = budget.reservedPaths.has(path) && path !== this.selectedPath;
    let unreservedChildren = 0;
    for (const child of schemaChildren(own, target, path)) {
      if (!childrenShown) {
        if (hiddenNames.length >= MAX_NAMED_HIDDEN_CHILDREN) {
          hiddenNames.push('…');
          break;
        }
        hiddenNames.push(child.name);
        continue;
      }
      if (pendingReservedChild && budget.reservedPaths.has(child.path)) {
        pendingReservedChild = false;
      } else if (unreservedChildren >= budget.remaining) {
        budget.truncated = true;
        if (pendingReservedChild) continue;
        break;
      } else {
        unreservedChildren += 1;
      }
      children.push({
        ...child,
        // Membership is only resolved for admitted properties, from one shared index.
        required: child.property !== undefined && requiredKeys !== undefined && requiredList(requiredKeys).names.has(child.property),
      });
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
          @click=${() => {
            if (this.schema === root) this.emit('lr-schema-select', { schemaPath: path, schema });
          }}
        >
          <strong part="name">${isolateText(name, 'ltr')}</strong>
          ${types.map((type) => html`<lr-badge part="type" variant="neutral">${type}</lr-badge> `)}
          ${requiredBadge}
        </button>
        ${description
          ? html`<p part="description">${description}</p>`
          : nothing}
        ${refCircular
          ? html`<p part="description">${this.localize('schemaViewerCircular')}</p>`
          : nothing}
        ${constraints.length
          ? html`<ul part="constraints">
              ${constraints.map((row) => html`<li>${isolateText(row, 'ltr')}</li>`)}
            </ul>`
          : nothing}
        ${omitted.keywords.length > 0
          ? html`<p part="omitted-keywords" role="note">${this.localize('schemaViewerOmittedKeywords', undefined, {
              names: ltrIsolate(omitted.keywords.join(', ')),
            })}${omitted.overflow > 0
              ? html` ${this.localize('showMoreCollapsed', undefined, {
                  count: getPlainNumberFormat(this.effectiveLocale).format(omitted.overflow),
                })}`
              : nothing}</p>`
          : nothing}
        ${hiddenNames.length > 0
          ? html`<p part="depth-limit" role="note">${this.localize('schemaViewerDepthLimit', undefined, {
              depth: getPlainNumberFormat(this.effectiveLocale).format(maxDepth),
              names: ltrIsolate(hiddenNames.join(', ')),
            })}</p>`
          : nothing}
        ${issues.map((issue) => this.renderIssue(issue))}
        ${children.length
          ? html`<ul>
              ${repeat(renderedChildren, ([childPath]) => childPath, ([, template]) => template)}
            </ul>`
          : nothing}
      </li>
    `;
  }

  private get effectiveMaxDepth(): number {
    return finiteCount(this.maxDepth, 20, MAX_SCHEMA_DEPTH);
  }

  private renderIssue(issue: SchemaValidationIssue, path?: string): TemplateResult {
    return html`<p part="issue" data-severity=${issue.severity ?? 'error'}>
      <span class="sr-only">${this.issueSeverityLabel(issue.severity)}</span>
      ${path === undefined ? nothing : html`<code part="issue-path">${isolateText(path, 'ltr')}</code>`}
      ${issue.message}
    </p>`;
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
    const incomplete = this.schemaIncomplete
      ? html`<p part="incomplete" role="note">${this.localize('schemaViewerIncomplete')}</p>`
      : nothing;
    if (!this.schema || typeof this.schema !== 'object') {
      return html`<section part="base" aria-label=${label ?? nothing}>
        <lr-empty
          part="empty"
          heading=${this.localize('schemaViewerEmpty')}
        ></lr-empty>
        ${incomplete}
      </section>`;
    }
    const reservedPaths = selectionPathChain(this.schema, this.selectedPath, this.effectiveMaxDepth);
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
        ${Array.from(issuesByPath, ([path, pathIssues]) =>
          pathIssues.map((issue) => this.renderIssue(issue, typeof path === 'string' ? path : undefined)))}
        ${budget.truncated
          ? html`<p part="limit" role="note">${this.localize('schemaViewerLimit', undefined, {
                count: getPlainNumberFormat(this.effectiveLocale).format(MAX_RENDERED_SCHEMA_NODES),
              })}</p>`
          : nothing}
        ${issueList.length > MAX_RENDERED_SCHEMA_ISSUES
          ? html`<p part="issue-limit" role="note">${this.localize('schemaViewerIssueLimit', undefined, {
                count: getPlainNumberFormat(this.effectiveLocale).format(MAX_RENDERED_SCHEMA_ISSUES),
              })}</p>`
          : nothing}
        ${incomplete}
      </section>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-json-schema-viewer': LyraJsonSchemaViewer;
  }
}
