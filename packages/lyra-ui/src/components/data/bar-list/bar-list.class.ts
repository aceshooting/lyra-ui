import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { bdi } from '../../../internal/bidi.js';
import { chartValueFractionDigits } from '../../../internal/chart-number-format.js';
import { callerFormatterString } from '../../../internal/caller-format.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { blankNumberConverter, declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import type { BarListHints } from './bar-list-hints.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { LYRA_VARIANT_VALUES } from '../../../internal/variant-values.js';
import type { LyraVariant } from '../../../internal/variants.js';
import { styles } from './bar-list.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chart, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_details, LYRA_DEFAULT_noData, LYRA_DEFAULT_radialBarSegment } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** One ranked row of a bar list. */
export interface LyraBarListItem {
  /** Row name, rendered as real text over the bar. Caller-owned copy. */
  readonly label: string;
  /** The measured value. Non-finite input renders the localized no-data text and an empty bar. */
  readonly value: number;
  /** Semantic fill for this row's bar. Omitted rows use the shared bar color. */
  readonly variant?: LyraVariant;
  /** Unique stable identity for selection and keyed slots. */
  readonly key?: string;
  /** CSS color overriding the variant fill when valid. */
  readonly color?: string;
  /** Caller-authored secondary line, also used as the keyed slot fallback. */
  readonly secondary?: string;
  /** Additional caller-authored text for the disclosure or label tooltip. */
  readonly hint?: string;
  /** Absolute portion of the row value to hatch at its logical end. */
  readonly markerValue?: number;
  /** Optional navigation URL for the row. Validated through `safeLinkHref()`; unsafe schemes and
   *  blank values are ignored. Ignored on rows rendering a selection `toggle`. */
  readonly href?: string;
  /** Optional browsing context target (such as `'_blank'`) for a linked row. */
  readonly target?: string;
  /** Optional link relationship tokens for a linked row. `opener` is stripped and
   *  `noopener noreferrer` are added automatically whenever `target` is non-empty. */
  readonly rel?: string;
}

/** Row ordering: largest first, smallest first, or the caller's own order. */
export type LyraBarListSort = 'descending' | 'ascending' | 'none';

/** Presentation for each row's hint text. */
export type LyraBarListHintMode = 'disclosure' | 'tooltip';

/** Formats a row value for display; receives the item's finite value. */
export type LyraBarListValueFormatter = (value: number) => string;

export interface LyraBarListEventMap {
  'lr-row-activate': CustomEvent<{ key: string }>;
  'lr-selection-change': CustomEvent<{
    /** The selected key, or an empty string after the selection was cleared. */
    selectedKey: string;
    /** @deprecated Use `selectedKey`. */
    selected: string;
  }>;
}

const SORT_VALUES: readonly LyraBarListSort[] = ['descending', 'ascending', 'none'];
const BAR_LIST_SORT = literalSetConverter(SORT_VALUES, 'descending');

interface ResolvedRow {
  readonly label: string;
  readonly index: number;
  key: string;
  readonly color: string | undefined;
  readonly secondary: string;
  readonly hint: string;
  readonly markerValue: number;
  readonly href: string | undefined;
  readonly target: string | undefined;
  readonly rel: string | undefined;
  /** `null` when the item's value is missing or non-finite. */
  readonly value: number | null;
  readonly variant: LyraVariant | undefined;
}

function validRows(value: unknown): ResolvedRow[] {
  if (!Array.isArray(value)) return [];
  const rows: ResolvedRow[] = [];
  const keys = new Set<string>();
  const duplicates = new Set<string>();
  for (const entry of value as readonly unknown[]) {
    if (!isSafeNonArrayObject(entry)) continue;
    const { label, value: rowValue, variant, key, color, secondary, hint, markerValue, href, target, rel } = entry as Partial<Record<keyof LyraBarListItem, unknown>>;
    if (typeof label !== 'string') continue;
    const rowKey = typeof key === 'string' && key.trim() ? key : '';
    if (rowKey) {
      if (keys.has(rowKey)) duplicates.add(rowKey);
      keys.add(rowKey);
    }
    const safeHref = safeLinkHref(href) ?? undefined;
    const resolvedTarget = safeHref && typeof target === 'string' && target.trim() ? target.trim() : undefined;
    const resolvedRel = safeHref
      ? resolveGuardedRel(typeof rel === 'string' ? rel : undefined, resolvedTarget)
      : undefined;
    rows.push({
      label,
      index: rows.length,
      key: rowKey,
      color: sanitizeCssColor(color),
      secondary: typeof secondary === 'string' ? secondary : '',
      hint: typeof hint === 'string' ? hint : '',
      markerValue: typeof markerValue === 'number' ? Math.max(0, finiteNumber(markerValue, 0)) : 0,
      href: safeHref,
      target: resolvedTarget,
      rel: resolvedRel,
      value: typeof rowValue === 'number' && Number.isFinite(rowValue) ? rowValue : null,
      variant: (LYRA_VARIANT_VALUES as readonly unknown[]).includes(variant) ? (variant as LyraVariant) : undefined,
    });
  }
  if (duplicates.size) {
    for (const row of rows) if (duplicates.has(row.key)) row.key = '';
  }
  return rows;
}

