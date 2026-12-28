import { declaredDefaultConverter } from '../../../internal/converters.js';
import type { PropertyValues } from 'lit';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { html, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hasSlotContent } from '../../../internal/slot-content.js';
import { SlotTextObserver } from '../../../internal/slot-text-observer.js';
import { styles } from './result-field.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_resultFieldLabel } from '../../../internal/default-strings/agent-tools.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/**
 * `<lr-result-field>` — a single label/value row, meant for use inside a
 * `<lr-result-card>` body (though it works standalone too). Renders as a
 * dense "label: value" line by default — e.g. "Status: 200 OK" or
 * "Duration: 340ms" — matching the compact, small-card presentation this
 * pair exists for.
 *
 * @customElement lr-result-field
 * @slot - Rich value content (e.g. a `<lr-chip>` status badge, or a plain
 * text override), taking precedence over the `value` prop whenever it has
 * an element or non-whitespace text.
 * @csspart base - The row container.
 * @csspart label - The label text (including its trailing colon).
 * @csspart value - The wrapper around the value — either the slotted
 * content or the plain `value` prop text.
 * @status stable
 * @since 4.0.0
 */
export class LyraResultField extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    resultFieldLabel: LYRA_DEFAULT_resultFieldLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** The field name, e.g. "Status". Leave unset or remove the attribute to render a value with no label. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Plain-text value, e.g. "200 OK". Ignored once the default slot carries
   *  real content — see the `@slot` doc. */
  @property({ converter: declaredDefaultConverter('') }) value = '';

  @state() private hasValueSlot = false;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) {
      this.seedFirstRenderState(() => {
        this.hasValueSlot = hasSlotContent(this);
      });
    }
  }

  private onSlotChange = (): void => {
    this.updateBrowserDerivedState(() => {
      this.hasValueSlot = hasSlotContent(this);
    });
  };

  constructor() {
    super();
    new SlotTextObserver(this, [''], this.onSlotChange);
  }

  override render(): TemplateResult {
    const label = normalizeLabel(this.label);
    const hasLabel = label !== undefined;
    return html`
      <div part="base">
        ${hasLabel
          ? html`<span part="label">${this.localize('resultFieldLabel', undefined, { label })}</span>`
          : nothing}
        <span part="value"><slot ?hidden=${!this.renderSlotPresence(this.hasValueSlot)} @slotchange=${this.onSlotChange}></slot>${this
          .hasValueSlot ? nothing : this.value}</span>
      </div>
    `;
  }
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-result-field': LyraResultField;
  }
}
