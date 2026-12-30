import { collectionSupport, observeOwnedCollectionWrites } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import {
  appendIdentity,
  canonicalIdentityList,
} from '../retrieval-identity.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { graphTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { styles } from './graph-legend.styles.js';
import {
  retrievalLabelOr,
  retrievalSemanticLabel,
  retrievalSemanticRole,
} from '../retrieval-semantic-owner.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { finiteCount } from '../../../internal/numbers.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_graphDataListLimit, LYRA_DEFAULT_graphLegendLabel } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_legendTypeHidden, LYRA_DEFAULT_legendTypeShown } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
export interface LyraGraphLegendVisibilityDetail {
  hiddenTypes: string[];
}

export interface LyraGraphLegendEventMap {
  /** Canonical name for the visibility-change veto point. */
  'lr-visibility-change-request': CustomEvent<
    LyraEventDetailSnapshot<LyraGraphLegendVisibilityDetail>
  >;
  'lr-visibility-change': CustomEvent<
    LyraEventDetailSnapshot<LyraGraphLegendVisibilityDetail>
  >;
}

/** Type rows rendered at once; `[part="limit"]` discloses the rest. */
const MAX_RENDERED_TYPES = 200;

// A row without a nonblank label never claims its id, so a later valid duplicate still renders.
function legendId(type: LyraNodeTypeStyle): string | undefined {
  return typeof type?.label === 'string' && type.label.trim() ? type.id : undefined;
}

function legendRows(source: readonly LyraNodeTypeStyle[]) {
  const rows = firstByIdentityMemo(source, legendId);
  const total = rows.length;
  return { types: total > MAX_RENDERED_TYPES ? rows.slice(0, MAX_RENDERED_TYPES) : rows, total };
}

/**
 * `<lr-graph-legend>` — a node-type legend for a paired `lr-graph`: one swatch + label + count
 * row per `lr-graph` node type, doubling as visibility filters. Never reads or writes a graph directly —
 * the host forwards `types` in from `graph.nodeTypes` and `hiddenTypes` back out to
 * `graph.hiddenTypes` on `lr-visibility-change`, the same event-decoupled contract every sibling
 * in this family follows.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Rows without a nonblank string `id` and `label`, plus later duplicate ids, are omitted so an
 * untyped payload cannot create an unnamed interactive filter.
 *
 * @customElement lr-graph-legend
 * @event lr-visibility-change-request - Cancelable proposed visibility change. `detail: { hiddenTypes }`
 *   is a frozen complete next array; canceling leaves state, announcements, and the post event
 *   unchanged. This request is the sole veto point for the gesture.
 * @event lr-visibility-change - `detail: { hiddenTypes }` — the complete updated array, fired
 *   after an accepted toggle has assigned and announced it.
 * @cssprop [--lr-graph-legend-item-hover-bg=color-mix(in oklab, transparent, var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Background of the hovered control.
 * @csspart base - The legend wrapper. It owns `role="group"` and the fallback name unless a
 *   non-empty host `aria-label` makes the host the sole overall owner.
 * @csspart item - One row per type — a `<button>`, or a plain `<div>` while `withoutInteraction` is
 *   set.
 * @csspart swatch - The type's shape glyph.
 * @csspart label - The type's label text.
 * @csspart count - The optional per-type count.
 * @csspart live-region - The visually hidden, `aria-hidden` mirror of the latest filter-toggle announcement.
 * @csspart limit - Localized note shown when more than the first 200 valid types are supplied.
 * @cssprop [--lr-graph-legend-hidden-color=var(--lr-color-text-quiet)] - Text color for a
 * filtered-out (hidden) legend row's label/count, independent of the shared quiet-text token.
 * @cssprop [--lr-graph-legend-hidden-swatch-opacity=0.5] - Opacity of a filtered-out row's
 * decorative swatch.
 * @status stable
 * @since 4.0.0
 */
