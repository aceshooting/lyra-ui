import { declaredDefaultConverter } from '../../../internal/converters.js';
import type { TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { labeledGroupDescription, renderLabeledGroup } from '../../../internal/labeled-group.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styles } from './control-group.styles.js';

/**
 * `<lr-control-group>` — a responsive layout primitive for a row of mixed form
 * controls and action buttons (e.g. a segmented metric switcher beside a compact
 * select and an export button in a dashboard toolbar). Unlike `<lr-button-group>`
 * (a uniform-height row of `<lr-button>`s that stretches every child to the row's
 * full height), this centers children of differing intrinsic heights and does not
 * assume any particular child type.
 *
 * The group fills a host that has been given a definite inline size, unconditionally. A percentage
 * inline size resolves as `auto` against a shrink-to-fit containing block, so that is a no-op for
 * the ordinary toolbar-in-a-flex-row case and only takes effect once an ancestor sizes the host.
 *
 * `container-type: inline-size` stays opt-in via `responsive`, because size containment computes the
 * host's content-based width as if it were empty: in an ordinary `flex-basis: auto` toolbar row it
 * stops hugging its children. Setting it makes the host a size-query container that the
 * consumer's own `@container` rules can target from their slotted content, with a `12rem`
 * intrinsic-width fallback in place of the children's width; the component itself declares no
 * breakpoint of its own.
 *
 * A host `aria-describedby` describes the inner `role="group"` element.
 *
 * @customElement lr-control-group
 * @slot - Form controls, buttons, or any other action content.
 * @csspart base - The group wrapper (`role="group"`).
 * @cssprop [--lr-control-group-gap=var(--lr-space-xs)] - Gap between grouped controls.
 * @cssprop [--lr-control-group-justify=normal] - `justify-content` of the controls in a group wider than them.
 * @status stable
 * @since 4.0.0
 */
export class LyraControlGroup extends LyraElement {
  static override styles = [LyraElement.styles, styles];
  private readonly hostDescription = labeledGroupDescription(this);

  /** Accessible-name fallback for the internal `role="group"` element when the host has no
   *  `aria-label`; a present host attribute wins, including an explicitly empty value. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Accessible name taking precedence over the label fallback. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Makes the host a CSS size-query container, so a consumer's own `@container` rules can react to
   *  this group's allocated width from their slotted content. The component declares no breakpoint
   *  of its own, and its fill behaviour does not depend on this.
   *
   *  Left unset (the default), the host uses `container-type: normal` and hugs its children.
   *  `container-type: inline-size` computes the host's auto/content-based inline size as if it had
   *  no content, so a responsive group that sits as an ordinary (`flex-basis: auto`) child of a
   *  shrink-to-fit flex row takes a `12rem` intrinsic width instead of its children's width. Set
   *  `responsive` when the group's own size comes from somewhere else (a percentage width, a grid
   *  track, a block-level parent). */
  @property({ type: Boolean, reflect: true }) responsive = false;

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
  }

  override render(): TemplateResult {
    return renderLabeledGroup(this);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-control-group': LyraControlGroup;
  }
}
