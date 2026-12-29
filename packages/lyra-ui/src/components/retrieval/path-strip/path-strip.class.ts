export type {} from '../../layout/scroller/scroller.class.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { chevronIcon } from '../../../internal/icons.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isNonBlankIdentity } from '../retrieval-identity.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import type { LyraEntity } from '../entity-card/entity-card.class.js';
import { styles } from './path-strip.styles.js';
import {
  retrievalLabelOr,
  retrievalSemanticLabel,
  retrievalSemanticRole,
} from '../retrieval-semantic-owner.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_graphDataListLimit, LYRA_DEFAULT_pathNodeStatus, LYRA_DEFAULT_pathRelationForward, LYRA_DEFAULT_pathRelationReverse, LYRA_DEFAULT_pathRelationStatus, LYRA_DEFAULT_pathStripLabel } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type LyraPathElement =
  | { kind: 'node'; node: LyraEntity }
  | { kind: 'edge'; relation: string; directed?: boolean; reverse?: boolean };

export interface LyraPathStripEventMap {
  'lr-entity-select': CustomEvent<{ entityId: string; occurrenceIndex?: number }>;
  'lr-relation-activate': CustomEvent<{
    relation: string;
    sourceNodeId?: string;
    targetNodeId?: string;
    occurrenceIndex: number;
  }>;
}

/** Path elements rendered at once; `[part="limit"]` discloses the rest. */
const MAX_RENDERED_PATH_ELEMENTS = 200;

interface PathOccurrence {
  readonly element: LyraPathElement;
  /** Index in the caller's original path, retained so repeated identities stay addressable. */
  readonly occurrenceIndex: number;
}

function adjacentNodeId(path: readonly PathOccurrence[], index: number): string | undefined {
  const element = path[index]?.element;
  return element?.kind === 'node' ? element.node.id : undefined;
}

function isValidPathElement(element: LyraPathElement | undefined): element is LyraPathElement {
  if (element?.kind === 'node') return isNonBlankIdentity(element.node?.id);
  return element?.kind === 'edge' && isNonBlankIdentity(element.relation);
}

function pathElementIdentity(
  path: readonly PathOccurrence[],
  index: number,
  nodeIdAfterPath?: string
): string | undefined {
  const element = path[index]?.element;
  if (!element) return undefined;
  return JSON.stringify(element.kind === 'node'
    ? ['node', element.node.id]
    : ['edge', element.relation, adjacentNodeId(path, index - 1),
      index + 1 < path.length ? adjacentNodeId(path, index + 1) : nodeIdAfterPath,
      Boolean(element.directed), Boolean(element.reverse)]);
}

/**
 * `<lr-path-strip>` — a linear node -> relation -> node chain rendering "why A connects to B"
 * (GraphRAG local-search reasoning paths) as a compact, horizontally scrollable strip.
 * One-dimensional and presentational: no path finding, no branching, no per-element popovers.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Focus that sits on a path element, or on the empty state's base after the path was cleared,
 * follows the path through reassignment instead of falling back to the document.
 *
 * @customElement lr-path-strip
 * @event lr-entity-select - A node element activated. `detail: { entityId, occurrenceIndex }`.
 * @event lr-relation-activate - An edge element activated. `detail: { relation, sourceNodeId?,
 * targetNodeId?, occurrenceIndex }` — source/target resolved from the adjacent retained node
 * elements, `undefined` when the path is malformed at that position. `occurrenceIndex` is the
 * element's index in the supplied path, so deliberately repeated identities remain distinct.
 * @cssprop [--lr-path-strip-action-hover-bg=var(--lr-color-brand-quiet)] - Background of the hovered control.
 * @csspart base - The root wrapper, hosting the delegated roving-tabindex keydown handler.
 * @csspart node - One `node`-kind element (a `<button>`).
 * @csspart relation - One `edge`-kind element's relation label (a `<button>`).
 * @csspart arrow - The `aria-hidden` directed-edge arrow glyph, logical (mirrors under RTL).
 * @csspart empty - The empty-state message, shown when `path` is empty.
 * @csspart limit - Localized note shown when the path has more than the first 200 rendered elements,
 *   or when an assignment over the shared collection limits lost entries; its total counts them.
 * @status stable
 * @since 4.0.0
 */
