import { css, unsafeCSS } from 'lit';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { nativeSelectReset } from '../../../internal/data-search-chrome.styles.js';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { activeFill, focusRing, focusRingInsetOffset } from '../../../internal/interactive-control.styles.js';

// Resolved where they are used, so a value set through ::part() counts there.
const invalidBorder = css`var(--lr-form-control-invalid-border-color, var(--lr-color-danger))`;
const hover = 'var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet))';
const hoverBg = unsafeCSS(hover);
const activeBg = css`var(--lr-table-control-active-bg, ${activeFill(hover)})`;

/**
 * Inline cell-editing styles for `<lr-table>`, adopted on demand when any column enables
 * `editTrigger` or an inline editor opens, keeping read-only tables free of editor CSS.
 */
export const tableEditingStyles = css`
  :where([part='cell-editor']) {
    transition: var(--lr-transition-interactive);
  }
  /* [data-editable] marks an editTrigger: 'double-click' column's resting (not currently open)
     cell -- the one the table gives its own tabindex=-1 roving-focus stop, reachable via
     ArrowLeft/ArrowRight from the row and opened with F2/Enter/double-click. */
  [part='cell'][data-editable] {
    transition: var(--lr-transition-interactive);
    transition-property: background-color;
  }
  /* Each cell-level fill is also written to --_lr-table-cell-bg, the property the opaque sticky
     rule reads first so a pinned editable cell keeps its hover and press fills. */
  :where([part='cell'][data-editable]):hover {
    cursor: pointer;
    --_lr-table-cell-bg: ${hoverBg};
    background: var(--_lr-table-cell-bg);
  }
  :where([part='cell'][data-editable]):active {
    --_lr-table-cell-bg: ${activeBg};
    background: var(--_lr-table-cell-bg);
  }
  [part='cell'][data-editable]:focus-visible {
    ${focusRingInsetOffset}
  }
  /* An editable heat cell still shows its hover and press: the heat fill out-ranks the
     zero-specificity editable rules above, so they are restated here. */
  [part='cell'][data-heat]:where([data-editable]):hover {
    --_lr-table-cell-bg: ${hoverBg};
  }
  [part='cell'][data-heat]:where([data-editable]):active {
    --_lr-table-cell-bg: ${activeBg};
  }
  /* The frame belongs to the native editors only. A localized numeric editor is an lr-number-input
     that draws its own field frame and reads the same table editor tokens below. */
  :where(input, select)[part='cell-editor'] {
    inline-size: 100%;
    min-inline-size: var(--lr-table-cell-editor-min-inline-size, 0);
    max-inline-size: 100%;
    text-overflow: ellipsis;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-table-cell-editor-border-color, var(--lr-color-border));
    border-radius: var(--lr-table-cell-editor-radius, var(--lr-radius-xs));
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
  }
  :where(input, select)[part='cell-editor']:focus-visible {
    border-color: var(--lr-table-cell-editor-focus-border-color, var(--lr-color-brand));
    ${focusRing}
  }
  lr-number-input[part='cell-editor'] {
    display: block;
    inline-size: 100%;
    min-inline-size: var(--lr-table-cell-editor-min-inline-size, 0);
    --lr-input-border-color: var(--lr-table-cell-editor-border-color, var(--lr-color-border));
    --lr-input-focus-border-color: var(--lr-table-cell-editor-focus-border-color, var(--lr-color-brand));
    --lr-input-radius: var(--lr-table-cell-editor-radius, var(--lr-radius-xs));
  }
  :where(input, select)[part='cell-editor'][aria-invalid='true'] {
    border-color: ${invalidBorder};
  }
  lr-number-input[part='cell-editor'][aria-invalid='true'] {
    --lr-input-border-color: ${invalidBorder};
    --lr-input-focus-border-color: ${invalidBorder};
  }
  .cell-editor-error {
    display: block;
    margin-block-start: var(--lr-space-2xs);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
  }
  :where(input, select):where([part='cell-editor']):hover {
    background: ${hoverBg};
  }
  :where(input, select):where([part='cell-editor']):active {
    background: ${activeBg};
  }
  lr-number-input[part='cell-editor']:hover {
    --lr-input-fill: ${hoverBg};
  }
  lr-number-input[part='cell-editor']:active {
    --lr-input-fill: ${activeBg};
  }
  [part='cell-editor'][type='number'] {
    appearance: textfield;
  }
  [part='cell-editor'][type='number']::-webkit-inner-spin-button,
  [part='cell-editor'][type='number']::-webkit-outer-spin-button {
    appearance: none;
    margin: 0;
  }
  select[part='cell-editor'] {
    ${nativeSelectReset}
    padding-inline-end: calc(var(--lr-space-s) + var(--lr-size-0-75rem));
  }
  [data-edit-sizer] {
    display: grid;
    block-size: 0;
    overflow: hidden;
    visibility: hidden;
    pointer-events: none;
    white-space: nowrap;
    padding-inline: var(--lr-space-s) calc(var(--lr-space-s) + var(--lr-size-0-75rem));
    border-inline: var(--lr-border-width-thin) solid transparent;
  }
  [data-edit-sizer] > span {
    grid-area: 1 / 1;
  }
  select[part='cell-editor'] option {
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }
  .cell-editor-select {
    position: relative;
    display: block;
    min-inline-size: var(--lr-table-cell-editor-min-inline-size, 0);
  }
  .cell-editor-select::after {
    content: '';
    position: absolute;
    inset-inline-end: var(--lr-space-s);
    inset-block-start: 50%;
    inline-size: var(--lr-size-0-75rem);
    block-size: var(--lr-size-0-75rem);
    color: var(--lr-color-text-quiet);
    background: currentColor;
    mask: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"%3E%3Cpolyline points="9 6 15 12 9 18"%3E%3C/polyline%3E%3C/svg%3E')
      center / contain no-repeat;
    transform: translateY(-50%) rotate(90deg);
    pointer-events: none;
  }
  .cell-editor-select > select {
    display: block;
  }
  @media (forced-colors: active) {
    .cell-editor-select::after {
      forced-color-adjust: none;
      color: ButtonText;
    }
  }
  @media (forced-colors: active) {
    :where([part='cell-editor']),
    [part='cell'][data-editable] {
      transition: none;
    }
  }
  ${formControlTouchFontFloor(css`[part='cell-editor']`)}
  ${forcedColorsInteractiveOutline("[part='cell'][data-editable], :is(input, select)[part='cell-editor']")}
`;
