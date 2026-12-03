import { html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { bdi } from '../../../internal/bidi.js';
import { isCrossRealmPlainRecord, isRuntimeArray } from '../../../internal/object-guards.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraSize } from '../../../internal/variants.js';
import { styles } from './description-list.styles.js';

export type LyraDescriptionListColumns = 'auto' | '1' | '2';

export interface LyraDescriptionListItem {
  readonly label: string;
  readonly value: string | number;
  /** Aligns a value at the logical end. Omit to end-align numbers and start-align strings. */
  readonly align?: 'start' | 'end';
}

/**
 * A semantic description list for the facts in a detail panel. Use `items` for text and
 * localized numeric values, or slot native `dt` and `dd` elements for richer content.
 *
 * @customElement lr-description-list
 * @slot - Alternating native term (`dt`) and description (`dd`) elements. Replaces `items`.
 *   Set `data-align="end"` on a slotted description to end-align it and use tabular figures.
 * @csspart base - The native `dl` list.
 * @csspart label - A generated `dt` term.
 * @csspart value - A generated `dd` description.
 * @cssprop [--lr-description-list-label-color=var(--lr-color-text-quiet)] - Term text color.
 * @cssprop [--lr-description-list-column-gap=var(--lr-space-m)] - Space between the two columns.
 * @cssprop [--lr-description-list-row-gap=var(--lr-space-xs)] - Space between grid rows. Defaults to the active size tier.
 * @cssprop [--lr-description-list-font-size=var(--lr-font-size-sm)] - Text size for both terms and descriptions.
 * @cssprop [--lr-description-list-label-font-weight=var(--lr-font-weight-medium)] - Term font weight.
 * @status experimental
 * @since unreleased
 */
export class LyraDescriptionList extends LyraElement {
  static override styles = [LyraElement.styles, styles];

  /** Plain label/value pairs shown when the default slot is empty. */
  @property({ attribute: false }) items: readonly LyraDescriptionListItem[] = [];

  /** One column stacks each term above its description. Two columns place them side by side.
   *  Auto switches according to the width allocated to the list. */
  @property({ reflect: true }) columns: LyraDescriptionListColumns = 'auto';

  /** Row density on the shared size scale. */
  @property({ reflect: true }) size: LyraSize = 'm';

  private readonly slots = new SlotPresenceController(this);

  private renderItem(item: unknown): TemplateResult | typeof nothing {
    if (!isCrossRealmPlainRecord(item) || typeof item['label'] !== 'string') return nothing;
    const { label, value, align } = item;
    if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) return nothing;
    const numeric = typeof value === 'number';
    const endAligned = align === 'end' || (align !== 'start' && numeric);
    const text = numeric ? getNumberFormat(this.effectiveLocale, { maximumSignificantDigits: 21 }).format(value) : value;
    return html`<dt part="label">${bdi(label)}</dt><dd part="value" data-align=${endAligned ? 'end' : nothing}>${bdi(text)}</dd>`;
  }

  override render(): TemplateResult {
    const items = !this.slots.hasResolved() && isRuntimeArray(this.items) ? this.items : [];
    return html`<dl part="base"><slot></slot>${items.map((item) => this.renderItem(item))}</dl>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-description-list': LyraDescriptionList;
  }
}