/** Stable value ordering (`index` is each row's source position); rows without a value always
 *  sort last. */
function sortRows(rows: ResolvedRow[], sort: LyraBarListSort): ResolvedRow[] {
  if (sort === 'none') return rows;
  const direction = sort === 'ascending' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (a.value === null || b.value === null) {
      if (a.value === b.value) return a.index - b.index;
      return a.value === null ? 1 : -1;
    }
    return (a.value - b.value) * direction || a.index - b.index;
  });
}

/**
 * `<lr-bar-list>` — a ranked list of horizontal bars rendered as plain DOM, each row carrying its
 * real label over the bar and its formatted value at the row's end.
 *
 * The rows are a labeled list, so every row is read as its own text — "label value" — while the
 * bars themselves are decorative (`aria-hidden`). Bars are measured against `max` when it is a
 * positive finite number, otherwise against the largest value in `items`. Values above the scale
 * fill the track without spilling; zero, negative and missing values render an empty bar.
 *
 * Values are formatted with `Intl.NumberFormat` for the component's effective locale unless a
 * host-only `valueFormatter` is supplied; a formatter that throws or returns a non-string falls
 * back to the locale format for that row. A missing or non-finite value renders the localized
 * no-data text and always sorts last.
 *
 * `items` is an owned collection: each assignment is detached into a frozen snapshot of at most
 * the first 10,000 entries, so later caller mutation has no effect until a new array is assigned.
 * Entries that are not records, or that have no string `label`, are skipped. When entries were left
 * out by the limit, `[part="limit"]` says so, and a later change of it is announced.
 *
 * An empty list renders the localized no-data text in `[part="empty"]` and no list.
 *
 * @customElement lr-bar-list
 * @csspart base - The container element.
 * @csspart list - The labeled list of rows.
 * @csspart row - One ranked row; its text is the row's label followed by its value.
 * @csspart bar - A row's decorative bar, drawn behind its label.
 * @csspart label - A row's name.
 * @csspart value - A row's formatted value.
 * @slot label-<key> - Rich label for the row with that unique key; falls back to the row label and names the toggle.
 * @slot secondary-<key> - Rich secondary content for the row with that unique key; falls back to secondary text.
 * @event lr-row-activate - A user activated a keyed row. Detail contains its key.
 * @event lr-selection-change - The selected key changed through user activation (`detail: { selectedKey }`). An empty key clears selection.
 * @csspart toggle - The row's native toggle button when selection is enabled.
 * @csspart link - The row's stretched anchor when the item provides a safe `href` (and does not render a `toggle`).
 * @csspart secondary - The secondary line, independent of the row button.
 * @csspart hint - The independent disclosure for caller-provided hint text.
 * @csspart hint-trigger - The disclosure control.
 * @csspart marker - The hatched absolute portion of the visible bar.
 * @csspart empty - The localized no-data text shown when there are no rows.
 * @csspart limit - Notice that entries of `items` were left out because the input limit was reached.
 * @cssprop [--lr-bar-list-bar-color=var(--lr-color-brand-fill-quiet)] - Fill of every bar whose row
 *   has no `variant`.
 * @cssprop [--lr-bar-list-bar-size=var(--lr-size-2rem)] - Block size of each row's bar.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Background of the row hint tooltip.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Border color of the row hint tooltip.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Corner radius of the row hint tooltip.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Shadow of the row hint tooltip.
 * @status experimental
 * @since 33.2.0
 */
