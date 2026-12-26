import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { bdi } from '../../../internal/bidi.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { isCrossRealmPlainRecord } from '../../../internal/object-guards.js';
import { projectFrozenRows, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { LYRA_SIZE_VALUES, type LyraSize } from '../../../internal/variants.js';
import { styles } from './description-list.styles.js';

export type LyraDescriptionListColumns = 'auto' | '1' | '2';

const DESCRIPTION_LIST_COLUMNS = literalSetConverter<LyraDescriptionListColumns>(['auto', '1', '2'], 'auto');
const DESCRIPTION_LIST_SIZE = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, 'm');

export interface LyraDescriptionListItem {
  readonly label: string;
  readonly value: string | number;
  /** Aligns a value at the logical end. Omit to end-align numbers and start-align strings. */
  readonly align?: 'start' | 'end';
  /** Decorative leading icon name, shown before the label. Ignored when `swatch` is set. */
  readonly icon?: string;
  /** Decorative leading color swatch, any CSS color. An invalid color is ignored. */
  readonly swatch?: string;
  /** Supplementary text for the value, such as the exact figure behind a rounded one. It is set as
   *  the value's native `title` and as its accessible description, so it is not hover-only. Caller
   *  data, not localized. Blank or non-string values are ignored. */
  readonly hint?: string;
}

const EMPTY_ITEMS: readonly LyraDescriptionListItem[] = Object.freeze([]);

function projectDescriptionListItem(item: unknown): LyraDescriptionListItem | undefined {
  if (!isCrossRealmPlainRecord(item)) return undefined;
  const label = readOwnDataValue(item, 'label');
  const value = readOwnDataValue(item, 'value');
  if (typeof label !== 'string') return undefined;
  if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) return undefined;
  const rawAlign = readOwnDataValue(item, 'align');
  const align = rawAlign === 'start' || rawAlign === 'end' ? rawAlign : undefined;
  const rawIcon = readOwnDataValue(item, 'icon');
  const icon = typeof rawIcon === 'string' && rawIcon.trim() ? rawIcon.trim() : undefined;
  const rawSwatch = readOwnDataValue(item, 'swatch');
  const swatch = typeof rawSwatch === 'string' ? sanitizeCssColor(rawSwatch.trim()) : undefined;
  const rawHint = readOwnDataValue(item, 'hint');
  const hint = typeof rawHint === 'string' && rawHint.trim() ? rawHint.trim() : undefined;
  return Object.freeze({
    label,
    value,
    ...(hint ? { hint } : {}),
    ...(align ? { align } : {}),
    ...(icon ? { icon } : {}),
    ...(swatch ? { swatch } : {}),
  });
}

/**
 * A semantic description list for the facts in a detail panel. Use `items` for text and
 * localized numeric values, or slot native `dt` and `dd` elements for richer content.
 *
 * Generated items accept a decorative `icon` or `swatch` before the label and an optional `hint`
 * for the value (its native title and accessible description). Slotted terms take any
 * leading content (an `<lr-icon aria-hidden="true">`, say) inside the `dt`.
 *
 * @customElement lr-description-list
 * @slot - Alternating native term (`dt`) and description (`dd`) elements. Replaces `items`.
 *   Set `data-align="end"` on a slotted description to end-align it and use tabular figures.
 * @csspart base - The native `dl` list.
 * @csspart label - A generated `dt` term.
 * @csspart lead - The decorative icon or swatch before a generated term.
 * @csspart swatch - The color chip of a generated `swatch` lead.
 * @csspart value - A generated `dd` description.
 * @cssprop [--lr-description-list-label-color=var(--lr-color-text-quiet)] - Term text color.
 * @cssprop [--lr-description-list-column-gap=var(--lr-space-m)] - Space between the two columns.
 * @cssprop [--lr-description-list-row-gap=var(--lr-space-xs)] - Space between grid rows. Defaults to the active size tier.
 * @cssprop [--lr-description-list-font-size=var(--lr-font-size-sm)] - Text size for both terms and descriptions.
 * @cssprop [--lr-description-list-lead-gap=var(--lr-space-xs)] - Space between a lead and its label.
 * @cssprop [--lr-description-list-lead-inline-size=var(--lr-icon-size,calc(var(--lr-size-1em)*1.25))] - Inline size reserved for a leading icon; swatch chips center horizontally within this width so mixed icon and swatch rows share one label column.
 * @cssprop [--lr-description-list-lead-color=inherit] - Color of a leading icon.
 * @cssprop [--lr-description-list-swatch-size=0.75em] - Width and height of a swatch.
 * @cssprop [--lr-description-list-swatch-radius=var(--lr-radius-xs)] - Corner radius of a swatch.
 * @cssprop [--lr-description-list-label-font-weight=var(--lr-font-weight-medium)] - Term font weight.
 * @cssprop [--lr-description-list-value-color=inherit] - Description text color.
 * @cssprop [--lr-description-list-value-font-weight=inherit] - Description font weight.
 * @cssprop [--lr-description-list-value-font-family=inherit] - Description font family.
 * @status experimental
 * @since 35.0.0
 */
