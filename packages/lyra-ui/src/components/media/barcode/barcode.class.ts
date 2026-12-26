import { html, nothing, svg, type PropertyValues, type SVGTemplateResult, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import {
  blankNumberConverter,
  literalSetConverter,
  reflectTrueDefaultBoolean,
  trueDefaultBooleanConverter,
} from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteRange } from '../../../internal/numbers.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { styleMap } from '../../../internal/style-map.js';
import {
  BARCODE_FORMATS,
  encodeBarcode,
  type LyraBarcodeBarRun,
  type LyraBarcodeEncodeError,
  type LyraBarcodeEncodeOptions,
  type LyraBarcodeEncodeResult,
  type LyraBarcodeEncodeSuccess,
  type LyraBarcodeErrorReason,
  type LyraBarcodeFormat,
} from './barcode-encoders.js';
import { styles } from './barcode.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_noData, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export {
  BARCODE_FORMATS,
  MAX_BARCODE_VALUE_LENGTH,
  computeCode39CheckChar,
  computeGs1CheckDigit,
  encodeBarcode,
} from './barcode-encoders.js';

export type {
  LyraBarcodeBarRun,
  LyraBarcodeEncodeError,
  LyraBarcodeEncodeOptions,
  LyraBarcodeEncodeResult,
  LyraBarcodeEncodeSuccess,
  LyraBarcodeErrorReason,
  LyraBarcodeFormat,
};

/** @deprecated Use {@link LyraBarcodeBarRun}. */
export type BarcodeBarRun = LyraBarcodeBarRun;
/** @deprecated Use {@link LyraBarcodeEncodeError}. */
export type BarcodeEncodeError = LyraBarcodeEncodeError;
/** @deprecated Use {@link LyraBarcodeEncodeOptions}. */
export type BarcodeEncodeOptions = LyraBarcodeEncodeOptions;
/** @deprecated Use {@link LyraBarcodeEncodeResult}. */
export type BarcodeEncodeResult = LyraBarcodeEncodeResult;
/** @deprecated Use {@link LyraBarcodeEncodeSuccess}. */
export type BarcodeEncodeSuccess = LyraBarcodeEncodeSuccess;
/** @deprecated Use {@link LyraBarcodeErrorReason}. */
export type BarcodeErrorReason = LyraBarcodeErrorReason;
/** @deprecated Use {@link LyraBarcodeFormat}. */
export type BarcodeFormat = LyraBarcodeFormat;

export interface LyraBarcodeErrorEventDetail {
  readonly reason: LyraBarcodeErrorReason;
  readonly value: string;
  readonly format: LyraBarcodeFormat;
}

export interface LyraBarcodeEventMap {
  'lr-error': CustomEvent<LyraBarcodeErrorEventDetail>;
}

const FORMAT_CONVERTER = literalSetConverter<LyraBarcodeFormat>(BARCODE_FORMATS, 'code128');

const DEFAULT_MODULE_WIDTH = 2;
const MIN_MODULE_WIDTH = 1;
const MAX_MODULE_WIDTH = 20;

const DEFAULT_BAR_HEIGHT = 80;
const MIN_BAR_HEIGHT = 16;
const MAX_BAR_HEIGHT = 600;

const DEFAULT_MARGIN = 10;
const MIN_MARGIN = 0;
const MAX_MARGIN = 50;

/** Minimum quiet zone in modules needed to place EAN-13/UPC-A outside digits without clipping. */
const MIN_OUTSIDE_DIGIT_MARGIN = 7;

/** Normalizes caller text: strings pass through, finite numbers stringify, anything else is empty. */
function textInput(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** Trims and validates an authored CSS color override before it reaches `styleMap`. */
function validColorOverride(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('!')) return undefined;
  return sanitizeCssColor(trimmed);
}

