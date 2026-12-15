import { css } from 'lit';
import { opaqueContentBorders } from '../../../internal/opaque-content-border.styles.js';
import { activeFill, focusRingInset } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  ${opaqueContentBorders('[part~="accordion-item"][data-appearance="outlined"] [part~="panel"]')}
  :host {
    --_lr-accordion-item-spacing: var(--lr-form-control-padding-inline);
    --_lr-accordion-item-show-duration: var(--lr-duration-base);
    --_lr-accordion-item-hide-duration: var(--lr-duration-base);
    --_lr-accordion-item-easing: var(--lr-easing-standard);
    ${blockHost}
    color: var(--lr-color-text);
  }
  /* Outlined is the base surface, so an unknown appearance falls back to it as lr-accordion does. */
  [part~="accordion-item"] {
    min-inline-size: 0;
    background: var(--lr-accordion-item-outlined-bg, var(--lr-color-surface));
    font-size: var(--lr-accordion-item-font-size, var(--lr-form-control-font-size));
  }
  [part~="accordion-item"][data-appearance="plain"] {
    background: transparent;
  }
  [part~="accordion-item"][data-appearance="filled"] {
    background: var(
      --lr-accordion-item-filled-bg,
      var(--lr-color-surface-raised)
    );
  }
  [part~="accordion-item"][data-appearance="filled-outlined"] {
    background: var(
      --lr-accordion-item-filled-outlined-bg,
      var(--lr-color-surface-raised)
    );
  }
  [part~="heading"] {
    margin: 0;
    font: inherit;
    font-family: var(--lr-font-heading);
  }
  [part~="button"] {
    display: flex;
    align-items: center;
    gap: var(
      --spacing,
      var(--lr-accordion-item-spacing, var(--_lr-accordion-item-spacing))
    );
    inline-size: 100%;
    min-block-size: max(
      var(--lr-size-24px),
      var(
        --lr-accordion-item-summary-min-block-size,
        min(var(--lr-icon-button-size), var(--lr-form-control-height))
      )
    );
    box-sizing: border-box;
    padding-block: var(
      --spacing,
      var(
        --lr-accordion-item-summary-padding-block,
        var(--lr-accordion-item-spacing, var(--_lr-accordion-item-spacing))
      )
    );
    padding-inline: var(
      --spacing,
      var(
        --lr-accordion-item-summary-padding-inline,
        var(--lr-accordion-item-spacing, var(--_lr-accordion-item-spacing))
      )
    );
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--lr-accordion-item-summary-color, inherit);
    font: inherit;
    font-size: var(--lr-accordion-item-summary-font-size, inherit);
    font-weight: var(--lr-accordion-item-summary-font-weight, var(--lr-font-weight-semibold));
    text-align: start;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  [part~="button"]:where(:hover):where(:not(:disabled)) {
    background: var(
      --lr-accordion-item-button-hover-bg,
      var(--lr-color-brand-quiet)
    );
  }
  /* Pressed travels further along hover's own fill, so a retinted hover presses from that colour. */
  [part~="button"]:where(:active):where(:not(:disabled)) {
    background: var(
      --lr-accordion-item-button-active-bg,
      ${activeFill('var(--lr-accordion-item-button-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  /* Forced colors replace the hover and press fills with the page background; an outline keeps
     the pointer feedback, leaving the focus ring its own. */
  @media (forced-colors: active) {
    [part~="button"]:where(:hover, :active):where(:not(:disabled)):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  [part~="button"]:where(:focus-visible) {
    ${focusRingInset}
  }
  [part~="button"]:disabled {
    cursor: not-allowed;
  }
  :host([disabled]) [part~="accordion-item"] {
    opacity: var(--lr-opacity-disabled);
  }
  [part~="label"] {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow-wrap: break-word;
  }
  [part~="icon"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    color: var(--lr-color-text-quiet);
    transition: rotate
      var(--_lr-motion-duration, var(
        --hide-duration,
        var(
          --lr-accordion-item-hide-duration,
          var(--_lr-accordion-item-hide-duration)
        )
      ))
      var(
        --easing,
        var(--lr-accordion-item-easing, var(--_lr-accordion-item-easing))
      );
  }
  [part~="accordion-item"][data-icon-placement="start"] [part~="icon"] {
    order: -1;
  }
  .default-icon {
    display: block;
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-0-5rem);
    border-inline-end: var(--lr-border-width-thin) solid currentColor;
    border-block-end: var(--lr-border-width-thin) solid currentColor;
    transform: rotate(-45deg);
  }
  :host(:dir(rtl)) .default-icon {
    transform: rotate(45deg);
  }
  :host([expanded]) [part~="icon"] {
    rotate: 90deg;
    transition-duration: var(--_lr-motion-duration, var(
      --show-duration,
      var(
        --lr-accordion-item-show-duration,
        var(--_lr-accordion-item-show-duration)
      )
    ));
  }
  :host([expanded]:dir(rtl)) [part~="icon"] {
    rotate: -90deg;
  }
  [part~="panel"] {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 0fr;
    opacity: 0;
    color: var(--lr-color-text-quiet);
    transition: grid-template-rows
        var(--_lr-motion-duration, var(
          --hide-duration,
          var(
            --lr-accordion-item-hide-duration,
            var(--_lr-accordion-item-hide-duration)
          )
        ))
        var(
          --easing,
          var(--lr-accordion-item-easing, var(--_lr-accordion-item-easing))
        ),
      opacity
        var(--_lr-motion-duration, var(
          --hide-duration,
          var(
            --lr-accordion-item-hide-duration,
            var(--_lr-accordion-item-hide-duration)
          )
        ))
        var(
          --easing,
          var(--lr-accordion-item-easing, var(--_lr-accordion-item-easing))
        );
  }
  :host([expanded]) [part~="panel"] {
    grid-template-rows: 1fr;
    opacity: 1;
    transition: grid-template-rows
        var(--_lr-motion-duration, var(
          --show-duration,
          var(
            --lr-accordion-item-show-duration,
            var(--_lr-accordion-item-show-duration)
          )
        ))
        var(
          --easing,
          var(--lr-accordion-item-easing, var(--_lr-accordion-item-easing))
        ),
      opacity
        var(--_lr-motion-duration, var(
          --show-duration,
          var(
            --lr-accordion-item-show-duration,
            var(--_lr-accordion-item-show-duration)
          )
        ))
        var(
          --easing,
          var(--lr-accordion-item-easing, var(--_lr-accordion-item-easing))
        );
  }
  .panel-clip {
    min-inline-size: 0;
    min-block-size: 0;
    overflow: hidden;
  }
  [part~="content"] {
    display: block;
    min-inline-size: 0;
    max-inline-size: 100%;
    box-sizing: border-box;
    padding-block-end: var(
      --spacing,
      var(
        --lr-accordion-item-content-padding-block-end,
        var(--lr-accordion-item-spacing, var(--_lr-accordion-item-spacing))
      )
    );
    padding-inline: var(
      --spacing,
      var(
        --lr-accordion-item-content-padding-inline,
        var(--lr-accordion-item-spacing, var(--_lr-accordion-item-spacing))
      )
    );
    overflow-wrap: break-word;
  }
  [part~="content"]::slotted(*) {
    max-inline-size: 100%;
    box-sizing: border-box;
  }
  /* The expanded selectors are listed too: their own transition declarations out-rank the bare
     parts, and a custom show duration would otherwise still animate an expand. */
  @media (prefers-reduced-motion: reduce) {
    [part~="panel"],
    [part~="icon"],
    :host([expanded]) [part~="panel"],
    :host([expanded]) [part~="icon"] {
      transition: none;
    }
  }
`;
