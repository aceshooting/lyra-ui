import { preparedDataChanged } from '../../../internal/chart-prepared-property.js';
import { html, nothing, svg, type TemplateResult, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { prepareSparklineSeries, type PreparedChartSeries } from '../../../internal/chart-prepared-series.js';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
export type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { nextId } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { chartValueFractionDigits, formatChartValue } from '../../../internal/chart-number-format.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { finiteNumber, finiteRatio } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { readOwnArrayLength } from '../../../internal/data-descriptors.js';
import { LYRA_CONTEXT_UPDATE, requestContextUpdate } from '../../../internal/context-update.js';
import { invalidateLyraLocaleCache } from '../../../internal/localization-runtime.js';
import { styles } from './sparkline.styles.js';
import { blankNumberConverter, literalSetConverter, normalizedOptionalProperty, optionalLiteralSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { setCustomState } from '../../../internal/custom-states.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_trendOf } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chartPreparedSummary, LYRA_DEFAULT_chartPreparedUnavailable, LYRA_DEFAULT_chartSummary, LYRA_DEFAULT_chartSummarySeparator, LYRA_DEFAULT_chartTrendDecreasing, LYRA_DEFAULT_chartTrendFlat, LYRA_DEFAULT_chartTrendIncreasing, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const VIEW = 100;
const MAX_POINTS = 500;
/** Bar counts above this threshold merge into a single SVG `<path part="bar">` to avoid O(N) DOM nodes. */
const SINGLE_PATH_BAR_THRESHOLD = 64;
/** Longest `values` length scanned index by index; longer (typically sparse) arrays are scanned by
 * their present index keys instead, so a huge declared length never drives the loop. */
const MAX_DENSE_SCAN = 1_000_000;
/** Upper bound on present index keys visited when scanning an array longer than the dense limit. */
const MAX_KEY_SCAN = 1_000_000;

type NumericTypedArray =
  | Float64Array
  | Float32Array
  | Int32Array
  | Uint32Array
  | Int16Array
  | Uint16Array
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray;

const NON_NUMERIC_BUFFER_VIEW_TAGS = new Set([
  '[object DataView]',
  '[object BigInt64Array]',
  '[object BigUint64Array]',
]);

function isNumericTypedArray(value: unknown): value is NumericTypedArray {
  if (!ArrayBuffer.isView(value)) return false;
  try {
    return !NON_NUMERIC_BUFFER_VIEW_TAGS.has(Object.prototype.toString.call(value));
  } catch {
    return false;
  }
}

/** An own data element of a caller array, without invoking accessors or inherited values. Large
 *  lists are read on every change, so this asks for the descriptor directly and by number. */
function ownSample(values: object, key: string | number): number {
  try {
    const value: unknown = Object.getOwnPropertyDescriptor(values, key)?.value;
    return typeof value === 'number' ? value : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

/** Visits own finite-candidate samples of caller data in ascending index order with bounded work.
 * Revoked proxies, throwing traps, accessors, holes and inherited elements are skipped. */
function scanValues(values: object, length: number, visit: (value: number, index: number) => void): void {
  if (isNumericTypedArray(values)) {
    const bound = Math.min(values.length, MAX_DENSE_SCAN);
    for (let index = 0; index < bound; index++) visit(values[index]!, index);
    return;
  }
  if (length <= MAX_DENSE_SCAN) {
    for (let index = 0; index < length; index++) visit(ownSample(values, index), index);
    return;
  }
  let previous = -1;
  let visited = 0;
  try {
    for (const key in values) {
      if (++visited > MAX_KEY_SCAN) break;
      const index = Number(key);
      if (!Number.isInteger(index) || index <= previous || index >= length || String(index) !== key) continue;
      previous = index;
      visit(ownSample(values, key), index);
    }
  } catch { /* A hostile enumeration trap ends the scan with the samples already admitted. */ }
}

/** Fill treatment under the sparkline trend line. */
export type LyraSparklineFillStyle = 'gradient' | 'line' | 'solid';
/** @deprecated Use `LyraSparklineFillStyle`. */
export type LyraSparklineAppearance = LyraSparklineFillStyle;
export type LyraSparklineCurve = 'linear' | 'natural' | 'step';
export type LyraSparklineTrend = 'positive' | 'negative' | 'neutral';
/** Geometry used to plot each sample. */
export type LyraSparklineMark = 'line' | 'bar';

const SPARKLINE_FILL_STYLE = literalSetConverter<LyraSparklineFillStyle>(['gradient', 'line', 'solid'], 'solid');
const SPARKLINE_CURVE = literalSetConverter<LyraSparklineCurve>(['linear', 'natural', 'step'], 'linear');
const SPARKLINE_TREND = optionalLiteralSetConverter<LyraSparklineTrend>(['positive', 'negative', 'neutral']);

interface SparklineSample {
  readonly values: readonly number[];
  readonly positions: readonly number[] | undefined;
  readonly count: number;
  readonly min: number;
  readonly max: number;
}

/** Keeps endpoints and each source bucket's extrema, with no full filtered input copy. */
function sampleValues(data: string, values: unknown): SparklineSample {
  const text = data.trim();
  const typed = !text && isNumericTypedArray(values) ? values : undefined;
  const array = !text && !typed && isRuntimeArray(values) ? values : undefined;
  const length = text ? text.length : typed ? typed.length : array ? readOwnArrayLength(array) ?? 0 : 0;
  if (!text && length <= MAX_POINTS) {
    if (typed) {
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      let allFinite = true;
      for (let i = 0; i < length; i++) {
        const value = typed[i]!;
        if (!Number.isFinite(value)) {
          allFinite = false;
          break;
        }
        if (value < min) min = value;
        if (value > max) max = value;
      }
      if (allFinite) {
        return {
          values: typed as unknown as readonly number[],
          positions: undefined,
          count: length,
          min: length ? min : 0,
          max: length ? max : 0,
        };
      }
    } else if (array) {
      // Rendering reads the copy, so a list that fails on a later read cannot break it.
      const copy: number[] = [];
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < length; i++) {
        const entry = ownSample(array, i);
        if (!Number.isFinite(entry)) continue;
        if (entry < min) min = entry;
        if (entry > max) max = entry;
        copy.push(entry);
      }
      return {
        values: copy,
        positions: undefined,
        count: copy.length,
        min: copy.length ? min : 0,
        max: copy.length ? max : 0,
      };
    }
  }
  const bucketCount = (MAX_POINTS - 2) / 2;
  const denom = Math.max(1, length);
  const scale = bucketCount / denom;
  const smallValues: number[] = [];
  const smallPositions: number[] = [];
  const mayDecimate = length > MAX_POINTS;
  const bucketHas = mayDecimate ? new Uint8Array(bucketCount) : undefined;
  const bucketMinVal = mayDecimate ? new Float64Array(bucketCount) : undefined;
  const bucketMinIdx = mayDecimate ? new Int32Array(bucketCount) : undefined;
  const bucketMaxVal = mayDecimate ? new Float64Array(bucketCount) : undefined;
  const bucketMaxIdx = mayDecimate ? new Int32Array(bucketCount) : undefined;
  let count = 0;
  let minVal = Number.POSITIVE_INFINITY;
  let maxVal = Number.NEGATIVE_INFINITY;
  let firstVal = 0;
  let firstIdx = -1;
  let lastVal = 0;
  let lastIdx = -1;
  const accept = (value: number, offset: number): void => {
    if (!Number.isFinite(value)) return;
    if (value < minVal) minVal = value;
    if (value > maxVal) maxVal = value;
    const index = count++;
    if (firstIdx < 0) { firstVal = value; firstIdx = index; }
    lastVal = value;
    lastIdx = index;
    if (index < MAX_POINTS) {
      smallValues.push(value);
      smallPositions.push(index);
    }
    if (bucketHas) {
      const bucketIndex = Math.floor(offset * scale);
      if (!bucketHas[bucketIndex]) {
        bucketHas[bucketIndex] = 1;
        bucketMinVal![bucketIndex] = value;
        bucketMinIdx![bucketIndex] = index;
        bucketMaxVal![bucketIndex] = value;
        bucketMaxIdx![bucketIndex] = index;
      } else {
        if (value < bucketMinVal![bucketIndex]!) {
          bucketMinVal![bucketIndex] = value;
          bucketMinIdx![bucketIndex] = index;
        }
        if (value > bucketMaxVal![bucketIndex]!) {
          bucketMaxVal![bucketIndex] = value;
          bucketMaxIdx![bucketIndex] = index;
        }
      }
    }
  };
  if (text) {
    // Iterate tokens without split/map/filter intermediates proportional to the input text.
    const tokens = /\S+/gu;
    for (let token = tokens.exec(text); token; token = tokens.exec(text))
      accept(Number(token[0]), token.index);
    if (count < 2) return { values: [], positions: undefined, count: 0, min: 0, max: 0 };
  } else if (typed) {
    scanValues(typed, length, accept);
  } else if (array) {
    scanValues(array, length, accept);
  }
  if (count <= MAX_POINTS) {
    return {
      values: smallValues,
      positions: smallPositions,
      count,
      min: count ? minVal : 0,
      max: count ? maxVal : 0,
    };
  }
  const retained: { value: number; index: number }[] = [
    { value: firstVal, index: firstIdx },
    { value: lastVal, index: lastIdx },
  ];
  for (let b = 0; b < bucketCount; b++) {
    if (!bucketHas![b]) continue;
    retained.push({ value: bucketMinVal![b]!, index: bucketMinIdx![b]! });
    if (bucketMaxIdx![b] !== bucketMinIdx![b]) {
      retained.push({ value: bucketMaxVal![b]!, index: bucketMaxIdx![b]! });
    }
  }
  retained.sort((a, b) => a.index - b.index);
  const outValues: number[] = [];
  const outPositions: number[] = [];
  let prevIndex = -1;
  for (let i = 0; i < retained.length; i++) {
    const sample = retained[i]!;
    if (sample.index === prevIndex) continue;
    prevIndex = sample.index;
    outValues.push(sample.value);
    outPositions.push(sample.index);
  }
  return { values: outValues, positions: outPositions, count, min: minVal, max: maxVal };
}

// Keep one uniform grid per mark, at most MAX_POINTS prefixes each. A one-off length
// or direction uses the ordinary path without allocating or displacing a shared grid.
interface UniformGrid { previous?: number; key?: number; prefixes?: readonly string[] }
const lineGrid: UniformGrid = {};
const barGrid: UniformGrid = {};

function uniformPrefixes(length: number, rtl: boolean, halfBarWidth = 0): readonly string[] | undefined {
  const grid = halfBarWidth ? barGrid : lineGrid;
  // Bar width is determined by the length. The sign distinguishes the direction.
  const key = rtl ? -length : length;
  const previous = grid.previous;
  grid.previous = key;
  if (grid.key === key) return grid.prefixes;
  if (previous !== key) return undefined;
  const prefixes: string[] = [];
  const endBar = halfBarWidth ? barSuffix(2 * halfBarWidth) : '';
  for (let i = 0; i < length; i++) {
    const forward = (i / (length - 1)) * VIEW;
    const x = rtl ? VIEW - forward : forward;
    prefixes.push(halfBarWidth ? `${i ? endBar : ''}M${x - halfBarWidth},` : `${i ? ' L' : 'M'}${x},`);
  }
  grid.key = key;
  grid.prefixes = prefixes;
  return prefixes;
}

type SamplePathKind = LyraSparklineCurve | 'bar';
interface CoordinateText {
  values: readonly number[];
  lo: number;
  hi: number;
  parts: string[];
}

function barWidthAtCount(count: number): number {
  return Math.min(4, Math.max(1, (VIEW / count) * 0.7));
}

function barSuffix(width: number): string {
  return `h${width}V${VIEW}h${-width}Z`;
}

/** Builds SVG paths directly from sampled numeric values without tuple allocations. */
function buildSampledPaths(
  values: readonly number[],
  positions: readonly number[] | undefined,
  count: number,
  lo: number,
  hi: number,
  rtl: boolean,
  curve: SamplePathKind,
  showFill: boolean,
  current?: CoordinateText,
  previous?: CoordinateText,
): { path: string; fillPath: string } {
  const len = values.length;
  if (len === 0) return { path: '', fillPath: '' };
  const denom = count > 1 ? count - 1 : 0;
  const span = hi - lo;
  const directY = lo < hi && Number.isFinite(span) && span > 0;
  const xAt = (index: number): number => {
    const pos = positions ? positions[index]! : index;
    const forwardX = denom > 0 ? (pos / denom) * VIEW : VIEW / 2;
    return rtl ? VIEW - forwardX : forwardX;
  };
  const yAt = (index: number): number => {
    if (lo === hi) return VIEW / 2;
    const value = values[index]!;
    if (directY) {
      if (value <= lo) return VIEW;
      if (value >= hi) return 0;
      return VIEW - ((value - lo) / span) * VIEW;
    }
    return VIEW - finiteRatio(value, lo, hi) * VIEW;
  };
  const width = curve === 'bar' ? barWidthAtCount(len) : 0;
  const half = width / 2;
  const suffix = width ? barSuffix(width) : '';
  const prefixes = !positions && len === count && len > 1 && (curve === 'linear' || curve === 'bar')
    ? uniformPrefixes(len, rtl, half) : undefined;
  if (prefixes) {
    // Join the exact SVG fragments once. A moving window can reuse each y coordinate
    // whose sample and range match, even when the first value appears more than once.
    const parts = current?.parts ?? [];
    const offset = previous?.parts.length && previous.lo === lo && previous.hi === hi
      ? previous.values.indexOf(values[0]!) : -1;
    for (let i = 0; i < len; i++) {
      const old = i + offset;
      const label = offset >= 0 && previous && old < previous.values.length && previous.values[old] === values[i]
        ? previous.parts[old * 2 + 1]! : String(yAt(i));
      parts.push(prefixes[i]!, label);
    }
    if (width) parts.push(suffix);
    const path = parts.join('');
    return { path, fillPath: showFill ? `${path} L${xAt(len - 1)},${VIEW} L${xAt(0)},${VIEW} Z` : '' };
  }
  if (curve === 'bar') {
    let path = '';
    for (let i = 0; i < len; i++) {
      path += `M${xAt(i) - half},${yAt(i)}${suffix}`;
    }
    return { path, fillPath: '' };
  }
  const firstX = xAt(0);
  const firstY = yAt(0);
  if (len === 1) {
    const path = `M${firstX},${firstY} L${firstX},${firstY}`;
    return { path, fillPath: showFill ? `${path} L${firstX},${VIEW} L${firstX},${VIEW} Z` : '' };
  }
  let path = `M${firstX},${firstY}`;
  let lastX = firstX;
  if (curve === 'step') {
    for (let i = 1; i < len; i++) {
      lastX = xAt(i);
      path += ` H${lastX} V${yAt(i)}`;
    }
  } else if (curve === 'natural') {
    let bx = firstX;
    let by = firstY;
    let sx = firstX;
    let sy = firstY;
    let ex = xAt(1);
    let ey = yAt(1);
    for (let i = 0; i < len - 1; i++) {
      const nextIdx = i + 2 < len ? i + 2 : len - 1;
      const ax = i + 2 < len ? xAt(nextIdx) : ex;
      const ay = i + 2 < len ? yAt(nextIdx) : ey;
      const c1x = sx + (ex - bx) / 6;
      const c1y = sy + (ey - by) / 6;
      const c2x = ex - (ax - sx) / 6;
      const c2y = ey - (ay - sy) / 6;
      path += ` C${c1x},${c1y} ${c2x},${c2y} ${ex},${ey}`;
      bx = sx;
      by = sy;
      sx = ex;
      sy = ey;
      ex = ax;
      ey = ay;
    }
    lastX = sx;
  } else {
    for (let i = 1; i < len; i++) {
      path += ` L${xAt(i)},${yAt(i)}`;
    }
    lastX = xAt(len - 1);
  }
  return { path, fillPath: showFill ? `${path} L${lastX},${VIEW} L${firstX},${VIEW} Z` : '' };
}

function normalizeFillStyle(value: unknown): LyraSparklineFillStyle {
  return value === 'gradient' || value === 'line' ? value : 'solid';
}

function normalizeCurve(value: unknown): LyraSparklineCurve {
  return value === 'natural' || value === 'step' ? value : 'linear';
}

/**
 * `<lr-sparkline>` — a zero-dependency inline SVG trend chart.
 * Mirrors the Web Awesome `<wa-sparkline>` API under the `lr-` prefix and retains the earlier
 * `values`/`mark`/`min`/`max` Lyra surface as an additive programmatic extension. Large inputs retain
 * at most 500 plotted samples: endpoints and source-bucket extrema, positioned in finite-sample
 * order. The accessible summary counts all finite input samples. A preparedData summary
 * instead preserves original x coordinates and declared full domains/counts, with gaps in both
 * stroke and fill. It never reads the original source, values or data while supplied.
 *
 * @customElement lr-sparkline
 * @csspart sparkline - The outer SVG wrapper.
 * @csspart fill - The filled area: a path with `fill-style="solid"`, a group with the gradient and its
 *   path with `fill-style="gradient"`. Color a gradient through the fill color tokens, on the host or
 *   on this part; a `fill` property on the part changes only a solid area.
 * @csspart line - The stroked trend path.
 * @csspart status - The visible localized invalid-prepared-input message.
 * @csspart bar - The bars of the additive `mark="bar"` mode: one rectangle per sample, or a single
 *   path that draws all of them from 65 samples on. `fill` works on both, `rx` only on rectangles.
 * @cssprop --lr-sparkline-fill-color - Scoped area fill color. Takes precedence over the mirrored fill token.
 * @cssprop --lr-sparkline-line-color - Scoped trend line color. Takes precedence over the mirrored line token.
 * @cssprop --lr-sparkline-line-width - Scoped trend line width. Takes precedence over the mirrored width token.
 * @cssprop [--fill-color=var(--lr-color-brand-quiet)] - Area fill color. A `trend` supplies a
 *   semantic token default, while an authored value always wins.
 * @cssprop [--line-color=var(--lr-color-brand)] - Trend line color. A `trend` supplies a semantic
 *   token default, while an authored value always wins.
 * @cssprop [--line-width=var(--lr-border-width-medium)] - Trend line width.
 * @cssstate unavailable - Applied while invalid `preparedData` renders `[part="status"]` instead of
 *   the chart; the host then sizes to that message rather than to the inline chart box.
 * @status stable
 * @since 4.0.0
 */
export class LyraSparkline extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartPreparedSummary: LYRA_DEFAULT_chartPreparedSummary,
    chartPreparedUnavailable: LYRA_DEFAULT_chartPreparedUnavailable,
    chartSummary: LYRA_DEFAULT_chartSummary,
    chartSummarySeparator: LYRA_DEFAULT_chartSummarySeparator,
    chartTrendDecreasing: LYRA_DEFAULT_chartTrendDecreasing,
    chartTrendFlat: LYRA_DEFAULT_chartTrendFlat,
    chartTrendIncreasing: LYRA_DEFAULT_chartTrendIncreasing,
    noData: LYRA_DEFAULT_noData,
    trendOf: LYRA_DEFAULT_trendOf,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];
  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    appearance: 'fillStyle',
  };

  private _fillStyle: LyraSparklineFillStyle = 'solid';

  /** Fill treatment under the trend line. */
  @property({ attribute: 'fill-style', reflect: true, converter: SPARKLINE_FILL_STYLE })
  get fillStyle(): LyraSparklineFillStyle { return this._fillStyle; }
  set fillStyle(value: LyraSparklineFillStyle) {
    const normalized = SPARKLINE_FILL_STYLE.normalizeReflected(this, 'fill-style', value);
    const previous = this._fillStyle;
    if (previous === normalized) return;
    this._fillStyle = normalized;
    this.requestUpdate('fillStyle', previous);
  }

  private _appearance: LyraSparklineFillStyle = 'solid';

  /**
   * Fill treatment under the trend line.
   * @deprecated Use `fill-style` (`fillStyle`).
   */
  @property({ converter: SPARKLINE_FILL_STYLE })
  get appearance(): LyraSparklineFillStyle { return this._appearance; }
  set appearance(value: LyraSparklineFillStyle) {
    const normalized = SPARKLINE_FILL_STYLE.normalize(value);
    const previous = this._appearance;
    if (previous === normalized) return;
    this._appearance = normalized;
    this.requestUpdate('appearance', previous);
  }

  /** Interpolation used to connect adjacent samples. */
  @property({ reflect: true, converter: SPARKLINE_CURVE })
  curve: LyraSparklineCurve = 'linear';

  /** Space-separated finite numeric samples. At least two are required. An empty or removed
   * data attribute uses values instead; removal retains null property readback. */
  @property() data: string | null = '';

  /** Accessible label applied verbatim to the SVG. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Semantic default color; public color custom properties take precedence. */
  @property({ reflect: true, converter: SPARKLINE_TREND, noAccessor: true })
  @normalizedOptionalProperty('trend', SPARKLINE_TREND)
  trend?: LyraSparklineTrend;

  /** Compatibility accessible-name property. An authored host `aria-label` wins; otherwise a
   * nonempty `label` precedes a nonempty programmatic value here. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Additive programmatic data source used when `data` is empty. Property-only.
   * Reassign after changes, or call `requestUpdate()` after mutating the existing array. Only own
   * numeric data elements are read: holes, accessors and inherited values are skipped, and an
   * array longer than 1,000,000 is scanned through at most 1,000,000 present index keys. */
  @property({ attribute: false }) values: readonly number[] = [];

  private _mark: LyraSparklineMark = 'line';

  /** Geometry used to plot samples. Foreign tokens normalize to `line`. */
  @property({ reflect: true })
  get mark(): LyraSparklineMark { return this._mark; }
  set mark(value: LyraSparklineMark) {
    const normalized: LyraSparklineMark = value === 'bar' ? 'bar' : 'line';
    const previous = this._mark;
    if (previous === normalized) {
      if (value !== normalized) this.requestUpdate('mark', previous);
      return;
    }
    this._mark = normalized;
    this.requestUpdate('mark', previous);
  }

  /** Lower bound of the value scale (defaults to the data minimum). */
  @property({ converter: blankNumberConverter(undefined) }) min?: number;

  /** Upper bound of the value scale (defaults to the data maximum). */
  @property({ converter: blankNumberConverter(undefined) }) max?: number;

  /** Property-only immutable whole-source summary with exactly one series and at most 500 samples.
   * Takes precedence over values/data. Original x, full domains/counts and gap breaks are retained;
   * min/max still explicitly override the y scale. Invalid/oversized inputs fail visibly rather
   * than being sampled again. Reassign or requestUpdate after mutable descriptor changes.
   * Source readers remain host-owned and are never invoked by this component.
   */
  @property({ attribute: false, hasChanged: preparedDataChanged }) preparedData: LyraPreparedSeriesData | null = null;
  private preparedDirty = true;
  private preparedActive = false;
  private preparedInvalid = false;
  private preparedSeries?: PreparedChartSeries;
  private preparedValues: number[] = [];
  #announcements?: AnnouncementSinkController;
  #internals?: ElementInternals;
  #wasUnavailable = false;
  #preparedMountObserved = false;
  #lastPreparedInvalid = false;

  private refreshPrepared(): void {
    if (!this.preparedDirty) return;
    this.preparedDirty = false;
    this.preparedActive = this.preparedData !== null;
    this.preparedInvalid = false;
    this.preparedSeries = undefined;
    this.preparedValues = [];
    this.pointsMemo = undefined;
    this.pathMemo = undefined;
    this.directPathMemo = undefined;
    this.coordinateText = undefined;
    if (!this.preparedActive) return;
    try {
      this.preparedSeries = prepareSparklineSeries(this.preparedData, MAX_POINTS);
      this.preparedValues = this.preparedSeries.samples.map(point => point!.y!);
    } catch { this.preparedInvalid = true; }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.preparedInvalid || this.#wasUnavailable) {
      this.#wasUnavailable = this.preparedInvalid;
      this.#internals ??= attachInternalsSafely(this);
      setCustomState(this.#internals, 'unavailable', this.preparedInvalid);
    }
    // The first observation after each connect is silent; becoming invalid later is announced once.
    if (!this.#preparedMountObserved) {
      this.#preparedMountObserved = true;
      this.#lastPreparedInvalid = this.preparedInvalid;
    } else if (this.preparedInvalid !== this.#lastPreparedInvalid) {
      this.#lastPreparedInvalid = this.preparedInvalid;
      if (this.preparedInvalid) {
        this.#announcements ??= new AnnouncementSinkController(this);
        this.#announcements.announceAssertive(this.localize('chartPreparedUnavailable'));
      }
    }
  }
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.preparedSeries = undefined;
    this.preparedValues = [];
    this.valuesMemo = undefined;
    this.pointsMemo = undefined;
    this.pathMemo = undefined;
    this.directPathMemo = undefined;
    this.barPathMemo = undefined;
    this.coordinateText = undefined;
    this.directionCache = undefined;
    this.#preparedMountObserved = false;
    this.#lastPreparedInvalid = false;
    this.preparedDirty = true;
  }
  override connectedCallback(): void {
    super.connectedCallback();
    this.directionCache = undefined;
    if (this.hasUpdated) this.requestUpdate();
  }
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.directionCache = undefined;
    this.#announcements?.adopted();
    this.requestUpdate();
  }
  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (oldValue !== value && (name === 'dir' || name === 'lang' || name === 'style' || name === 'class')) {
      this.directionCache = undefined;
    }
  }

  protected override scheduleUpdate(): void | Promise<unknown> {
    if (this.directionCache === undefined && this.isConnected && this.isUpdatePending && !this.hydratingRender) {
      // Warm the host's context cache before siblings write their SVGs. Read it again in
      // render so the inherited-context observer records the direction actually used.
      void this.effectiveDirection;
      return Promise.resolve().then(() => super.scheduleUpdate()).then(() => {
        if (!this.isConnected || this.directionCache === undefined) return;
        // A sibling may have reflected an attribute that changes this chart's direction.
        // Recheck after the group has rendered, before resolving the initial update.
        invalidateLyraLocaleCache(this, false, true);
        if (this.directionCache !== this.effectiveDirection) {
          const pending = this.isUpdatePending;
          requestContextUpdate(this);
          if (!pending) this.performUpdate();
        }
      });
    }
    return super.scheduleUpdate();
  }

  private directionCache?: 'ltr' | 'rtl';
  private resolvedDirection(): 'ltr' | 'rtl' {
    return (this.directionCache ??= this.effectiveDirection);
  }

  #gradientId?: string;
  #resolvedGradientId(): string {
    return (this.#gradientId ??= nextId('sparkline-gradient'));
  }

  private valuesMemo?: { data: string; values: readonly number[]; result: readonly number[]; positions: readonly number[] | undefined; count: number; min: number; max: number };
  private pointsMemo?: { values: readonly number[]; min: number | undefined; max: number | undefined; direction: string; result: ReadonlyArray<readonly [number, number]> };
  private barPathMemo?: { points: ReadonlyArray<readonly [number, number]>; d: string };
  private coordinateText?: CoordinateText;
  private directPathMemo?: {
    values: readonly number[];
    min: number | undefined;
    max: number | undefined;
    direction: string;
    curve: SamplePathKind;
    showFill: boolean;
    path: string;
    fillPath: string;
  };

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: Parameters<LyraElement['requestUpdate']>[2]): void {
    if (name === undefined || name === 'preparedData') this.preparedDirty = true;
    if (name === undefined || name === LYRA_CONTEXT_UPDATE || name === 'dir' || name === 'lang') {
      this.directionCache = undefined;
    }
    if (name === undefined || name === 'preparedData' || name === 'values' || name === 'data') {
      this.valuesMemo = undefined;
      this.pointsMemo = undefined;
      this.directPathMemo = undefined;
      this.barPathMemo = undefined;
    }
    super.requestUpdate(name, oldValue, options);
  }

  private plotSample(): SparklineSample {
    const data = typeof this.data === 'string' ? this.data : '';
    if (this.valuesMemo?.data === data && this.valuesMemo.values === this.values) {
      return {
        values: this.valuesMemo.result,
        positions: this.valuesMemo.positions,
        count: this.valuesMemo.count,
        min: this.valuesMemo.min,
        max: this.valuesMemo.max,
      };
    }
    const sample = sampleValues(data, this.values);
    this.valuesMemo = { data, values: this.values, result: sample.values, positions: sample.positions, count: sample.count, min: sample.min, max: sample.max };
    return sample;
  }

  private plotValues(): readonly number[] {
    return this.preparedActive ? this.preparedValues : this.plotSample().values;
  }

  private points(
    values: readonly number[] = this.plotValues(),
  ): ReadonlyArray<readonly [number, number]> {
    const direction = this.resolvedDirection();
    const memo = this.pointsMemo;
    if (memo && memo.values === values && Object.is(memo.min, this.min) && Object.is(memo.max, this.max) && memo.direction === direction) return memo.result;
    const sample = this.preparedActive ? undefined : this.valuesMemo;
    const autoLo = this.preparedSeries?.yDomain?.min ?? sample?.min ?? 0;
    const autoHi = this.preparedSeries?.yDomain?.max ?? sample?.max ?? 0;
    let lo = finiteNumber(this.min ?? autoLo, autoLo);
    let hi = finiteNumber(this.max ?? autoHi, autoHi);
    if (lo > hi) [lo, hi] = [hi, lo];
    const count = sample?.count ?? values.length;
    const positions = sample?.positions;
    const result = new Array<readonly [number, number]>(values.length);
    for (let index = 0; index < values.length; index++) {
      const value = values[index]!;
      const position = positions ? positions[index]! : index;
      const source = this.preparedSeries;
      const domain = source?.xDomain;
      const forwardX = domain && source
        ? domain.min === domain.max ? VIEW / 2 : finiteRatio(source.samples[index]!.x, domain.min, domain.max) * VIEW
        : count > 1 ? (position / (count - 1)) * VIEW : VIEW / 2;
      const x = direction === 'rtl' ? VIEW - forwardX : forwardX;
      const y = lo === hi ? VIEW / 2 : VIEW - finiteRatio(value, lo, hi) * VIEW;
      result[index] = [x, y] as const;
    }
    this.pointsMemo = { values, min: this.min, max: this.max, direction, result };
    return result;
  }

  private linePath(points: ReadonlyArray<readonly [number, number]>): string {
    const first = points[0]!;
    if (points.length === 1)
      return `M${first[0]},${first[1]} L${first[0]},${first[1]}`;

    const curve = normalizeCurve(this.curve);
    if (curve === 'step') {
      return points
        .slice(1)
        .reduce(
          (path, point) => `${path} H${point[0]} V${point[1]}`,
          `M${first[0]},${first[1]}`
        );
    }
    if (curve === 'natural') {
      let path = `M${first[0]},${first[1]}`;
      for (let index = 0; index < points.length - 1; index++) {
        const before = points[Math.max(0, index - 1)]!;
        const start = points[index]!;
        const end = points[index + 1]!;
        const after = points[Math.min(points.length - 1, index + 2)]!;
        const c1x = start[0] + (end[0] - before[0]) / 6;
        const c1y = start[1] + (end[1] - before[1]) / 6;
        const c2x = end[0] - (after[0] - start[0]) / 6;
        const c2y = end[1] - (after[1] - start[1]) / 6;
        path += ` C${c1x},${c1y} ${c2x},${c2y} ${end[0]},${end[1]}`;
      }
      return path;
    }
    return points
      .map(([x, y], index) => `${index ? 'L' : 'M'}${x},${y}`)
      .join(' ');
  }

  private pathMemo?: {
    points: ReadonlyArray<readonly [number, number]>;
    curve: LyraSparklineCurve;
    showFill: boolean;
    path: string;
    fillPath: string;
  };

  private paths(points: ReadonlyArray<readonly [number, number]>, showFill: boolean) {
    const curve = normalizeCurve(this.curve);
    const memo = this.pathMemo;
    if (memo?.points === points && memo.curve === curve && memo.showFill === showFill) return memo;
    const segments: (readonly [number, number])[][] = [];
    for (let index = 0; index < points.length; index++) {
      if (!segments.length || this.preparedSeries?.samples[index]?.breakBefore) segments.push([]);
      segments[segments.length - 1]!.push(points[index]!);
    }
    const paths = segments.map(segment => this.linePath(segment));
    const fillPath = showFill ? segments.map((segment, index) => {
      const first = segment[0]!, last = segment[segment.length - 1]!;
      return `${paths[index]} L${last[0]},${VIEW} L${first[0]},${VIEW} Z`;
    }).join(' ') : '';
    return this.pathMemo = { points, curve, showFill, path: paths.join(' '), fillPath };
  }

  private accessibleName(values: readonly number[], sampleCount: number): string {
    // An authored host attribute (including an intentional empty value, but not a blank one) wins.
    // The visible-series label then outranks the property-only compatibility alias, followed by the
    // generated summary.
    const hostLabel = this.getAttribute('aria-label');
    if (hostLabel !== null && (hostLabel === '' || hostLabel.trim() !== '')) return hostLabel;
    const label = normalizeLabel(this.label) ?? normalizeLabel(this.accessibleLabel);
    if (label !== undefined) return label;

    const locale = this.effectiveLocale;
    if (this.preparedSeries) {
      const series = this.preparedSeries;
      const number = getPlainNumberFormat(locale);
      const summary = this.localize('chartPreparedSummary', undefined, {
        validCount: number.format(series.counts.validCount), invalidCount: number.format(series.counts.invalidCount), displayedCount: number.format(series.samples.length),
      });
      if (!series.yDomain) return summary;
      const first = values[0]!, last = values[values.length - 1]!;
      const domain = this.localize('chartSummary', undefined, { label: series.label,
        count: number.format(series.counts.validCount), min: formatChartValue(series.yDomain.min, locale, number), max: formatChartValue(series.yDomain.max, locale, number),
        trend: this.localize(last > first ? 'chartTrendIncreasing' : last < first ? 'chartTrendDecreasing' : 'chartTrendFlat'),
      });
      return [domain, summary].join(this.localize('chartSummarySeparator'));
    }
    const sample = values[values.length - 1];
    if (sample === undefined) return this.localize('noData');
    // Negative zero reads as zero, never "-0".
    const last = sample === 0 ? 0 : sample;
    const magnitude = Math.abs(last);
    return this.localize('trendOf', undefined, {
      count: getPlainNumberFormat(locale).format(sampleCount),
      pluralCount: sampleCount,
      // Two fraction digits, widened below one so a small value keeps two significant digits
      // instead of reading "0"; beyond the 20-digit cap the shared chart format switches to
      // scientific notation.
      value: magnitude > 0 && magnitude < 1e-18
        ? formatChartValue(last, locale)
        : getPlainNumberFormat(locale, { maximumFractionDigits: chartValueFractionDigits(last, 2, 2) }).format(last),
    });
  }

  private mergedBarPath(points: ReadonlyArray<readonly [number, number]>, barWidth: number): string {
    const memo = this.barPathMemo;
    if (memo?.points === points) return memo.d;
    const half = barWidth / 2;
    const suffix = barSuffix(barWidth);
    let d = '';
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i]!;
      const barY = Math.min(VIEW, Math.max(0, y));
      d += `M${x - half},${barY}${suffix}`;
    }
    this.barPathMemo = { points, d };
    return d;
  }

  private directPaths(sample: SparklineSample, showFill: boolean): { path: string; fillPath: string } {
    const { values } = sample;
    const direction = this.resolvedDirection();
    const curve = this.mark === 'bar' ? 'bar' : normalizeCurve(this.curve);
    const memo = this.directPathMemo;
    if (
      memo &&
      memo.values === values &&
      Object.is(memo.min, this.min) &&
      Object.is(memo.max, this.max) &&
      memo.direction === direction &&
      memo.curve === curve &&
      memo.showFill === showFill
    ) {
      return memo;
    }
    let lo = finiteNumber(this.min ?? sample.min, sample.min);
    let hi = finiteNumber(this.max ?? sample.max, sample.max);
    if (lo > hi) [lo, hi] = [hi, lo];
    // Keep at most one window of copied observations. A typed array may still be
    // caller-owned and mutable, so it must never stand in for previous values.
    const previous = this.coordinateText;
    this.coordinateText = this.hasUpdated && !sample.positions && values.length > 1 &&
      Array.isArray(values) && (curve === 'linear' || curve === 'bar')
      ? { values, lo, hi, parts: [] } : undefined;
    const built = buildSampledPaths(
      values,
      sample.positions,
      sample.count,
      lo,
      hi,
      direction === 'rtl',
      curve,
      showFill,
      this.coordinateText,
      previous,
    );
    this.directPathMemo = {
      values,
      min: this.min,
      max: this.max,
      direction,
      curve,
      showFill,
      path: built.path,
      fillPath: built.fillPath,
    };
    return built;
  }

  private renderBars(
    points: ReadonlyArray<readonly [number, number]>
  ): TemplateResult | typeof nothing {
    if (!points.length) return nothing;
    const barWidth = barWidthAtCount(points.length);
    if (points.length > SINGLE_PATH_BAR_THRESHOLD) {
      return svg`<path part="bar" d=${this.mergedBarPath(points, barWidth)}></path>`;
    }
    return svg`${points.map(([x, y]) => {
      const barY = Math.min(VIEW, Math.max(0, y));
      return svg`<rect part="bar" x="${x - barWidth / 2}" y="${barY}" width="${barWidth}" height="${VIEW - barY}"></rect>`;
    })}`;
  }

  override render(): TemplateResult {
    this.refreshPrepared();
    if (this.preparedInvalid) return html`<span part="status">${this.localize('chartPreparedUnavailable')}</span>`;
    const sample = this.preparedActive ? undefined : this.plotSample();
    const values = sample?.values ?? this.preparedValues;
    const name = this.accessibleName(values, sample ? sample.count : values.length);
    if (this.mark === 'bar') {
      if (values.length <= SINGLE_PATH_BAR_THRESHOLD) this.coordinateText = undefined;
      const bars = sample && values.length > SINGLE_PATH_BAR_THRESHOLD
        ? svg`<path part="bar" d=${this.directPaths(sample, false).path}></path>`
        : this.renderBars(this.points(values));
      return html`<svg part="sparkline" viewBox="0 0 ${VIEW} ${VIEW}" preserveAspectRatio="none" role=${name ? 'img' : nothing} aria-label=${name || nothing}>${bars}</svg>`;
    }
    const fillStyle = normalizeFillStyle(this.fillStyle);
    const showFill = fillStyle !== 'line' && values.length > 0;
    const paths = sample
      ? this.directPaths(sample, showFill)
      : this.paths(this.points(values), showFill);
    if (!paths.path) {
      return html`<svg part="sparkline" viewBox="0 0 ${VIEW} ${VIEW}" preserveAspectRatio="none" role=${name ? 'img' : nothing} aria-label=${name || nothing}></svg>`;
    }
    if (showFill && fillStyle === 'gradient') {
      const id = this.#resolvedGradientId();
      // The gradient sits inside the part, so its stop takes a color token set on the part. A mask
      // would do the same, but the browser then composites every sparkline on its own.
      return html`<svg part="sparkline" viewBox="0 0 ${VIEW} ${VIEW}" preserveAspectRatio="none" role=${name ? 'img' : nothing} aria-label=${name || nothing}><g part="fill"><linearGradient id=${id} x1="0" y1="0" x2="0" y2="1"><stop class="gradient-start" offset="0%"></stop><stop class="gradient-end" offset="100%"></stop></linearGradient><path d=${paths.fillPath} fill=${`url(#${id})`}></path></g><path part="line" d=${paths.path}></path></svg>`;
    }
    if (showFill) {
      return html`<svg part="sparkline" viewBox="0 0 ${VIEW} ${VIEW}" preserveAspectRatio="none" role=${name ? 'img' : nothing} aria-label=${name || nothing}><path part="fill" d=${paths.fillPath}></path><path part="line" d=${paths.path}></path></svg>`;
    }
    return html`<svg part="sparkline" viewBox="0 0 ${VIEW} ${VIEW}" preserveAspectRatio="none" role=${name ? 'img' : nothing} aria-label=${name || nothing}><path part="line" d=${paths.path}></path></svg>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-sparkline': LyraSparkline;
  }
}
