import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { nativeSvgTitle } from '../../../internal/svg-title.js';
import { html, svg, nothing, type PropertyValues, type TemplateResult, type SVGTemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap, type StyleInfo } from '../../../internal/style-map.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { literalSetConverter, blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { formatAdaptiveShare } from '../../../internal/locale-number.js';
import { chartValueFractionDigits } from '../../../internal/chart-number-format.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { VetoWriteGuard, markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { shouldIgnoreActivationKey } from '../../../internal/key-guards.js';
import { statePart } from '../../../internal/state-part.js';
import { resolveThresholdVariant } from '../../../internal/thresholds.js';
import type { LyraVariant } from '../../../internal/variants.js';
import { styles } from './context-meter.styles.js';
import { bdi } from '../../../internal/bidi.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_contextMeterInputLimit, LYRA_DEFAULT_contextMeterProportionSegment, LYRA_DEFAULT_contextMeterProportionTotal, LYRA_DEFAULT_contextMeterSegmentLabel, LYRA_DEFAULT_contextMeterUsed, LYRA_DEFAULT_contextMeterUsedOfTotal } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The shared semantic tone. Kept as a local name so existing imports keep resolving. */
export type ContextMeterTone = LyraVariant;
/** The meter geometry. This is deliberately separate from the semantic `variant` vocabulary. */
export type ContextMeterShape = 'ring' | 'bar';
const CONTEXT_METER_SHAPE = literalSetConverter<ContextMeterShape>(['bar', 'ring'], 'bar');
/** One used-amount-to-tone entry for {@linkcode LyraContextMeter.thresholds}. */
export interface LyraContextMeterThreshold {
  readonly at: number;
  readonly variant: ContextMeterTone;
}
/** Whether shares are measured against a fixed capacity or the sum of the segments. */
export type ContextMeterMode = 'capacity' | 'proportion';
const CONTEXT_METER_MODE = literalSetConverter<ContextMeterMode>(['capacity', 'proportion'], 'capacity');
/**
 * What each legend row shows beside its swatch. Combinable rather than mutually exclusive (the
 * `label | value | percentage` spelling `<lr-chart>`'s own legend uses cannot express "count AND
 * share", which is the ordinary reading of a part-to-whole key).
 */
export type ContextMeterLegendDisplay =
  | 'label'
  | 'label-value'
  | 'label-percent'
  | 'label-value-percent';

/** Foreign attribute values normalize to the label-only default, as `shape` does. */
const CONTEXT_METER_LEGEND_DISPLAY = literalSetConverter<ContextMeterLegendDisplay>(
  ['label', 'label-value', 'label-percent', 'label-value-percent'],
  'label',
);

/** Detail of `lr-segment-activate-request`: which band the user picked, and what it stands for. */
export interface LyraContextMeterSegmentActivateDetail {
  /** Zero-based index into the projected `segments` array. */
  readonly index: number;
  /** That segment's own `label`, passed through verbatim. */
  readonly label: string;
  /** That segment's normalized nonnegative `value` -- the absolute quantity, never a share. */
  readonly value: number;
}

export interface LyraContextMeterEventMap {
  'lr-segment-activate-request': CustomEvent<LyraContextMeterSegmentActivateDetail>;
  'lr-segment-selection-change': CustomEvent<{ readonly selectedIndices: readonly number[] }>;
}

export interface ContextMeterSegment {
  label: string;
  /** Absolute quantity (e.g. tokens), not a pre-computed percentage. */
  value: number;
  tone?: ContextMeterTone;
  /** Optional arbitrary CSS color. When set, it takes precedence over `tone`. */
  color?: string;
  /**
   * Marks this band non-actionable while `interactive` is set: its control renders genuinely
   * disabled (no tab stop, no hover/press affordance) and activating it emits no
   * `lr-segment-activate-request`.
   *
   * Deliberately NOT inferred from `value === 0`. A zero band is legitimately clickable in a
   * budget meter -- the original use for this component -- so inertness is declared, never
   * guessed. For the derived signal, style the `segment-empty`/`legend-item-empty` part instead.
   */
  disabled?: boolean;
}

interface RatioSegment {
  segment: Readonly<ContextMeterSegment>;
  /** The normalized value used by every visual and semantic projection. */
  value: number;
  /** This segment's share of `total`, already clamped so the running sum
   *  across all segments never exceeds 1. */
  ratio: number;
}

// Ring geometry: RADIUS/CENTER match lr-gauge's radial numbers, so both
// components' rings sit on the same circle within their viewBox. STROKE is
// intentionally heavier than the gauge's (12 vs. 10) -- tightly-packed
// multi-tone arcs need more width to stay visually distinct than a gauge's
// single fill arc, so it isn't shared.
const RADIUS = 40;
const CENTER = 50;
const STROKE = 12;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
// The centre caption is the square inscribed in the ring's hole (the stroke's inner edge), so no
// corner of its box -- and so no wrapped glyph -- can reach an arc.
const CAPTION_HALF = Math.floor((RADIUS - STROKE / 2) / Math.SQRT2);
const CAPTION_ORIGIN = CENTER - CAPTION_HALF;
const CAPTION_SIZE = CAPTION_HALF * 2;
const MAX_CONTEXT_METER_SEGMENTS = 10_000;
/** Forced-colours dash patterns (viewBox units) that tell the status tones apart once every arc
 *  paints in the same system colour. Bar bands carry the same distinction as border styles. */
function forcedColorsArcPattern(tone: unknown): readonly number[] | undefined {
  switch (tone) {
    case 'success': return [8, 3];
    case 'warning': return [2, 3];
    case 'danger': return [8, 2, 2, 2];
    default: return undefined;
  }
}
const ARC_DASH_EPSILON = 1e-6;

