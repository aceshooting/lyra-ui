import { isRuntimeArray } from '../../../internal/object-guards.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { chevronIcon } from '../../../internal/icons.js';
import { nextId, srOnly } from '../../../internal/a11y.js';
import { decimalPlaces, finiteNumber } from '../../../internal/numbers.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import { detectPlatform } from '../../../internal/platform.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { containsNestedInteractive } from '../../../internal/nested-interactive.js';
import {
  writeOptionalSize,
  optionalSizeConverter,
  type LyraFrame,
  type LyraSize,
  type LyraVariant,
} from '../../../internal/variants.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { styles } from './stat.styles.js';
import { loadingBlockStyles } from '../../../internal/loading-block.styles.js';
import { bdi } from '../../../internal/bidi.js';
import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
import { LYRA_VARIANT_VALUES } from '../../../internal/variant-values.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  ownDataDescriptorValue,
  readOwnArrayLength,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_statRowsInputLimit, LYRA_DEFAULT_statTrendAnnouncement, LYRA_DEFAULT_statTrendBad, LYRA_DEFAULT_statTrendDecreased, LYRA_DEFAULT_statTrendGood, LYRA_DEFAULT_statTrendIncreased, LYRA_DEFAULT_trendUnchanged } from '../../../internal/default-strings/data.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type StatGoodDirection = 'up' | 'down';
export type StatOrientation = LyraOrientation;
export type StatFillAnchor = 'caption' | 'value';
export type StatRowWrap = 'wrap' | 'nowrap' | 'stack';
const GOOD_DIRECTION = literalSetConverter<StatGoodDirection>(['up', 'down'], 'up');
const VARIANT = literalSetConverter<LyraVariant>(LYRA_VARIANT_VALUES, 'neutral');
const FRAME = literalSetConverter<LyraFrame>(['card', 'plain'], 'card');
const ORIENTATION = literalSetConverter<StatOrientation>(['vertical', 'horizontal'], 'vertical');
const FILL_ANCHOR = literalSetConverter<StatFillAnchor>(['caption', 'value'], 'caption');
const ROW_WRAP = literalSetConverter<StatRowWrap>(['wrap', 'nowrap', 'stack'], 'wrap');
const EMPTY_ROWS: readonly StatRow[] = Object.freeze([]);
const BLANK_ROW: StatRow = Object.freeze({ label: '', value: '' });

/** Whether a click carries mouse fields, whichever window created it. */
function isMouseEventLike(event: Event): event is MouseEvent {
  return 'ctrlKey' in event && 'clientX' in event && 'button' in event;
}

export interface StatRow {
  readonly label: string;
  readonly value: string;
  /** Exact text, exposed as a tooltip and accessible description. The unlinked row value is
   * keyboard focusable when this is set. */
  readonly exactValue?: string;
}


