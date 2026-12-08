import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { bdi } from '../../../internal/bidi.js';
import { isCrossRealmPlainRecord } from '../../../internal/object-guards.js';
import { projectFrozenRows, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraSize } from '../../../internal/variants.js';
import { styles } from './description-list.styles.js';

export type LyraDescriptionListColumns = 'auto' | '1' | '2';

export interface LyraDescriptionListItem {
  readonly label: string;
  readonly value: string | number;
  /** Aligns a value at the logical end. Omit to end-align numbers and start-align strings. */
  readonly align?: 'start' | 'end';
  /** Decorative leading icon name, shown before the label. Ignored when `swatch` is set. */
  readonly icon?: string;
  /** Decorative leading color swatch, any CSS color. An invalid color is ignored. */
  readonly swatch?: string;
}

/** One validated item, read once from own data properties so no caller getter runs at render. */
interface ProjectedDescriptionListItem {
  readonly label: string;
  readonly value: string | number;
  readonly align: unknown;
  readonly icon: string | undefined;
  readonly swatch: string | undefined;
}

const EMPTY_ITEMS: readonly ProjectedDescriptionListItem[] = Object.freeze([]);

function projectDescriptionListItem(item: unknown): ProjectedDescriptionListItem | undefined {
  if (!isCrossRealmPlainRecord(item)) return undefined;
  const label = readOwnDataValue(item, 'label');
  const value = readOwnDataValue(item, 'value');
  if (typeof label !== 'string') return undefined;
  if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) return undefined;
  const icon = readOwnDataValue(item, 'icon');
  const swatch = readOwnDataValue(item, 'swatch');
  return Object.freeze({
    label,
    value,
    align: readOwnDataValue(item, 'align'),
    icon: typeof icon === 'string' && icon.trim() ? icon.trim() : undefined,
    swatch: typeof swatch === 'string' ? sanitizeCssColor(swatch.trim()) : undefined,
  });
}

/**
 * A semantic description list for the facts in a detail panel. Use `items` for text and
 * localized numeric values, or slot native `dt` and `dd` elements for richer content.
 *
 * @customElement lr-description-list
 * Generated items accept a decorative `icon` or `swatch` before the label. Slotted terms take any
 * leading content (an `<lr-icon aria-hidden="true">`, say) inside the `dt`.
 *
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
 * @cssprop [--lr-description-list-swatch-size=0.75em] - Width and height of a swatch.
 * @cssprop [--lr-description-list-label-font-weight=var(--lr-font-weight-medium)] - Term font weight.
 * @status experimental
 * @since 35.0.0
 */
export class LyraDescriptionList extends LyraElement {
  static override styles = [LyraElement.styles, styles];

  /** Plain label/value pairs shown when the default slot is empty. Read when assigned: reassign a
   *  new array to change them. At most the first 10,000 entries render. */
  @property({ attribute: false }) items: readonly LyraDescriptionListItem[] = [];

  /** One column stacks each term above its description. Two columns place them side by side.
   *  Auto switches according to the width allocated to the list. */
  @property({ reflect: true }) columns: LyraDescriptionListColumns = 'auto';

  /** Row density on the shared size scale. */
  @property({ reflect: true }) size: LyraSize = 'm';

  /** Icon library handed to every generated lead icon. Omit for the default library. */
  @property({ attribute: 'icon-library' }) iconLibrary?: string;

  private readonly slots = new SlotPresenceController(this);
  private projectedSource: unknown = EMPTY_ITEMS;
  private projectedItems: readonly ProjectedDescriptionListItem[] = EMPTY_ITEMS;
  /** Whether the latest render produced a generated lead icon, whose registration may be deferred. */
  private rendersIcon = false;

  /** A bounded, descriptor-only view of `items`, projected once per assigned collection. */
  private get effectiveItems(): readonly ProjectedDescriptionListItem[] {
    const source: unknown = this.items;
    if (source !== this.projectedSource) {
      this.projectedSource = source;
      this.projectedItems = projectFrozenRows(source, projectDescriptionListItem, PUBLIC_COLLECTION_ENTRY_LIMIT, EMPTY_ITEMS);
    }
    return this.projectedItems;
  }

  private renderItem({ label, value, align, icon, swatch }: ProjectedDescriptionListItem): TemplateResult {
    const numeric = typeof value === 'number';
    const endAligned = align === 'end' || (align !== 'start' && numeric);
    const text = numeric ? getNumberFormat(this.effectiveLocale, { maximumSignificantDigits: 21 }).format(value) : value;
    if (!swatch && icon) this.rendersIcon = true;
    const chip = swatch
      ? html`<span part="lead swatch" data-fill aria-hidden="true" style=${styleMap({ '--_lr-description-list-swatch': swatch })}></span>`
      : icon
        ? html`<lr-icon part="lead" name=${icon} library=${this.iconLibrary ?? nothing} aria-hidden="true"></lr-icon>`
        : nothing;
    return html`<dt part="label" data-lead=${chip === nothing ? nothing : ''}>${chip}${bdi(label)}</dt><dd part="value" data-align=${endAligned ? 'end' : nothing}>${bdi(text)}</dd>`;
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
    const items = this.slots.hasResolved() ? EMPTY_ITEMS : this.effectiveItems;
    return html`<dl part="base"><slot></slot>${items.map((item) => this.renderItem(item))}</dl>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-description-list': LyraDescriptionList;
  }
}
