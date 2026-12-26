import { activeFill, activeFillTowardText, disabledControl, focusRing, focusRingInset, focusRingInwardOffset, focusRingOffsetInward, hoverFill, hoverFillTowardText, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formControlTextDirection, formControlFocusHalo, formControlLabelDisplay, formControlLabelTypography, formControlRequiredMarker, formControlSupportingTone, formControlTextWrap, formControlTouchFontFloor } from '../../../internal/form-control.styles.js';

export const styles = css`
  ${formControlTextDirection}
  [part='limit'] {
    margin: 0;
    padding: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }

  :host {
    display: block;
    inline-size: 100%;
    --_lr-emoji-picker-item-size-default: var(--lr-icon-button-size);
    --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-lg);
    --_lr-emoji-picker-gap-default: var(--lr-space-2xs);
    --_lr-emoji-picker-control-gap-default: var(--lr-space-xs);
    --_lr-emoji-picker-radius-default: var(--lr-radius);
    --_lr-emoji-picker-item-radius-default: var(--lr-radius-xs);
    --_lr-emoji-picker-row-height-default: calc(max(var(--lr-icon-button-size), var(--lr-emoji-picker-item-size, var(--_lr-emoji-picker-item-size-default))) + var(--lr-space-l));
    /* The shared field focus halo (internal/form-control.styles.ts). The PUBLIC name stays
       undeclared -- only this private copy of it is declared -- so a value set on :root or any
       ancestor still reaches the search field, while the halo itself is painted in one place for
       every field-shaped control in the library. */
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
  }
  /* A dense grid of square tap targets, not form-control rows, so this is the component's own
     ladder, not the shared --lr-form-control-height: they agree from m up, but the shared 2xs/xs/s
     steps (20/24/30px) would drop a cell under a comfortable tap target. Both spellings of every
     tier match, as in internal/sizes.styles.ts, so size='small' is honoured. */
  :host([size='2xs']) {
    --_lr-emoji-picker-item-size-default: var(--lr-size-1-5rem);
    --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-sm);
  }
  :host([size='xs']) {
    --_lr-emoji-picker-item-size-default: var(--lr-size-1-75rem);
    --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-md-sm);
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-emoji-picker-item-size-default: var(--lr-size-2rem);
    --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-m);
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-emoji-picker-item-size-default: var(--lr-size-3rem);
    --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-xl);
  }
  :host([size='xl']) {
    --_lr-emoji-picker-item-size-default: var(--lr-size-3-5rem);
    --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-2xl);
  }
  [part='form-control'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-emoji-picker-control-gap, var(--_lr-emoji-picker-control-gap-default));
  }
  /* The label above the field reads the shared label gap first: its margin adds whatever the
     shared gap exceeds the section gap by (a negative margin when it is smaller). */
  [part='form-control-label'] {
    margin-block-end: calc(
      var(--lr-form-control-label-gap, var(--lr-emoji-picker-control-gap, var(--_lr-emoji-picker-control-gap-default))) -
        var(--lr-emoji-picker-control-gap, var(--_lr-emoji-picker-control-gap-default))
    );
    ${formControlLabelTypography({ color: css`var(--lr-color-text)`, weight: css`inherit` })}
  }
  /* A start-placed label owns its own spacing (column gap, or its margin once collapsed), so the
     section row gap would stack on it; hint and error keep the section gap as a margin instead. */
  :host([label-placement='start']) [part='form-control'] {
    row-gap: 0;
  }
  :host([label-placement='start']) [part='form-control'] > :is([part~='hint'], [part~='error']) {
    margin-block-start: var(--lr-emoji-picker-control-gap, var(--_lr-emoji-picker-control-gap-default));
  }
  /* [part]:empty never matches -- the part always holds a literal <slot> child -- so emptiness is
     tracked by SlotPresenceController and reflected as the hidden attribute. */
  [part='form-control-label'][hidden],
  [part='hint'][hidden],
  [part='error'][hidden] {
    display: none;
  }
  ${formControlLabelDisplay}
  ${formControlRequiredMarker}
  ${formControlSupportingTone}
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-emoji-picker-control-gap, var(--_lr-emoji-picker-control-gap-default));
    border: var(--lr-border-width-thin) solid var(--lr-emoji-picker-border-color, var(--lr-color-border));
    border-radius: var(--lr-emoji-picker-radius, var(--_lr-emoji-picker-radius-default));
    padding: var(--lr-emoji-picker-padding, var(--lr-space-s));
    background: var(--lr-emoji-picker-bg, var(--lr-color-surface));
  }
  /* frame='plain' dissolves the container into whatever frames it (a popover, a card, a drawer),
     so only one frame is drawn. It still reads --lr-emoji-picker-padding, with its own 0 fallback;
     the background and border tokens are card chrome and stay unpainted. */
  :host([frame='plain']) [part='base'] {
    padding: var(--lr-emoji-picker-padding, 0);
    background: transparent;
    border: none;
  }
  /* :host(:disabled), not :host([disabled]): as a form-associated element (FormAssociated mixin ->
     static formAssociated = true), :disabled tracks its own disabled attribute or an ancestor
     <fieldset disabled>'s cascade, exactly like a native control. */
  :host(:disabled) [part='base'] {
    ${disabledControl}
  }
  [part='search']:disabled,
  [part='emoji']:disabled {
    cursor: not-allowed;
  }
  /* Row wrapper introduced alongside [part='search-clear'] -- [part='search'] previously relied
     on [part='base']'s column-flex stretch for its full inline-size; nested one level deeper now,
     it gets that back explicitly below instead. */
  [part='search-wrapper'] {
    display: flex;
    align-items: center;
    gap: var(--lr-emoji-picker-search-clear-gap, var(--lr-space-xs));
  }
  [part='search'] {
    /* Geometry knobs, each defaulting to the value the field shipped with, so an unset picker
       renders exactly as before. The size attribute deliberately does not drive them: on this
       component it scales the emoji glyph and item box, and pulling the filter field along would
       resize a surface that has never tracked that tier. */
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: var(--lr-emoji-picker-search-min-height, auto);
    padding-block: var(--lr-emoji-picker-search-padding-block, var(--lr-space-xs));
    padding-inline: var(--lr-emoji-picker-search-padding-inline, var(--lr-space-s));
    /* Resting fill and edge, each an inline var() fallback rather than a :host declaration, so an
       ancestor or :root value still wins -- the hover border below already had its own hook; the
       resting state it spends most of its life in did not. */
    border: var(--lr-border-width-thin) solid
      var(--lr-emoji-picker-search-border-color, var(--lr-color-border));
    border-radius: var(--lr-emoji-picker-item-radius, var(--_lr-emoji-picker-item-radius-default));
    background: var(--lr-emoji-picker-search-fill, var(--lr-color-surface));
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-emoji-picker-search-font-size, inherit);
    /* Hover below only repaints border-color, so that is all this needs; without it this field's
       edge snaps while lr-button/lr-icon-button ease. */
    transition: border-color var(--lr-transition-fast);
  }
  [part='search']:focus-visible {
    ${focusRing}
  }
  /* The opt-in focus halo, on :focus rather than :focus-visible: the outline above is the
     accessibility answer to keyboard focus and stays unchanged, while a halo a consumer
     deliberately configured should read on a pointer focus too. Unset it resolves to none, so
     this rule paints nothing by default. */
  [part='search']:focus {
    ${formControlFocusHalo}
  }
  /* no-pressed-state: pressing a search field places a caret rather than activating a target, and
     the engaged state it leads to is already drawn by :focus-visible above. Native text inputs
     have no pressed treatment either. */
  [part='search']:hover:not(:disabled) {
    border-color: var(--lr-emoji-picker-search-hover-border-color, var(--lr-color-brand));
  }
  [part='search']::-webkit-search-cancel-button,
  [part='search']::-webkit-search-decoration {
    appearance: none;
  }
  /* Replaces the native ::-webkit-search-cancel-button suppressed above -- same "opt-out chrome
     needs a rendered replacement" contract lr-input's own [part='clear-button'] documents. */
  [part='search-clear'] {
    flex: 0 0 auto;
    display: inline-flex;
    ${iconHitTarget}
    border: 0;
    border-radius: var(--lr-emoji-picker-item-radius, var(--_lr-emoji-picker-item-radius-default));
    background: transparent;
    cursor: pointer;
    color: var(--lr-color-text-quiet);
    padding: var(--lr-space-xs);
    /* Anchors the 1em close-icon SVG to the ambient/inherited font size -- without it, a <button>'s
       UA stylesheet default font size (not the icon scale) wins, undersizing the glyph. */
    font: inherit;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
    ${iconCentring}
  }
  [part='search-clear']:not(:disabled):hover {
    color: var(--lr-color-text);
  }
  [part='search-clear']:not(:disabled):active {
    color: var(--lr-color-text);
    background: ${activeFill('var(--lr-color-surface)')};
  }
  [part='search-clear']:focus-visible {
    ${focusRingInset}
  }
  [part='search-clear']:disabled {
    ${disabledControl}
  }
  [part='grid'] {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-emoji-picker-gap, var(--_lr-emoji-picker-gap-default));
    max-block-size: var(--lr-emoji-picker-grid-max-height, var(--lr-size-16rem));
    overflow-block: auto;
    overflow-inline: hidden;
  }
  [part='grid'] {
    /* Opt-in theme-level scrollbar hooks (see internal/tokens.styles.ts) -- each reads
       --lr-theme-scrollbar-* directly, with this grid's own previous literal as the fallback, so
       nothing changes for a consumer who never sets the theme input. */
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, stable);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
  }
  /* Off-flow geometry probes, not parts -- never exposed to consumers. A custom property computes
     to an unresolved token stream ('2.5rem', 'calc(2.5rem + 1rem)'), never a pixel length, so the
     windowed layout assigns each geometry token to one of these boxes and reads its used inline
     size back. Hidden and absolute: a box is needed for a used size, but must not paint. */
  [data-probe='root'] {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
    visibility: hidden;
    pointer-events: none;
  }
  [data-probe='item'],
  [data-probe='gap'],
  [data-probe='row'] {
    block-size: 0;
  }
  [data-probe='item'] {
    /* Mirrors [part='emoji']'s inline box, shared minimum included, so the resolved item size is
       the size actually painted. */
    inline-size: var(--lr-emoji-picker-item-size, var(--_lr-emoji-picker-item-size-default));
    min-inline-size: var(--lr-icon-button-size);
  }
  [data-probe='gap'] {
    inline-size: var(--lr-emoji-picker-gap, var(--_lr-emoji-picker-gap-default));
  }
  [data-probe='row'] {
    inline-size: var(--lr-emoji-picker-row-height, var(--_lr-emoji-picker-row-height-default));
  }
  [part='virtual-spacer'] {
    position: relative;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: 100%;
  }
  [part='virtual-row'] {
    position: absolute;
    inset-inline: 0;
    inset-block-start: 0;
    min-block-size: var(--lr-emoji-picker-row-height, var(--_lr-emoji-picker-row-height-default));
  }
  [part='virtual-items'] {
    display: flex;
    gap: var(--lr-emoji-picker-gap, var(--_lr-emoji-picker-gap-default));
    min-block-size: var(--lr-emoji-picker-item-size, var(--_lr-emoji-picker-item-size-default));
  }
  [part='virtual-label'] {
    block-size: var(--lr-space-l);
  }
  [part='group-label'] {
    flex-basis: 100%;
    padding-block: var(--lr-space-2xs);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='emoji'] {
    /* Box and glyph both scale with --lr-emoji-picker-item-size and -glyph-size: the glyph fills
       most of the box, so it clips or looks lost if it does not track it. The interactive target
       still holds the shared icon-button floor at any smaller visual size. */
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--lr-emoji-picker-item-size, var(--_lr-emoji-picker-item-size-default));
    block-size: var(--lr-emoji-picker-item-size, var(--_lr-emoji-picker-item-size-default));
    ${iconHitTarget}
    border: none;
    border-radius: var(--lr-emoji-picker-item-radius, var(--_lr-emoji-picker-item-radius-default));
    background: transparent;
    color: var(--lr-color-text);
    font-size: var(--lr-emoji-picker-glyph-size, var(--_lr-emoji-picker-glyph-size-default));
    cursor: pointer;
    /* Hover/active below only repaint background, so that is all this needs; without it this
       cell's fill snaps while lr-button/lr-icon-button ease. */
    ${interactiveTransition}
  }
  /* State hooks are inline fallbacks, not :host declarations, so an ancestor theme customizing one
     state is not shadowed. The former active-bg hook stays a compatibility fallback for hover and
     roving-active; committed selection and pointer press are independent. */
  [part='emoji']:hover:not(:disabled) {
    background: var(
      --lr-emoji-picker-hover-bg,
      var(--lr-emoji-picker-active-bg, var(--lr-color-brand-quiet))
    );
  }
  [part='emoji'][aria-selected='true'] {
    --_lr-emoji-picker-state-fill: var(--lr-emoji-picker-selected-bg, var(--lr-color-brand-quiet));
    background: var(--_lr-emoji-picker-state-fill);
    color: var(--lr-emoji-picker-selected-color, var(--lr-color-text));
    outline: var(--lr-border-width-thin) solid
      var(--lr-emoji-picker-selected-outline-color, var(--lr-color-brand));
    ${focusRingOffsetInward}
  }
  [part='emoji'][data-active] {
    --_lr-emoji-picker-state-fill: var(
      --lr-emoji-picker-keyboard-active-bg,
      var(--lr-emoji-picker-active-bg, var(--lr-color-brand-quiet))
    );
    background: var(--_lr-emoji-picker-state-fill);
    outline: var(--lr-border-width-thin) dotted
      var(--lr-emoji-picker-keyboard-active-outline-color, var(--lr-color-brand));
    ${focusRingOffsetInward}
  }
  /* Drawn inside the cell: an outer outline would bleed across the narrow gap into a neighbour. */
  [part='emoji']:active:not(:disabled) {
    background: var(
      --lr-emoji-picker-pressed-bg,
      ${activeFill('var(--lr-emoji-picker-hover-bg, var(--lr-emoji-picker-active-bg, var(--lr-color-brand-quiet)))')}
    );
    outline-color: var(--lr-emoji-picker-pressed-outline-color, var(--lr-color-brand));
    outline-style: double;
    outline-width: var(--lr-border-width-medium);
    outline-offset: calc(-1 * var(--lr-border-width-medium));
  }
  /* A selected or keyboard-active cell mixes hover and press from its own state fill. */
  [part='emoji']:is([aria-selected='true'], [data-active]):hover:not(:disabled) {
    background: var(--lr-emoji-picker-hover-bg, ${hoverFill('var(--_lr-emoji-picker-state-fill)')});
  }
  [part='emoji']:is([aria-selected='true'], [data-active]):active:not(:disabled) {
    background: var(--lr-emoji-picker-pressed-bg, ${activeFill('var(--_lr-emoji-picker-state-fill)')});
  }
  /* Negative offset, matching [part='textarea']:focus-visible in code-editor.styles.ts: the grid's
     --lr-emoji-picker-gap-default (2px) equals --lr-focus-ring-offset, so a positive offset would
     bleed the ring into the neighboring cell. */
  [part='emoji']:focus-visible {
    ${focusRingInwardOffset}
  }
  [part='empty'],
  [part='load-error'] {
    flex-basis: 100%;
    padding: var(--lr-space-m);
    text-align: center;
    color: var(--lr-color-text-quiet);
  }
  /* Load-error means something failed, not 'nothing matched', so it takes the library's danger
     foreground -- the two states are otherwise the same box in the same place. */
  [part='load-error'] {
    color: var(--lr-color-danger);
  }
  .group {
    display: contents;
  }
  [part='load-retry'] {
    justify-self: center;
    ${iconHitTarget}
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-button);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  [part='load-retry']:where(:hover:not(:disabled)) {
    background: ${hoverFillTowardText('var(--lr-color-surface)')};
  }
  [part='load-retry']:where(:active:not(:disabled)) {
    background: ${activeFillTowardText('var(--lr-color-surface)')};
  }
  [part='load-retry']:focus-visible {
    ${focusRing}
  }
  [part='load-retry']:where(:disabled) {
    ${disabledControl}
  }
  [part='form-control'],
  [part='form-control-label'],
  [part='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }
  @media (forced-colors: active) {
    [part='emoji']:hover:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      ${focusRingOffsetInward}
    }
    /* Same order as the base block above, same reason: [aria-selected='true'] and [data-active]
       are both (0,2,0) and both declare an outline, so source order decides what a
       selected-and-active emoji shows. It must be the active descendant, since selection also has
       background and color to speak with; reversed, the roving marker vanished on the committed
       selection. */
    [part='emoji'][aria-selected='true']:not(:disabled),
    [part='emoji'][aria-selected='true']:hover:not(:disabled),
    [part='emoji']:is([aria-selected='true'], [data-active]):hover:not(:disabled),
    [part='emoji']:is([aria-selected='true'], [data-active]):active:not(:disabled) {
      forced-color-adjust: none;
      color: HighlightText;
      background: Highlight;
    }
    /* The state outlines stand down for the focus ring; the fills above and below still mark a
       focused cell as selected or pressed. */
    [part='emoji'][aria-selected='true']:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-medium) solid Highlight;
    }
    [part='emoji'][data-active]:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-thin) dotted Highlight;
    }
    [part='emoji']:active:not(:disabled) {
      forced-color-adjust: none;
      color: HighlightText;
      background: Highlight;
    }
    [part='emoji']:active:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='emoji']:disabled {
      background: Canvas;
      color: GrayText;
      opacity: 1;
    }
    [part='emoji'][aria-selected='true']:disabled {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    /* Forced colors flatten Retry's hover and press fills as well. */
    [part='load-retry']:hover:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      ${focusRingOffsetInward}
    }
    [part='load-retry']:active:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      ${focusRingOffsetInward}
    }
    /* Forced colors flatten the clear button's hover and press fills, so both get an outline;
       a keyboard focus ring keeps its own. */
    [part='search-clear']:hover:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      ${focusRingOffsetInward}
    }
    [part='search-clear']:active:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      ${focusRingOffsetInward}
    }
  }
  ${formControlTouchFontFloor(css`[part='search']`)}
  ${formControlLabelPlacement}
`;