/**
 * `<lr-stat>` — a KPI/stat card. First-party invention consolidating the
 * "metric row" / "KPI card" pattern common to dashboard UIs.
 *
 * When linked, every consumer slot remains a sibling of the stretched anchor so an interactive
 * slotted descendant is never nested inside the whole-card link. Passive slotted content forwards
 * pointer modifiers; the platform primary modifier and Shift preserve new-context activation.
 *
 * @customElement lr-stat
 * @slot start - Leading icon.
 * @slot caption - Rich caption content (overrides the `caption` attribute).
 * @slot spark - A sparkline (e.g. `<lr-sparkline>`) or other compact trend
 *   visual. `lr-stat` only reserves the slot; it doesn't render one itself.
 * @slot sub - Rich sub-line content (overrides the `sub` attribute).
 * @slot actions - Compact controls placed at the inline end of the label row, such as an
 *   `<lr-help>` explanation or an `<lr-icon-button>`. Interactive content stays operable on a
 *   linked stat because it is never nested inside the link.
 * @csspart limit - Notice showing how many rows were admitted when input exceeded the limit.
 * @csspart base - The component's root wrapper (`<div>`, or a stretched real `<a>` when `href` is safe).
 * @csspart icon - Container for the `start` slot.
 * @csspart label - The label text, exposed as a term when present. Hidden (and collapsed) whenever
 *   `label` is empty, so a label-less stat doesn't leave a blank line above the value.
 * @csspart value-skeleton - The loading placeholder that replaces the value while `loading` is set.
 * @csspart value-row - Wrapper around the value and unit.
 * @csspart value - The value text, exposed as a definition when labelled by a metric or unit.
 *   Accessibly labelled by the `label` part (via `aria-labelledby`) whenever `label` is set, so
 *   tabbing directly to this value (focusable when `exactValue` is set) still announces which
 *   metric and visible unit it is.
 * @csspart unit - The unit text.
 * @csspart actions - Container for the `actions` slot, at the inline end of the label row. Hidden
 *   while empty.
 * @csspart trend - The trend pill.
 * @csspart sub - Container for the `sub` attribute/slot.
 * @csspart spark - Container for the `spark` slot.
 * @csspart caption - Container for the caption attribute/slot.
 * @csspart rows - Container for the `rows` breakdown list.
 * @csspart row - A single breakdown row (one per `rows` entry).
 * @csspart row-label - The label text of a breakdown row, exposed as a term when present.
 * @csspart row-value - The value text of a breakdown row, exposed as a definition when labelled.
 *   Shows the row's `exactValue` (if any) as a hover tooltip and, while keyboard-focused, on its
 *   own line, same as the headline `value`,
 *   and is accessibly labelled by its `row-label` (via `aria-labelledby`) the same way the
 *   headline `value` is.
 * @cssprop [--lr-stat-bg=var(--lr-color-surface)] - Resting background of the card (accepts solid
 *   colors and CSS gradients). The pressed state of a linked card layers a translucent overlay tint
 *   over this background so gradients remain intact. `frame="plain"` still paints transparent.
 * @cssprop [--lr-stat-radius=var(--lr-radius)] - Corner radius of the card.
 * @cssprop [--lr-stat-padding=var(--lr-space-m)] - Padding of the card, read by both `[part="base"]`
 *   and the linked-card content wrapper so a linked and unlinked stat never drift. The compact
 *   density (`size="s"` and below) and `frame="plain"` read the same property with their own
 *   current default as its fallback (`var(--lr-space-s)` and `0` respectively), so one override
 *   reaches every rendering path.
 * @cssprop [--lr-stat-gap=var(--lr-space-xs)] - Gap between the card's stacked parts, read by both
 *   `[part="base"]` and the linked-card content wrapper. The compact density reads the same
 *   property with its own current default (`var(--lr-size-0-125rem)`) as its fallback.
 * @cssprop [--lr-stat-column-gap=var(--lr-space-s)] - Inline column gap between items in
 *   `orientation="horizontal"`, read by both `[part="base"]` and `.linked-content`.
 * @cssprop [--lr-stat-shadow=none] - Resting card shadow. Plain frames omit shadow.
 * @cssprop [--lr-stat-skeleton-width=5ch] - Inline size of the `loading` value placeholder, in the value's own font.
 * @cssprop [--lr-stat-value-row-gap=var(--lr-space-xs)] - Space between items in the value row.
 * @cssprop [--lr-stat-unit-font-weight=inherit] - Unit font weight.
 * @cssprop [--lr-stat-trend-font-size=var(--lr-font-size-sm)] - Trend chip font size.
 * @cssprop [--lr-stat-trend-font-weight=var(--lr-font-weight-semibold)] - Trend chip font weight.
 * @cssprop [--lr-stat-trend-padding=var(--lr-size-0-05rem) var(--lr-size-0-4rem)] - Trend chip padding.
 * @cssprop [--lr-stat-trend-radius=var(--lr-radius)] - Trend chip corner radius.
 * @cssprop [--lr-stat-row-font-size=var(--lr-font-size-sm)] - Breakdown row font size.
 * @cssprop [--lr-stat-row-gap=var(--lr-space-xs)] - Gap between a breakdown row's label and value (`0` by default under `row-wrap="stack"`).
 * @cssprop [--lr-stat-row-flex-wrap=wrap] - `flex-wrap` of each breakdown row (`nowrap` by default under `row-wrap="nowrap"`).
 * @cssprop [--lr-stat-row-label-white-space=normal] - `white-space` of each breakdown row label (`nowrap` by default under `row-wrap="nowrap"`).
 * @cssprop [--lr-stat-row-label-overflow-wrap=anywhere] - `overflow-wrap` of each breakdown row label.
 * @cssprop [--lr-stat-row-value-white-space=normal] - `white-space` of each breakdown row value (`nowrap` by default under `row-wrap="nowrap"`).
 * @cssprop [--lr-stat-row-value-overflow-wrap=anywhere] - `overflow-wrap` of each breakdown row value.
 * @cssprop --lr-stat-row-value-font-family - Breakdown value font family, falling back to the headline value font family.
 * @cssprop [--lr-stat-rows-gap=var(--lr-size-0-125rem)] - Gap between the breakdown `row`s inside
 *   `[part="rows"]`; the space between sections (caption, sub, spark, rows) is `--lr-stat-gap`.
 * @cssprop [--lr-stat-trend-good-color=var(--lr-color-success)] - Text color of the trend pill
 *   when its polarity is "good". Independent of the headline value's `variant="success"` tint,
 *   which reads `--lr-stat-value-success-color`.
 * @cssprop [--lr-stat-trend-good-bg=color-mix(in srgb, var(--lr-color-success) 8%, transparent)] -
 *   Background of the trend pill when its polarity is "good".
 * @cssprop [--lr-stat-trend-bad-color=var(--lr-color-danger)] - Text color of the trend pill when
 *   its polarity is "bad". Independent of the headline value's `variant="danger"` tint, which
 *   reads `--lr-stat-value-danger-color`.
 * @cssprop [--lr-stat-trend-bad-bg=color-mix(in srgb, var(--lr-color-danger) 8%, transparent)] -
 *   Background of the trend pill when its polarity is "bad".
 * @cssprop [--lr-stat-value-color=inherit] - Headline value color for the neutral variant; the
 *   status variants, `emphasis` and `prose` keep their own colors.
 * @cssprop [--lr-stat-value-brand-color=var(--lr-color-brand)] - Headline value color for the
 *   `brand` variant.
 * @cssprop [--lr-stat-value-success-color=var(--lr-color-success)] - Headline value color for the
 *   `success` variant.
 * @cssprop [--lr-stat-value-warning-color=var(--lr-color-warning)] - Headline value color for the
 *   `warning` variant.
 * @cssprop [--lr-stat-value-danger-color=var(--lr-color-danger)] - Headline value color for the
 *   `danger` variant.
 * @cssprop [--lr-stat-emphasis-border-color=var(--lr-color-brand)] - Accent-edge color when
 *   `emphasis` is set. Independent of the headline's emphasis tint and `brand` variant.
 * @cssprop [--lr-stat-emphasis-value-color=var(--lr-color-brand)] - Headline value color when
 *   `emphasis` is set on a neutral stat. Independent of the accent edge and `brand` variant.
 * @cssprop [--lr-stat-value-hover-color=var(--lr-color-brand)] - Exact-value hover color for neutral values.
 * @cssprop [--lr-stat-value-font-family=inherit] - Font of the headline, row and exact values. Digits are
 *   tabular, so numbers align without a monospace face that lacks non-Latin glyphs.
 * @cssprop [--lr-stat-value-font-size=var(--lr-font-size-2xl)] - Headline value size. `prose` keeps its own smaller size.
 * @cssprop [--lr-stat-value-font-weight=var(--lr-font-weight-bold)] - Headline value weight. `prose` keeps its own weight.
 * @cssprop [--lr-stat-value-letter-spacing=normal] - Headline value letter spacing.
 * @cssprop [--lr-stat-value-line-height=inherit] - Headline value line height.
 * @cssprop [--lr-stat-label-line-height=inherit] - Metric label line height.
 * @cssprop [--lr-stat-align=normal] - Alignment of the vertical tile's stacked content: `center`
 *   centres the label, value row, icon and trend chips and their text; `start` and `end` work too.
 *   Unset, content stretches and text follows the inherited alignment.
 * @cssprop [--lr-stat-border-color=var(--lr-color-border-subtle)] - Resting edge colour of the tile.
 *   A linked tile's resting edge defaults to `--lr-color-border` instead; hover and press keep
 *   their own `--lr-stat-link-*` tokens.
 * @cssprop [--lr-stat-value-margin=0] - Margin around the headline value inside its row.
 * @cssprop [--lr-stat-value-text-decoration=none] - Text decoration on the headline value (`frame="plain"` hover/focus/press underlines still win when linked).
 * @cssprop [--lr-stat-prose-value-font-size=var(--lr-size-0-9375rem)] - Headline value size when `prose` is set.
 * @cssprop [--lr-stat-prose-value-font-weight=var(--lr-font-weight-normal)] - Headline value weight when `prose` is set.
 * @cssprop [--lr-stat-prose-value-font-family=inherit] - Headline value font family when `prose` is set.
 * @cssprop [--lr-stat-prose-value-line-height=var(--lr-stat-value-line-height,inherit)] - Headline value line height when `prose` is set.
 * @cssprop [--lr-stat-prose-value-color=var(--lr-color-text-quiet)] - Headline value color when `prose` is set.
 * @cssprop [--lr-stat-value-row-align=baseline] - Cross-axis alignment (`align-items`) of the value,
 *   unit and exact-value row.
 * @cssprop [--lr-stat-label-font-size=var(--lr-font-size-xs)] - Metric label size.
 * @cssprop [--lr-stat-label-font-weight=var(--lr-font-weight-semibold)] - Metric label weight.
 * @cssprop [--lr-stat-label-color=var(--lr-color-text-quiet)] - Metric label color.
 * @cssprop [--lr-stat-label-letter-spacing=var(--lr-size-0-04em)] - Metric label letter spacing.
 * @cssprop [--lr-stat-label-text-transform=uppercase] - Metric label case; `none` keeps the authored case.
 * @cssprop [--lr-stat-unit-font-family=inherit] - Unit font family.
 * @cssprop [--lr-stat-sub-color=inherit] - Supporting text color.
 * @cssprop [--lr-stat-sub-font-size=var(--lr-font-size-sm)] - Supporting text size.
 * @cssprop [--lr-stat-spark-margin=0] - Margin of the spark slot wrapper.
 * @cssprop [--lr-stat-unit-font-size=var(--lr-font-size-md-sm)] - Unit size.
 * @cssprop [--lr-stat-unit-color=var(--lr-color-text-quiet)] - Unit color.
 * @cssprop [--lr-stat-caption-font-size=var(--lr-font-size-sm)] - Caption size.
 * @cssprop [--lr-stat-caption-color=var(--lr-color-text-quiet)] - Caption color.
 * @cssprop [--lr-stat-icon-size=inherit] - Font size of the icon container; `lr-icon` and
 *   `1em`-sized glyphs in the `start` slot follow it.
 * @cssprop [--lr-stat-icon-box-size=auto] - Inline and block size of the icon chip box, padding
 *   included; the glyph's line box centres in it. Unset, the chip hugs its glyph.
 * @cssprop [--lr-stat-icon-padding=0] - Inset of the icon chip around its glyph.
 * @cssprop [--lr-stat-icon-radius=0] - Corner radius of the icon chip.
 * @cssprop [--lr-stat-icon-bg=transparent] - Background of the icon chip.
 * @cssprop [--lr-stat-icon-color=var(--lr-color-text-quiet)] - Color of the icon chip's glyph.
 * @cssprop [--lr-stat-link-hover-border-color=var(--lr-color-brand)] - Linked-card border on hover.
 * @cssprop [--lr-stat-link-hover-shadow=var(--lr-shadow-s)] - Linked-card shadow on hover.
 * @cssprop [--lr-stat-link-active-border-color=var(--lr-stat-link-hover-border-color,var(--lr-color-brand))] - Linked-card border while pressed.
 * @cssprop [--lr-stat-link-active-shadow=var(--lr-stat-link-hover-shadow,var(--lr-shadow-s))] - Linked-card shadow while pressed.
 * @cssprop [--lr-stat-link-active-bg=color-mix(...)] - Linked-card background while pressed.
 * @status stable
 * @since 4.0.0
 */