/**
 * One arc's forced-colours `stroke-dasharray`: the tone's pattern repeated along exactly `length`,
 * then a single gap for the rest of the circle. The arc's own length lives in its dash array, so a
 * bare stylesheet pattern would replace it and wrap the dashes around the whole ring.
 */
function forcedColorsArcDash(pattern: readonly number[], length: number): string {
  if (!(length > ARC_DASH_EPSILON)) return `0 ${CIRCUMFERENCE}`;
  const steps: number[] = [];
  let drawn = 0;
  // Every step but the last is a whole pattern entry (at least 2), so this ends within ~130 steps.
  for (let index = 0; length - drawn > ARC_DASH_EPSILON; index = (index + 1) % pattern.length) {
    const step = Math.min(pattern[index]!, length - drawn);
    steps.push(step);
    drawn += step;
  }
  // Every pattern alternates dash/gap with an even count, so an odd-length list ended on a dash.
  if (steps.length % 2 === 1) steps.push(CIRCUMFERENCE - length);
  else steps[steps.length - 1] = steps[steps.length - 1]! + CIRCUMFERENCE - length;
  return steps.join(' ');
}
const EMPTY_CONTEXT_METER_SEGMENTS: readonly Readonly<ContextMeterSegment>[] = Object.freeze([]);

function projectContextMeterSegments(value: unknown): readonly Readonly<ContextMeterSegment>[] {
  // The array brand check and every own-descriptor read contain a hostile proxy's traps.
  if (!isRuntimeArray(value)) return EMPTY_CONTEXT_METER_SEGMENTS;
  const length = getOwnDataDescriptor(value, 'length');
  if (
    length === MISSING_OWN_DATA_DESCRIPTOR ||
    length === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof length.value !== 'number' ||
    !Number.isSafeInteger(length.value) ||
    length.value < 0
  )
    return EMPTY_CONTEXT_METER_SEGMENTS;

  const segments: Readonly<ContextMeterSegment>[] = [];
  for (let index = 0; index < Math.min(length.value, MAX_CONTEXT_METER_SEGMENTS); index += 1) {
    const entry = getOwnDataDescriptor(value, String(index));
    if (
      entry === MISSING_OWN_DATA_DESCRIPTOR ||
      entry === UNSAFE_OWN_DATA_DESCRIPTOR ||
      !isSafeNonArrayObject(entry.value)
    )
      continue;
    const label = getOwnDataDescriptor(entry.value, 'label');
    const segmentValue = getOwnDataDescriptor(entry.value, 'value');
    const tone = getOwnDataDescriptor(entry.value, 'tone');
    const color = getOwnDataDescriptor(entry.value, 'color');
    const disabled = getOwnDataDescriptor(entry.value, 'disabled');
    if (
      label === MISSING_OWN_DATA_DESCRIPTOR ||
      label === UNSAFE_OWN_DATA_DESCRIPTOR ||
      segmentValue === MISSING_OWN_DATA_DESCRIPTOR ||
      segmentValue === UNSAFE_OWN_DATA_DESCRIPTOR ||
      tone === UNSAFE_OWN_DATA_DESCRIPTOR ||
      color === UNSAFE_OWN_DATA_DESCRIPTOR ||
      disabled === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof label.value !== 'string' ||
      typeof segmentValue.value !== 'number' ||
      (tone !== MISSING_OWN_DATA_DESCRIPTOR && tone.value !== undefined && typeof tone.value !== 'string') ||
      (color !== MISSING_OWN_DATA_DESCRIPTOR && color.value !== undefined && typeof color.value !== 'string') ||
      (disabled !== MISSING_OWN_DATA_DESCRIPTOR && disabled.value !== undefined && typeof disabled.value !== 'boolean')
    )
      continue;
    const toneValue = tone === MISSING_OWN_DATA_DESCRIPTOR ? undefined : tone.value;
    const colorValue = color === MISSING_OWN_DATA_DESCRIPTOR ? undefined : color.value;
    const disabledValue = disabled === MISSING_OWN_DATA_DESCRIPTOR ? undefined : disabled.value;
    segments.push(Object.freeze({
      label: label.value,
      value: segmentValue.value,
      ...(toneValue === undefined ? {} : { tone: toneValue as ContextMeterTone }),
      ...(colorValue === undefined ? {} : { color: colorValue as string }),
      ...(disabledValue === undefined ? {} : { disabled: disabledValue as boolean }),
    }));
  }
  return Object.freeze(segments);
}

