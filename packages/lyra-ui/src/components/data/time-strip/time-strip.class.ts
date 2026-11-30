import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { blankNumberConverter } from '../../../internal/converters.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { resolveListMove, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { activateNonmodalOverlay, type OverlayHandle } from '../../../internal/nonmodal-overlay-manager.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { specialistTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { styleMap } from '../../../internal/style-map.js';
import { clipTimeStripRange, timeStripFraction } from './time-strip-range.js';
import { styles } from './time-strip.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartTableName, LYRA_DEFAULT_sequenceStripCategoryCount, LYRA_DEFAULT_sequenceStripUnnamedCategory, LYRA_DEFAULT_timeStripEdge, LYRA_DEFAULT_timeStripEnd, LYRA_DEFAULT_timeStripSegment, LYRA_DEFAULT_timeStripStart, LYRA_DEFAULT_timeStripSummary } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chartCategory, LYRA_DEFAULT_chartData, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


function entries<T>(value: readonly T[]): readonly T[] {
  return isRuntimeArray(value) ? value : [];
}

export interface TimeStripEdge {
  readonly start: number;
  readonly end: number;
  readonly label?: string;
}

export interface TimeStripSegment extends TimeStripEdge {
  readonly kind: string;
  readonly color?: string;
}

export interface TimeStripTick {
  readonly value: number;
  readonly label: string;
}

export type TimeStripStyle = 'solid' | 'outline' | 'pattern';

export interface TimeStripKind {
  readonly kind: string;
  readonly label?: string;
  readonly color?: string;
  /** Fraction of the track height, clamped to the interval [0, 1]. */
  readonly height?: number;
  readonly style?: TimeStripStyle;
}

/**
 * Displays intervals on a continuous numeric axis. Segments are sorted by start, clipped to
 * the visible axis, and drawn from inline start. Overlapping segments share the same row.
 * Empty or reversed ranges and nonfinite coordinates are omitted. Arrow keys move between
 * intervals in visual order. Home and End focus the chronological extremes.
 * @customElement lr-time-strip
 * @csspart base - The named group containing the strip.
 * @csspart track - The row of proportionally positioned segments.
 * @csspart segment - A single focusable interval.
 * @csspart tooltip - The detail for the hovered or keyboard-focused interval.
 * @csspart edge - An annotation below its interval.
 * @csspart tick - A labeled axis position.
 * @csspart legend - Counts grouped by kind.
 * @csspart summary - The accessible summary sentence.
 * @csspart table - The alternative data table.
 * @csspart empty - The localized empty state.
 * @cssprop [--lr-time-strip-height=var(--lr-size-1-5rem)] - Height of a full-size segment.
 * @status experimental
 * @since unreleased
 */
export class LyraTimeStrip extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartCategory: LYRA_DEFAULT_chartCategory,
    chartData: LYRA_DEFAULT_chartData,
    chartTableName: LYRA_DEFAULT_chartTableName,
    noData: LYRA_DEFAULT_noData,
    sequenceStripCategoryCount: LYRA_DEFAULT_sequenceStripCategoryCount,
    sequenceStripUnnamedCategory: LYRA_DEFAULT_sequenceStripUnnamedCategory,
    timeStripEdge: LYRA_DEFAULT_timeStripEdge,
    timeStripEnd: LYRA_DEFAULT_timeStripEnd,
    timeStripSegment: LYRA_DEFAULT_timeStripSegment,
    timeStripStart: LYRA_DEFAULT_timeStripStart,
    timeStripSummary: LYRA_DEFAULT_timeStripSummary,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['segments', 'kinds', 'edges', 'ticks']);
  static override styles = [LyraElement.styles, specialistTokens, styles];

  /** Lower bound, in caller-defined units. */
  @property({ converter: blankNumberConverter(0) }) min = 0;
  /** Upper bound, in the same units as min. */
  @property({ converter: blankNumberConverter(100) }) max = 100;
  /** Intervals in caller-defined units. Each assignment is detached. */
  @property({ attribute: false }) segments: readonly TimeStripSegment[] = [];
  /** Presentation and display names keyed by segment kind. */
  @property({ attribute: false }) kinds: readonly TimeStripKind[] = [];
  /** Optional underlines spanning subranges, with caller-owned labels. */
  @property({ attribute: false }) edges: readonly TimeStripEdge[] = [];
  /** Labeled positions on the numeric axis. */
  @property({ attribute: false }) ticks: readonly TimeStripTick[] = [];
  /** Accessible name; a host aria-label takes precedence. */
  @property() label = '';
  /** Caller-supplied summary replacing the localized axis and count. */
  @property() summary = '';

  @state() private current = 0;
  @state() private hovered: number | null = null;
  @state() private keyboard: number | null = null;
  private overlay?: OverlayHandle;

  override disconnectedCallback(): void {
    this.hideTooltip();
    super.disconnectedCallback();
  }

  private hideTooltip(): void {
    this.overlay?.deactivate({ restoreFocus: false });
    this.overlay = undefined;
    this.hovered = null;
    this.keyboard = null;
  }

  private restoreSegmentFocus = false;

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('segments') || changed.has('min') || changed.has('max')) {
      this.hovered = null;
      this.restoreSegmentFocus = this.shadowRoot?.activeElement?.getAttribute('part') === 'segment';
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (this.restoreSegmentFocus && !this.shadowRoot?.activeElement) {
      const target = this.renderRoot.querySelector<HTMLElement>('[part="segment"][tabindex="0"], [part~="empty"]');
      const outside = this.ownerDocument.activeElement;
      queueMicrotask(() => {
        if (target?.isConnected && !this.shadowRoot?.activeElement && this.ownerDocument.activeElement === outside) {
          target.focus();
        }
      });
    }
    this.restoreSegmentFocus = false;
    const tip = () => this.renderRoot.querySelector<HTMLElement>('[role="tooltip"]');
    if (tip()) {
      this.overlay ??= activateNonmodalOverlay({ host: this, panel: tip, onEscape: () => this.hideTooltip() });
    } else {
      this.overlay?.deactivate({ restoreFocus: false });
      this.overlay = undefined;
    }
  }

  private move(event: KeyboardEvent, current: number, count: number): void {
    if (shouldIgnoreNavigationKey(event)) return;
    const next = resolveListMove(event, { current, count, orientation: 'horizontal', direction: this.effectiveDirection });
    if (next === null) return;
    event.preventDefault();
    this.renderRoot.querySelectorAll<HTMLElement>('[part="segment"]')[next]?.focus();
  }

  override render(): TemplateResult {
    const min = finiteNumber(this.min, this.max);
    const max = finiteNumber(this.max, min);
    const format = getNumberFormat(this.effectiveLocale);
    const kinds = new Map<string, TimeStripKind>();
    for (const kind of entries(this.kinds)) {
      if (typeof kind?.kind === 'string') kinds.set(kind.kind, kind);
    }
    const rows = entries(this.segments).flatMap(segment => {
      if (typeof segment?.kind !== 'string') return [];
      const range = clipTimeStripRange(segment.start, segment.end, min, max);
      if (!range) return [];
      if (!kinds.has(segment.kind)) kinds.set(segment.kind, { kind: segment.kind });
      return [{ segment, range }];
    }).sort((a, b) => a.range.start - b.range.start);
    const palette = new Map([...kinds.keys()].map((key, index) => [key, `var(--lr-color-chart-${index % 8 + 1})`]));
    const counts = new Map<string, number>();
    const name = hostAriaLabel(this) ?? normalizeLabel(this.label) ?? this.localize('chartData');
    const summary = normalizeLabel(this.summary) ?? this.localize('timeStripSummary', undefined, {
      count: format.format(rows.length), min: format.format(min), max: format.format(max),
    });
    const data = rows.map(({ segment, range }) => {
      const kind = kinds.get(segment.kind)!;
      const category = normalizeLabel(kind.label) ?? normalizeLabel(kind.kind) ?? this.localize('sequenceStripUnnamedCategory');
      const label = normalizeLabel(segment.label) ?? category;
      const start = format.format(range.start);
      const end = format.format(range.end);
      counts.set(kind.kind, (counts.get(kind.kind) ?? 0) + 1);
      const detail = this.localize('timeStripSegment', undefined, { label, start, end });
      return { kind, category, label, start, end, detail, offset: range.offset, paint: {
        insetInlineStart: `${range.offset * 100}%`, inlineSize: `${range.width * 100}%`,
        blockSize: `${finiteRange(kind.height ?? 1, 1, 0, 1) * 100}%`,
        '--_lr-time-strip-paint': sanitizeCssColor(segment.color) ?? sanitizeCssColor(kind.color) ?? palette.get(kind.kind),
      } };
    });
    const tip = data[this.hovered ?? this.keyboard ?? -1];
    const active = Math.min(this.current, data.length - 1);
    return html`<div part="base" role="group" aria-label=${name}>
      ${data.length ? html`<p part="summary">${summary}</p>
        <div class="plot"><div part="track" role="list" aria-label=${name}>
          ${data.map((row, i) =>
            // hit-area-exempt: each inspectable mark must preserve its numeric width and intervening gaps.
            html`<div part="segment" role="listitem" tabindex=${i === active ? 0 : -1}
            aria-label=${row.detail} data-style=${row.kind.style ?? 'solid'} style=${styleMap(row.paint)}
            @pointerleave=${(event: PointerEvent) => {
              if (!event.relatedTarget || event.relatedTarget !== this.renderRoot.querySelector('[role="tooltip"]')) this.hovered = null;
            }}
            @pointerenter=${() => { this.hovered = i; }}
            @focus=${(event: FocusEvent) => { this.current = i; this.keyboard = isKeyboardFocusEvent(event) ? i : null; }}
            @blur=${() => queueMicrotask(() => {
              if (this.shadowRoot?.activeElement?.getAttribute('part') !== 'segment') this.keyboard = null;
            })}
            @keydown=${(event: KeyboardEvent) => this.move(event, i, data.length)}></div>`)}
        </div>
        ${tip ? html`<div part="tooltip" role="tooltip" @pointerleave=${() => { this.hovered = null; }} style=${styleMap({
          insetInlineStart: tip.offset <= 0.5 ? tip.paint.insetInlineStart : undefined,
          insetInlineEnd: tip.offset > 0.5 ? `${100 - tip.offset * 100}%` : undefined,
          maxInlineSize: `${Math.max(tip.offset, 1 - tip.offset) * 100}%`,
        })}>${tip.detail}</div>` : nothing}</div>
        ${entries(this.edges).map(edge => {
          const range = edge && clipTimeStripRange(edge.start, edge.end, min, max);
          return range ? html`<div part="edge" role="note" aria-label=${this.localize('timeStripSegment', undefined, {
            label: normalizeLabel(edge.label) ?? this.localize('timeStripEdge'),
            start: format.format(range.start), end: format.format(range.end),
          })} style=${styleMap({
            marginInlineStart: `${range.offset * 100}%`, inlineSize: `${range.width * 100}%`,
          })}>${edge.label}</div>` : nothing;
        })}
        <div class="axis">${entries(this.ticks).map(tick => {
          if (!Number.isFinite(tick?.value) || tick.value < min || tick.value > max) return nothing;
          const fraction = timeStripFraction(tick.value, min, max);
          const anchor = fraction === 0 ? 0 : fraction === 1 ? 1 : 0.5;
          return html`<span part="tick" style=${styleMap({ insetInlineStart: `${fraction * 100}%`,
            maxInlineSize: anchor === 0.5 ? `${Math.min(fraction, 1 - fraction) * 200}%` : undefined,
            '--_lr-time-strip-anchor': `${anchor * 100}%` })}>${tick.label}</span>`;
        })}</div>
        <ul part="legend">${[...kinds].map(([key, kind]) => html`<li>
          <span class="swatch" aria-hidden="true" data-style=${kind.style ?? 'solid'}
            style=${styleMap({ '--_lr-time-strip-paint': sanitizeCssColor(kind.color) ?? palette.get(key) })}></span>
          ${this.localize('sequenceStripCategoryCount', undefined, {
            label: normalizeLabel(kind.label) ?? normalizeLabel(key) ?? this.localize('sequenceStripUnnamedCategory'),
            count: format.format(counts.get(key) ?? 0),
          })}</li>`)}</ul>
        <details><summary>${this.localize('chartData')}</summary>
          <table part="table"><caption>${name}</caption><thead><tr>
            ${[this.localize('chartTableName'), this.localize('chartCategory'), this.localize('timeStripStart'),
              this.localize('timeStripEnd')].map(header => html`<th scope="col">${header}</th>`)}
          </tr></thead><tbody>${data.map(row => html`<tr><th scope="row">${row.label}</th><td>${row.category}</td>
            <td>${row.start}</td><td>${row.end}</td></tr>`)}</tbody></table>
        </details>` : html`<p part="summary empty" tabindex="-1">${this.localize('noData')}</p>`}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-time-strip': LyraTimeStrip;
  }
}
