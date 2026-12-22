import { html, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { declaredDefaultConverter } from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styles } from './tab-panel.styles.js';

/**
 * `<lr-tab-panel>` — the content revealed by the `<lr-tab>` whose `panel` matches this element's
 * `name`. Mirrors `wa-tab-panel` / `sl-tab-panel`.
 *
 * Deliberately carries no `role="tabpanel"` of its own: `<lr-tab-group>` renders the
 * `role="tabpanel"` wrapper this element is projected into, and a second nested tabpanel role
 * would leave the panel announced twice. Show/hide is the group's job too.
 *
 * @customElement lr-tab-panel
 * @slot - The panel's content.
 * @csspart base - The panel content wrapper.
 * @csspart tab-panel - Web Awesome-named alias on the same wrapper as `base`.
 * @cssprop [--padding=0] - Inner panel padding.
 * @cssprop [--lr-tab-panel-overflow=visible] - `overflow` of the panel content wrapper. Defaults to `auto` inside `<lr-tab-group fill-body>` so bounded panels scroll without clipping.
 * @status stable
 * @since 8.0.0
 */
export class LyraTabPanel extends LyraElement {
  static override styles = [LyraElement.styles, styles];

  /** Matches the `panel` of the `<lr-tab>` that reveals this panel. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) name = '';

  /** Whether this panel is active. The owning group synchronizes it after hydration; setting it
   * explicitly supplies the SSR-visible panel. */
  @property({ type: Boolean, reflect: true }) active = false;

  /** Turns the panel and its content wrapper into a height-filling flex column (`min-block-size: 0`)
   * so nested scroll containers or full-height layouts can stretch inside `<lr-tab-group fill-body>`. */
  @property({ type: Boolean, reflect: true }) fill = false;

  override render(): TemplateResult {
    return html`<div part="base tab-panel"><slot></slot></div>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-tab-panel': LyraTabPanel; } }
