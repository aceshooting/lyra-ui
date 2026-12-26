import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { css } from 'lit';
import { activeFill } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: block;
  }

  [part~='base'] {
    box-sizing: border-box;
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    align-items: center;
    gap: var(--lr-space-xs);
    min-block-size: max(var(--lr-form-control-height, var(--lr-icon-button-size)), var(--lr-size-24px));
    padding-block: var(--lr-form-control-padding-block, var(--lr-space-xs));
    padding-inline: var(--lr-form-control-padding-inline, var(--lr-space-m));
    border-radius: var(--lr-form-control-radius, var(--lr-theme-form-control-radius, var(--lr-radius)));
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-form-control-font-size, var(--lr-theme-form-control-font-size, var(--lr-font-size-m)));
    line-height: var(--lr-line-height-snug);
  }

  @media (hover: none), (pointer: coarse) {
    [part~='base'] {
      min-block-size: max(
        var(--lr-form-control-height, var(--lr-icon-button-size)),
        var(--_lr-touch-target-min, var(--lr-icon-button-size))
      );
    }
  }

  :host(:state(hover)) [part~='base'],
  [part~='base']:hover {
    background: var(--lr-option-hover-bg, var(--lr-color-brand-quiet));
  }

  /* Same shape as the current-qualified :active arm below, same reason: the plain hover rule above
     and :host(:state(current)) [part~='base'] are both (0,3,0), and the later one swallowed hover
     on the current option -- the row a roving-tabindex listbox leaves under the pointer. These
     arms are (0,4,0) so they out-rank it, and precede the :active block so a press still beats
     hover. Invisible with the default tokens (both fall back to --lr-color-brand-quiet), visible
     once a consumer retints --lr-option-hover-bg alone. */
  :host(:state(current):state(hover)) [part~='base'],
  :host(:state(current)) [part~='base']:hover {
    background: var(--lr-option-hover-bg, var(--lr-color-brand-quiet));
  }

  /* The second selector is not redundant: a mousedown focuses a focusable option, turning the host
     'current' on focusin, and :host(:state(current)) [part~='base'] below is (0,3,0) while a bare
     [part~='base']:active is only (0,2,0). Without the current-qualified arm -- (0,4,0), so it
     wins wherever it sits -- the current background swallowed the pressed one on every press an
     option receives in a roving-tabindex listbox. The hover-qualified arm is the same fix for a
     non-focusable option, which never turns current: :host(:state(hover)) [part~='base'] above is
     (0,3,0) too. The two disabled :active rules below are also
     (0,4,0) and come later, so they still clear this background when disabled. */
  [part~='base']:active,
  :host(:state(hover)) [part~='base']:active,
  :host(:state(current)) [part~='base']:active {
    background: var(
      --lr-option-active-bg,
      ${activeFill('var(--lr-option-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }

  :host(:state(current)) [part~='base'] {
    background: var(--lr-option-current-bg, var(--lr-color-brand-quiet));
    color: var(--lr-option-current-color, var(--current-text-color, var(--lr-color-text)));
  }

  :host(:state(selected)) [part~='base'] {
    font-weight: var(--lr-option-selected-font-weight, var(--lr-font-weight-semibold));
  }

  :host(:state(disabled)) [part~='base'],
  :host([disabled]) [part~='base'] {
    opacity: var(--lr-opacity-disabled);
  }

  :host(:state(disabled)) [part~='base']:hover,
  :host([disabled]) [part~='base']:hover {
    background: none;
  }

  :host(:state(disabled)) [part~='base']:active,
  :host([disabled]) [part~='base']:active {
    background: none;
  }

  [part~='checked-icon'],
  [part~='start'],
  [part~='end'] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-xs);
    line-height: var(--lr-line-height-none);
  }

  [part~='start'],
  [part~='end'] {
    flex: 0 0 auto;
    min-inline-size: 0;
    max-inline-size: 40%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* The part is a centred flex container, so its own text-overflow never fires on slotted content
     (a long item is clipped on both sides): each slotted adornment carries its own block. */
  [part~='start'] ::slotted(*),
  [part~='end'] ::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [part~='checked-icon'] {
    color: var(--lr-option-checked-icon-color, var(--lr-color-brand));
  }

  [part~='checked-icon'][hidden],
  [part~='start'][hidden],
  [part~='end'][hidden] {
    display: none;
  }

  [part~='label'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  ${forcedColorsPart(':host(:state(current):not(:state(disabled)):not([disabled])) [part~="base"]')}
  ${forcedColorsInteractiveOutline(":host(:not(:state(disabled)):not([disabled]):not(:state(current))) [part~='base']")}
  @media (forced-colors: active) {
    :host(:state(hover):not(:state(disabled)):not([disabled]):not(:state(current))) [part~='base']:not(:active):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host(:state(current):not(:state(disabled)):not([disabled]):state(hover)) [part~='base'],
    :host(:state(current):not(:state(disabled)):not([disabled])) [part~='base']:hover,
    :host(:state(current):not(:state(disabled)):not([disabled])) [part~='base']:active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }
    :host(:state(current):not(:state(disabled)):not([disabled])) [part~='base']:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    :host(:state(current):not(:state(disabled)):not([disabled])) [part~='base'] [part~='checked-icon'] {
      color: inherit;
    }
    :host(:state(disabled)) [part~='base'],
    :host([disabled]) [part~='base'],
    :host(:state(disabled)) [part~='base']:hover,
    :host(:state(disabled)) [part~='base']:active,
    :host([disabled]) [part~='base']:hover,
    :host([disabled]) [part~='base']:active {
      forced-color-adjust: auto;
      opacity: 1;
      background: Canvas;
      color: GrayText;
    }
    :host(:state(disabled)) [part~='checked-icon'],
    :host([disabled]) [part~='checked-icon'] {
      color: GrayText;
    }
  }
`;