export class LyraPathStrip extends LyraElement<LyraPathStripEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    graphDataListLimit: LYRA_DEFAULT_graphDataListLimit,
    noData: LYRA_DEFAULT_noData,
    pathNodeStatus: LYRA_DEFAULT_pathNodeStatus,
    pathRelationForward: LYRA_DEFAULT_pathRelationForward,
    pathRelationReverse: LYRA_DEFAULT_pathRelationReverse,
    pathRelationStatus: LYRA_DEFAULT_pathRelationStatus,
    pathStripLabel: LYRA_DEFAULT_pathStripLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['path']);

  static override styles = [LyraElement.styles, styles, srOnly];

  /** Rendered in array order; alternation is the intended shape but not enforced. */
  @property({ attribute: false }) path: readonly LyraPathElement[] = [];
  /** Accessible name for the stable group when the host has no `aria-label`; falls back to
   *  localized `pathStripLabel` when omitted. An explicitly empty host label stays empty, and so
   *  does an explicitly empty `label`. */
  @property({ converter: optionalStringConverter }) label?: string;

  @state() private activeIndex = 0;
  private restoreFocusAfterPathChange?: () => boolean;
  private pathOccurrenceSource?: readonly LyraPathElement[];
  private pathOccurrenceSnapshot: readonly PathOccurrence[] = [];
  private renderedOccurrences: readonly PathOccurrence[] = [];
  private renderedNodeIdAfterPath?: string;
  private pathOccurrenceTotal = 0;
  /** The node right after the rendered window, so the last rendered edge keeps its real target. */
  private nodeIdAfterRenderedPath?: string;

  private get pathOccurrences(): readonly PathOccurrence[] {
    if (this.pathOccurrenceSource === this.path)
      return this.pathOccurrenceSnapshot;
    this.pathOccurrenceSource = this.path;
    const source = Array.isArray(this.path) ? this.path : [];
    const rendered: PathOccurrence[] = [];
    let total = 0;
    let nodeIdAfterRenderedPath: string | undefined;
    for (let occurrenceIndex = 0; occurrenceIndex < source.length; occurrenceIndex++) {
      const element = source[occurrenceIndex];
      if (!isValidPathElement(element)) continue;
      if (total < MAX_RENDERED_PATH_ELEMENTS) rendered.push({ element, occurrenceIndex });
      else if (total === MAX_RENDERED_PATH_ELEMENTS && element.kind === 'node')
        nodeIdAfterRenderedPath = element.node.id;
      total++;
    }
    this.pathOccurrenceTotal = total;
    this.nodeIdAfterRenderedPath = nodeIdAfterRenderedPath;
    this.pathOccurrenceSnapshot = Object.freeze(rendered);
    return this.pathOccurrenceSnapshot;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (!changed.has('path')) return;
    // The empty state's base is a focus target too: repopulating replaces it with a new base.
    this.restoreFocusAfterPathChange =
      shadowFocusTarget(this)?.matches(
        '[part="node"], [part="relation"], [part="base"]'
      ) ? captureFocusContinuity(this) : undefined;
    const path = this.pathOccurrences;
    const previousIndex = this.activeIndex;
    const identity = pathElementIdentity(this.renderedOccurrences, previousIndex, this.renderedNodeIdAfterPath);
    let closest = -1;
    if (identity !== undefined) {
      for (let index = 0; index < path.length; index++) {
        if (pathElementIdentity(path, index, this.nodeIdAfterRenderedPath) === identity &&
            (closest < 0 || Math.abs(index - previousIndex) < Math.abs(closest - previousIndex))) {
          closest = index;
        }
      }
    }
    this.activeIndex = closest >= 0 ? closest : Math.min(previousIndex, Math.max(0, path.length - 1));
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (!changed.has('path') || !this.restoreFocusAfterPathChange) return;
    const retainsFocus = this.restoreFocusAfterPathChange;
    this.restoreFocusAfterPathChange = undefined;
    // Wait until the update completes because focusing also triggers a reactive announcement.
    this.scheduleAfterUpdate(() => {
      if (!retainsFocus()) return;
      if (this.pathOccurrences.length === 0) {
        this.shadowRoot?.querySelector<HTMLElement>('[part="base"]')?.focus();
        return;
      }
      const controls = this.shadowRoot?.querySelectorAll<HTMLElement>(
        '[part="node"], [part="relation"]'
      );
      controls?.[this.activeIndex]?.focus();
    }, 'restore-path-focus');
  }

  private activate(index: number, path = this.pathOccurrences): void {
    if (path !== this.pathOccurrences) return;
    const occurrence = path[index];
    if (!occurrence) return;
    this.activeIndex = index;
    const el = occurrence.element;
    if (el.kind === 'node') {
      this.emit('lr-entity-select', {
        entityId: el.node.id,
        occurrenceIndex: occurrence.occurrenceIndex,
      });
      return;
    }
    this.emit('lr-relation-activate', {
      relation: el.relation,
      sourceNodeId: adjacentNodeId(path, index - 1),
      targetNodeId: index + 1 < path.length
        ? adjacentNodeId(path, index + 1)
        : this.nodeIdAfterRenderedPath,
      occurrenceIndex: occurrence.occurrenceIndex,
    });
  }

  private onElementFocus(index: number): void {
    this.activeIndex = index;
  }

  private focusIndex(index: number): void {
    const retainsFocus = captureFocusContinuity(this);
    const path = this.pathOccurrences;
    this.activeIndex = index;
    void this.updateComplete.then(() => {
      if (!retainsFocus() || path !== this.pathOccurrences || index !== this.activeIndex) return;
      const controls = this.renderRoot.querySelectorAll(
        '[part="node"], [part="relation"]'
      );
      const el = controls[index] as HTMLElement | undefined;
      el?.focus();
      if (el) {
        const ownerWindow = el.ownerDocument.defaultView;
        const behavior = ownerWindow ? motionScrollBehavior(this) : 'instant';
        el.scrollIntoView({
          behavior,
          inline: 'nearest',
          block: 'nearest',
        });
      }
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    const target = e.target;
    if (target !== e.currentTarget && (!isElementNode(target) || !target.matches('[part="node"], [part="relation"]'))) return;
    const count = this.pathOccurrences.length;
    if (count === 0) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) this.activate(this.activeIndex);
      return;
    }
    const next = resolveListMove(e, {
      count,
      current: this.activeIndex,
      orientation: 'horizontal',
      direction: this.effectiveDirection,
      wrap: false,
      clamp: true,
    });
    if (next === null) return;
    e.preventDefault();
    this.focusIndex(next);
  };

  private renderNode(
    node: LyraEntity,
    index: number,
    total: string,
    numberFormat: Intl.NumberFormat,
    activate: () => void
  ): TemplateResult {
    // A blank or non-string label names nothing, so the node falls back to its id.
    const label = isNonBlankIdentity(node.label) ? node.label : node.id;
    return html`<button
      part="node"
      type="button"
      aria-label=${this.localize('pathNodeStatus', undefined, {
        label,
        position: numberFormat.format(index + 1),
        total,
      })}
      tabindex=${this.activeIndex === index ? '0' : '-1'}
      @click=${activate}
      @focus=${() => this.onElementFocus(index)}
    >
      ${label}
    </button>`;
  }

  private renderEdge(
    el: Extract<LyraPathElement, { kind: 'edge' }>,
    index: number,
    activate: () => void,
  ): TemplateResult {
    return html`<span class="element-group">
      ${el.directed ? html`<span part="arrow" aria-hidden="true" ?data-reverse=${el.reverse}>${chevronIcon()}</span>` : nothing}
      <button
        part="relation"
        type="button"
        aria-label=${el.directed ? nothing : this.localize('pathRelationStatus', undefined, { relation: el.relation })}
        tabindex=${this.activeIndex === index ? '0' : '-1'}
        @click=${activate}
        @focus=${() => this.onElementFocus(index)}
      >
        ${el.relation}${el.directed
          ? html`<span class="sr-only"> ${this.localize(el.reverse ? 'pathRelationReverse' : 'pathRelationForward')}</span>`
          : nothing}
      </button>
    </span>`;
  }

  /** States how many entries are shown when some were left out. */
  private renderLimit(shown: number): TemplateResult | typeof nothing {
    // Entries the collection boundary dropped on assignment are part of the disclosed total too.
    const loss = publicCollectionTruncation(this, 'path');
    const total = this.pathOccurrenceTotal + (loss ? Math.max(0, loss.source - loss.retained) : 0);
    if (total <= shown) return nothing;
    // The first number format of a page is slow to create, so nothing asks for one it does not show.
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    return html`<p part="limit" role="note">${this.localize('graphDataListLimit', undefined, {
      shown: numberFormat.format(shown),
      total: numberFormat.format(total),
    })}</p>`;
  }

  override render(): TemplateResult {
    const path = this.pathOccurrences;
    this.renderedOccurrences = path;
    this.renderedNodeIdAfterPath = this.nodeIdAfterRenderedPath;
    const label = retrievalSemanticLabel(
      this,
      retrievalLabelOr(this.label, this.localize('pathStripLabel'))
    );
    const role = retrievalSemanticRole(this, 'group');
    if (path.length === 0) {
      return html`<div
        part="base"
        role=${role ?? nothing}
        aria-label=${label ?? nothing}
        tabindex="-1"
      >
        <div part="empty">${this.localize('noData')}</div>
        ${this.renderLimit(0)}
      </div>`;
    }
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    const total = numberFormat.format(path.length);
    return html`
      <div
        part="base"
        role=${role ?? nothing}
        aria-label=${label ?? nothing}
        @keydown=${(event: KeyboardEvent) => {
          if (path === this.pathOccurrences) this.onKeyDown(event);
        }}
      >
        <lr-scroller orientation="horizontal" controls .strings=${this.strings} @lr-scroll=${stopChildEvent}>
          ${path.map(({ element }, i) => {
            const activate = (): void => this.activate(i, path);
            return element.kind === 'node'
              ? this.renderNode(element.node, i, total, numberFormat, activate)
              : this.renderEdge(element, i, activate);
          })}
        </lr-scroller>
        ${this.renderLimit(path.length)}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-path-strip': LyraPathStrip;
  }
}