/**
 * `<lr-barcode>` — zero-dependency, pure-SVG 1D barcode generator, companion to `<lr-qr-code>`.
 *
 * Encodes `value` synchronously into crisp SVG `<rect>` bars using seven standard 1D symbologies:
 * `code128` (default, automatic Code B/C switching), `ean13`, `ean8`, `upca`, `code39` (with
 * optional Modulo-43 `check-digit`), `itf14` (with optional `bearer-bars`), and `codabar`.
 * Renders identically in browser DOM and SSR Declarative Shadow DOM with zero external peer
 * dependencies.
 *
 * Invalid values fail closed with a visible localized error state and emit `lr-error` rather than
 * drawing a corrupted, unscannable symbol. Empty values render `[part="empty"]`.
 *
 * Foreground and background colors inherit from `--lr-barcode-fill` (default
 * `var(--lr-color-text)`) and `--lr-barcode-bg` (default `transparent`), with explicit
 * `fill` and `background` properties taking precedence outside forced-colors mode. Under
 * `@media (forced-colors: active)`, bars and text always paint `CanvasText` on `Canvas`.
 *
 * Barcodes remain physically left-to-right inside an RTL document so optical scanners always read
 * them reliably, while localized empty and error copy follow the inherited reading direction.
 *
 * @customElement lr-barcode
 * @event lr-error - Fired when a non-empty `value` cannot be encoded in the active `format`. Detail carries `{ reason, value, format }`.
 * @csspart base - Outer container wrapping the SVG barcode, empty state, or error state.
 * @csspart svg - The inline `<svg>` barcode graphic.
 * @csspart bars - The `<g>` element containing all dark barcode bar `<rect>`s (and optional ITF-14 bearer bars).
 * @csspart text - The `<text>` element displaying the human-readable encoded value, omitted with `without-value-text`.
 * @csspart error - Localized visible error message shown when `value` is invalid for the active `format`.
 * @csspart empty - Localized empty state shown when `value` is empty.
 * @cssprop [--lr-barcode-fill=var(--lr-color-text)] - Foreground color of bars and human-readable text.
 * @cssprop [--lr-barcode-bg=transparent] - Background color painted behind the SVG barcode.
 * @status experimental
 * @since 38.3.0
 */