export class LyraBarList extends LyraElement<LyraBarListEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chart: LYRA_DEFAULT_chart,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    details: LYRA_DEFAULT_details,
    noData: LYRA_DEFAULT_noData,
    radialBarSegment: LYRA_DEFAULT_radialBarSegment,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['items']);

  static override styles = [LyraElement.styles, styles, srOnly];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    selected: 'selectedKey',
  };

  /** The rows to rank. Assigned arrays are detached; assign a new array to publish a change. */
  @property({ attribute: false }) items: readonly LyraBarListItem[] = [];

  /** Accessible name for the list of rows. A host `aria-label` wins over it; blank falls back to a
   *  localized generic chart name. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** The value a full-length bar represents. Unset, non-finite or non-positive uses the largest
   *  value in `items`. */
  @property({ converter: blankNumberConverter(undefined) }) max?: number;

  /** Row order: `descending` (largest first, the default), `ascending`, or `none` to keep the order
   *  of `items`. Rows without a value always come last when sorting. An unsupported value or a
   *  removed attribute reads as `descending`, repairing a present reflected attribute. */
  @property({ reflect: true, converter: BAR_LIST_SORT })
  sort: LyraBarListSort = 'descending';

  /** Enable native toggle buttons for rows with a nonblank, unique key. */
  @property({ type: Boolean, reflect: true }) selectable = false;
  /** Wraps a long row label onto several lines at any width instead of truncating it with an
   *  ellipsis (a narrow allocation already wraps). Off by default. */
  @property({ type: Boolean, reflect: true, attribute: 'label-wrap' }) labelWrap = false;

  /** Present row hints in a disclosure (default) or in a hover- and keyboard-focus tooltip on the label. */
  @property({ attribute: 'hint-mode', converter: literalSetConverter(['disclosure', 'tooltip'], 'disclosure') })
  hintMode: LyraBarListHintMode = 'disclosure';

  /** Selected key, or an empty string for no selection. Programmatic writes emit no event. */
  @property({ reflect: true, attribute: 'selected-key', converter: declaredDefaultConverter('') }) selectedKey = '';

  /** Selected key. @deprecated Use `selected-key` (`selectedKey`). */
  @property({ converter: declaredDefaultConverter('') }) selected = '';

  /** Optional display formatter for row values. Host-only (no attribute); unset uses the locale's
   *  number format. */
  @property({ attribute: false }) valueFormatter?: LyraBarListValueFormatter;

  private formatValue(value: number): string {
    return callerFormatterString(this.valueFormatter, value) ??
      this.formatLocaleNumber(value, { maximumFractionDigits: chartValueFractionDigits(value) });
  }

  private scaleMax(rows: readonly ResolvedRow[]): number {
    const max = finiteNumber(Number(this.max), 0);
    if (max > 0) return max;
    let largest = 0;
    for (const row of rows) if (row.value !== null && row.value > largest) largest = row.value;
    return largest;
  }

  private barLength(value: number | null, scale: number): string {
    if (value === null || scale <= 0 || value <= 0) return '0%';
    return `${Math.min(1, value / scale) * 100}%`;
  }

  private focusRepairRequested = false;

  private importFocusRepair(): Promise<typeof import('../../../internal/control-focus-repair.js')> {
    return import('../../../internal/control-focus-repair.js');
  }

  /** Loads the focus repair with the first focus on a row control; after a failure the next focus asks again. */
  private onFocusIn(): void {
    if (this.focusRepairRequested || !this.shadowRoot!.activeElement) return;
    this.focusRepairRequested = true;
    this.focusBeforeRepair = null;
    this.importFocusRepair().then(({ repairControlFocusOnUpdate, repairUnavailableControlFocus }) => {
      repairControlFocusOnUpdate(this, undefined, { nearest: true });
      const lost = this.focusBeforeRepair;
      this.focusBeforeRepair = undefined;
      if (!lost || !this.isConnected) return;
      const rows = this.rowControls();
      repairUnavailableControlFocus(lost.control, [...rows.slice(lost.index), ...rows.slice(0, lost.index).reverse()], { hidden: true, preventScroll: true });
    }, () => {
      this.focusRepairRequested = false;
      this.focusBeforeRepair = undefined;
    });
  }

  private rowControls(): HTMLElement[] {
    return [...this.shadowRoot!.querySelectorAll<HTMLElement>('[part="toggle"], [part="link"], [part="hint-trigger"]')];
  }

  /** While the focus repair loads: the control that had the focus before the last render, and its place. */
  private focusBeforeRepair?: { readonly control: HTMLElement; readonly index: number } | null | undefined;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const control = this.focusBeforeRepair !== undefined && this.shadowRoot?.activeElement;
    if (control) this.focusBeforeRepair = { control: control as HTMLElement, index: this.rowControls().indexOf(control as HTMLElement) };
  }

  private activateRow(key: string): void {
    this.selectedKey = this.selectedKey === key ? '' : key;
    this.emit('lr-row-activate', { key });
    this.emit('lr-selection-change', { selectedKey: this.selectedKey, selected: this.selectedKey });
  }

  private hints?: BarListHints;
  /** The last pointer event on a row with its own control, for a hint module that is still loading. */
  private hintPointer?: { row: HTMLElement; event: PointerEvent };
  private loadingHints?: Promise<void>;
  private hintLoadGeneration = 0;
  @state() private hintLoadFailed = false;

  override disconnectedCallback(): void {
    this.hintLoadGeneration += 1;
    this.loadingHints = undefined;
    this.hints?.disconnect();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.hintLoadGeneration += 1;
    this.loadingHints = undefined;
    this.hints?.disconnect();
    super.adoptedCallback();
    this.announcements.adopted();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.hintLoadFailed = false;
    if (this.hasUpdated) this.requestUpdate();
  }

  private readonly announcements = new AnnouncementSinkController(this);

  private inputLimitMessage(): string {
    return publicCollectionTruncation(this, 'items') ? this.localize('chartInputLimit') : '';
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // A list rendered by a server can have the focus already.
    this.onFocusIn();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const notice = this.inputLimitMessage();
    this.announcements.transition('input-limit', notice ? 'limited' : 'ready', notice, 'polite');
    if (changed.has('hintMode')) this.hintLoadFailed = false;
    if (this.hintMode !== 'tooltip' || this.hintLoadFailed) {
      if (this.hintMode !== 'tooltip') {
        this.hintLoadGeneration += 1;
        this.loadingHints = undefined;
      }
      this.hints?.disconnect();
      return;
    }
    if (this.hints) this.hints.sync(this.renderRoot, false);
    else if (!this.loadingHints && this.renderRoot.querySelector('.hint-anchor')) {
      const generation = this.hintLoadGeneration;
      const attempt = import('./bar-list-hints.js').then(({ BarListHints }) => {
        if (generation !== this.hintLoadGeneration || !this.isConnected || this.hintMode !== 'tooltip') return;
        this.hintLoadFailed = false;
        this.hints = new BarListHints(this);
        this.hints.sync(this.renderRoot, true);
        const pointer = this.hintPointer;
        if (pointer?.row.matches(':hover')) this.hints.point(pointer.row, pointer.event);
      }, () => {
        if (generation === this.hintLoadGeneration && this.isConnected && this.hintMode === 'tooltip') {
          this.hintLoadFailed = true;
        }
      }).finally(() => {
        if (this.loadingHints === attempt) this.loadingHints = undefined;
      });
      this.loadingHints = attempt;
    }
  }

  // Idle reads return Lit's own promise; while the hint module loads, settle after it and after
  // the fallback render a failed load schedules.
  protected override getUpdateComplete(): Promise<boolean> {
    return this.loadingHints ? this.waitForHints() : super.getUpdateComplete();
  }

  private async waitForHints(): Promise<boolean> {
    let complete = await super.getUpdateComplete();
    while (this.loadingHints) {
      await this.loadingHints;
      complete = await super.getUpdateComplete();
    }
    return complete;
  }

  private renderRow(row: ResolvedRow, scale: number): TemplateResult {
    const id = `row-${row.index}`;
    const value = row.value === null ? this.localize('noData') : this.formatValue(row.value);
    const marker = Math.min(row.markerValue, Math.max(0, row.value ?? 0));
    const tooltipHint = this.hintMode === 'tooltip' && !this.hintLoadFailed && row.hint !== '';
    const label = html`<span part="label" id=${id + '-label'}
      aria-describedby=${tooltipHint ? id + '-hint' : nothing} ?data-tooltip=${tooltipHint}
      tabindex=${tooltipHint ? '0' : nothing}>${row.key
        ? html`<slot name=${'label-' + row.key}
            @slotchange=${(event: Event) => this.hints?.syncSlot(event.currentTarget as HTMLSlotElement)}>${bdi(row.label)}</slot>` : bdi(row.label)}</span>`;
    // The label of a row with its own control lets clicks through, so the row follows the pointer for it.
    const rowHint = tooltipHint && Boolean((this.selectable && row.key) || row.href);
    const hover = (entered: boolean) => (event: PointerEvent): void => {
      if (!(entered && event.pointerType === 'touch')) this.hints?.hover(event.currentTarget as HTMLElement, entered);
    };
    const point = rowHint ? (event: PointerEvent): void => {
      const rowElement = event.currentTarget as HTMLElement;
      this.hintPointer = { row: rowElement, event };
      this.hints?.point(rowElement, event);
    } : nothing;
    return html`<li part="row" @pointerenter=${point} @pointermove=${point} @pointerleave=${point}>
      <span part="bar" aria-hidden="true" data-variant=${row.variant ?? nothing}
        style=${styleMap({ inlineSize: this.barLength(row.value, scale), '--_lr-bar-list-color': row.color })}>
        ${marker > 0 ? html`<span part="marker" style=${styleMap({ inlineSize: this.barLength(marker, row.value ?? 0) })}></span>` : nothing}
      </span>
      ${tooltipHint ? html`<span class="hint-anchor"
        @pointerenter=${rowHint ? nothing : hover(true)}
        @pointerleave=${rowHint ? nothing : hover(false)}
        @focusin=${(event: FocusEvent) => this.hints?.focusIn(event.currentTarget as HTMLElement, event)}
        @focusout=${() => this.hints?.blur()}>
        ${label}
        <span class="hint-panel" role="tooltip" id=${id + '-hint'} hidden>${bdi(row.hint)}</span>
      </span>` : label}
      <span part="value" id=${id + '-value'}>${value}</span>
      ${this.selectable && row.key
        ? html`<button part="toggle" type="button"
            aria-labelledby=${id + '-label ' + id + '-value'} aria-pressed=${String(this.selectedKey === row.key)}
            @click=${() => this.activateRow(row.key)}></button>`
        : row.href
          ? html`<a part="link" href=${row.href} target=${row.target ?? nothing} rel=${row.rel ?? nothing}
              aria-labelledby=${id + '-label ' + id + '-value'}></a>`
          : nothing}
      ${marker > 0 ? html`<span class="sr-only">${this.localize('radialBarSegment', undefined, {
        label: row.label, value: this.formatValue(marker), max: value,
      })}</span>` : nothing}
      ${row.key || row.secondary ? html`<span part="secondary">${row.key
        ? html`<slot name=${'secondary-' + row.key}>${bdi(row.secondary)}</slot>` : bdi(row.secondary)}</span>` : nothing}
      ${row.hint && !tooltipHint ? html`<details part="hint"><summary part="hint-trigger"
        aria-labelledby=${id + '-hint ' + id + '-label'}><span id=${id + '-hint'}>${this.localize('details')}</span></summary>
        ${bdi(row.hint)}</details>` : nothing}
    </li>`;
  }

  private sortedRowsMemo?: {
    items: readonly LyraBarListItem[];
    sort: LyraBarListSort;
    rows: ReturnType<typeof sortRows>;
  };

  private resolvedRows(): ReturnType<typeof sortRows> {
    const sort = this.sort;
    const memo = this.sortedRowsMemo;
    if (memo && memo.items === this.items && memo.sort === sort) return memo.rows;
    const rows = sortRows(validRows(this.items), sort);
    this.sortedRowsMemo = { items: this.items, sort, rows };
    return rows;
  }

  override render(): TemplateResult {
    const rows = this.resolvedRows();
    const message = this.inputLimitMessage();
    const notice = message ? html`<p part="limit">${message}</p>` : nothing;
    if (rows.length === 0) {
      return html`<div part="base"><p part="empty">${this.localize('noData')}</p>${notice}</div>`;
    }
    const scale = this.scaleMax(rows);
    const name = hostAriaLabel(this) ?? normalizeLabel(this.label) ?? this.localize('chart');
    return html`<div part="base" @focusin=${this.onFocusIn}>
      <ul part="list" role="list" aria-label=${name}>
        ${repeat(rows, row => row.key ? 'key:' + row.key : 'row:' + row.index + ':' + row.label,
          row => this.renderRow(row, scale))}
      </ul>${notice}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-bar-list': LyraBarList;
  }
}
