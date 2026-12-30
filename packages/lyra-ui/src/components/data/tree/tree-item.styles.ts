import { minimumPointerTarget } from '../../../internal/minimum-pointer-target.styles.js';
import { activeFill, focusRingInsetOffset, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { tintedQuietText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    outline: none; /* the host is the focusable treeitem; the visible ring lives on [part=row] */
    --_lr-tree-toggle-min: ${minimumPointerTarget};
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="checkbox"],
  [part~="toggle"] {
    --_lr-tree-requested-toggle-size: var(--lr-tree-toggle-size, var(--_lr-tree-tier-toggle-size));
  }
  @media (hover: none), (pointer: coarse) {
    :host {
      --_lr-tree-toggle-min: max(${minimumPointerTarget}, var(--lr-icon-button-size));
    }
  }
  [part~='item'] {
    --_lr-tree-selected-fill: initial;
    border-radius: var(--lr-radius);
    ${interactiveTransition}
  }
  /* On the parts too, so a token set through ::part() counts there. */
  [part~='item'],
  [part='row'] {
    --_lr-tree-row-min: max(${minimumPointerTarget}, var(--lr-tree-row-height, var(--_lr-tree-tier-row-height, ${minimumPointerTarget})));
  }
  :host(:focus-visible) [part='row'] {
    ${focusRingInsetOffset}
  }
  /* no-hover-state: the dynamically named [part~='item'] ancestor owns the row's hover and active
     fills below, and this row explicitly inherits that background. itemPartNames() assembles the
     ancestor's token list at runtime, so the static containment checker cannot see the relationship. */
  [part='row'] {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-block-size: var(--_lr-tree-row-min);
    padding-block: var(--_lr-tree-tier-row-padding, var(--lr-space-xs));
    padding-inline: var(--lr-space-s);
    /* Depth-based indent is capped at --lr-size-8rem (8rem) so a deeply-nested item can't push its
       content off-screen with no way back; [part=label] below truncates the remaining overflow and
       tree.styles.ts's [part=base] adds an overflow-x:auto fallback for the rest. */
    padding-inline-start: calc(
      var(--lr-space-s) + min(var(--lr-tree-depth, 0) * var(--indent-size, var(--lr-space-l)), var(--lr-size-8rem))
    );
    cursor: pointer;
    border-radius: inherit;
    background: inherit;
    /* Here and not on the item: the containment clips what the row holds, but not its own focus ring. */
    content-visibility: var(--_lr-tree-row-cv, visible);
    /* The tallest of what every row holds; padding and minimum height apply to a skipped row as well. */
    contain-intrinsic-block-size: auto max(
      1lh,
      var(
        --_lr-tree-drawn-toggle,
        max(
          var(--_lr-tree-toggle-min),
          var(--_lr-tree-requested-toggle-size, max(var(--lr-size-1-75rem), var(--lr-icon-button-size)))
        )
      )
    );
  }
  [part='row'][data-own-height] {
    content-visibility: visible;
  }
  /* Single selection exposes aria-selected and multiple selection aria-checked; a selected row
     paints the same in both. */
  :host(:is([aria-selected='true'], [aria-checked='true'])) [part~='item'] {
    --_lr-tree-selected-fill: var(--lr-tree-selected-bg, var(--lr-color-brand-quiet));
    color: var(--lr-tree-selected-color, var(--lr-color-brand));
    background: var(--_lr-tree-selected-fill);
    ${tintedQuietText}
  }
  /* Pointer feedback is for enabled rows only, so a disabled row keeps its resting fill and text.
     The enabled qualifier sits in :where() so it adds no specificity over the resting state rules. */
  :host(:where(:not([aria-disabled='true']))) [part~='item']:hover {
    background: var(
      --lr-tree-hover-bg,
      ${hoverFill('var(--lr-color-brand-quiet)')}
    );
    ${tintedQuietText}
  }
  :host(:where(:not([aria-disabled='true'])):where([aria-selected='true'], [aria-checked='true'])) [part~='item']:hover {
    background: var(
      --lr-tree-selected-hover-bg,
      ${hoverFill('var(--_lr-tree-selected-fill)')}
    );
    ${tintedQuietText}
  }
  :host(:where(:not([aria-disabled='true']))) [part~='item']:active {
    background: ${activeFill('var(--lr-tree-hover-bg, var(--lr-color-brand-quiet))')};
    ${tintedQuietText}
  }
  /* A selected or checked row presses from its own fill, never from the resting hover token. */
  :host(:where(:not([aria-disabled='true'])):where([aria-selected='true'], [aria-checked='true'])) [part~='item']:active {
    background: ${activeFill('var(--_lr-tree-selected-fill)')};
    ${tintedQuietText}
  }
  /* The quiet fill moves toward body text under the pointer. Its on-quiet foreground
     retains contrast; an explicit selected colour continues to own every selected state. */
  :host(:where(:not([aria-disabled='true'])):where([aria-selected='true'], [aria-checked='true'])) [part~='item']:is(:hover, :active) {
    color: var(--lr-tree-selected-color, var(--lr-color-brand-on-quiet));
  }
  :host([aria-disabled='true']) [part~='item'] {
    opacity: var(--lr-opacity-disabled);
  }
  :host([aria-disabled='true']) [part='row'] {
    cursor: default;
  }
  [part='toggle'],
  [part='checkbox'] {
    /* Keep the physical hit floor independent of the requested minimum, including a unitless zero. */
    inline-size: var(--_lr-tree-toggle-min);
    block-size: var(--_lr-tree-toggle-min);
  }
  [part='toggle'] {
    --_lr-tree-toggle-req: var(--_lr-tree-requested-toggle-size, max(var(--lr-size-1-75rem), var(--lr-icon-button-size)));
    font: inherit;
    min-inline-size: var(--_lr-tree-toggle-req);
    min-block-size: var(--_lr-tree-toggle-req);
    padding: var(--lr-space-xs);
    display: inline-flex;
    border: none;
    border-radius: var(--lr-radius);
    background: none;
    color: var(--lr-color-text-quiet);
    cursor: pointer;
    flex: 0 0 auto;
    ${interactiveTransition}
    ${iconCentring}
  }
  :where([part='toggle']):hover:where(:not(:disabled)) {
    background: var(--lr-color-neutral-fill-quiet);
  }
  :where([part='toggle']):is(:active, [data-pressed]):where(:not(:disabled)) {
    background: ${activeFill('var(--lr-color-neutral-fill-quiet)')};
  }
  [part='reorder-handle'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    min-inline-size: var(--_lr-tree-toggle-min);
    min-block-size: var(--_lr-tree-toggle-min);
    align-self: stretch;
    cursor: grab;
    touch-action: none;
    user-select: none;
    color: var(--lr-color-text-quiet);
    ${interactiveTransition}
  }
  [part='reorder-handle']:where(:hover, :active) { color: var(--lr-color-text); }
  [part='reorder-handle']:where(:active) { cursor: grabbing; }
  [part='expand-button'] {
    display: inline-flex;
    flex: 0 0 auto;
  }
  [part='indentation'] {
    position: absolute;
    inset-block: var(--indent-guide-offset, 0);
    inset-inline-start: 0;
    inline-size: min(calc(var(--lr-tree-depth, 0) * var(--indent-size, var(--lr-space-l))), var(--lr-size-8rem));
    border-inline-end-width: var(--indent-guide-width, 0);
    border-inline-end-style: var(--indent-guide-style, solid);
    border-inline-end-color: var(--indent-guide-color, var(--lr-color-border-subtle));
  }
  [part='toggle']:disabled {
    cursor: default;
  }
  [part='toggle'][hidden] {
    /* visibility, not display, so the placeholder keeps its layout box and a leaf row still lines
       up with sibling rows that do have a chevron. */
    display: inline-flex !important;
    visibility: hidden;
  }
  [part='spinner'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  [part~='spinner__base'] {
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
    border: var(--lr-border-width-medium) solid var(--lr-color-border);
    border-block-start-color: var(--lr-color-brand);
    border-radius: 50%;
    animation: var(--_lr-motion-animation, lr-tree-spin var(--lr-duration-ambient) linear infinite);
  }
  [part='checkbox'] {
    --_lr-tree-cb-req: var(--_lr-tree-requested-toggle-size, var(--lr-icon-button-size));
    min-inline-size: var(--_lr-tree-cb-req);
    min-block-size: var(--_lr-tree-cb-req);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex: 0 0 auto;
  }
  /* Pointer feedback applies only while enabled, so a disabled checked or mixed box keeps its border. */
  :host(:not([aria-disabled='true'])) [part='checkbox']:hover [part~='checkbox__control'] {
    --_lr-tree-checkbox-hover-border: var(--lr-tree-checkbox-hover-border-color, var(--lr-color-brand));
    border-color: var(--_lr-tree-checkbox-hover-border);
  }
  :host(:not([aria-disabled='true'])) [part='checkbox']:active [part~='checkbox__control'] {
    --_lr-tree-checkbox-active-border: var(
      --lr-tree-checkbox-active-border-color,
      ${activeFill('var(--lr-color-brand)')}
    );
    border-color: var(--_lr-tree-checkbox-active-border);
  }
  :host(:not([aria-disabled='true'])) [part='checkbox']:hover [part~='checkbox__control--checked'] {
    border-color: var(--_lr-tree-cb-checked-border);
  }
  :host(:not([aria-disabled='true'])) [part='checkbox']:hover [part~='checkbox__control--indeterminate'] {
    border-color: var(--_lr-tree-cb-indet-border);
  }
  :host(:not([aria-disabled='true'])) [part='checkbox']:active [part~='checkbox__control--checked'] {
    border-color: ${activeFill('var(--_lr-tree-cb-checked-border)')};
  }
  :host(:not([aria-disabled='true'])) [part='checkbox']:active [part~='checkbox__control--indeterminate'] {
    border-color: ${activeFill('var(--_lr-tree-cb-indet-border)')};
  }
  :host([aria-disabled='true']) [part='checkbox'] {
    cursor: default;
  }
  [part~='checkbox__base'] {
    display: inline-flex;
  }
  [part~='checkbox__control'] {
    --_lr-tree-cb-checked-border: var(--lr-tree-checkbox-checked-border-color, var(--lr-color-brand));
    --_lr-tree-cb-indet-border: var(--lr-tree-checkbox-indeterminate-border-color, var(--lr-color-brand));
    display: inline-flex;
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    color: var(--lr-color-on-brand);
    background: var(--lr-color-surface);
    ${interactiveTransition}
    ${iconCentring}
  }
  [part~='checkbox__control--checked'] {
    border-color: var(--_lr-tree-cb-checked-border);
    background: var(--lr-tree-checkbox-checked-bg, var(--lr-color-brand));
    color: var(--lr-tree-checkbox-checked-color, var(--lr-color-on-brand));
  }
  [part~='checkbox__control--indeterminate'] {
    border-color: var(--_lr-tree-cb-indet-border);
    background: var(--lr-tree-checkbox-indeterminate-bg, var(--lr-color-brand));
    color: var(--lr-tree-checkbox-indeterminate-color, var(--lr-color-on-brand));
  }
  [part='checkbox__checked-icon'],
  [part='checkbox__indeterminate-icon'] {
    display: none;
  }
  [part~='checkbox__control--checked'] [part='checkbox__checked-icon'] {
    display: inline-flex;
  }
  [part~='checkbox__control--indeterminate'] [part='checkbox__checked-icon'] {
    display: none;
  }
  [part~='checkbox__control--indeterminate'] [part='checkbox__indeterminate-icon'] {
    display: inline-flex;
  }
  [part='checkbox__label'] {
    display: contents;
  }
  /* Only the built-in chevron rotates or mirrors; an author icon or the loading spinner keeps its orientation. */
  :host([expanded]) [part='toggle'][data-chevron] {
    transform: rotate(90deg);
  }
  :host(:dir(rtl)) [part='toggle'][data-chevron] {
    transform: rotate(180deg);
  }
  :host([expanded]:dir(rtl)) [part='toggle'][data-chevron] {
    transform: rotate(90deg);
  }
  [part='label'] {
    min-inline-size: 0;
    unicode-bidi: plaintext;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Keep plaintext-isolated labels anchored to the row's inline-start edge so RTL trees retain
     indentation beside the disclosure chevron instead of pinning Latin labels to the left. */
  :host(:dir(ltr)) [part='label'] {
    text-align: left;
  }
  :host(:dir(rtl)) [part='label'] {
    text-align: right;
  }
  [part='icon'] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    color: var(--lr-color-text-quiet);
  }
  [part='content'] {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-inline-size: 0;
  }
  [part='description'] {
    min-inline-size: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-compact);
    overflow-wrap: anywhere;
  }
  [part='badge'] {
    flex: 0 0 auto;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-tree-badge-neutral-color, var(--lr-color-text));
    background: var(--lr-tree-badge-neutral-bg, var(--lr-color-neutral-fill-quiet));
    border-radius: var(--lr-radius);
    padding: 0 var(--lr-space-xs);
  }
  [part='badge'] + [part='badge'] {
    margin-inline-start: var(--lr-space-xs);
  }
  [part='badge'][data-tone='neutral'] {
    color: var(--lr-tree-badge-neutral-color, var(--lr-color-text-quiet));
    background: var(--lr-tree-badge-neutral-bg, var(--lr-color-surface));
  }
  [part='badge'][data-tone='brand'] {
    color: var(--lr-tree-badge-brand-color, var(--lr-color-brand));
    background: var(--lr-tree-badge-brand-bg, var(--lr-color-brand-quiet));
  }
  [part='badge'][data-tone='success'] {
    color: var(--lr-tree-badge-success-color, var(--lr-color-success));
    background: var(--lr-tree-badge-success-bg, var(--lr-color-success-quiet));
  }
  [part='badge'][data-tone='warning'] {
    color: var(--lr-tree-badge-warning-color, var(--lr-color-warning));
    background: var(--lr-tree-badge-warning-bg, var(--lr-color-warning-quiet));
  }
  [part='badge'][data-tone='danger'] {
    color: var(--lr-tree-badge-danger-color, var(--lr-color-danger));
    background: var(--lr-tree-badge-danger-bg, var(--lr-color-danger-quiet));
  }
  [part='children'] {
    animation-duration: var(--_lr-motion-duration, var(--show-duration, var(--lr-duration-base)));
    animation-timing-function: var(--lr-easing-standard);
  }
  :host([expanded]) [part='children'] {
    animation-name: var(--_lr-motion-animation, lr-tree-show);
  }
  [part='children'][data-collapsing] {
    animation-name: var(--_lr-motion-animation, lr-tree-hide);
    animation-duration: var(--_lr-motion-duration, var(--hide-duration, var(--lr-duration-base)));
  }

  @keyframes lr-tree-show {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes lr-tree-hide {
    from {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }

  @keyframes lr-tree-spin {
    to {
      transform: rotate(1turn);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='children'],
    [part~='spinner__base'] {
      animation: none;
    }
  }

  ${forcedColorsPart(':host(:is([aria-selected="true"], [aria-checked="true"]):not([aria-disabled="true"])) [part~="item"]')}
  @media (forced-colors: active) {
    /* A selected row paints Highlight, so its secondary text, badges, glyphs and focus ring switch
       to HighlightText / system surfaces; quiet text and raw badge tints would otherwise lose contrast. */
    :host(:is([aria-selected='true'], [aria-checked='true']):not([aria-disabled='true'])) :is([part='description'], [part='icon'], [part='toggle'], [part='reorder-handle']) {
      color: HighlightText;
    }
    :host(:is([aria-selected='true'], [aria-checked='true']):not([aria-disabled='true'])) [part='badge'] {
      background: Canvas;
      color: CanvasText;
      border: var(--lr-border-width-thin) solid HighlightText;
    }
    :host(:focus-visible:is([aria-selected='true'], [aria-checked='true']):not([aria-disabled='true'])) [part='row'] {
      outline-color: HighlightText;
    }
    /* The focusable host carries :focus-visible, so the shared rule's own opt-out never sees it;
       without this the selected box's hairline runs through the focus ring. */
    :host(:focus-visible:is([aria-selected='true'], [aria-checked='true']):not([aria-disabled='true'])) [part~='item'] {
      outline: none;
    }
    :host([aria-disabled='true']) [part~='item'] {
      background: Canvas;
      color: GrayText;
      opacity: 1;
    }
    :host([aria-disabled='true']:is([aria-selected='true'], [aria-checked='true'])) [part~='item'] {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host([aria-disabled='true']) :is([part='description'], [part='icon'], [part='toggle'], [part='reorder-handle']) {
      color: GrayText;
    }
    :host([aria-disabled='true']) [part='badge'] {
      background: Canvas;
      color: GrayText;
      border: var(--lr-border-width-thin) solid GrayText;
    }
    /* A CanvasText edge keeps the box visible inside a highlighted row. */
    :host(:not([aria-disabled='true'])) [part~='checkbox__control--checked'],
    :host(:not([aria-disabled='true'])) [part~='checkbox__control--indeterminate'] {
      forced-color-adjust: none;
      border-color: CanvasText;
      background: Highlight;
      color: HighlightText;
    }
    :host([aria-disabled='true']) [part~='checkbox__control--checked'],
    :host([aria-disabled='true']) [part~='checkbox__control--indeterminate'] {
      border-color: GrayText;
      background: Canvas;
      color: GrayText;
    }
    /* The arc that spins must differ from the ring, which forced colors paint in CanvasText. */
    [part~='spinner__base'] {
      border-block-start-color: Highlight;
    }
  }
`;
