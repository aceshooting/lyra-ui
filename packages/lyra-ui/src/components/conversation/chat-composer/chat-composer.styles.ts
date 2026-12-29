import { activeFill, disabledControl, focusRing, focusRingInset, focusRingRoom, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-chat-composer-gap, var(--lr-space-xs));
    border: var(--lr-border-width-thin) solid
      var(--lr-chat-composer-border-color, var(--lr-color-border));
    border-radius: var(--lr-chat-composer-radius, var(--lr-radius));
    background: var(--lr-chat-composer-bg, var(--lr-color-surface));
    box-shadow: var(--lr-chat-composer-shadow, none);
    padding: var(--lr-chat-composer-padding, var(--lr-space-s));
    transition: border-color var(--lr-transition-fast);
  }
  [part='base']:focus-within {
    border-color: var(--lr-chat-composer-focus-border-color, var(--lr-color-brand));
  }
  /* Chrome-less escape, the library-wide frame="plain" (and lr-callout's [inline]): a composer
     docked to the block-end edge of a surface that already draws its own border/background -- chat
     panel, dialog footer, bordered toolbar -- would double the frame. Only the box decoration goes;
     the flex layout, gap, disabled treatment and the send/stop button's chrome stay. */
  :host([frame='plain']) [part='base'] {
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  /* The border-color shift above is the only focus affordance, and plain leaves no border to shift
     -- focus would go invisible, an accessibility regression (the textarea sets outline: none, so
     nothing else marks the focused row). Underline the whole input row instead, the same
     swap-the-affordance approach lr-stat's plain frame takes. Inset box-shadow rather than a border
     so it costs no layout: a real border added on focus shifts the row by its width. */
  :host([frame='plain']) [part='base']:focus-within {
    box-shadow: var(
      --lr-chat-composer-focus-shadow,
      inset 0 calc(-1 * var(--lr-focus-ring-width)) 0 0 var(--lr-focus-ring-color)
    );
  }
  /* :host(:disabled), not :host([disabled]) -- a form-associated custom element (FormAssociated
     mixin -> static formAssociated = true) has its :disabled/:enabled matching computed by the UA
     like a native control's: from its own disabled content attribute *or* an ancestor
     <fieldset disabled>'s cascade. The attribute selector matched only the first, leaving a
     fieldset-disabled composer's card at full opacity with a normal cursor while effectiveDisabled
     correctly gated the textarea and button. */
  :host(:disabled) [part='base'] {
    ${disabledControl}
  }

  /* Same [hidden]-tracked-in-JS shape as [part='chips'] below, for the same reason -- a literal
     <slot> child means [part='toolbar'] is never :empty regardless of assigned content. */
  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
  }

  :host([toolbar-overflow='collapse']) [part='toolbar'] {
    position: relative;
    flex-wrap: nowrap;
    min-inline-size: 0;
  }
  :host([toolbar-overflow='collapse']) [part='toolbar'] ::slotted(*) {
    flex: 0 0 auto;
  }
  /* Nothing else can leave the row: what is left on it gets shorter. */
  :host([toolbar-overflow='collapse']) [part='toolbar'][data-tight] ::slotted(*) {
    flex-shrink: 1;
    min-inline-size: 0;
  }
  [part='toolbar-overflow-button'] {
    display: inline-flex;
    flex: 0 0 auto;
    ${iconHitTarget}
    ${iconCentring}
    padding: 0;
    border: none;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-lg);
    line-height: var(--lr-line-height-none);
    cursor: pointer;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  /* Out of the row but still laid out: its width is known before the first control folds. Without a
     height it cannot make a row of lower controls scroll. */
  [part='toolbar-overflow-button'][data-idle] {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
    transform: scaleY(0);
    transform-origin: top;
    visibility: hidden;
  }
  :where([part='toolbar-overflow-button']):hover:where(:not(:disabled)),
  [part='toolbar-overflow-button'][aria-expanded='true'] {
    background: ${hoverFill('transparent')};
    color: var(--lr-color-text);
  }
  :where([part='toolbar-overflow-button']):active:where(:not(:disabled)) {
    background: ${activeFill('transparent')};
  }
  [part='toolbar-overflow-button']:focus-visible {
    ${focusRing}
  }
  [part='toolbar-overflow-button']:disabled {
    cursor: not-allowed;
  }
  [part='toolbar-overflow-popup'] {
    position: fixed;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    max-inline-size: var(--lr-positioner-available-inline-size, 100vi);
    max-block-size: var(--lr-positioner-available-block-size, 100vb);
    overflow: auto;
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
  }

  /* :empty never matches [part='chips'] -- it always contains a literal <slot> child regardless of
     assigned content -- so emptiness is tracked in JS (hasChipsSlot) and reflected via [hidden],
     the same fix as lr-date-input's hint/error parts. Author display rules beat the UA [hidden]
     rule whatever the source order or specificity (different cascade origins), so the override
     below is required, not redundant. */
  [part='chips'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-chat-composer-chips-gap, var(--lr-space-xs));
    max-block-size: var(--lr-chat-composer-chips-max-block-size, none);
  }
  /* Set while the chips do not fit. The padding keeps focus rings clear of the clipped edge. */
  [part='chips'].scrolls {
    flex-shrink: 0;
    margin: calc(-1 * ${focusRingRoom});
    padding: ${focusRingRoom};
    overflow: hidden auto;
    overscroll-behavior: contain;
  }
  [part='chips']:focus-visible {
    ${focusRingInset}
  }

  [part='row'] {
    display: flex;
    /* One line of text is centred on the buttons, whichever of them is taller. */
    align-items: center;
    gap: var(--lr-space-s);
  }
  /* Set by resizeTextarea() while the text area is taller than one line: the buttons stay at the end. */
  [part='row'][data-multiline] {
    align-items: flex-end;
  }

  /* Groups the chips with the draft in chips-placement="inline"; otherwise it takes no part in the layout. */
  .field {
    display: contents;
  }
  :host([chips-placement='inline']) .field {
    display: flex;
    flex: 1 1 0;
    min-inline-size: 0;
    align-items: center;
    column-gap: var(--lr-space-s);
    row-gap: var(--lr-chat-composer-gap, var(--lr-space-xs));
  }
  :host([chips-placement='inline']) [part='row'][data-multiline] .field {
    align-items: flex-start;
  }
  .field [part='chips'] {
    flex: 0 0 auto;
    flex-wrap: nowrap;
  }
  /* Set by packChips() while the chips do not fit beside the draft. */
  :host([chips-placement='inline']) [part='row'][data-chips-above] {
    align-items: flex-end;
  }
  [part='row'][data-chips-above] .field {
    flex-wrap: wrap;
  }
  [part='row'][data-chips-above] .field [part='chips'] {
    flex: 1 0 100%;
    flex-wrap: wrap;
  }

  [part='start'] {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
  }
  /* Matches the textarea's end padding so a start icon button sits level with the last line of
     text, not glued to the row's cross-axis edge. */
  [part='row'][data-multiline] [part='start'] {
    padding-block-end: var(--lr-chat-composer-textarea-padding-block, var(--lr-space-xs));
  }

  [part='textarea'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    resize: none;
    border: none;
    outline: none;
    background: transparent;
    color: inherit;
    font: inherit;
    /* A concrete, unitless line-height so the auto-resize logic (chat-composer.class.ts's
       resizeTextarea()) can read a real pixel value back out of getComputedStyle() -- the UA
       default of "normal" has no single resolved px figure to measure rows against. */
    line-height: var(--lr-chat-composer-textarea-line-height, var(--lr-line-height-normal));
    padding-block: var(--lr-chat-composer-textarea-padding-block, var(--lr-space-xs));
    padding-inline: var(--lr-chat-composer-textarea-padding-inline, revert);
    overflow-x: hidden;
    overflow-y: hidden;
  }
  [part='textarea'][wrap='off'] {
    overflow-x: auto;
  }
  [part='textarea']::placeholder {
    color: var(--lr-color-text-quiet);
  }
  [part='textarea']:disabled {
    cursor: not-allowed;
  }

  [part='end'] {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: var(--lr-space-xs);
  }

  /* actions-layout="stacked": start and end become a compact one-column rail (start above end)
     beside a textarea that spans both of that rail's rows, instead of the default single flex row
     -- for a multi-row composer where the action buttons would otherwise stretch across the row's
     full cross-axis height. A CSS grid on [part='row'] itself, with each child explicitly placed,
     needs no markup change: [part='start']/[part='textarea']/[part='end'] stay direct siblings. A
     hidden (empty) [part='start'] simply occupies no cell, same as it occupies no flex space today. */
  :host([actions-layout='stacked']) [part='row'] {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: auto auto;
    align-items: stretch;
  }
  :host([actions-layout='stacked']) [part='start'] {
    grid-column: 1;
    grid-row: 1;
    padding-block-end: 0;
  }
  :host([actions-layout='stacked']) :is(.field, [part='textarea']) {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
  :host([actions-layout='stacked']) [part='end'] {
    grid-column: 1;
    grid-row: 2;
  }

  /* actions-layout="below": the textarea takes its own full-width line and start and end share one
     row beneath it, start at the inline start and end at the inline end. Grid columns follow the
     writing direction, so RTL mirrors with no extra rule; end keeps column 2 even while start is
     hidden, so an empty start never pulls the send button across. */
  :host([actions-layout='below']) [part='row'] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-rows: auto auto;
    align-items: center;
  }
  :host([actions-layout='below']) :is(.field, [part='textarea']) {
    grid-column: 1 / -1;
    grid-row: 1;
  }
  :host([actions-layout='below']) [part='start'] {
    grid-column: 1;
    grid-row: 2;
    justify-self: start;
    padding-block-end: 0;
  }
  :host([actions-layout='below']) [part='end'] {
    grid-column: 2;
    grid-row: 2;
  }

  :host([actions-layout='below'][toolbar-placement='actions']) [part='row'] {
    grid-template-columns: auto minmax(0, 1fr) auto;
    column-gap: 0;
  }
  :host([actions-layout='below'][toolbar-placement='actions']) [part='start'],
  :host([actions-layout='below'][toolbar-placement='actions']) [part='toolbar'] {
    margin-inline-end: var(--lr-space-s);
  }
  :host([actions-layout='below'][toolbar-placement='actions']) [part='toolbar'] {
    grid-column: 2;
    grid-row: 2;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: auto;
    /* A scrolling row clips both axes: the room keeps slotted controls' focus rings whole and the
       equal negative margin keeps them where they were. */
    padding: ${focusRingRoom};
    margin-block: calc(-1 * ${focusRingRoom});
    margin-inline-start: calc(-1 * ${focusRingRoom});
    margin-inline-end: calc(var(--lr-space-s) - ${focusRingRoom});
  }
  :host([actions-layout='below'][toolbar-placement='actions'][toolbar-align='end']) [part='toolbar'] {
    justify-content: safe flex-end;
  }
  :host([actions-layout='below'][toolbar-placement='actions']) [part='end'] {
    grid-column: 3;
  }

  [part='action-button'] {
    --_lr-composer-action-bg: var(--lr-chat-composer-action-bg, var(--lr-color-brand));
    --_lr-composer-action-color: var(--lr-chat-composer-action-color, var(--lr-color-on-brand));

    display: inline-flex;
    flex: 0 0 auto;
    ${iconHitTarget}
    border: none;
    inline-size: var(--lr-chat-composer-action-size, auto);
    block-size: var(--lr-chat-composer-action-size, auto);
    border-radius: var(--lr-chat-composer-action-radius, var(--lr-radius));
    background: var(--_lr-composer-action-bg);
    color: var(--_lr-composer-action-color);
    font-size: var(--lr-font-size-lg);
    line-height: var(--lr-line-height-none);
    cursor: pointer;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
    ${iconCentring}
  }
  /* Hover/press are a background mix, never filter: brightness(). brightness() multiplies every
     channel, so it lightens a dark fill and darkens a light one only by accident, does nothing to a
     pure white or pure black brand color, and dims the glyph with the fill because filter applies
     to the whole subtree. Mixing the resting fill toward --lr-color-mix-partner (which tracks the
     text color) always moves, always the way the surface needs, and leaves the icon alone. */
  :where([part='action-button']):hover:where(:not(:disabled)) {
    background: var(
      --lr-chat-composer-action-hover-bg,
      ${hoverFill('var(--_lr-composer-action-bg)')}
    );
    color: var(--lr-chat-composer-action-hover-color, var(--_lr-composer-action-color));
  }
  :where([part='action-button']):active:where(:not(:disabled)) {
    background: var(
      --lr-chat-composer-action-active-bg,
      ${activeFill('var(--lr-chat-composer-action-hover-bg, var(--_lr-composer-action-bg))')}
    );
    color: var(--lr-chat-composer-action-active-color, var(--_lr-composer-action-color));
  }
  [part='action-button']:focus-visible {
    ${focusRing}
  }
  [part='action-button']:disabled {
    background: var(--lr-chat-composer-action-disabled-bg, var(--_lr-composer-action-bg));
    color: var(--lr-chat-composer-action-disabled-color, var(--_lr-composer-action-color));
    ${disabledControl}
  }
  /* Dimmed once, by the card. */
  :host(:disabled) [part='action-button']:disabled {
    opacity: 1;
  }
  [part='send-glyph'],
  [part='stop-glyph'] {
    display: inline-flex;
  }
  /* Optical nudge for the send glyph. In RTL the translation runs inside scaleX(-1), which
     mirrors positive inline offsets toward the inline end without needing calc(-1 * ...). */
  [part='send-glyph'] {
    translate: var(--lr-chat-composer-send-glyph-offset-inline, 0) var(--lr-chat-composer-send-glyph-offset-block, 0);
  }
  :host(:dir(rtl)) [part='send-glyph'] {
    translate: none;
    transform: scaleX(-1) translate(
      var(--lr-chat-composer-send-glyph-offset-inline, 0),
      var(--lr-chat-composer-send-glyph-offset-block, 0)
    );
  }
  /* Stop affordance while generating -- neutral/quiet rather than the resting brand fill, so it
     doesn't read as "send is still available" while a response is in flight. It reads a dedicated
     --lr-chat-composer-busy-bg cssprop rather than --lr-color-text-quiet directly because that
     shared token also drives [part='textarea']::placeholder above: overriding it to recolor this
     busy fill would silently recolor the placeholder too. Same decoupling as lr-chat-message's
     user-bubble background. */
  :host(:where([status='sending'], [status='streaming'])) [part='action-button'] {
    --_lr-composer-action-bg: var(--lr-chat-composer-busy-bg, var(--lr-color-text-quiet));
    --_lr-composer-action-color: var(--lr-chat-composer-busy-color, var(--lr-color-on-brand));
  }

  @media (forced-colors: active) {
    :where([part='toolbar-overflow-button']):hover:where(:not(:disabled)) {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }
    [part='toolbar-overflow-button']:disabled {
      color: GrayText;
    }
    [part='base']:focus-within {
      border-color: Highlight;
    }
    :host([frame='plain']) [part='base']:focus-within {
      ${focusRing}
    }
    [part='action-button'] {
      border: var(--lr-border-width-thin) solid ButtonBorder;
    }
    :where([part='action-button']):hover:where(:not(:disabled)) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    :where([part='action-button']):active:where(:not(:disabled)) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: HighlightText;
      color: HighlightText;
    }
    [part='action-button']:disabled {
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }

`;
