import { normalizeLabel } from '../../../internal/accessible-name.js';
import { nativeSvgTitle } from '../../../internal/svg-title.js';
import type { PropertyValues } from 'lit';
import { html, isServer, nothing, svg, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { contextualSizes } from '../../../internal/contextual-vocabulary.styles.js';
import {
  variantConverter,
  writeOptionalSize,
  optionalSizeConverter,
  type LyraSize,
} from '../../../internal/variants.js';
import { getListFormat, getSegmenter } from '../../../internal/intl-cache.js';
import { chartValueFractionDigits } from '../../../internal/chart-number-format.js';
import { finiteNumber, finiteRange, finiteRatio } from '../../../internal/numbers.js';
import { resolveThresholdVariant } from '../../../internal/thresholds.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
// Through the progress bar's class module, so the gauge's declarations keep its published tag-map entry.
import type { LyraProgressVariant } from '../../overlays/progress/progress-bar.class.js';
import { styles } from './gauge.styles.js';
import { blankNumberConverter, literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_gaugeLabel, LYRA_DEFAULT_gaugeTarget, LYRA_DEFAULT_gaugeTargetCeiling, LYRA_DEFAULT_gaugeTargetFloor, LYRA_DEFAULT_gaugeThresholds, LYRA_DEFAULT_gaugeUncertain, LYRA_DEFAULT_gaugeValueLabel } from '../../../internal/default-strings/data.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The rendered geometry of a gauge. */
export type GaugeShape = 'radial' | 'ring' | 'linear';

const GAUGE_SHAPE = literalSetConverter<GaugeShape>(['radial', 'ring', 'linear'], 'radial');
const GAUGE_VARIANT = variantConverter('brand');

/** How assistive technology should describe a linear gauge's target. */
export type GaugeTargetKind = 'neutral' | 'floor' | 'ceiling';

/**
 * One value-to-variant mapping entry for {@linkcode LyraGauge.thresholds}. The LAST entry (after
 * sorting by `at`) whose `at` is `<=` the current `value` wins, which is deliberately the one rule
 * that serves both a higher-is-worse domain (CPU load: `[{at:0,variant:'success'},
 * {at:70,variant:'warning'},{at:90,variant:'danger'}]`) and a higher-is-better one (battery charge:
 * `[{at:0,variant:'danger'},{at:20,variant:'warning'},{at:50,variant:'success'}]`) -- only the
 * authored `at`/`variant` pairs differ between the two, never the resolution rule itself.
 */
export interface LyraGaugeThreshold {
  readonly at: number;
  readonly variant: LyraProgressVariant;
}

// Radial gauge sweeps 270° (like a speedometer), leaving a 90° gap at the bottom.
const SWEEP_DEG = 270;
const START_DEG = 135; // rotate so the gap is centered at the bottom
const RADIUS = 40;
const CENTER = 50;
const STROKE = 10;
const ARC_CAPTION_RADIUS = RADIUS - STROKE / 2 - 1;

// Linear gauge: keep the bar thin and low in the 0..20 viewBox so the top
// ~12 units are free for a value/label text row above it.
const LINEAR_STROKE = 6;
const LINEAR_BAR_Y = 15;
const LINEAR_TEXT_Y = '40%';
const LINEAR_TICK_TOP = LINEAR_BAR_Y - LINEAR_STROKE / 2;
const LINEAR_TICK_BOTTOM = LINEAR_BAR_Y + LINEAR_STROKE / 2;
const LINEAR_TARGET_TOP = LINEAR_BAR_Y - LINEAR_STROKE;
const LINEAR_TARGET_BOTTOM = 20;
// Length of the x1=0 -> x2=100 horizontal fill/track line (Euclidean, y1==y2).
const LINEAR_LENGTH = 100;
const NO_THRESHOLDS: readonly number[] = [];
// Compressing an arbitrary string with `textLength` eventually makes every glyph illegible, so the
// visible caption is bounded while the host ARIA contract and the SVG title retain the full
// caller-owned text.
const RADIAL_VALUE_CHARACTERS = 9;
const RADIAL_LABEL_CHARACTERS = 12;
const LINEAR_VALUE_CHARACTERS = 10;
const LINEAR_LABEL_CHARACTERS = 10;
// Caption baselines inside the arc; a label that takes two lines moves both captions up.
const VALUE_Y = 52;
const LABEL_Y = 68;
const RAISED_VALUE_Y = 45;
const RAISED_LABEL_Y = 59;
// The most distinct in-range ticks drawn and announced. Past the ceiling the marks would be
// indistinguishable on the track and unbounded in the announcement, so they are dropped entirely
// rather than half-drawn; the fill color still follows every inspected entry.
const MAX_THRESHOLD_TICKS = 100;
type GaugeAriaText = 'aria-valuetext' | 'aria-description';
/** A measured caption; `rest` is a label's second line. */
type CaptionFit = { source: string; shape: GaugeShape; display: string; compact: boolean; rest?: string };

function abbreviateSvgText(value: string, maxCharacters: number): string {
  const characters = Array.from(value);
  if (characters.length <= maxCharacters) return value;
  return `${characters.slice(0, maxCharacters - 1).join('')}…`;
}

function measureBBox(el: SVGTextElement): DOMRect | null {
  try {
    return el.getBBox();
  } catch {
    return null;
  }
}

function captionBoxFits(box: DOMRect, round: boolean, available: number): boolean {
  if (!round) return box.width <= available;
  const dx = Math.max(Math.abs(box.x - CENTER), Math.abs(box.x + box.width - CENTER));
  const dy = Math.max(Math.abs(box.y - CENTER), Math.abs(box.y + box.height - CENTER));
  return Math.hypot(dx, dy) <= ARC_CAPTION_RADIUS;
}

function polarToCartesian(angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [CENTER + RADIUS * Math.cos(rad), CENTER + RADIUS * Math.sin(rad)];
}

function arcPath(startDeg: number, endDeg: number): string {
  const [sx, sy] = polarToCartesian(startDeg);
  const [ex, ey] = polarToCartesian(endDeg);
  return `M ${sx} ${sy} A ${RADIUS} ${RADIUS} 0 1 1 ${ex} ${ey}`;
}

// The radial fill's `d` is fixed geometry (the full 270° sweep), built once —
// a `d` rebuilt from `ratio` on every render is not reliably CSS-transitionable
// across browsers. Animated progress instead rides stroke-dasharray/
// stroke-dashoffset (always transitionable) over this constant path, the same
// technique used for the linear variant's fill line below.
const RADIAL_ARC_D = arcPath(START_DEG, START_DEG + SWEEP_DEG);
const RADIAL_ARC_LENGTH = (SWEEP_DEG / 360) * 2 * Math.PI * RADIUS;
const RING_CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const UNCERTAIN_PATTERN_SIZE = 6;

/**
 * `<lr-gauge>` — a radial, full-circle ring, or linear meter. First-party invention; no
 * generic gauge widget exists in Web Awesome.
 * The host defaults to `role="meter"` (or `img` when no finite range can be announced), while an
 * author-supplied role remains authoritative. Visually abbreviated SVG captions retain their full
 * caller-owned text in a nested `<title>` tooltip.
 * `variant` picks the fill's semantic palette directly; `thresholds` instead derives it from the
 * current `value`, falling back to `variant` while empty or while `value` matches no entry.
 *
 * @customElement lr-gauge
 * @csspart base - The root `<svg>`.
 * @csspart track - The background track arc/line.
 * @csspart fill - The animated fill arc/line.
 * @csspart threshold - Repeated track tick for a linear gauge with `with-thresholds`.
 * @csspart target - The distinct linear track mark for an in-range target.
 * @csspart value - The value text. Omitted while `without-value` is set.
 * @csspart label - The label text. In the radial and ring shapes a label too long for one line takes two, and each line is its own element with this part. Rendered only while `label` is non-empty.
 * @cssprop [--lr-gauge-fill=var(--lr-color-brand)] - Fill stroke for radial, ring, and linear
 * gauges. The token default follows the effective variant -- `variant`, or the matching
 * `thresholds` entry -- rather than always `brand`. Outranks every per-variant token below, so
 * setting it retints the fill uniformly regardless of the effective variant.
 * @cssprop [--lr-gauge-neutral-fill=var(--lr-color-neutral-on-normal)] - Fill stroke used when the
 * effective variant is `neutral`, without disturbing `--lr-gauge-fill`'s higher-priority role.
 * @cssprop [--lr-gauge-brand-fill=var(--lr-color-brand)] - Fill stroke used when the effective
 * variant is `brand`.
 * @cssprop [--lr-gauge-success-fill=var(--lr-color-success)] - Fill stroke used when the
 * effective variant is `success`.
 * @cssprop [--lr-gauge-warning-fill=var(--lr-color-warning)] - Fill stroke used when the
 * effective variant is `warning`.
 * @cssprop [--lr-gauge-danger-fill=var(--lr-color-danger)] - Fill stroke used when the effective
 * variant is `danger`.
 * @cssprop [--lr-gauge-track-color=var(--lr-color-border)] - Stroke of the unfilled track.
 * @cssprop [--lr-gauge-uncertain-pattern=var(--lr-color-surface)] - Stroke paint for the
 * diagonal hatch over the effective fill color while `uncertain` is set. Forced-colors mode
 * supplies its own system colors.
 * @status stable
 * @since 4.0.0
 */
export class LyraGauge extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    gaugeLabel: LYRA_DEFAULT_gaugeLabel,
    gaugeTarget: LYRA_DEFAULT_gaugeTarget,
    gaugeTargetCeiling: LYRA_DEFAULT_gaugeTargetCeiling,
    gaugeTargetFloor: LYRA_DEFAULT_gaugeTargetFloor,
    gaugeThresholds: LYRA_DEFAULT_gaugeThresholds,
    gaugeUncertain: LYRA_DEFAULT_gaugeUncertain,
    gaugeValueLabel: LYRA_DEFAULT_gaugeValueLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, contextualSizes, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    showThresholds: 'withThresholds',
  };

  static override get observedAttributes(): string[] {
    return [...new Set([...super.observedAttributes, 'role', 'aria-valuetext', 'aria-description'])];
  }

  /** The measured value, clamped to the range for the visual fill. */
  @property({ converter: blankNumberConverter(0) }) value = 0;
  /** Inclusive lower bound of the measured range. */
  @property({ converter: blankNumberConverter(0) }) min = 0;
  /** Inclusive upper bound of the measured range. */
  @property({ converter: blankNumberConverter(100) }) max = 100;
  /** Visual geometry. Named `shape` because this Lyra-original component is not a native input. */
  @property({ reflect: true, converter: GAUGE_SHAPE })
  shape: GaugeShape = 'radial';
  #size?: LyraSize;

  /** Density tier on the library's one size ladder, in either spelling — `2xs`/`xs`/`s`/`m`/`l`/
   *  `xl`, or Web Awesome's and Shoelace's `small`/`medium`/`large`. Opt-in: with no size the
   *  gauge keeps the ambient text size it inherits and the em-based frame it has always drawn, so
   *  existing markup renders unchanged. A tier scales the frame, stroke geometry and both captions
   *  together, because the whole box is expressed in em and the tier sets the host font size.
   *  Unsupported values normalize to the omitted state and remove the attribute. */
  @property({ reflect: true, converter: optionalSizeConverter })
  get size(): LyraSize | undefined {
    return this.#size;
  }
  set size(next: LyraSize | undefined) {
    writeOptionalSize(this, this.#size, next, (value) => { this.#size = value; });
  }
  /** Optional visible label. Attribute removal omits the SVG label and restores the localized
   * gauge name unless an author supplied aria-label, and the property is empty again. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Displayed/announced value text, e.g. `'72°F'` for a raw `value` of `72`.
   * An empty string is treated the same as unset and falls back to the numeric `value`. */
  @property({ attribute: 'value-text', converter: optionalStringConverter }) valueText?: string;
  /** Hatches the filled stroke and announces that the reading is uncertain. */
  @property({ type: Boolean, reflect: true }) uncertain = false;
  /** Omits the decorative `part="value"` caption. The accessible value -- `aria-valuenow`/
   *  `aria-valuetext` and the host's computed accessible name -- comes from `value`/`valueText`
   *  directly and stays correct either way, since the caption itself is always `aria-hidden`.
   *  Unlike a progress indicator, a gauge's whole purpose is showing the reading it announces, so
   *  hiding the caption is the opt-out rather than the opt-in. Deliberately not reflected: nothing
   *  styles or queries it. */
  @property({ type: Boolean, attribute: 'without-value' }) withoutValue = false;
  /** Semantic palette for the fill, read from the library's shared semantic-tone vocabulary
   *  (the same one `<lr-progress-bar>` uses). This is the fallback color: whenever `thresholds`
   *  is non-empty and `value` matches at least one entry, the matching entry's variant wins
   *  instead. */
  @property({ reflect: true, converter: GAUGE_VARIANT })
  variant: LyraProgressVariant = 'brand';
  /** Value-to-variant color mapping. The LAST entry (after sorting by `at`, regardless of
   *  authored order) whose `at` is `<=` the current `value` wins; an entry whose `at` is not a
   *  finite number never matches. Leaving this at its default empty array, or leaving `value`
   *  below every entry's `at`, renders with `variant` instead. See {@linkcode LyraGaugeThreshold}
   *  for the higher-is-worse/higher-is-better example pair this single rule supports. */
  @property({ attribute: false }) thresholds: readonly LyraGaugeThreshold[] = [];
  /** Shows a tick at each distinct in-range threshold on the linear track. Past 100 distinct
   *  in-range thresholds the ticks and their announcement are omitted rather than half-drawn. */
  @property({ type: Boolean, attribute: 'with-thresholds', reflect: true }) withThresholds = false;
  /**
   * Shows a tick at each distinct in-range threshold on the linear track.
   * @deprecated Use `with-thresholds` (`withThresholds`) instead.
   */
  @property({ type: Boolean, attribute: 'show-thresholds' }) showThresholds = false;
  /** Optional target mark on the linear track. A finite value within the track's range is
   * required. Blank attributes and out-of-range values omit the mark. */
  @property({ converter: blankNumberConverter(undefined) }) target?: number;
  /** Describes the target as a reference value, inclusive lower bound, or inclusive upper bound.
   * This does not change the gauge range, fill, or threshold selection. */
  @property({
    attribute: 'target-kind',
    converter: literalSetConverter(['neutral', 'floor', 'ceiling'], 'neutral'),
  })
  targetKind: GaugeTargetKind = 'neutral';

  // `label` supplies the default meter name, but an author-provided host
  // `aria-label` must win. Track the value last applied by the component so
  // later label updates remain distinguishable from author attribute edits.
  #appliedAriaLabel: string | null = null;
  #explicitAriaLabel: string | null = null;
  #authorRole: string | null = null;
  #syncingGeneratedRole = false;
  #authorValueText: string | null = null;
  #authorDescription: string | null = null;
  #syncingAriaText = false;
  #serverRendered = false;
  #visibleThresholds = NO_THRESHOLDS;
  #visibleTarget?: number;
  #marksText = '';
  #uncertaintyText = '';
  @state() private labelFit?: CaptionFit;
  @state() private valueFit?: CaptionFit;
  #hasObservedSize = false;
  readonly #fitFrame = new OwnedFrame(this);
  #pendingObservedWidth?: number;
  /** Owner-realm observer, so an adopted gauge re-arms in its new document's realm. */
  readonly #captionObserver = new OwnedResizeObserver(this, (entries) => {
    this.#hasObservedSize = true;
    let hostWidth: number | undefined;
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i]!.target === this) {
        hostWidth = entries[i]!.contentBoxSize?.[0]?.inlineSize ?? entries[i]!.contentRect.width;
        break;
      }
    }
    if (this.#captionsAlreadyFit(hostWidth)) return;
    this.#pendingObservedWidth = hostWidth;
    if (!this.#fitFrame.pending) {
      this.#fitFrame.schedule(() => {
        const width = this.#pendingObservedWidth;
        this.#pendingObservedWidth = undefined;
        this.#fitCaptions(width);
      });
    }
  });
  #observedCaptions: SVGTextElement[] = [];

  override connectedCallback(): void {
    this.#serverRendered ||= !this.hasUpdated && this.shadowRoot !== null;
    super.connectedCallback();
    if (this.hasUpdated) this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.#fitFrame.cancel();
    this.#pendingObservedWidth = undefined;
    this.#captionObserver.clear();
    this.#observedCaptions = [];
    this.#hasObservedSize = false;
    super.disconnectedCallback();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.isConnected) return;
    // Without a label's second line: its first one is measured for both. They are two elements
    // because WebKit sets the lines of one right-to-left text side by side.
    const captions = Array.from(this.renderRoot.querySelectorAll<SVGTextElement>('text[part]:not([dy])'));
    if (captions.length !== this.#observedCaptions.length || captions.some((text, i) => text !== this.#observedCaptions[i])) {
      this.#observedCaptions = captions;
      this.#captionObserver.clear();
      if (captions.length) {
        this.#captionObserver.observe(this);
        for (const text of captions) this.#captionObserver.observe(text);
      }
    }
    if (!captions.length) return;
    // A radial or ring caption is fitted on its own, so the update that only applied a fit result
    // has nothing left to refit; linear captions share the track and refit against each other.
    const onlyFitChanged = changed.size > 0 &&
      [...changed.keys()].every((key) => key === 'valueFit' || key === 'labelFit');
    if (onlyFitChanged && this.shape !== 'linear') return;
    // On first connect, let the freshly armed ResizeObserver deliver the post-layout measurement
    // when no label or value caption needs immediate hydration fitting.
    if (!this.#hasObservedSize && this.#captionObserver.active && !normalizeLabel(this.label) && !this.#displayText) {
      return;
    }
    queueMicrotask(() => this.#fitCaptions());
  }

  /** Read-only check used inside ResizeObserver delivery to skip probe DOM mutations when captions already fit. */
  #captionsAlreadyFit(observedHostWidth?: number): boolean {
    if (!this.isConnected || observedHostWidth === undefined) return false;
    if (observedHostWidth <= 0) return true;
    const { shape } = this;
    const round = shape !== 'linear';
    for (const caption of this.#observedCaptions) {
      if (typeof caption.getBBox !== 'function') continue;
      const isValue = caption.getAttribute('part') === 'value';
      const source = this.#captionText(isValue);
      let available = observedHostWidth;
      if (!round && this.#observedCaptions.length > 1) {
        const other = this.#observedCaptions.find(text => text !== caption)!;
        const otherSource = this.#captionText(!isValue);
        const otherBox = measureBBox(other);
        const reserved = otherBox === null
          ? 0
          : other.textContent === otherSource ? Math.min(observedHostWidth / 2, otherBox.width) : observedHostWidth / 2;
        available = Math.max(0, observedHostWidth - reserved - 2);
      }
      const previous = isValue ? this.valueFit : this.labelFit;
      const targetY = isValue ? VALUE_Y : LABEL_Y;
      const liveMatchesResting =
        caption.textContent === source &&
        !caption.hasAttribute('data-compact') &&
        (!round || caption.getAttribute('y') === String(targetY)) &&
        (isValue || this.labelFit?.rest === undefined);
      if (!liveMatchesResting) return false;
      if (
        previous !== undefined &&
        !(previous.source === source && previous.shape === shape && previous.display === source &&
          previous.rest === undefined && !previous.compact)
      ) {
        return false;
      }
      if (!source) continue;
      const liveBox = measureBBox(caption);
      if (liveBox === null) continue;
      if (!captionBoxFits(liveBox, round, available)) return false;
    }
    return true;
  }

  /** The full text of the value caption or of the label caption. */
  #captionText(isValue: boolean): string {
    return isValue ? this.#displayText : normalizeLabel(this.label) ?? '';
  }

  #fitCaptions(observedHostWidth?: number): void {
    if (!this.isConnected) return;
    let width: number;
    if (observedHostWidth !== undefined) {
      if (observedHostWidth <= 0) return;
      width = observedHostWidth;
    } else {
      if (!this.getClientRects().length) return;
      width = this.#observedCaptions[0]?.ownerSVGElement?.getBoundingClientRect().width ?? 0;
    }
    const { shape } = this;
    const round = shape !== 'linear';
    // Inside an arc the label comes first in the template: its lines decide where the value sits.
    let raised = false;
    for (const caption of this.#observedCaptions) {
      if (typeof caption.getBBox !== 'function') continue;
      const isValue = caption.getAttribute('part') === 'value';
      const source = this.#captionText(isValue);
      let available = width;
      if (!round && this.#observedCaptions.length > 1) {
        const other = this.#observedCaptions.find(text => text !== caption)!;
        const otherSource = this.#captionText(!isValue);
        const otherBox = measureBBox(other);
        const reserved = otherBox === null
          ? 0
          : other.textContent === otherSource ? Math.min(width / 2, otherBox.width) : width / 2;
        available = Math.max(0, width - reserved - 2);
      }
      const previous = isValue ? this.valueFit : this.labelFit;
      const targetY = isValue ? (raised ? RAISED_VALUE_Y : VALUE_Y) : LABEL_Y;
      // Fast path: if the live caption already renders the un-abbreviated resting text at the
      // target position, measure it directly with zero probe clone/insertion/removal DOM churn.
      const liveMatchesResting =
        caption.textContent === source &&
        !caption.hasAttribute('data-compact') &&
        (!round || caption.getAttribute('y') === String(targetY)) &&
        (isValue || this.labelFit?.rest === undefined);
      if (liveMatchesResting) {
        if (!source) {
          if (
            previous !== undefined &&
            (previous.source !== source ||
              previous.shape !== shape ||
              previous.display !== source ||
              previous.rest !== undefined ||
              previous.compact)
          ) {
            if (isValue) this.valueFit = { source, shape, display: source, compact: false };
            else this.labelFit = { source, shape, display: source, compact: false };
          }
          continue;
        }
        const liveBox = measureBBox(caption);
        if (liveBox === null) continue;
        if (captionBoxFits(liveBox, round, available)) {
          if (
            previous === undefined ||
            (previous.source === source && previous.shape === shape && previous.display === source &&
              previous.rest === undefined && !previous.compact)
          ) {
            continue;
          }
          if (isValue) this.valueFit = { source, shape, display: source, compact: false };
          else this.labelFit = { source, shape, display: source, compact: false };
          continue;
        }
      }
      const probe = caption.cloneNode(false) as SVGTextElement;
      const place = (y: number, dy: string): void => {
        if (!round) return;
        probe.setAttribute('y', `${y}`);
        probe.setAttribute('dy', dy);
      };
      probe.setAttribute('visibility', 'hidden');
      caption.after(probe);
      let display = source;
      let rest: string | undefined;
      let compact = false;
      let unmeasurable = false;
      probe.removeAttribute('data-compact');
      try {
        const fits = (value: string): boolean => {
          probe.textContent = value;
          const box = measureBBox(probe);
          if (box === null) {
            unmeasurable = true;
            return false;
          }
          return captionBoxFits(box, round, available);
        };
        /** `text`, or as much of it as fits before an ellipsis. */
        const shorten = (text: string): string => {
          if (fits(text)) return text;
          if (!fits('…')) return '';
          const segments = Array.from(getSegmenter(this.effectiveLocale, { granularity: 'grapheme' }).segment(text), entry => entry.segment);
          let shortened = '…';
          // Zero kept segments is the bare ellipsis already measured above.
          let low = 1;
          let high = segments.length;
          while (low < high && !unmeasurable) {
            const mid = Math.floor((low + high) / 2);
            const candidate = segments.slice(0, mid).join('') + '…';
            if (fits(candidate)) { shortened = candidate; low = mid + 1; }
            else high = mid;
          }
          return shortened;
        };
        place(targetY, '0');
        if (source && !fits(source)) {
          let end = 0;
          if (round && isValue) {
            probe.setAttribute('data-compact', '');
            compact = true;
          } else if (round) {
            // The first line takes as many whole words as it holds.
            place(RAISED_LABEL_Y, '0');
            for (let at = source.indexOf(' '); at > 0 && fits(source.slice(0, at)); at = source.indexOf(' ', at + 1)) end = at;
            place(RAISED_LABEL_Y, '1em');
            rest = end ? shorten(source.slice(end + 1)) || undefined : undefined;
            if (!rest) place(LABEL_Y, '0');
          }
          raised = rest !== undefined;
          display = raised ? source.slice(0, end) : shorten(source);
        }
      } finally {
        probe.remove();
      }
      if (unmeasurable) continue;
      if (
        previous?.source === source && previous.shape === shape && previous.display === display &&
        previous.rest === rest && previous.compact === compact
      ) continue;
      if (isValue) this.valueFit = { source, shape, display, compact };
      else this.labelFit = { source, shape, display, compact, rest };
    }
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null
  ): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'aria-valuetext' || name === 'aria-description') {
      if (this.#syncingAriaText) return;
      if (name === 'aria-valuetext') this.#authorValueText = value;
      else this.#authorDescription = value;
      this.requestUpdate();
      return;
    }
    if (name !== 'role' || oldValue === value || this.#syncingGeneratedRole) return;
    // Upgrade can deliver the server role before connection. A client root created by
    // connectedCallback, however, says nothing about who wrote the role.
    if (!this.hasUpdated && this.hydratingServerShadow !== false && this.shadowRoot &&
        (value === 'meter' || value === 'img')) return;
    this.#authorRole = value;
    this.requestUpdate();
  }

  // Normalizes a reversed min > max domain by swapping lo/hi, but only once
  // both bounds are finite -- shared by `ratio` (fill geometry) and
  // `willUpdate` (aria-value* trio) so the two can never silently diverge.
  get #domain(): { lo: number; hi: number } {
    const min = finiteNumber(this.min, 0);
    const max = finiteNumber(this.max, 100);
    return { lo: Math.min(min, max), hi: Math.max(min, max) };
  }

  get #ratio(): number {
    if (!Number.isFinite(this.value)) return 0;
    const { lo, hi } = this.#domain;
    return finiteRatio(this.value, lo, hi);
  }

  #updateThresholds(lo: number, hi: number): LyraProgressVariant {
    const boundaries = this.shape === 'linear' && this.withThresholds && lo !== hi
      ? new Set<number>()
      : undefined;
    const matched = resolveThresholdVariant(this.thresholds, this.value, this.variant,
      boundaries && ((at) => { if (at >= lo && at <= hi) boundaries.add(at); }));
    this.#visibleThresholds = boundaries && boundaries.size <= MAX_THRESHOLD_TICKS
      ? [...boundaries].sort((a, b) => a - b)
      : NO_THRESHOLDS;
    return matched;
  }

  #formatNumber(value: number): string {
    return this.formatLocaleNumber(value, { maximumFractionDigits: chartValueFractionDigits(value) });
  }

  #joinText(parts: string[]): string {
    const items = parts.filter(Boolean);
    return items.length < 2
      ? items[0] ?? ''
      : getListFormat(this.effectiveLocale, { type: 'unit' }).format(items);
  }

  #referenceText(): string {
    const parts: string[] = [];
    if (this.#visibleTarget !== undefined) {
      parts.push(this.localize(
        this.targetKind === 'floor'
          ? 'gaugeTargetFloor'
          : this.targetKind === 'ceiling' ? 'gaugeTargetCeiling' : 'gaugeTarget',
        undefined,
        { target: this.#formatNumber(this.#visibleTarget) },
      ));
    }
    if (this.#visibleThresholds.length) {
      const thresholds = getListFormat(this.effectiveLocale).format(
        this.#visibleThresholds.map((value) => this.#formatNumber(value)),
      );
      parts.push(this.localize('gaugeThresholds', undefined, { thresholds }));
    }
    return this.#joinText(parts);
  }

  /** The text rendered/announced for the current value: `valueText` when set,
   * else the numeric `value`, blanked (like the ARIA attributes and fill) when
   * `value` is non-finite (NaN/undefined/Infinity/-Infinity). */
  get #displayText(): string {
    return this.valueText || (Number.isFinite(this.value) ? this.#formatNumber(this.value) : '');
  }

  #captionTooltip(
    fullText: string,
    renderedText: string,
    renderedLabel: string,
    context = '',
  ): string {
    const label = normalizeLabel(this.label) ?? '';
    if (!context && renderedText === fullText && renderedLabel === label) return '';
    const caption = label && fullText
      ? this.localize('gaugeValueLabel', undefined, { label, value: fullText })
      : label || fullText;
    return context ? this.#joinText([caption, context]) : caption;
  }

  #updateAriaText(finiteTrio: boolean): void {
    const valueText = finiteTrio
      ? this.valueText || (this.#marksText ? this.#joinText([this.#displayText, this.#marksText]) : null)
      : null;
    if (!this.hasUpdated) {
      this.#authorValueText = this.#readAuthoredAriaText('aria-valuetext');
      this.#authorDescription = this.#readAuthoredAriaText('aria-description');
    }
    // Describe reference marks separately when a caller supplies the reading.
    const description = (!finiteTrio || this.#authorValueText !== null || this.valueText)
      ? this.#marksText || null
      : null;
    const reading = this.#authorValueText ?? valueText;
    const details = this.#authorDescription ?? description;
    const announcedValue = this.#uncertaintyText && finiteTrio
      ? this.#joinText([reading || this.#displayText, this.#uncertaintyText])
      : reading;
    const announcedDescription = this.#uncertaintyText && !finiteTrio
      ? this.#joinText([details ?? '', this.#uncertaintyText])
      : details;
    this.#syncingAriaText = true;
    try {
      this.#writeAriaText('aria-valuetext', announcedValue, this.#authorValueText);
      this.#writeAriaText('aria-description', announcedDescription, this.#authorDescription);
    } finally {
      this.#syncingAriaText = false;
    }
  }

  // SSR records generated text so hydration can distinguish an override with identical wording.
  #readAuthoredAriaText(name: GaugeAriaText): string | null {
    const current = this.getAttribute(name);
    const marker = `data-lr-gauge-generated-${name}`;
    const authored = this.getAttribute(`${marker}-author`);
    const generated = this.getAttribute(marker);
    if (authored !== null) this.removeAttribute(`${marker}-author`);
    if (generated !== null) this.removeAttribute(marker);
    return current === generated ? authored : current;
  }

  #writeAriaText(name: GaugeAriaText, text: string | null, authored: string | null): void {
    if (this.getAttribute(name) === text) return;
    if (text === null) this.removeAttribute(name);
    else {
      this.setAttribute(name, text);
      if (isServer) {
        const marker = `data-lr-gauge-generated-${name}`;
        this.setAttribute(marker, text);
        if (authored !== null) this.setAttribute(`${marker}-author`, authored);
      }
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Normalize a reversed min > max domain the same way `ratio` does, so the
    // announced aria-value* trio always agrees with the visual fill instead
    // of aria-valuenow pinning to one bound regardless of `value` (and
    // aria-valuemin/valuemax reporting an inverted, invalid ARIA range).
    const { lo, hi } = this.#domain;
    // Resolve the fill color without rewriting the public variant.
    this.setAttribute('data-effective-variant', this.#updateThresholds(lo, hi));
    const target = finiteRange(this.target ?? Number.NaN, lo, lo, hi);
    // Omit a target that would need clamping to fit on the track.
    this.#visibleTarget = this.shape === 'linear' && lo !== hi && target === this.target
      ? target
      : undefined;
    this.#marksText = this.#visibleTarget !== undefined || this.#visibleThresholds.length
      ? this.#referenceText()
      : '';
    this.#uncertaintyText = this.uncertain ? this.localize('gaugeUncertain') : '';
    const finiteTrio =
      Number.isFinite(this.value) && Number.isFinite(lo) && Number.isFinite(hi) && lo !== hi;
    if (this.#authorRole === null) {
      this.#syncingGeneratedRole = true;
      try {
        this.setAttribute('role', finiteTrio ? 'meter' : 'img');
      } finally {
        this.#syncingGeneratedRole = false;
      }
    }
    if (finiteTrio) {
      const clamped = Math.min(hi, Math.max(lo, this.value));
      this.setAttribute('aria-valuenow', String(clamped));
      this.setAttribute('aria-valuemin', String(lo));
      this.setAttribute('aria-valuemax', String(hi));
    } else {
      this.removeAttribute('aria-valuenow');
      this.removeAttribute('aria-valuemin');
      this.removeAttribute('aria-valuemax');
    }
    const defaultName = normalizeLabel(this.label) ?? this.localize('gaugeLabel');
    const fallbackValueLabel =
      this.#displayText && (!Number.isFinite(this.value) || lo === hi)
        ? this.localize('gaugeValueLabel', undefined, {
            label: defaultName,
            value: this.#displayText,
          })
        : defaultName;
    const currentAriaLabel = this.getAttribute('aria-label');
    // A server-rendered name equal to the generated one is this component's own output.
    if (!this.hasUpdated && this.#serverRendered && currentAriaLabel === (finiteTrio ? defaultName : fallbackValueLabel)) {
      this.#appliedAriaLabel = currentAriaLabel;
    }
    if (currentAriaLabel !== this.#appliedAriaLabel) {
      this.#explicitAriaLabel = currentAriaLabel;
    }
    // Truthiness, not the presence test (`hostAriaLabel()`) the rest of the library uses to keep an
    // explicit `aria-label=""` meaning "no accessible name" -- and deliberately so. Everywhere else
    // the authored label is copied onto a node INSIDE the shadow root, so honouring an empty one
    // still leaves the host itself as the author's own naming surface. Here the name is written back
    // onto the host, which is the same element carrying role="meter" (or role="img" while the
    // value trio is non-finite). Both are name-required roles, so an empty label would not suppress
    // a redundant second name, it would publish an unnamed meter -- strictly worse for a screen
    // reader than a generic one, and with no other element left to carry the name. Suppressing the
    // gauge entirely is `aria-hidden="true"` on the host, which this method never touches.
    // A whitespace-only label is no name either, so it falls back like an empty one.
    const nextAriaLabel =
      normalizeLabel(this.#explicitAriaLabel) ??
      (finiteTrio ? defaultName : fallbackValueLabel);
    this.setAttribute('aria-label', nextAriaLabel);
    this.#appliedAriaLabel = nextAriaLabel;
    this.#updateAriaText(finiteTrio);
  }

  private renderUncertainPattern(): TemplateResult | typeof nothing {
    if (!this.uncertain) return nothing;
    const size = UNCERTAIN_PATTERN_SIZE;
    return svg`<defs>
      <pattern id="gauge-uncertain-pattern" width=${size} height=${size}
        patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path class="uncertain-stripe" d=${`M 0 ${size / 2} H ${size}`}></path>
      </pattern>
    </defs>`;
  }

  /** The filled stroke, with the same stroke in stripes over it while the reading is uncertain. */
  #hatched(stroke: (hatch: boolean) => TemplateResult): readonly TemplateResult[] {
    return this.uncertain ? [stroke(false), stroke(true)] : [stroke(false)];
  }

  /** The label as last measured, or bounded to `limit` characters until it is. */
  #fittedLabel(limit: number): Pick<CaptionFit, 'display' | 'rest'> {
    const source = normalizeLabel(this.label) ?? '';
    return this.labelFit?.source === source && this.labelFit.shape === this.shape
      ? this.labelFit : { display: abbreviateSvgText(source, limit) };
  }

  #fittedValue(fullText: string, limit: number): string {
    return this.valueFit?.source === fullText && this.valueFit.shape === this.shape
      ? this.valueFit.display : abbreviateSvgText(fullText, limit);
  }

  /** Tooltip, hatch pattern and centered captions shared by the radial and ring shapes, which
   *  differ only in their track/fill geometry. */
  private renderRoundGauge(
    track: TemplateResult,
    fill: (dashLength: number, hatch: boolean) => TemplateResult,
    dashLength: number,
  ): TemplateResult {
    const fullText = this.#displayText;
    const text = this.#fittedValue(fullText, RADIAL_VALUE_CHARACTERS);
    const { display: label, rest } = this.#fittedLabel(RADIAL_LABEL_CHARACTERS);
    const tooltip = this.#captionTooltip(fullText, text, rest ? `${label} ${rest}` : label, this.#uncertaintyText);
    const compact = this.valueFit?.source === fullText && this.valueFit.shape === this.shape && this.valueFit.compact;
    return html`<svg
      part="base"
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      ${tooltip ? nativeSvgTitle(tooltip) : nothing}
      ${this.renderUncertainPattern()}
      ${track}
      ${this.#hatched((hatch) => fill(dashLength * (1 - this.#ratio), hatch))}
      ${normalizeLabel(this.label)
        ? svg`<text
            part="label"
            x=${CENTER}
            y=${rest ? RAISED_LABEL_Y : LABEL_Y}
            aria-hidden="true"
          >${label}</text>`
        : nothing}
      ${rest
        ? svg`<text
            part="label"
            x=${CENTER}
            y=${RAISED_LABEL_Y}
            dy="1em"
            aria-hidden="true"
          >${rest}</text>`
        : nothing}
      ${!this.withoutValue
        ? svg`<text
            part="value"
            ?data-compact=${compact}
            x=${CENTER}
            y=${rest ? RAISED_VALUE_Y : VALUE_Y}
            aria-hidden="true"
          >${text}</text>`
        : nothing}
    </svg>`;
  }

  private renderRadial(): TemplateResult {
    // Dashoffset counts down from the full arc length (nothing revealed) to 0
    // (whole sweep revealed) as ratio goes 0 -> 1 — the classic "draw an SVG
    // path" technique, which transitions smoothly via plain CSS.
    return this.renderRoundGauge(
      svg`<path part="track" stroke-width=${STROKE} d=${RADIAL_ARC_D}></path>`,
      (dashoffset, hatch) => svg`<path
        part=${hatch ? nothing : 'fill'}
        class=${hatch ? 'uncertain-hatch' : nothing}
        stroke-width=${STROKE}
        d=${RADIAL_ARC_D}
        stroke-dasharray=${RADIAL_ARC_LENGTH}
        stroke-dashoffset=${dashoffset}
      ></path>`,
      RADIAL_ARC_LENGTH,
    );
  }

  private renderLinear(): TemplateResult {
    const fullText = this.#displayText;
    const text = this.#fittedValue(fullText, LINEAR_VALUE_CHARACTERS);
    const label = this.#fittedLabel(LINEAR_LABEL_CHARACTERS).display;
    const tooltip = this.#captionTooltip(
      fullText, text, label, this.#joinText([this.#marksText, this.#uncertaintyText]),
    );
    const dashoffset = LINEAR_LENGTH * (1 - this.#ratio);
    // Under RTL the meter must still visually fill and read in the same
    // start-to-end order as the surrounding text, so the physical x=0/x=100
    // endpoints swap roles -- the same physical-vs-logical horizontal concern
    // `<lr-slider>` resolves via `effectiveDirection`/`isRtl()` for its own
    // track. (The radial variant's arc-sweep math is exempt geometry.)
    const rtl = this.effectiveDirection === 'rtl';
    const startX = rtl ? LINEAR_LENGTH : 0;
    const endX = rtl ? 0 : LINEAR_LENGTH;
    const hasMarks = this.#visibleTarget !== undefined || this.#visibleThresholds.length > 0;
    return html`<svg
      part="base"
      aria-hidden="true"
    >
      ${tooltip ? nativeSvgTitle(tooltip) : nothing}
      <svg width="100%" height="100%" viewBox="0 0 100 20" preserveAspectRatio="none"
        class=${hasMarks ? 'track-with-marks' : nothing}>
        ${this.renderUncertainPattern()}
        <line part="track" x1=${startX} y1=${LINEAR_BAR_Y} x2=${endX} y2=${LINEAR_BAR_Y} stroke-width=${LINEAR_STROKE}></line>
        ${this.#hatched((hatch) => svg`<line
          part=${hatch ? nothing : 'fill'}
          class=${hatch ? 'uncertain-hatch' : nothing}
          x1=${startX}
          y1=${LINEAR_BAR_Y}
          x2=${endX}
          y2=${LINEAR_BAR_Y}
          stroke-width=${LINEAR_STROKE}
          stroke-dasharray=${LINEAR_LENGTH}
          stroke-dashoffset=${dashoffset}
        ></line>`)}
        ${hasMarks ? this.renderLinearMarks(startX, endX) : nothing}
      </svg>
      ${normalizeLabel(this.label)
        ? svg`<text
            part="label"
            x=${startX}%
            y=${LINEAR_TEXT_Y}
            aria-hidden="true"
          >${label}</text>`
        : nothing}
      ${!this.withoutValue
        ? svg`<text
            part="value"
            x=${endX}%
            y=${LINEAR_TEXT_Y}
            aria-hidden="true"
          >${text}</text>`
        : nothing}
    </svg>`;
  }

  private renderLinearMarks(startX: number, endX: number): TemplateResult {
    const { lo, hi } = this.#domain;
    const position = (value: number) => startX + (endX - startX) * finiteRatio(value, lo, hi);
    const targetX = this.#visibleTarget === undefined ? undefined : position(this.#visibleTarget);
    return svg`
      ${this.#visibleThresholds.map((value) => {
        const x = position(value);
        return svg`<line part="threshold" x1=${x} y1=${LINEAR_TICK_TOP}
          x2=${x} y2=${LINEAR_TICK_BOTTOM} vector-effect="non-scaling-stroke"></line>`;
      })}
      ${targetX === undefined ? nothing : svg`
        <line class="target-outline" x1=${targetX} y1=${LINEAR_TARGET_TOP}
          x2=${targetX} y2=${LINEAR_TARGET_BOTTOM} vector-effect="non-scaling-stroke"></line>
        <line part="target" x1=${targetX} y1=${LINEAR_TARGET_TOP}
          x2=${targetX} y2=${LINEAR_TARGET_BOTTOM} vector-effect="non-scaling-stroke"></line>
      `}
    `;
  }

  private renderRing(): TemplateResult {
    return this.renderRoundGauge(
      svg`<circle part="track" cx=${CENTER} cy=${CENTER} r=${RADIUS} stroke-width=${STROKE}></circle>`,
      (dashoffset, hatch) => svg`<circle
        part=${hatch ? nothing : 'fill'}
        class=${hatch ? 'uncertain-hatch' : nothing}
        cx=${CENTER}
        cy=${CENTER}
        r=${RADIUS}
        stroke-width=${STROKE}
        stroke-dasharray=${RING_CIRCUMFERENCE}
        stroke-dashoffset=${dashoffset}
        transform="rotate(-90 50 50)"
      ></circle>`,
      RING_CIRCUMFERENCE,
    );
  }

  override render(): TemplateResult {
    if (this.shape === 'linear') return this.renderLinear();
    if (this.shape === 'ring') return this.renderRing();
    return this.renderRadial();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-gauge': LyraGauge;
  }
}