export class LyraBarcode extends LyraElement<LyraBarcodeEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    noData: LYRA_DEFAULT_noData,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  private _value = '';

  /** Data payload to encode. Finite numbers stringify; `null`, removed attributes, and other
   *  non-strings normalize to `''`, rendering `[part="empty"]`. */
  @property()
  get value(): string {
    return this._value;
  }

  set value(value: string) {
    const oldValue = this._value;
    this._value = textInput(value);
    this.requestUpdate('value', oldValue);
  }

  private _format: LyraBarcodeFormat = 'code128';

  /** Symbology used to encode `value`. Invalid values normalize to `'code128'`. */
  @property({ reflect: true, converter: FORMAT_CONVERTER })
  get format(): LyraBarcodeFormat {
    return this._format;
  }

  set format(value: LyraBarcodeFormat) {
    const normalized = FORMAT_CONVERTER.normalizeReflected(this, 'format', value);
    const oldValue = this._format;
    if (oldValue === normalized) return;
    this._format = normalized;
    this.requestUpdate('format', oldValue);
  }

  private _label = '';

  /** Accessible-name fallback when the host has no `aria-label`; otherwise falls back to the
   *  canonical encoded value. Caller-supplied data, not routed through `localize()`. */
  @property()
  get label(): string {
    return this._label;
  }

  set label(value: string) {
    const oldValue = this._label;
    this._label = typeof value === 'string' ? value : '';
    this.requestUpdate('label', oldValue);
  }

  /** Hides the human-readable encoded value below the bars. */
  @property({ type: Boolean, reflect: true, attribute: 'without-value-text' }) withoutValueText = false;

  /** Whether the deprecated name was written, which alone puts its attribute into the markup. */
  private displayValueWritten = false;

  /** Renders the human-readable encoded value below the bars. A written value is reflected.
   * @default true
   * @deprecated Use `withoutValueText` (`without-value-text`), which has the opposite meaning. */
  @property({
    type: Boolean,
    attribute: 'display-value',
    converter: trueDefaultBooleanConverter,
    noAccessor: true,
  })
  get displayValue(): boolean {
    return !this.withoutValueText;
  }

  set displayValue(value: boolean) {
    warnDeprecatedUsage(this, 'property', 'displayValue', 'without-value-text');
    this.displayValueWritten = true;
    const old = this.displayValue;
    this.withoutValueText = !value;
    this.requestUpdate('displayValue', old);
  }

  private _width = DEFAULT_MODULE_WIDTH;

  /** Width of a single narrow barcode module in SVG user units (px), clamped to `[1, 20]`. */
  @property({ converter: blankNumberConverter(DEFAULT_MODULE_WIDTH) })
  get width(): number {
    return this._width;
  }

  set width(value: number) {
    const oldValue = this._width;
    this._width = finiteRange(value, DEFAULT_MODULE_WIDTH, MIN_MODULE_WIDTH, MAX_MODULE_WIDTH);
    this.requestUpdate('width', oldValue);
  }

  private _height = DEFAULT_BAR_HEIGHT;

  /** Height of standard barcode bars in SVG user units (px), clamped to `[16, 600]`. */
  @property({ converter: blankNumberConverter(DEFAULT_BAR_HEIGHT) })
  get height(): number {
    return this._height;
  }

  set height(value: number) {
    const oldValue = this._height;
    this._height = finiteRange(value, DEFAULT_BAR_HEIGHT, MIN_BAR_HEIGHT, MAX_BAR_HEIGHT);
    this.requestUpdate('height', oldValue);
  }

  private _margin = DEFAULT_MARGIN;

  /** Horizontal quiet zone on each side of the symbol, in module units, clamped to `[0, 50]`. */
  @property({ converter: blankNumberConverter(DEFAULT_MARGIN) })
  get margin(): number {
    return this._margin;
  }

  set margin(value: number) {
    const oldValue = this._margin;
    this._margin = finiteRange(value, DEFAULT_MARGIN, MIN_MARGIN, MAX_MARGIN);
    this.requestUpdate('margin', oldValue);
  }

  /** Appends an optional Modulo-43 check digit when `format="code39"`. */
  @property({ type: Boolean, reflect: true, attribute: 'check-digit' }) checkDigit = false;

  /** Draws protective bearer bars around the symbol when `format="itf14"`. */
  @property({ type: Boolean, reflect: true, attribute: 'bearer-bars' }) bearerBars = false;

  /** Marks the rendered barcode graphic as decorative (`aria-hidden="true"`). An explicit empty
   *  host `aria-label=""` has the same effect. */
  @property({ type: Boolean, reflect: true }) decorative = false;

  /** Explicit bar and text color override. Takes precedence over `--lr-barcode-fill` outside
   *  forced-colors mode. */
  @property({ useDefault: true }) fill = '';

  /** Explicit SVG background color override. Takes precedence over `--lr-barcode-bg`
   *  outside forced-colors mode. */
  @property({ useDefault: true }) background = '';

  private readonly announcements = new AnnouncementSinkController(this);
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part="svg"][role="img"]') ?? null,
  );
  private encodeResult: LyraBarcodeEncodeResult = encodeBarcode('', 'code128');
  private hasCompletedInitialUpdate = false;
  private lastErrorSignature?: string;

  override connectedCallback(): void {
    super.connectedCallback();
    // Pre-mount the shared light-DOM assertive sink so assistive technology observes it before any
    // post-mount invalid-value announcement arrives.
    this.announcements.current('assertive');
  }

  override disconnectedCallback(): void {
    this.lastErrorSignature = undefined;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.hostDescription.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (
      !this.hasUpdated ||
      changed.has('value') ||
      changed.has('format') ||
      changed.has('checkDigit')
    ) {
      this.encodeResult = encodeBarcode(this._value, this._format, {
        checkDigit: this.checkDigit,
      });
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.displayValueWritten) reflectTrueDefaultBoolean(this, 'display-value', this.displayValue);
    const isInitialUpdate = !this.hasCompletedInitialUpdate;
    this.hasCompletedInitialUpdate = true;

    const result = this.encodeResult;
    if (!result.ok && result.reason !== 'empty') {
      const signature = `${result.format}\u0000${this._value}\u0000${result.reason}`;
      if (this.isConnected && signature !== this.lastErrorSignature) {
        this.lastErrorSignature = signature;
        this.emit('lr-error', {
          reason: result.reason,
          value: this._value,
          format: result.format,
        });
        if (!isInitialUpdate) {
          this.announcements.announceAssertive(this.localize('valueInvalid'));
        }
      }
    } else {
      this.lastErrorSignature = undefined;
    }
  }

  private resolveSvgAccessibleName(encoded: LyraBarcodeEncodeSuccess): {
    readonly decorative: boolean;
    readonly name: string | undefined;
  } {
    const authored = hostAriaLabel(this);
    if (this.decorative || authored === '') {
      return { decorative: true, name: undefined };
    }
    const name =
      normalizeLabel(authored) ??
      normalizeLabel(this._label) ??
      normalizeLabel(encoded.normalizedText) ??
      encoded.format.toUpperCase();
    return { decorative: false, name };
  }

  private renderText(
    encoded: LyraBarcodeEncodeSuccess,
    barsStartX: number,
    totalWidth: number,
    textY: number,
    textFontSize: number,
    useSplitGs1Text: boolean,
  ): SVGTemplateResult {
    const moduleWidth = this._width;
    const text = encoded.normalizedText;
    if (useSplitGs1Text && encoded.format === 'ean13') {
      const outsideLeftX = barsStartX - 3.5 * moduleWidth;
      const leftCenterX = barsStartX + 24 * moduleWidth;
      const rightCenterX = barsStartX + 71 * moduleWidth;
      return svg`<text part="text" y=${textY} font-size=${textFontSize} text-anchor="middle"
        ><tspan x=${outsideLeftX}>${text.slice(0, 1)}</tspan><tspan x=${leftCenterX}>${text.slice(1, 7)}</tspan><tspan x=${rightCenterX}>${text.slice(7, 13)}</tspan></text>`;
    }
    if (useSplitGs1Text && encoded.format === 'ean8') {
      const leftCenterX = barsStartX + 17 * moduleWidth;
      const rightCenterX = barsStartX + 50 * moduleWidth;
      return svg`<text part="text" y=${textY} font-size=${textFontSize} text-anchor="middle"
        ><tspan x=${leftCenterX}>${text.slice(0, 4)}</tspan><tspan x=${rightCenterX}>${text.slice(4, 8)}</tspan></text>`;
    }
    if (useSplitGs1Text && encoded.format === 'upca') {
      const outsideLeftX = barsStartX - 3.5 * moduleWidth;
      const leftCenterX = barsStartX + 27.5 * moduleWidth;
      const rightCenterX = barsStartX + 67.5 * moduleWidth;
      const outsideRightX = barsStartX + 98.5 * moduleWidth;
      return svg`<text part="text" y=${textY} font-size=${textFontSize} text-anchor="middle"
        ><tspan x=${outsideLeftX}>${text.slice(0, 1)}</tspan><tspan x=${leftCenterX}>${text.slice(1, 6)}</tspan><tspan x=${rightCenterX}>${text.slice(6, 11)}</tspan><tspan x=${outsideRightX}>${text.slice(11, 12)}</tspan></text>`;
    }
    return svg`<text part="text" x=${totalWidth / 2} y=${textY} font-size=${textFontSize} text-anchor="middle">${text}</text>`;
  }

  private renderSvg(encoded: LyraBarcodeEncodeSuccess): TemplateResult {
    const moduleWidth = this._width;
    const barHeight = this._height;
    const marginModules = this._margin;
    const quietZonePx = marginModules * moduleWidth;
    const symbolWidthPx = encoded.totalModules * moduleWidth;

    const hasBearer = encoded.format === 'itf14' && this.bearerBars;
    const bearerStrokePx = hasBearer ? Math.max(2, Math.round(moduleWidth * 2)) : 0;
    const barsStartX = bearerStrokePx + quietZonePx;
    const barsTopY = bearerStrokePx;
    const totalWidth = symbolWidthPx + quietZonePx * 2 + bearerStrokePx * 2;
    const frameBottomY = barHeight + bearerStrokePx * 2;

    const textFontSize = Math.max(8, Math.min(24, Math.round(moduleWidth * 7)));
    const isGs1Guarded =
      encoded.format === 'ean13' || encoded.format === 'ean8' || encoded.format === 'upca';
    const useSplitGs1Text =
      !this.withoutValueText &&
      isGs1Guarded &&
      (encoded.format === 'ean8' || marginModules >= MIN_OUTSIDE_DIGIT_MARGIN);
    const guardExtension =
      !this.withoutValueText && isGs1Guarded
        ? Math.round(textFontSize * (useSplitGs1Text ? 0.55 : 0.35))
        : 0;

    let totalHeight = frameBottomY;
    let textY = 0;
    if (!this.withoutValueText) {
      const textGap = Math.max(3, Math.round(textFontSize * 0.25));
      const textTopY = useSplitGs1Text ? frameBottomY : frameBottomY + guardExtension;
      textY = textTopY + textGap + Math.round(textFontSize * 0.85);
      totalHeight = textTopY + textGap + Math.round(textFontSize * 1.15);
    }

    const fillOverride = validColorOverride(this.fill);
    const bgOverride = validColorOverride(this.background);
    const svgStyles = {
      '--_lr-barcode-fill': fillOverride,
      '--_lr-barcode-bg': bgOverride,
    };

    const semantics = this.resolveSvgAccessibleName(encoded);

    return html`<svg
      part="svg"
      xmlns="http://www.w3.org/2000/svg"
      width=${totalWidth}
      height=${totalHeight}
      viewBox=${`0 0 ${totalWidth} ${totalHeight}`}
      preserveAspectRatio="xMidYMid meet"
      role=${semantics.decorative ? nothing : 'img'}
      aria-label=${semantics.decorative ? nothing : semantics.name}
      aria-hidden=${semantics.decorative ? 'true' : nothing}
      style=${styleMap(svgStyles)}
    ><g part="bars" shape-rendering="crispEdges">${hasBearer
        ? svg`<rect x="0" y="0" width=${totalWidth} height=${bearerStrokePx}></rect><rect x="0" y=${barsTopY + barHeight} width=${totalWidth} height=${bearerStrokePx}></rect><rect x="0" y="0" width=${bearerStrokePx} height=${frameBottomY}></rect><rect x=${totalWidth - bearerStrokePx} y="0" width=${bearerStrokePx} height=${frameBottomY}></rect>`
        : nothing}${encoded.bars.map(
        (bar) =>
          svg`<rect x=${barsStartX + bar.x * moduleWidth} y=${barsTopY} width=${bar.width * moduleWidth} height=${bar.guard ? barHeight + guardExtension : barHeight}></rect>`,
      )}</g>${!this.withoutValueText
        ? this.renderText(encoded, barsStartX, totalWidth, textY, textFontSize, useSplitGs1Text)
        : nothing}</svg>`;
  }

  override render(): TemplateResult {
    const result = this.encodeResult;
    if (!result.ok) {
      if (result.reason === 'empty') {
        return html`<div part="base"><div part="empty">${this.localize('noData')}</div></div>`;
      }
      return html`<div part="base"><div part="error">${this.localize('valueInvalid')}</div></div>`;
    }
    return html`<div part="base">${this.renderSvg(result)}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-barcode': LyraBarcode;
  }
}