/**
 * `<lr-context-meter>` — a segmented bar or ring showing either fixed capacity
 * usage or each category's share of the observed total. The component accepts
 * absolute quantities and calculates shares; domain-specific counts come from the caller.
 *
 * The visually hidden meter is named by a host `aria-label`, else `label`, and speaks the
 * "X of Y used" summary as its `aria-valuetext`; with neither name set the summary is the name.
 * In proportion mode, a group contains the visualization and exposes the observed total
 * and each segment's count and share.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-context-meter
 * @csspart limit - Notice showing how many segments were admitted when input exceeded the limit.
 * @csspart base - The component's root wrapper (a `<div>` for `bar`, an `<svg>` for `ring`).
 * @csspart track - The unfilled/empty capacity track.
 * @csspart segment - One occupied segment. Carries `data-tone` for styling and
 *   `--lr-context-meter-segment-color` when `color` is set. While `interactive` is set it is a
 *   `<button>` (bar) or a `role="button"` arc (ring) carrying `aria-pressed`, and a second
 *   `segment-selected` part token while its index is in `selectedIndices`.
 * @csspart segment-selected - An interactive band whose index is in `selectedIndices`. Rendered
 *   only while `interactive` is set, beside `segment`.
 * @csspart segment-empty - A band whose `value` is 0. Derived, not declared, and carries no
 *   built-in treatment: it is the hook for a consumer's own "nothing in this bucket" styling. A
 *   zero band stays actionable unless its entry also sets `disabled`. Rendered only while
 *   `interactive` is set.
 * @csspart segment-disabled - A band whose `segments` entry sets `disabled`. The control is
 *   genuinely disabled: no tab stop, no hover/press affordance, and activating it emits nothing.
 *   Rendered only while `interactive` is set.
 * @csspart label - The visible caption, when `label` is set.
 * @csspart summary - The visible observed total and optional unit in proportion mode.
 * @csspart semantic - The visually-hidden meter/group in capacity mode or the containing group in proportion mode.
 * @csspart segment-list - The visually-hidden list exposing the segment breakdown.
 * @csspart segment-item - One visually-hidden segment label/count pair.
 * @csspart legend - The visible category key rendered below the meter when `with-legend` is set.
 *   `aria-hidden` in the default presentational mode, because `segment-list` already exposes the
 *   same names to assistive technology; reachable while `interactive` is set, where its rows are
 *   the filter controls themselves.
 * @csspart legend-item-selected - An interactive legend row whose index is in `selectedIndices`.
 *   Rendered only while `interactive` is set, beside `legend-item`.
 * @csspart legend-item-empty - The legend row of a band whose `value` is 0. Derived; no built-in
 *   treatment, exactly like `segment-empty`. Rendered only while `interactive` is set.
 * @csspart legend-item-disabled - The legend row of a band whose entry sets `disabled`. Rendered
 *   only while `interactive` is set.
 * @csspart legend-item - One swatch + label pair in the legend, one per `segments` entry. A
 *   `<button>` carrying `aria-pressed` while `interactive` is set, a plain `<span>` otherwise.
 * @csspart legend-value - One legend row's absolute count, rendered by `legendDisplay`'s
 *   `label-value`/`label-value-percent` settings.
 * @csspart legend-percent - One legend row's share of `total`, rendered by `legendDisplay`'s
 *   `label-percent`/`label-value-percent` settings. Always the ratio the bar/ring actually paints.
 * @csspart legend-swatch - The color chip of a legend item, painted from that segment's resolved
 *   `color`/`tone` — the same ladder and the same inline custom-property escape `segment` uses.
 * @csspart legend-label - The text of a legend item (the segment's `label`).
 * @cssprop [--lr-context-meter-segment-color] - Per-segment color. Set inline on `[part="segment"]` by the component itself whenever that segment supplies a `color`; unset (and the token unread) otherwise, leaving the `data-tone` palette in charge. The matching `[part="legend-swatch"]` reads the same property, so a swatch can never disagree with the band it stands for.
 * @cssprop [--lr-context-meter-tone-brand-bg=var(--lr-color-brand)] - Fill of a `data-tone="brand"` band, legend swatch, and (as the ring shape's stroke) arc, scoped to just this component so retinting it does not repaint every other `--lr-color-brand` consumer.
 * @cssprop [--lr-context-meter-tone-success-bg=var(--lr-color-success)] - Fill of a `data-tone="success"` band, legend swatch, and ring arc, scoped to just this component.
 * @cssprop [--lr-context-meter-tone-warning-bg=var(--lr-color-warning)] - Fill of a `data-tone="warning"` band, legend swatch, and ring arc, scoped to just this component.
 * @cssprop [--lr-context-meter-tone-danger-bg=var(--lr-color-danger)] - Fill of a `data-tone="danger"` band, legend swatch, and ring arc, scoped to just this component.
 * @cssprop [--lr-context-meter-legend-gap=var(--lr-space-2xs) var(--lr-space-s)] - Row and column gaps between legend entries.
 * @cssprop [--lr-context-meter-gap=var(--lr-space-xs)] - Gap between the label, the track, the summary and the legend of the `bar` shape.
 * @cssprop [--lr-context-meter-legend-item-gap=var(--lr-space-2xs)] - Gap between the swatch, the label and the count of a legend entry.
 * @cssprop [--lr-context-meter-legend-margin-block-start=var(--lr-space-xs)] - Space before the legend.
 * @cssprop [--lr-context-meter-legend-font-size=var(--lr-font-size-xs)] - Legend font size.
 * @cssprop [--lr-context-meter-legend-color=var(--lr-color-text-quiet)] - Legend text color.
 * @cssprop [--lr-context-meter-legend-swatch-radius=var(--lr-radius-xs)] - Legend swatch radius.
 * @cssprop [--lr-context-meter-legend-item-padding=0] - Padding of a legend row (`var(--lr-space-2xs)` when interactive).
 * @cssprop [--lr-context-meter-legend-item-radius=0] - Corner radius of a legend row (`var(--lr-radius-xs)` when interactive).
 * @cssprop --lr-context-meter-legend-item-selected-bg - Background of a selected interactive legend row (a colour; unset leaves the row unfilled). Its hover and press fills are mixed from it.
 * @cssprop --lr-context-meter-legend-item-selected-color - Text colour of a selected interactive legend row, held through hover and press (unset, those keep their own).
 * @cssprop [--lr-context-meter-legend-value-font-weight=inherit] - Legend count font weight.
 * @cssprop [--lr-context-meter-legend-value-color=inherit] - Legend count text color.
 * @cssprop [--lr-context-meter-legend-swatch-size=var(--lr-size-0-625rem)] - Inline and block size of a legend swatch.
 * @cssprop [--lr-context-meter-track-size=var(--lr-size-0-5rem)] - Block size (thickness) of the `bar`-shape track, and therefore of its filled segments.
 * @cssprop [--lr-context-meter-track-radius=calc(var(--lr-radius) * 0.5)] - Corner radius of the `bar`-shape track.
 * @cssprop [--lr-context-meter-track-bg=color-mix(in srgb, var(--lr-color-border) 30%, transparent)] - Colour of the unfilled remainder of the track (bar background, ring stroke).
 * @cssprop [--lr-context-meter-segment-seam-color=var(--lr-color-surface)] - Color of the hairline seam painted between adjacent `bar`-shape segments.
 * @cssprop [--lr-context-meter-selected-ring-color=var(--lr-color-text)] - Colour of the inset ring marking a `bar`-shape band or a legend row whose index is in `selectedIndices`. Painted inside the shadow root because the state lives in the part name, and as a ring rather than an outline so it composes with the hover/press/focus outlines instead of being replaced by them.
 * @cssprop [--lr-context-meter-selected-ring-width=var(--lr-border-width-thick)] - Width of that selected ring.
 * @cssprop [--lr-context-meter-disabled-opacity=var(--lr-opacity-disabled)] - Opacity of a band or legend row whose `segments` entry sets `disabled`. The band keeps its own colour -- it is still the datum it always was -- and loses only the affordances that promise activation.
 * @cssprop [--lr-context-meter-selected-arc-stroke=16] - Stroke width, in this component's `0 0 100 100` viewBox units, of a selected `ring`-shape arc. Arcs share one bounding box, so a selected arc reports itself by thickening in place rather than by an outline that would trace the whole ring.
 * @event lr-segment-activate-request - Before a band or legend activation toggles selection in interactive mode.
 *   `detail: { index, label, value }`. Cancelable: the default action is this component toggling
 *   `index` in its own `selectedIndices`, so `preventDefault()` hands that state entirely to the
 *   consumer. Never emitted in the default presentational mode. Synchronous reentry is ignored;
 *   replacing the segments, disabling interaction, or disconnecting during dispatch cancels the write.
 * @event lr-segment-selection-change - Detail: `{ selectedIndices: readonly number[] }`. Fires after the default toggle commits.
 * @status stable
 * @since 4.0.0
 */