export class LyraStat extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    statRowsInputLimit: LYRA_DEFAULT_statRowsInputLimit,
    statTrendAnnouncement: LYRA_DEFAULT_statTrendAnnouncement,
    statTrendBad: LYRA_DEFAULT_statTrendBad,
    statTrendDecreased: LYRA_DEFAULT_statTrendDecreased,
    statTrendGood: LYRA_DEFAULT_statTrendGood,
    statTrendIncreased: LYRA_DEFAULT_statTrendIncreased,
    trendUnchanged: LYRA_DEFAULT_trendUnchanged,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['rows']);
  protected static override readonly identityCollectionProperties = Object.freeze(['rows']);

  static override styles = [LyraElement.styles, styles, srOnly, loadingBlockStyles];

  /** Metric name displayed above the value. */
  @property() label = '';
  /** Host accessible-name override forwarded to the linked anchor when `href` is safe. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Headline metric value, formatted by the caller. */
  @property() value = '';
  /** Optional unit displayed beside the headline value. */
  @property() unit = '';
  private _variant: LyraVariant = 'neutral';
  /** Semantic color of the headline value. Unsupported values, `null` and attribute removal
   *  normalize to `neutral`. */
  @property({ reflect: true, converter: VARIANT })
  get variant(): LyraVariant { return this._variant; }
  set variant(value: LyraVariant) {
    const previous = this._variant;
    this._variant = VARIANT.normalizeReflected(this, 'variant', value);
    if (this._variant !== previous) this.requestUpdate('variant', previous);
  }
  /** When set to a safe URL, renders the whole stat as a real anchor instead of a static div. */
  @property() href?: string;
  /** Native anchor target, used only while `href` resolves to a link. Any target adds
   *  `noopener noreferrer` to the rendered `rel`. */
  @property() target?: string | undefined;
  /** Link relationship tokens for the anchor; `opener` is dropped and a `target` always adds
   *  `noopener noreferrer`. */
  @property() rel?: string;

  private _deltaPercent: number | null = null;
  /** Percentage delta for the trend pill. Null (the JSON-safe default) hides the pill;
   * non-finite input normalizes to null and finite numbers remain unclamped. */
  @property({ converter: blankNumberConverter(null), attribute: 'delta-percent' })
  get deltaPercent(): number | null {
    return this._deltaPercent;
  }
  set deltaPercent(value: number | null) {
    const old = this._deltaPercent;
    this._deltaPercent = value != null && Number.isFinite(value) ? finiteNumber(value, 0) : null;
    this.requestUpdate('deltaPercent', old);
  }

  /** Caption fallback. Removing the attribute omits it without hiding assigned caption content. */
  @property() caption = '';
  private _goodDirection: StatGoodDirection = 'up';
  /** Which trend direction counts as "good" — inverts arrow/color polarity for
   *  cost/latency/error-rate-style metrics where a decrease is the win. Unsupported values, `null`
   *  and attribute removal normalize to `up`. */
  @property({ attribute: 'good-direction', converter: GOOD_DIRECTION })
  get goodDirection(): StatGoodDirection { return this._goodDirection; }
  set goodDirection(value: StatGoodDirection) {
    const previous = this._goodDirection;
    this._goodDirection = GOOD_DIRECTION.normalize(value);
    if (this._goodDirection !== previous) this.requestUpdate('goodDirection', previous);
  }
  private _rows: readonly StatRow[] = EMPTY_ROWS;
  private rowsWrite = 0;
  /** Breakdown rows rendered as a simple label/value list beneath the caption. The first 10,000
   * rows are snapshotted and frozen so caller mutation cannot bypass the reactive boundary;
   * reassign the collection to update. Only own data elements and fields are read: accessors are
   * never invoked. A hole, and a record with an accessor-backed field, is skipped, while an entry
   * that is not an object (an explicit `null`, say) keeps its position as a blank row. */
  @property({ attribute: false })
  get rows(): readonly StatRow[] { return this._rows; }
  set rows(value: readonly StatRow[]) {
    const write = ++this.rowsWrite;
    const previous = this._rows;
    const snapshot: StatRow[] = [];
    const length = isRuntimeArray(value) ? readOwnArrayLength(value) ?? 0 : 0;
    for (let index = 0; index < length; index++) {
      const entry = getOwnDataDescriptor(value, String(index));
      if (entry === UNSAFE_OWN_DATA_DESCRIPTOR || entry === MISSING_OWN_DATA_DESCRIPTOR) continue;
      const row = entry.value;
      if (typeof row !== 'object' || row === null) {
        snapshot.push(BLANK_ROW);
        continue;
      }
      const fields = (['label', 'value', 'exactValue'] as const).map(key => getOwnDataDescriptor(row, key));
      if (fields.includes(UNSAFE_OWN_DATA_DESCRIPTOR)) continue;
      const [label, text, exactValue] = fields.map(ownDataDescriptorValue);
      snapshot.push(Object.freeze({
        label: typeof label === 'string' ? label : '',
        value: typeof text === 'string' ? text : '',
        ...(typeof exactValue === 'string' ? { exactValue } : {}),
      }));
    }
    // A reflection trap may have assigned newer rows while this snapshot was taken; that write wins.
    if (write !== this.rowsWrite) return;
    this._rows = snapshot.length ? Object.freeze(snapshot) : EMPTY_ROWS;
    this.requestUpdate('rows', previous);
  }
  /** Visual emphasis (e.g. for a "headline" stat in a group) — orthogonal to
   *  the status `variant`. */
  @property({ type: Boolean, reflect: true }) emphasis = false;
  /** Exact value shown as a tooltip on the headline `value` (e.g. `value="$1.2K"
   * exact-value="$1,204.37"`). The keyboard-focusable value or card link exposes it as a description
   * and, while keyboard-focused, shows it on its own line below the value. */
  @property({ attribute: 'exact-value' }) exactValue = '';
  /** A secondary line distinct from `caption` (e.g. a comparison-period label), rendered between the
   *  trend pill and the caption. It is the fallback for the `sub` slot: removing the attribute omits
   *  it without hiding assigned sub content. */
  @property() sub = '';
  /** Renders `value` as smaller/lighter prose (e.g. a loading/status message) instead of the bold
   *  numeric headline style, and hides `unit`. */
  @property({ type: Boolean, reflect: true }) prose = false;
  private _size?: LyraSize;
  /** Density on the library's one size ladder, in either spelling — `2xs`/`xs`/`s`/`m`/`l`/`xl`,
   *  or `small`/`medium`/`large`. `s` and the steps below it select the compact density (tighter
   *  padding and gap, for constrained spaces); `m` and the steps above it keep the default
   *  density. Unsupported values normalize to the omitted state and remove the attribute. */
  @property({ reflect: true, converter: optionalSizeConverter })
  get size(): LyraSize | undefined {
    return this._size;
  }
  set size(next: LyraSize | undefined) {
    writeOptionalSize(this, this._size, next, (value) => { this._size = value; });
  }
  private _frame: LyraFrame = 'card';
  /** Container treatment — the shared `frame` vocabulary, not a fill. `'card'` (the default) keeps
   *  the bordered, filled, padded box that stretches to fill its parent; `'plain'` removes the
   *  border, background, padding, corner radius and the `block-size: 100%` stretch so the stat can
   *  sit inline in prose, a toolbar or a table cell. `plain` wins over the compact density when
   *  both are set (nothing left to tighten), and it also drops `emphasis`'s accent edge — that
   *  edge is card chrome — while `emphasis`'s brand value tint still applies. A `plain` stat with
   *  a safe `href` swaps the card's border-color/lift hover affordance (invisible with no border)
   *  for an underline on `[part='value']`. Unsupported values, `null` and attribute removal
   *  normalize to `card`. */
  @property({ reflect: true, converter: FRAME })
  get frame(): LyraFrame { return this._frame; }
  set frame(value: LyraFrame) {
    const previous = this._frame;
    this._frame = FRAME.normalizeReflected(this, 'frame', value);
    if (this._frame !== previous) this.requestUpdate('frame', previous);
  }
  private _orientation: StatOrientation = 'vertical';
  /** Layout axis. `'vertical'` (the default) stacks label, value, trend, sub and caption.
   *  `'horizontal'` lays label, value+unit, trend, sub and caption out on a single wrapping
   *  baseline row; `[part='spark']` and `[part='rows']` have no sensible place on a text baseline
   *  and stay stacked on their own full-width line beneath that row. Unsupported values, `null`
   *  and attribute removal normalize to `vertical`. */
  @property({ reflect: true, converter: ORIENTATION })
  get orientation(): StatOrientation { return this._orientation; }
  set orientation(value: StatOrientation) {
    const previous = this._orientation;
    this._orientation = ORIENTATION.normalizeReflected(this, 'orientation', value);
    if (this._orientation !== previous) this.requestUpdate('orientation', previous);
  }
  /** Fills the parent's block size: the host and `[part='base']` take `block-size: 100%` and, in
   *  the vertical orientation, pushes the chosen `fillAnchor` region (by default the caption, or
   *  the value row and caption together when `fill-anchor="value"`) to the block end, so tiles in
   *  a grid row share one height and alignment. Also stretches a `frame='plain'` stat. */
  @property({ type: Boolean, reflect: true }) fill = false;
  private _fillAnchor: StatFillAnchor = 'caption';
  /** Which part drops to the block end under vertical `fill`: `'caption'` (default) pushes only
   *  the caption and trailing breakdown rows; `'value'` anchors the value row, trend, sub, spark,
   *  caption and rows together at the block end while keeping the label at the block start.
   *  Unsupported values, `null` and attribute removal normalize to `'caption'`. */
  @property({ attribute: 'fill-anchor', reflect: true, converter: FILL_ANCHOR })
  get fillAnchor(): StatFillAnchor { return this._fillAnchor; }
  set fillAnchor(value: StatFillAnchor) {
    const previous = this._fillAnchor;
    this._fillAnchor = FILL_ANCHOR.normalizeReflected(this, 'fill-anchor', value);
    if (this._fillAnchor !== previous) this.requestUpdate('fillAnchor', previous);
  }
  private _rowWrap: StatRowWrap = 'wrap';
  /** Breakdown row wrapping mode: `'wrap'` (default) wraps label and value onto additional lines,
   *  `'nowrap'` keeps each breakdown row on one line (ellipsizing an overflowing label and keeping
   *  the value intact), and `'stack'` places each breakdown value on its own line beneath its label.
   *  Unsupported values, `null` and attribute removal normalize to `'wrap'`. */
  @property({ attribute: 'row-wrap', reflect: true, converter: ROW_WRAP })
  get rowWrap(): StatRowWrap { return this._rowWrap; }
  set rowWrap(value: StatRowWrap) {
    const previous = this._rowWrap;
    this._rowWrap = ROW_WRAP.normalizeReflected(this, 'row-wrap', value);
    if (this._rowWrap !== previous) this.requestUpdate('rowWrap', previous);
  }
  /** Keeps the headline `value` on one line, ending it with an ellipsis when it does not fit. The
   *  full text stays in the accessibility tree, and `exact-value` still describes it. Off by
   *  default, so a long value wraps. Reflects as the `truncate` attribute. */
  @property({ type: Boolean, reflect: true }) truncate = false;
  /** Shows a size-stable skeleton in place of the headline value (and unit) while data loads, sets
   *  `aria-busy="true"` on the host, and respects reduced motion. The skeleton is as tall as one
   *  value line and `--lr-stat-skeleton-width` (default `5ch`, in the value's own font) wide, so the
   *  tile does not jump when the real value arrives. `false` (the default). */
  @property({ type: Boolean, reflect: true }) loading = false;

  // `[part]:empty` never matches because each part always contains a literal `<slot>` child, so
  // slot presence is tracked in JS. The controller reads light DOM (a forwarding slot counts only
  // for what is really assigned to it) and keeps authored content visible in server output until
  // the browser has resolved it.
  private readonly slotPresence = new SlotPresenceController(this);

  // Stable id pairing `[part='label']` with `[part='value']` via
  // aria-labelledby, so a keyboard user tabbing straight to the (focusable,
  // tooltip-bearing) value still gets an accessible name like "Revenue
  // $1.2K" instead of the bare value.
  private readonly labelId = nextId('stat-label');
  private readonly valueId = `${this.labelId}-value`;
  private readonly unitId = `${this.labelId}-unit`;
  // One id per `rows` entry, regenerated only when the `rows` array itself is
  // reassigned (not on every render) so `aria-labelledby` references stay
  // stable across unrelated re-renders.
  @state() private rowLabelIds: string[] = [];

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('rows')) {
      this.rowLabelIds = this.rows.map(() => nextId('stat-row-label'));
    }
  }

  private onLinkedContentClick = (event: Event): void => {
    if (containsNestedInteractive(event, event.currentTarget)) return;
    if (event.defaultPrevented) return;
    const anchor = this.shadowRoot?.querySelector<HTMLAnchorElement>('[part="base"][href]');
    const view = this.ownerDocument.defaultView;
    const MouseEventConstructor = view?.MouseEvent;
    if (!anchor) return;
    event.stopPropagation();
    // A realm-neutral shape check: a click created in another window (a parent frame or iframe)
    // fails `instanceof` against this document's constructor but still carries its modifiers.
    if (MouseEventConstructor && isMouseEventLike(event)) {
      const platform = detectPlatform(this.ownerDocument.defaultView?.navigator);
      const newContext = event.shiftKey || (platform === 'mac' ? event.metaKey : event.ctrlKey);
      const previousTarget = anchor.getAttribute('target');
      const previousRel = anchor.getAttribute('rel');
      // Some engines ignore modifiers on synthetic activation. A temporary native target keeps
      // the current page intact while click listeners still own cancellation of the real anchor.
      const guardedRel = resolveGuardedRel(this.rel, '_blank')!;
      if (newContext) {
        anchor.target = '_blank';
        anchor.rel = guardedRel;
      }
      try {
        anchor.dispatchEvent(new MouseEventConstructor('click', {
          bubbles: true,
          cancelable: true,
          composed: true,
          // A foreign window is not a valid view for this realm's event.
          view: event.view === view ? event.view : null,
          detail: event.detail,
          button: event.button,
          buttons: event.buttons,
          clientX: event.clientX,
          clientY: event.clientY,
          screenX: event.screenX,
          screenY: event.screenY,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
        }));
      } finally {
        if (newContext) {
          if (anchor.getAttribute('target') === '_blank') {
            if (previousTarget === null) anchor.removeAttribute('target');
            else anchor.setAttribute('target', previousTarget);
          }
          if (anchor.getAttribute('rel') === guardedRel) {
            if (previousRel === null) anchor.removeAttribute('rel');
            else anchor.setAttribute('rel', previousRel);
          }
        }
      }
    } else anchor.click();
  };

  /** Activates the real whole-card anchor when this stat is linked. */
  override click(): void {
    const anchor = this.shadowRoot?.querySelector<HTMLAnchorElement>('[part="base"][href]');
    if (anchor) anchor.click();
    else super.click();
  }

  /** Focuses the real whole-card anchor when this stat is linked. A call before the first render is
   *  applied once the stat has rendered. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    const anchor = this.shadowRoot?.querySelector<HTMLAnchorElement>('[part="base"][href]');
    if (anchor) anchor.focus(options);
    else super.focus(options);
  }

  /** Removes focus from whichever of this stat's internal elements holds it. */
  override blur(): void {
    const focused = shadowFocusTarget(this) as HTMLElement | null;
    if (focused) focused.blur();
    else super.blur();
  }

  private readonly announcements = new AnnouncementSinkController(this);

  private inputLimitMessage(): string {
    const limit = publicCollectionTruncation(this, 'rows');
    return limit ? this.localize('statRowsInputLimit', undefined, {
      count: this.formatLocaleNumber(limit.retained),
      total: this.formatLocaleNumber(limit.source),
    }) : '';
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.loading) this.setAttribute('aria-busy', 'true');
    else if (changed.has('loading')) this.removeAttribute('aria-busy');
    const notice = this.inputLimitMessage();
    this.announcements.transition('input-limit', notice, notice, 'polite');
  }

  private renderTrend(delta: number): TemplateResult {
    const rawDirection = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
    const isGood = rawDirection === 'flat' ? null : rawDirection === this.goodDirection;
    const arrow = rawDirection === 'flat' ? '–' : chevronIcon();
    // Intl's percent style takes a ratio, and dividing the delta by 100 leaves binary noise
    // (384.9 / 100 is 3.8489999999999998). Cap the fraction digits at the delta's own.
    const formattedTrend = getNumberFormat(this.effectiveLocale, {
      style: 'percent',
      maximumFractionDigits: Math.min(20, decimalPlaces(delta)),
    }).format(Math.abs(delta) / 100);
    const trendAnnouncement =
      rawDirection === 'flat'
        ? this.localize('trendUnchanged')
        : this.localize('statTrendAnnouncement', undefined, {
            trend: this.localize(rawDirection === 'up' ? 'statTrendIncreased' : 'statTrendDecreased', undefined, {
              value: formattedTrend,
            }),
            polarity: this.localize(isGood ? 'statTrendGood' : 'statTrendBad'),
          });
    return html`<span
      part="trend"
      data-direction=${rawDirection}
      data-polarity=${isGood == null ? nothing : isGood ? 'good' : 'bad'}
    >
      <span aria-hidden="true">${arrow} ${formattedTrend}</span>
      <span class="sr-only">${trendAnnouncement}</span>
    </span>`;
  }

  override render(): TemplateResult {
    const notice = this.inputLimitMessage();
    const href = safeLinkHref(this.href);
    const linked = Boolean(href);
    // While the skeleton stands in for the value, the unit and exact text describe a value that is
    // not shown: neither is exposed, focusable or revealed until the real value arrives.
    // `prose` hides the unit visually, so it is not exposed either.
    const unit = this.loading || this.prose ? '' : this.unit;
    const exactValue = this.loading ? '' : this.exactValue;
    const exactId = exactValue ? `${this.valueId}-exact` : undefined;
    const hasTrend = this.deltaPercent !== null;
    const hasCaption = this.slotPresence.has('caption') || (this.caption ?? '').length > 0;
    const hasSub = this.slotPresence.has('sub') || (this.sub ?? '').length > 0;
    const hasActions = this.slotPresence.has('actions');
    const trend = hasTrend ? this.renderTrend(this.deltaPercent ?? 0) : nothing;

    const content = html`
      <span part="icon" ?hidden=${!this.slotPresence.has('start')}
        ><slot name="start"></slot
        ></span
      >
      <div class="label-row" ?data-actions=${hasActions}>
        <span part="label" id=${this.labelId} role=${this.label ? 'term' : nothing} ?hidden=${!this.label}>${bdi(this.label)}</span>
        <span part="actions" ?hidden=${!hasActions}
          ><slot name="actions"></slot
        ></span>
      </div>
      <div part="value-row">
        <span
          part="value"
          id=${this.valueId}
          role=${this.label || unit ? 'definition' : nothing}
          title=${exactValue || nothing}
          tabindex=${exactValue && !linked ? '0' : nothing}
          aria-describedby=${exactId ?? nothing}
          aria-labelledby=${this.label || unit
            ? [this.label ? this.labelId : '', this.valueId, unit ? this.unitId : ''].filter(Boolean).join(' ')
            : nothing}
          >${this.loading ? html`<span class="lr-loading-block" part="value-skeleton" aria-hidden="true"></span>` : this.value}</span
        >
        <span part="unit" id=${this.unitId} ?hidden=${!unit}>${unit}</span>
        ${exactId ? html`<span id=${exactId} class="exact-reveal" aria-hidden="true">${exactValue}</span>` : nothing}
      </div>
      ${trend}
      <div part="sub" ?hidden=${!hasSub}
        ><slot name="sub">${this.sub}</slot></div
      >
      <div part="spark" ?hidden=${!this.slotPresence.has('spark')}
        ><slot name="spark"></slot></div
      >
      <div part="caption" ?hidden=${!hasCaption}
        ><slot name="caption">${this.caption}</slot></div
      >
      ${notice ? html`<div part="limit">${notice}</div>` : nothing}
      <div part="rows" ?hidden=${this.rows.length === 0}>
        ${this.rows.map((row, i) => {
          const rowLabelId = this.rowLabelIds[i];
          const rowValueId = `${rowLabelId}-value`;
          const rowExactId = row.exactValue ? `${rowValueId}-exact` : undefined;
          return html`
            <div part="row">
              <span part="row-label" id=${rowLabelId} role=${row.label ? 'term' : nothing}>${bdi(row.label)}</span>
              <span
                part="row-value"
                id=${rowValueId}
                role=${row.label ? 'definition' : nothing}
                title=${row.exactValue || nothing}
                tabindex=${row.exactValue && !linked ? '0' : nothing}
                aria-describedby=${rowExactId ?? nothing}
                aria-labelledby=${row.label ? `${rowLabelId} ${rowValueId}` : nothing}
                >${row.value}</span
              >
              ${rowExactId ? html`<span id=${rowExactId} class="exact-reveal" aria-hidden="true">${row.exactValue}</span>` : nothing}
            </div>
          `;
        })}
      </div>
    `;
    return href
      ? html`<div class="linked-shell">
          <a
            part="base"
            href=${href}
            target=${this.target || nothing}
            rel=${resolveGuardedRel(this.rel, this.target) ?? nothing}
            aria-label=${normalizeLabel(this.accessibleLabel) ?? nothing}
            aria-describedby=${exactId ?? nothing}
            ><span class="sr-only">${[this.label, this.loading ? '' : this.value, unit].filter(Boolean).join(' ')}</span></a
          >
          <div class="linked-content" @click=${this.onLinkedContentClick}>${content}</div>
        </div>`
      : html`<div part="base">${content}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-stat': LyraStat;
  }
}
