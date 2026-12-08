import type { PropertyValues } from 'lit';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { html, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import type { LyraFrame, LyraSize } from '../../../internal/variants.js';
import { styles } from './result-card.styles.js';

/** Visual chrome for `<lr-result-card>`'s root — the library's shared container-frame vocabulary. */
export type ResultCardAppearance = LyraFrame;

/**
 * `<lr-result-card>` — a small bordered card shell for a custom tool-result
 * renderer's body (see `<lr-tool-result-view>`'s `registerToolRenderer()`
 * in `../tool-result-view/registry.js`). Purely visual, with no state of its
 * own beyond slot-presence tracking: it gives every custom renderer the same
 * "small card" language (border, radius, optional heading + header actions)
 * without each one hand-rolling its own box.
 *
 * Pairs with `<lr-result-field>` for the label/value rows that typically
 * make up the body, though the default slot accepts any content — nothing
 * here requires a `<lr-result-field>` specifically.
 *
 * @customElement lr-result-card
 * @slot - The card body — typically one or more `<lr-result-field>` rows.
 * @slot actions - Small header controls (e.g. a copy button), rendered
 * alongside the heading.
 * @csspart base - The outer bordered container.
 * @csspart header - The header row wrapping the heading and the `actions`
 * slot. Present in the DOM at all times (so a later `slotchange` on
 * `actions` is still observed) but `hidden` whenever there is no `heading`
 * and no `actions` content — an untitled, action-less card has no visible
 * header bar at all.
 * @csspart heading - The heading text. Truncates with an ellipsis and carries
 * its own native `title` attribute (the full string) so hovering the
 * truncated text reveals it. The host's native `HTMLElement.title` remains
 * independent and is never repurposed or removed. A plain label unless
 * `heading-level` exposes it to heading navigation.
 * @csspart actions - The wrapper around the `actions` slot. `hidden`
 * whenever the slot has no assigned content.
 * @csspart body - The wrapper around the default slot.
 * @cssprop [--lr-result-card-compact-header-padding=var(--lr-space-xs)] - `[part="header"]`
 *   block/inline padding while `size` is `s` or smaller.
 * @cssprop [--lr-result-card-compact-header-gap=var(--lr-space-xs)] - Gap between `[part="header"]`'s
 *   heading and actions while `size` is `s` or smaller.
 * @cssprop [--lr-result-card-compact-body-padding=var(--lr-space-xs)] - `[part="body"]` padding
 *   while `size` is `s` or smaller.
 * @cssprop [--lr-result-card-compact-body-gap=var(--lr-space-2xs)] - Gap between `[part="body"]`'s
 *   children while `size` is `s` or smaller.
 * @cssprop [--lr-result-card-bg=var(--lr-color-surface)] - Fill of the outer card
 *   (`[part="base"]`) while `frame="card"`. `frame="plain"` still removes the fill entirely.
 * @cssprop [--lr-result-card-border-color=var(--lr-color-border-subtle)] - Colour of the outer card's
 *   border and of the `[part="header"]` divider.
 * @cssprop [--lr-result-card-radius=var(--lr-radius-container)] - Corner radius of the outer card.
 *   `frame="plain"` still squares the corners.
 * @status stable
 * @since 4.0.0
 */
export class LyraResultCard extends LyraElement {
  static override styles = [LyraElement.styles, styles];

  /** Small visible heading for the card. Leave unset for an untitled card.
   *  This is deliberately separate from the host's native `title` tooltip. Removing the attribute clears its displayed text. */
  @property() heading = '';

  /** Semantic level of `[part="heading"]`. The default `none` keeps it a plain label; `1`–`6` also
   *  exposes it to heading navigation at that level. Invalid untyped values resolve to the default `none`. */
  @property({ attribute: 'heading-level' }) headingLevel: LyraHeadingLevel = 'none';

  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the header/body
   * padding for dense contexts (a card rendered as a row in a transcript or result list) -- same
   * convention as `lr-agent-run`'s `size`. `m` (the default) and larger keep the full card padding.
   * Purely a density knob: the border and background stay, so use `frame="plain"` instead to drop
   * the chrome entirely. `frame="plain"` leaves the dense padding and gaps intact when both are set.
   */
  @property({ reflect: true }) size: LyraSize = 'm';

  /** Explicit SSR presence hint for an `actions` slot. Browser upgrades also detect assignment
   * automatically, so ordinary client-authored markup does not need it. Server renderers cannot
   * inspect light DOM while rendering a custom element; set this when actions must be visible in
   * the no-JS response. */
  @property({ type: Boolean, attribute: 'with-actions', reflect: true }) withActions = false;

  /** Visual chrome, in the library's shared container-frame vocabulary (the same `frame` property
   *  `<lr-agent-run>` carries). `'card'` (the default) keeps the bordered, filled box. `'plain'`
   *  removes the border, background, and corner radius, so a card nested inside a host container
   *  that already draws a border (e.g. `<lr-tool-result-view>`'s own chrome) doesn't double it.
   *  `plain` controls chrome only: the dense `size` tier's padding and gaps still apply when both
   *  are set. */
  @property({ reflect: true }) frame: LyraFrame = 'card';

  // The wrappers contain slots even when nothing is assigned.
  @state() private hasActionsSlot = false;
  @state() private hasBodySlot = false;

  private hasDefaultSlotContent(): boolean {
    for (const node of this.childNodes) {
      if (node.nodeType === 1) {
        if (!(node as Element).getAttribute('slot')) return true;
      } else if (node.nodeType === 3 && (node.textContent ?? '').trim() !== '') {
        return true;
      }
    }
    return false;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) {
      this.seedFirstRenderState(() => {
        this.hasActionsSlot = Array.from(this.children).some((el) => el.getAttribute('slot') === 'actions');
        this.hasBodySlot = this.hasDefaultSlotContent();
      });
    }
  }

  // A forwarding slot can transiently empty WebKit's assignedElements() snapshot.
  private onActionsSlotChange = (): void => {
    this.hasActionsSlot = Array.from(this.children).some((el) => el.getAttribute('slot') === 'actions');
  };

  private onBodySlotChange = (event: Event): void => {
    const slot = event.target as HTMLSlotElement;
    const assigned = slot.assignedNodes({ flatten: true });
    this.hasBodySlot = assigned.some((node) =>
      node.nodeType === 1 || (node.nodeType === 3 && (node.textContent ?? '').trim() !== ''),
    ) || this.hasDefaultSlotContent();
  };

  override render(): TemplateResult {
    const heading = normalizeLabel(this.heading);
    const hasHeading = heading !== undefined;
    const hasActions = this.withActions || this.hasActionsSlot;
    const hasHeader = hasHeading || hasActions;
    const headingLevel = resolveHeadingLevel(this.headingLevel, 'none');
    return html`
      <div part="base">
        <div part="header" ?hidden=${!hasHeader}>
          ${hasHeading
            ? html`<span
                part="heading"
                title=${heading ?? nothing}
                role=${headingLevel ? 'heading' : nothing}
                aria-level=${headingLevel ?? nothing}
              >${heading}</span>`
            : nothing}
          <div part="actions" ?hidden=${!hasActions}>
            <slot name="actions" @slotchange=${this.onActionsSlotChange}></slot>
          </div>
        </div>
        <div part="body" ?hidden=${!this.hasBodySlot}><slot @slotchange=${this.onBodySlotChange}></slot></div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-result-card': LyraResultCard;
  }
}