export class LyraDescriptionList extends LyraElement {
  static override styles = [LyraElement.styles, styles];

  private readonly itemsSnapshot = new SnapshotProperty<readonly LyraDescriptionListItem[]>(
    EMPTY_ITEMS,
    (value) => projectFrozenRows(value, projectDescriptionListItem, PUBLIC_COLLECTION_ENTRY_LIMIT, EMPTY_ITEMS),
  );
  private _columns: LyraDescriptionListColumns = 'auto';
  private _size: LyraSize = 'm';

  /** Plain label/value pairs shown when the default slot is empty. Read when assigned: reassign a
   *  new array to change them. At most the first 10,000 entries render.
   * @default [] */
  @property({ attribute: false })
  get items(): readonly LyraDescriptionListItem[] {
    return this.itemsSnapshot.read();
  }
  set items(value: readonly LyraDescriptionListItem[]) {
    this.itemsSnapshot.assign(this, 'items', value);
  }

  /** One column stacks each term above its description. Two columns place them side by side.
   *  Auto switches according to the width allocated to the list.
   * @default 'auto' */
  @property({ reflect: true, converter: DESCRIPTION_LIST_COLUMNS })
  get columns(): LyraDescriptionListColumns {
    return this._columns;
  }
  set columns(next: LyraDescriptionListColumns) {
    const normalized = DESCRIPTION_LIST_COLUMNS.normalizeReflected(this, 'columns', next);
    const old = this._columns;
    if (old === normalized) return;
    this._columns = normalized;
    this.requestUpdate('columns', old);
  }

  /** Row density on the shared size scale.
   * @default 'm' */
  @property({ reflect: true, converter: DESCRIPTION_LIST_SIZE })
  get size(): LyraSize {
    return this._size;
  }
  set size(next: LyraSize) {
    const normalized = DESCRIPTION_LIST_SIZE.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }

  /** Icon library handed to every generated lead icon. Omit for the default library. */
  @property({ attribute: 'icon-library' }) iconLibrary?: string;

  private readonly slots = new SlotPresenceController(this);
  /** Whether the latest render produced a generated lead icon, whose registration may be deferred. */
  private rendersIcon = false;

  private renderItem({ label, value, align, icon, swatch, hint }: LyraDescriptionListItem, index: number): TemplateResult {
    const numeric = typeof value === 'number';
    const endAligned = align === 'end' || (align !== 'start' && numeric);
    const text = numeric ? this.formatLocaleNumber(value, { maximumSignificantDigits: 21 }) : value;
    if (!swatch && icon) this.rendersIcon = true;
    const chip = swatch
      ? html`<span part="lead swatch" data-fill aria-hidden="true" style=${styleMap({ '--_lr-description-list-swatch': swatch })}></span>`
      : icon
        ? html`<lr-icon part="lead" name=${icon} library=${this.iconLibrary ?? nothing} .locale=${this.renderMessageLocale} .strings=${this.strings} aria-hidden="true"></lr-icon>`
        : nothing;
    const hintId = hint ? `hint-${index}` : undefined;
    return html`<dt part="label" data-lead=${chip === nothing ? nothing : ''}>${chip}${bdi(label)}</dt><dd part="value" data-align=${endAligned ? 'end' : nothing} title=${hint ?? nothing} aria-describedby=${hintId ?? nothing}>${bdi(text)}${hint ? html`<span id=${hintId!} hidden>${hint}</span>` : nothing}</dd>`;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.rendersIcon) ensureLazyChildren(this, 'description-list');
  }

  override render(): TemplateResult {
    this.rendersIcon = false;
    const items = this.slots.hasResolved() ? EMPTY_ITEMS : this.items;
    const label = normalizeLabel(hostAriaLabel(this));
    return html`<dl part="base" aria-label=${label ?? nothing}><slot></slot>${items.map((item, index) => this.renderItem(item, index))}</dl>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-description-list': LyraDescriptionList;
  }
}
