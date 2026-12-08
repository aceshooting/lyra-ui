import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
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
  /** Decorative leading icon name, shown before the label. Ignored when `swatch` is set. */
  readonly icon?: string;
  /** Decorative leading color swatch, any CSS color. An invalid color is ignored. */
  readonly swatch?: string;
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

  /** Plain label/value pairs shown when the default slot is empty. */
  @property({ attribute: false }) items: readonly LyraDescriptionListItem[] = [];

  /** One column stacks each term above its description. Two columns place them side by side.
   *  Auto switches according to the width allocated to the list. */
  @property({ reflect: true }) columns: LyraDescriptionListColumns = 'auto';

  /** Row density on the shared size scale. */
  @property({ reflect: true }) size: LyraSize = 'm';

  /** Icon library handed to every generated lead icon. Omit for the default library. */
  @property({ attribute: 'icon-library' }) iconLibrary?: string;

  private readonly slots = new SlotPresenceController(this);

  private renderItem(item: unknown): TemplateResult | typeof nothing {
    if (!isCrossRealmPlainRecord(item) || typeof item['label'] !== 'string') return nothing;
    const { label, value, align, icon, swatch } = item;
    if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) return nothing;
    const numeric = typeof value === 'number';
    const endAligned = align === 'end' || (align !== 'start' && numeric);
    const text = numeric ? getNumberFormat(this.effectiveLocale, { maximumSignificantDigits: 21 }).format(value) : value;
    const chip = typeof swatch === 'string' && swatch.trim() && CSS.supports('color', swatch.trim())
      ? html`<span part="lead swatch" aria-hidden="true" style=${styleMap({ '--_lr-description-list-swatch': swatch.trim() })}></span>`
      : typeof icon === 'string' && icon
        ? html`<lr-icon part="lead" name=${icon} library=${this.iconLibrary ?? nothing} aria-hidden="true"></lr-icon>`
        : nothing;
    return html`<dt part="label" data-lead=${chip === nothing ? nothing : ''}>${chip}${bdi(label)}</dt><dd part="value" data-align=${endAligned ? 'end' : nothing}>${bdi(text)}</dd>`;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'description-list');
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