export class LyraGraphLegend extends LyraElement<LyraGraphLegendEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    graphDataListLimit: LYRA_DEFAULT_graphDataListLimit,
    graphLegendLabel: LYRA_DEFAULT_graphLegendLabel,
    legendTypeHidden: LYRA_DEFAULT_legendTypeHidden,
    legendTypeShown: LYRA_DEFAULT_legendTypeShown,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'types',
    'hiddenTypes',
    'counts',
  ]);

  static override styles = [
    LyraElement.styles,
    graphTokens,
    styles,
    srOnly,
  ];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-visibility-change-request',
    'lr-visibility-change',
  ]);

  /** The `lr-graph.nodeTypes` array, passed through verbatim. */
  @property({ attribute: false }) types: readonly LyraNodeTypeStyle[] = [];
  /** Optional per-type node counts keyed by type id; a type with no entry renders no count. */
  @property({ attribute: false }) counts?: Readonly<Record<string, number>>;
  /** Observes every `hiddenTypes` write, including one an `lr-visibility-change-request` listener makes. */
  private readonly hiddenTypesGuard = new VetoWriteGuard();
  /** Currently-hidden type ids. The legend toggles its own copy on activation *then* emits; a host
   *  may also treat this as controlled by reassigning it after each event. */
  @property({ attribute: false }) hiddenTypes: readonly string[] = [];

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === 'hiddenTypes') markVetoGuardWrite(this.hiddenTypesGuard);
    super.requestUpdate(...args);
  }

  constructor() {
    super();
    // A listener writing back the array it already assigned never reaches requestUpdate(): the
    // collection boundary treats that repeat as a no-op, so it is observed there instead.
    observeOwnedCollectionWrites(this, 'hiddenTypes', () => markVetoGuardWrite(this.hiddenTypesGuard));
  }
  /** Renders a read-only legend (no buttons, no toggling). */
  @property({ type: Boolean, attribute: 'without-interaction', reflect: true })
  withoutInteraction = false;
  /** Fallback name for the group; defaults to localized `graphLegendLabel`, and an explicitly empty
   *  value stays empty. A non-empty host `aria-label` makes the host the sole overall owner; an
   *  explicitly empty host label stays empty on the group. */
  @property({ converter: optionalStringConverter }) label?: string;
  @state() private liveText = '';
  /** Announce in light DOM for assistive technologies that miss shadow live regions. */
  private readonly announcementSink = new AnnouncementSinkController(this, { eager: ['polite'] });

  /** Bumped on every connect and disconnect so a toggle can tell its host was detached (or moved)
   *  while a cancelable request event was being handled. */
  private connectionEpoch = 0;

  override connectedCallback(): void {
    super.connectedCallback();
    this.connectionEpoch++;
  }

  override disconnectedCallback(): void {
    this.connectionEpoch++;
    super.disconnectedCallback();
  }

  /** A host `role="list"` switches the read-only rows to list items, so it re-renders on change. */
  static override get observedAttributes(): string[] {
    return [...new Set([...super.observedAttributes, 'role'])];
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null
  ): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'role' && oldValue !== value) this.requestUpdate();
  }

  protected override update(changed: PropertyValues<this>): void {
    // Moving a keyed button can blur it. Only the same surviving button may regain focus.
    const focused = changed.has('types') ? shadowFocusTarget(this)?.closest('button') : null;
    super.update(changed);
    if (focused?.isConnected && shadowFocusTarget(this) !== focused && mayRestoreHostFocus(this, focused))
      focused.focus({ preventScroll: true });
  }

  private toggle(rendered: LyraNodeTypeStyle, source: readonly LyraNodeTypeStyle[]): void {
    if (this.withoutInteraction) return;
    const { types, hiddenTypes: previous } = this;
    // A capturing listener can replace the rows before the button handles the click.
    const type = source === types ? rendered : legendRows(types).types.find((row) => row.id === rendered.id);
    if (!type) return;
    const epoch = this.connectionEpoch;
    const hiddenTypes = canonicalIdentityList(previous);
    const wasVisible = !hiddenTypes.includes(type.id);
    const next = wasVisible
      ? appendIdentity(hiddenTypes, type.id, types, (entry) => entry?.id)
      : hiddenTypes.filter((id) => id !== type.id);
    requestThenCommit({
      requestDetail: { hiddenTypes: next },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-visibility-change-request', detail, init),
      guard: this.hiddenTypesGuard,
      commit: () => {
        if (this.withoutInteraction || !this.isConnected || this.connectionEpoch !== epoch ||
            this.types !== types || this.hiddenTypes !== previous) return;
        this.hiddenTypes = next;
        this.liveText = this.localize(
          wasVisible ? 'legendTypeHidden' : 'legendTypeShown',
          undefined,
          {
            label: type.label,
          }
        );
        this.announcementSink.announcePolite(this.liveText);
        this.emit('lr-visibility-change', { hiddenTypes: next });
      },
    });
  }

  private renderSwatchShape(
    shape: LyraNodeTypeStyle['shape'],
    color: string
  ): TemplateResult {
    if (shape === 'square')
      return svg`<rect x="1" y="1" width="10" height="10" style=${styleMap({ fill: color })}></rect>`;
    if (shape === 'diamond')
      return svg`<polygon points="6,0 12,6 6,12 0,6" style=${styleMap({ fill: color })}></polygon>`;
    return svg`<circle cx="6" cy="6" r="5" style=${styleMap({ fill: color })}></circle>`;
  }

  override render(): TemplateResult {
    const source = this.types;
    const { types, total } = legendRows(source);
    const list = this.withoutInteraction && this.getAttribute('role') === 'list';
    const groupLabel = list ? null : retrievalSemanticLabel(
      this,
      retrievalLabelOr(this.label, this.localize('graphLegendLabel'))
    );
    const groupRole = list ? null : retrievalSemanticRole(this, 'group');
    const hiddenTypes = new Set(canonicalIdentityList(this.hiddenTypes));
    const counts = this.counts;
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    // Flush bindings: a preserving inherited `white-space` would render template indentation.
    return html`<div
        part="base"
        role=${groupRole ?? nothing}
        aria-label=${groupLabel ?? nothing}
      >${repeat(types, (type) => type.id, (type, index) => {
          const visible = !hiddenTypes.has(type.id);
          // The graph's own live palette, so a theme switch repaints both alike.
          const color = sanitizeCssColor(type.color) ?? `var(--lr-graph-cat-${(index % 8) + 1})`;
          // Own entries only: an inherited key such as `toString` is not a count.
          const count = counts && Object.hasOwn(counts, type.id) ? counts[type.id] : undefined;
          const content = html`<svg
              part="swatch"
              viewBox="0 0 12 12"
              width="12"
              height="12"
              aria-hidden="true"
            >
              ${this.renderSwatchShape(type.shape, color)}
              ${!visible
                ? svg`<line x1="0" y1="12" x2="12" y2="0" stroke="currentColor" stroke-width="1.5"></line>`
                : nothing}
            </svg><span part="label">${type.label}</span>${count != null
              ? html`<span part="count"
                  >${numberFormat.format(finiteCount(count))}</span
                >`
              : nothing}`;
          return !this.withoutInteraction
            ? html`<button
                part="item"
                type="button"
                aria-pressed=${visible ? 'true' : 'false'}
                ?data-hidden=${!visible}
                @click=${() => this.toggle(type, source)}
              >${content}</button>`
            : html`<div part="item" role=${list ? 'listitem' : nothing} ?data-hidden=${!visible}>${content}</div>`;
        })}</div>${total > types.length
        ? html`<p part="limit" role="note">${this.localize('graphDataListLimit', undefined, {
            shown: this.formatLocaleNumber(types.length),
            total: this.formatLocaleNumber(total),
          })}</p>`
        : nothing}<div part="live-region" class="sr-only" aria-hidden="true">${this.liveText}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-graph-legend': LyraGraphLegend;
  }
}