export class LyraContextMeter extends LyraElement<LyraContextMeterEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    contextMeterInputLimit: LYRA_DEFAULT_contextMeterInputLimit,
    contextMeterProportionSegment: LYRA_DEFAULT_contextMeterProportionSegment,
    contextMeterProportionTotal: LYRA_DEFAULT_contextMeterProportionTotal,
    contextMeterSegmentLabel: LYRA_DEFAULT_contextMeterSegmentLabel,
    contextMeterUsed: LYRA_DEFAULT_contextMeterUsed,
    contextMeterUsedOfTotal: LYRA_DEFAULT_contextMeterUsedOfTotal,
    noData: LYRA_DEFAULT_noData,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'segments',
    'selectedIndices',
  ]);

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-segment-activate-request',
    'lr-segment-selection-change',
  ]);

  static override styles = [LyraElement.styles, srOnly, styles];

  /** Segments, each an absolute quantity. */
  @property({ attribute: false }) segments: readonly ContextMeterSegment[] = [];

  /** The full capacity segments are measured against in capacity mode. */
  @property({ converter: blankNumberConverter(0) }) total = 0;

  /** Capacity uses `total`. Proportion measures each segment against the sum of the segments. */
  @property({ reflect: true, converter: CONTEXT_METER_MODE })
  mode: ContextMeterMode = 'capacity';

  /** Capacity mode: tones segments without their own `tone` from the used amount (`at` in
   *  `total`'s unit; the last entry with `at <= used` wins, as in `<lr-gauge>`). Otherwise `neutral`. */
  @property({ attribute: false }) thresholds: readonly LyraContextMeterThreshold[] = [];

  /** Caller-provided unit wording for the observed total in proportion mode. */
  @property({ converter: declaredDefaultConverter('') }) unit = '';

  /** Meter geometry. Foreign attribute values normalize to the default bar shape. */
  @property({ reflect: true, converter: CONTEXT_METER_SHAPE })
  shape: ContextMeterShape = 'bar';

  /** Overall accessible label/caption, e.g. `"128K context window"`. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Renders a static `[part="legend"]` key below the meter — one swatch/label pair per `segments`
   *  entry, each swatch painted with that segment's resolved `color`/`tone`. Off by default.
   *
   *  Without it, the only place a segment's own label is exposed is a hover `title` (desktop-only,
   *  undiscoverable) and the visually-hidden breakdown list — so a meter split across more than two
   *  or three categories is legible to a screen-reader user but not to a sighted one, who has to
   *  hand-roll swatch+label markup outside the component. By default it is presentational and
   *  `aria-hidden`: it toggles nothing and emits nothing, mirroring `<lr-sequence-strip>`'s
   *  `withLegend`. While `interactive` is set its rows become the same filter buttons as the bands. */
  @property({ type: Boolean, reflect: true, attribute: 'with-legend' }) withLegend = false;

  /** Formats every token count this component prints: the used/total summary, each segment's
   *  hover title and breakdown entry, and the legend's `[part="legend-value"]`. Receives the
   *  count and the effective locale, the same shape as `<lr-budget-meter>`'s `valueFormatter`.
   *  Host-only (no attribute). A throwing formatter or a nullish result falls back to the locale
   *  number format; any other result is converted to text. Shares stay percentages. Unset (the
   *  default) uses the locale number format. */
  @property({ attribute: false }) valueFormatter?: (value: number, context: { readonly locale: string }) => string;

  /** Formats the share shown in each percentage-bearing legend row. Receives the same
   *  unrounded fraction the meter paints and the effective locale. Unset, throwing or
   *  nullish results use the default locale percentage. */
  @property({ attribute: false }) proportionFormatter?: ((share: number, context: { readonly locale: string }) => string) | undefined;

  /**
   * What each legend row shows beside its swatch. `label` (the default) is exactly the output this
   * component has always produced. The other three add the segment's own count, its share of
   * `total`, or both, as `[part="legend-value"]`/`[part="legend-percent"]` spans.
   *
   * The share is the SAME clamped ratio the bar/ring paints, so a key can never disagree with the
   * band it stands for, and it is formatted through `effectiveLocale`. Has no effect while
   * `withLegend` is unset. Folding the number into `segment.label` instead would push it into the
   * hover title and the visually-hidden breakdown too, where a screen reader would hear the count
   * twice. Proportion mode shows both count and share whenever the legend is enabled.
   */
  @property({
    attribute: 'legend-display',
    converter: CONTEXT_METER_LEGEND_DISPLAY,
  })
  legendDisplay: ContextMeterLegendDisplay = 'label';

  /**
   * Opt-in filter mode: every band, and every legend row, becomes a real button that emits the
   * cancelable `lr-segment-activate-request`.
   *
   * Off by default, a pure part-to-whole
   * visualization whose visible parts are all `aria-hidden`. On, the bands are `<button>`s (the
   * ring's arcs carry `role="button"`, since an SVG shape cannot be a native one), the legend
   * leaves the accessibility tree's shadow and its rows become buttons too, and both carry explicit
   * `aria-pressed` from `selectedIndices`. The visually-hidden `[part="segment-list"]` steps aside
   * in this mode: the buttons already expose the same label/count pairs, with the pressed state
   * attached, so repeating them statically would announce every category twice.
   *
   * A pressed state rather than an event alone: a filter toggle that cannot be reported as on or
   * off is unusable through assistive technology, whatever it looks like.
   *
   * A band's width IS its share, so a small band is a small pointer target. Pair `interactive` with
   * `withLegend` where that matters -- the legend row is the same action at full row height.
   */
  @property({ type: Boolean, reflect: true }) interactive = false;

  private readonly selectedIndicesGuard = new VetoWriteGuard();
  private selectedIndicesValue: readonly number[] = [];

  /**
   * Indexes of the currently selected segments, rendered as `aria-pressed="true"` plus a second
   * part token -- `segment-selected` on the band, `legend-item-selected` on its legend row.
   * Meaningful only while `interactive` is set.
   *
   * Uncontrolled by default: an activation this component emits and nobody vetoes toggles the
   * index here itself. `preventDefault()` on `lr-segment-activate-request` suppresses that write, which is
   * how a consumer that owns the selection takes control -- the library's standard request/commit
   * shape. A synchronous host assignment also takes control of the selection. Entries outside
   * the index range are ignored.
   */
  // numeric-guard-exempt: isSelected() rejects anything that is not an in-range integer before the
  // value reaches rendering, so a non-finite or fractional entry selects nothing.
  @property({ attribute: false, hasChanged: (value, old) => value !== old })
  get selectedIndices(): readonly number[] { return this.selectedIndicesValue; }
  set selectedIndices(value: readonly number[]) {
    const previous = this.selectedIndicesValue;
    this.selectedIndicesValue = value;
    markVetoGuardWrite(this.selectedIndicesGuard);
    this.requestUpdate('selectedIndices', previous);
  }
  /** Accessible name taken from the host `aria-label`; it takes precedence over `label` for the meter's semantic name. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel: string | null = null;

  private projectedSegmentsSource: unknown;
  private projectedSegments: readonly Readonly<ContextMeterSegment>[] = EMPTY_CONTEXT_METER_SEGMENTS;
  private projectedUsedTotal = 0;

  /** Projects `segments` once per assigned collection, with the sum every render reads. */
  private syncProjectedSegments(): void {
    const source = this.segments;
    if (source === this.projectedSegmentsSource) return;
    this.projectedSegmentsSource = source;
    this.projectedSegments = projectContextMeterSegments(source);
    this.projectedUsedTotal = this.projectedSegments.reduce(
      (sum, segment) => sum + this.normalizedSegmentValue(segment),
      0,
    );
  }

  /** Later rendering only reads this once-projected, bounded data-descriptor view. */
  private get effectiveSegments(): readonly Readonly<ContextMeterSegment>[] {
    this.syncProjectedSegments();
    return this.projectedSegments;
  }

  private normalizedSegmentValue(segment: Readonly<ContextMeterSegment>): number {
    return Math.max(0, finiteNumber(segment.value, 0));
  }

  /** Sum of the normalized nonnegative segment values, computed once per projected collection. */
  private get usedTotal(): number {
    this.syncProjectedSegments();
    return this.projectedUsedTotal;
  }

  /** Per-segment ratio of `value` to `total`, clamped to [0,1] and capped so the
   *  running sum across all segments never overflows past 1 — a `segments` array
   *  that sums to more than `total` still renders a fully (not over-) filled meter. */
  private ratios(total: number): RatioSegment[] {
    if (total <= 0) return [];
    // Scale finite segment values before summing when their aggregate exceeds the number range.
    let scale = 1;
    if (!Number.isFinite(total)) {
      scale = this.effectiveSegments.reduce(
        (largest, segment) => Math.max(largest, this.normalizedSegmentValue(segment)),
        0,
      );
      total = this.effectiveSegments.reduce((sum, segment) => sum + this.normalizedSegmentValue(segment) / scale, 0);
    }
    const out: RatioSegment[] = [];
    let cumulative = 0;
    for (const segment of this.effectiveSegments) {
      const raw = this.normalizedSegmentValue(segment);
      const available = Math.max(0, 1 - cumulative);
      const ratio = Math.min(raw / scale / total, available);
      cumulative += ratio;
      out.push({ segment, value: raw, ratio });
    }
    return out;
  }

  /** `usedTotal` and `total`, both clamped the same way ratios() clamps the
   *  visual fill -- a segments array that sums past total must not report an
   *  impossible "160 of 100 used"/aria-valuenow > aria-valuemax while the
   *  bar/ring visibly caps at 100%. Shared by `summary` and `willUpdate`'s
   *  aria-value* trio so the announced text and the queryable numeric value
   *  can never diverge. */
  private get clampedUsedTotal(): { used: number; total: number } {
    const total = Math.max(0, finiteNumber(this.total, 0));
    const segmentSum = this.usedTotal;
    const used = total > 0 ? Math.min(segmentSum, total) : finiteNumber(segmentSum, Number.MAX_VALUE);
    return { used, total };
  }

  private formatCount(value: number): string {
    return callerFormatterText(this.valueFormatter, value, { locale: this.effectiveLocale }) ??
      this.formatLocaleNumber(value, { maximumFractionDigits: chartValueFractionDigits(value) });
  }

  private get summary(): string {
    const { used: usedForSummary, total: totalValue } = this.clampedUsedTotal;
    const used = this.formatCount(usedForSummary);
    return totalValue > 0
      ? this.localize('contextMeterUsedOfTotal', undefined, {
          used,
          total: this.formatCount(totalValue),
        })
      : this.localize('contextMeterUsed', undefined, { used });
  }

  /** Hover/`<title>` text for one segment. Templated so a locale controls
   *  where the count sits relative to the label, not just the words. */
  private segmentTitle(segment: Readonly<ContextMeterSegment>, value = this.normalizedSegmentValue(segment), ratio = 0): string {
    const values = {
      label: segment.label,
      count: this.formatSegmentCount(segment, value),
    };
    return this.mode === 'proportion'
      ? this.localize('contextMeterProportionSegment', undefined, { ...values, share: this.formatShare(ratio) })
      : this.localize('contextMeterSegmentLabel', undefined, values);
  }

  /** A missing or non-finite segment value reads as no data, not as a measured zero. */
  private formatSegmentCount(segment: Readonly<ContextMeterSegment>, value = this.normalizedSegmentValue(segment)): string {
    return Number.isFinite(segment.value) ? this.formatCount(value) : this.localize('noData');
  }

  private segmentColor(segment: ContextMeterSegment): string | undefined {
    return segment.color ? sanitizeCssColor(segment.color) : undefined;
  }

  /** The in-range integer entries of `selectedIndices`, deduplicated and ordered. A non-array
   *  assignment (an untyped `null`, say) selects nothing rather than failing the render. */
  private canonicalSelectedIndices(): number[] {
    const count = this.effectiveSegments.length;
    const source: unknown = this.selectedIndices;
    if (!isRuntimeArray(source)) return [];
    return [
      ...new Set(
        source.filter(
          (candidate): candidate is number =>
            typeof candidate === 'number' &&
            Number.isInteger(candidate) &&
            candidate >= 0 &&
            candidate < count,
        ),
      ),
    ].sort((left, right) => left - right);
  }

  private selection?: [readonly number[], number, ReadonlySet<number>];
  private isSelected(index: number): boolean {
    const source = this.selectedIndices;
    const count = this.effectiveSegments.length;
    if (this.selection?.[0] !== source || this.selection[1] !== count) {
      this.selection = [source, count, new Set(this.canonicalSelectedIndices())];
    }
    return this.selection[2].has(index);
  }

  /** The same clamped ratio the band paints, formatted for the active locale. */
  private formatShare(ratio: number): string {
    const magnitude = Math.abs(ratio);
    if (magnitude > 0 && magnitude < 0.001) return formatAdaptiveShare(this.effectiveLocale, ratio);
    return getNumberFormat(this.effectiveLocale, {
      style: 'percent',
      maximumFractionDigits: 1,
    }).format(ratio);
  }

  private activationDispatching = false;

  private activateSegment(index: number, segment: Readonly<ContextMeterSegment>): void {
    if (this.activationDispatching || !this.isConnected || !this.interactive || segment.disabled ||
        this.effectiveSegments[index] !== segment) return;
    this.activationDispatching = true;
    try {
      const detail = { index, label: segment.label, value: this.normalizedSegmentValue(segment) };
      requestThenCommit({
        requestDetail: detail,
        guard: this.selectedIndicesGuard,
        emitRequest: (detail, init: { cancelable: true }) =>
          this.emit('lr-segment-activate-request', detail, init),
        commit: () => {
          if (!this.isConnected || !this.interactive || this.effectiveSegments[index] !== segment) return;
          const selected = this.canonicalSelectedIndices();
          this.selectedIndices = selected.includes(index)
            ? selected.filter((candidate) => candidate !== index)
            : [...selected, index].sort((left, right) => left - right);
          this.emit('lr-segment-selection-change', { selectedIndices: this.selectedIndices });
        },
      });
    } finally {
      this.activationDispatching = false;
    }
  }

  /** Enter/Space on the ring's `role="button"` arcs, which get none of a native button's keys. */
  private onArcKeyDown(event: KeyboardEvent, index: number, segment: Readonly<ContextMeterSegment>): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (shouldIgnoreActivationKey(event)) return;
    event.preventDefault();
    this.activateSegment(index, segment);
  }

  /** The part token list for a band or legend row. `::part(segment)[data-selected]` is invalid
   *  CSS, so every state a consumer may need to style has to live in the part name itself. */
  private segmentPart(base: string, index: number, segment: Readonly<ContextMeterSegment>): string {
    return statePart(base, {
      selected: this.isSelected(index),
      empty: this.normalizedSegmentValue(segment) === 0,
      disabled: segment.disabled === true,
    });
  }

  /** Whether interactive mode rendered any control (a band, an arc or a legend row) that carries
   *  the segment names itself. Without one the hidden breakdown stays the only way to reach them. */
  private rendersSegmentControls(ratios: readonly RatioSegment[]): boolean {
    return this.interactive && (ratios.length > 0 || this.withLegend);
  }

  private renderSemantics(ratios: RatioSegment[]): TemplateResult {
    const { used, total } = this.clampedUsedTotal;
    const summary = this.summary;
    const name = normalizeLabel(this.hostAccessibleLabel) ?? normalizeLabel(this.label) ?? summary;
    // Fifteen digits hide the noise of adding fractions, but could round a large value past the maximum.
    const now = Number.isSafeInteger(used) ? used : Math.min(Number(used.toPrecision(15)), total);
    return html`
      <div
        part="semantic"
        class="sr-only"
        role=${total > 0 ? 'meter' : 'group'}
        aria-label=${name}
        aria-valuetext=${total > 0 && name !== summary ? summary : nothing}
        aria-valuenow=${total > 0 ? String(now) : nothing}
        aria-valuemin=${total > 0 ? '0' : nothing}
        aria-valuemax=${total > 0 ? String(total) : nothing}
      ></div>
      ${this.rendersSegmentControls(ratios) ? nothing : this.renderSegmentList()}
    `;
  }

  private renderSegmentList(ratios: RatioSegment[] = []): TemplateResult {
    return html`<ul part="segment-list" class="sr-only">
      ${this.effectiveSegments.map(
        (segment, index) => html`<li part="segment-item"
          >${this.segmentTitle(segment, ratios[index]?.value, ratios[index]?.ratio)}</li>`,
      )}
    </ul>`;
  }

  private renderBar(ratios: RatioSegment[]): TemplateResult {
    return html`
      <div part="base">
        ${this.label ? html`<div part="label" aria-hidden="true">${this.label}</div>` : nothing}
        <div part="track" style=${styleMap({
          '--_lr-cm-bands': String(ratios.filter(({ ratio }) => ratio > 0).length),
          '--_lr-cm-used': ratios.reduce((sum, { ratio }) => sum + ratio, 0).toFixed(6),
        })}
          aria-hidden=${this.interactive ? nothing : 'true'}>
          ${ratios.map(({ segment, value, ratio }, index) => {
            const title = this.segmentTitle(segment, value, ratio);
            const selected = this.isSelected(index);
            const color = this.segmentColor(segment);
            const style: StyleInfo = {
              flexBasis: `${(ratio * 100).toFixed(4)}%`,
              ...(color ? { '--lr-context-meter-segment-color': color } : {}),
            };
            // hit-area-exempt: a band's inline size IS the datum -- the share it stands for -- so a
            // minimum target size would make the meter lie about its own data. The legend row is
            // the same action at full row height, which is why `interactive` documents pairing with
            // `withLegend`.
            return this.interactive
              ? html`<button
                  part=${this.segmentPart('segment', index, segment)}
                  type="button"
                  data-tone=${segment.tone ?? this.fallbackTone}
                  ?data-empty=${ratio === 0}
                  ?disabled=${segment.disabled === true}
                  aria-pressed=${selected ? 'true' : 'false'}
                  aria-label=${title}
                  title=${title}
                  style=${styleMap(style)}
                  @click=${() => this.activateSegment(index, segment)}
                ></button>`
              : html`<span
                  part="segment"
                  data-tone=${segment.tone ?? this.fallbackTone}
                  ?data-empty=${ratio === 0}
                  title=${title}
                  style=${styleMap(style)}
                ></span>`;
          })}
        </div>
      </div>
    `;
  }

  private renderRing(ratios: RatioSegment[]): TemplateResult {
    let cumulative = 0;
    const arcs: SVGTemplateResult[] = ratios.map(({ segment, value, ratio }, index) => {
      const segLen = ratio * CIRCUMFERENCE;
      const dashoffset = -cumulative * CIRCUMFERENCE;
      cumulative += ratio;
      const title = this.segmentTitle(segment, value, ratio);
      const selected = this.isSelected(index);
      const color = this.segmentColor(segment);
      const pattern = forcedColorsArcPattern(segment.tone ?? this.fallbackTone);
      const arcStyle: StyleInfo = {
        ...(color ? { '--lr-context-meter-segment-color': color } : {}),
        ...(pattern ? { '--_lr-context-meter-forced-dash': forcedColorsArcDash(pattern, segLen) } : {}),
      };
      // An SVG shape cannot be a native `<button>`, so an interactive arc carries the role, its own
      // tab stop and its own Enter/Space handling -- the same shape `<lr-lite-chart>`'s marks use.
      return svg`
        <circle
          part=${this.interactive ? this.segmentPart('segment', index, segment) : 'segment'}
          data-tone=${segment.tone ?? this.fallbackTone}
          role=${this.interactive ? 'button' : nothing}
          tabindex=${this.interactive && !segment.disabled ? '0' : nothing}
          aria-disabled=${this.interactive && segment.disabled ? 'true' : nothing}
          aria-pressed=${this.interactive ? (selected ? 'true' : 'false') : nothing}
          aria-label=${this.interactive ? title : nothing}
          @click=${this.interactive && !segment.disabled
            ? () => this.activateSegment(index, segment)
            : nothing}
          @keydown=${this.interactive && !segment.disabled
            ? (event: KeyboardEvent) => this.onArcKeyDown(event, index, segment)
            : nothing}
          style=${styleMap(arcStyle)}
          cx=${CENTER}
          cy=${CENTER}
          r=${RADIUS}
          stroke-width=${STROKE}
          stroke-dasharray=${`${segLen} ${CIRCUMFERENCE - segLen}`}
          stroke-dashoffset=${dashoffset}
          transform="rotate(-90 ${CENTER} ${CENTER})"
        >${nativeSvgTitle(title)}</circle>
      `;
    });
    return html`
      <svg part="base" viewBox="0 0 100 100" aria-hidden=${this.interactive ? nothing : 'true'}>
        <circle part="track" cx=${CENTER} cy=${CENTER} r=${RADIUS} stroke-width=${STROKE}></circle>
        ${arcs}
        ${this.label ? svg`
          <foreignObject part="label" x=${CAPTION_ORIGIN} y=${CAPTION_ORIGIN} width=${CAPTION_SIZE} height=${CAPTION_SIZE} aria-hidden="true">
            <div class="ring-label" title=${this.label}>${this.label}</div>
          </foreignObject>
        ` : nothing}
      </svg>
    `;
  }

  /** The visible category key. It repeats, in sighted form, exactly the label/count pairs the
   *  visually-hidden `segment-list` already exposes, so the whole subtree is `aria-hidden` — a
   *  screen reader announcing the same scheme twice is worse than not announcing the duplicate at
   *  all. Same stance, and the same `legend`/`legend-item`/`legend-swatch`/`legend-label` part
   *  names, as `<lr-sequence-strip>`'s legend. */
  private renderLegend(ratios: RatioSegment[]): TemplateResult | typeof nothing {
    if (this.effectiveSegments.length === 0) return nothing;
    const display = this.mode === 'proportion'
      ? 'label-value-percent'
      : CONTEXT_METER_LEGEND_DISPLAY.normalize(this.legendDisplay);
    const showsValue = display === 'label-value' || display === 'label-value-percent';
    const showsPercent = display === 'label-percent' || display === 'label-value-percent';
    return html`
      <div part="legend" aria-hidden=${this.interactive ? nothing : 'true'}>
        ${this.effectiveSegments.map((segment, index) => {
          const color = this.segmentColor(segment);
          const selected = this.isSelected(index);
          const share = ratios[index]?.ratio ?? 0;
          const swatch = html`<span
            part="legend-swatch"
            data-tone=${segment.tone ?? this.fallbackTone}
            style=${styleMap(color ? { '--lr-context-meter-segment-color': color } : {})}
          ></span>`;
          // The visible text is the row's accessible name in interactive mode, so the count and
          // share a filter row shows are the ones it announces.
          const content = html`${swatch}
            <span part="legend-label">${bdi(segment.label)}</span>
            ${showsValue
              ? html`<span part="legend-value"
                  >${this.formatSegmentCount(segment)}</span
                >`
              : nothing}
            ${showsPercent
              ? html`<span part="legend-percent"
                  >${callerFormatterText(this.proportionFormatter, share, {
                    locale: this.effectiveLocale,
                  }) ?? this.formatShare(share)}</span
                >`
              : nothing}`;
          return this.interactive
            ? html`<button
                part=${this.segmentPart('legend-item', index, segment)}
                type="button"
                ?disabled=${segment.disabled === true}
                aria-pressed=${selected ? 'true' : 'false'}
                @click=${() => this.activateSegment(index, segment)}
              >
                ${content}
              </button>`
            : html`<span part="legend-item">${content}</span>`;
        })}
      </div>
    `;
  }

  private readonly announcements = new AnnouncementSinkController(this);

  private inputLimitMessage(): string {
    const limit = publicCollectionTruncation(this, 'segments');
    return limit ? this.localize('contextMeterInputLimit', undefined, {
      count: this.formatLocaleNumber(limit.retained),
      total: this.formatLocaleNumber(limit.source),
    }) : '';
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const notice = this.inputLimitMessage();
    this.announcements.transition('input-limit', notice, notice, 'polite');
  }

  private fallbackTone: ContextMeterTone = 'neutral';

  override render(): TemplateResult {
    const notice = this.inputLimitMessage();
    const proportion = this.mode === 'proportion';
    this.fallbackTone = proportion ? 'neutral'
      : resolveThresholdVariant(this.thresholds, this.clampedUsedTotal.used, 'neutral');
    const total = proportion ? this.usedTotal : Math.max(0, finiteNumber(this.total, 0));
    const ratios = this.ratios(total);
    const content = html`
      ${this.shape === 'ring' ? this.renderRing(ratios) : this.renderBar(ratios)}
      ${this.withLegend ? this.renderLegend(ratios) : nothing}
      ${notice ? html`<div part="limit">${notice}</div>` : nothing}
    `;
    if (proportion) {
      const count = this.formatCount(finiteNumber(total, Number.MAX_VALUE));
      const unit = normalizeLabel(this.unit);
      const summary = unit
        ? this.localize('contextMeterProportionTotal', undefined, { total: count, unit })
        : count;
      const name = normalizeLabel(this.hostAccessibleLabel) ?? normalizeLabel(this.label);
      return html`<div
        part="semantic"
        role="group"
        aria-label=${name ?? summary}
        aria-describedby=${name === undefined ? nothing : 'proportion-summary'}
      >
        <div part="summary" id="proportion-summary" aria-hidden="true">${summary}</div>
        ${content}
        ${this.rendersSegmentControls(ratios) ? nothing : this.renderSegmentList(ratios)}
      </div>`;
    }
    return html`
      ${content}
      ${this.renderSemantics(ratios)}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-context-meter': LyraContextMeter;
  }
}
