import { activeFill, focusRing, focusRingOffset, focusRingOutline, formControlIconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';
import { inputFrame } from './input-frame.styles.js';

export const styles = css`
  ${inputFrame}
  /* The 4-character floor holds only while an adornment is shown: shrink is shared in proportion
     to base size, so long adornments would otherwise squeeze the field out. Without one the field
     is the only item that can shrink and must still yield to the fixed actions (clear, password,
     steppers) in a narrow row. */
  :where([part~='input-wrapper']:has(> [part='start']:not([hidden]), > [part='end']:not([hidden])))
    > [part='input'] {
    min-inline-size: min(var(--lr-size-4ch), 100%);
  }
  [part='input'][type='search']::-webkit-search-cancel-button,
  [part='input'][type='search']::-webkit-search-decoration {
    appearance: none;
  }
  /* Gated on the rendered data attribute, not :host([without-spin-buttons]), so suppression tracks
     the property from the first render regardless of when Lit reflects the host attribute, and a
     subclass defaulting it the other way (<lr-number-input>) needs no converter gymnastics. */
  [part='input'][type='number'][data-without-spin-buttons] {
    appearance: textfield;
  }
  [part='input'][type='number'][data-without-spin-buttons]::-webkit-outer-spin-button,
  [part='input'][type='number'][data-without-spin-buttons]::-webkit-inner-spin-button {
    appearance: none;
    margin: 0;
  }
  /* Restyled, not suppressed: the only mouse/touch affordance for opening the native time picker,
     unlike the search-cancel/number-spinner glyphs above, for which this component and
     lr-pagination already provide their own alternative. */
  [part='input'][type='time']::-webkit-calendar-picker-indicator {
    cursor: pointer;
    border-radius: var(--lr-radius-xs);
    background-color: transparent;
    ${focusRingOutline('transparent')}
    ${focusRingOffset}
    /* Hover/active below only repaint background-color, so that is all this needs; without it
       this indicator's fill snaps while lr-button/lr-icon-button ease. */
    ${interactiveTransition}
  }
  [part='input'][type='time']:not(:disabled):hover::-webkit-calendar-picker-indicator {
    background-color: var(--lr-input-time-picker-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='input'][type='time']:not(:disabled):active::-webkit-calendar-picker-indicator {
    background-color: var(--lr-input-time-picker-active-bg, var(--lr-color-brand));
  }
  [part='input'][type='time']:not(:disabled):focus-visible::-webkit-calendar-picker-indicator {
    background-color: var(--lr-input-time-picker-focus-bg, var(--lr-color-brand-quiet));
    outline-color: var(--lr-input-time-picker-focus-ring, var(--lr-focus-ring-color));
  }
  [part='start'],
  [part='end'] {
    flex: 0 1 auto;
    display: inline-flex;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 50%;
    overflow: hidden;
    color: var(--lr-color-text-quiet);
  }
  /* Icon or image adornments keep their size: only text content shrinks and ellipsizes, so an
     icon is never clipped by a long neighbouring adornment. */
  [part='start']:where([data-textless]),
  [part='end']:where([data-textless]) {
    flex-shrink: 0;
  }
  [part='start'] slot,
  [part='end'] slot,
  [part='start'] slot::slotted(*),
  [part='end'] slot::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='start'][hidden],
  [part='end'][hidden] {
    display: none;
  }
  /* The action keeps its full hit area across the control border in compact sizes. */
  .clear-action {
    display: flex;
    align-items: center;
    block-size: 0;
    flex: none;
  }
  [part='password-toggle'],
  [part='clear-button'] {
    flex: 0 0 auto;
    display: inline-flex;
    border: none;
    /* Invisible while the background is none; it makes the pressed fill below, and the focus ring
       that follows the same corner, a rounded chip rather than a hard rectangle. */
    border-radius: var(--lr-radius);
    background: none;
    cursor: pointer;
    color: var(--lr-input-action-color, var(--lr-color-text-quiet));
    padding: var(--lr-space-xs);
    ${formControlIconHitTarget}
    line-height: var(--lr-line-height-none);
    font-size: var(--lr-font-size-m);
    ${interactiveTransition}
    ${iconCentring}
  }
  [part='password-toggle']:not(:disabled):hover {
    color: var(--lr-input-action-hover-color, var(--lr-color-text));
  }
  [part='clear-button']:not(:disabled):hover {
    color: var(--lr-input-action-hover-color, var(--lr-color-text));
  }
  /* Pressed adds a fill mixing the page surface toward --lr-color-mix-partner on top of the hover's
     quiet-to-full text step: the surrounding field's own hover already moves its border, so a fill
     at rest or hover would compete with it while a fill held only under the pointer cannot. */
  [part='password-toggle']:not(:disabled):active,
  [part='clear-button']:not(:disabled):active {
    color: var(--lr-input-action-active-color, var(--lr-input-action-hover-color, var(--lr-color-text)));
    background: var(
      --lr-input-action-active-bg,
      ${activeFill('var(--lr-color-surface)')}
    );
  }
  [part='password-toggle']:focus-visible {
    ${focusRing}
  }
  [part='clear-button']:focus-visible {
    ${focusRing}
  }
  /* readonly disables the clear action while the host stays enabled, so the button carries the
     disabled affordance itself. A disabled host already dims the whole row; dimming the button too
     would compound the two opacities. */
  [part='password-toggle']:disabled,
  [part='clear-button']:disabled {
    cursor: not-allowed;
  }
  :host(:not(:disabled)) [part='clear-button']:disabled {
    opacity: var(--lr-opacity-disabled);
  }
`;

export const keypadOverrides = css`
  [part='keypad-key'] {
    min-inline-size: var(--lr-keypad-key-min-size, var(--lr-icon-button-size));
    min-block-size: var(--lr-keypad-key-min-size, var(--lr-icon-button-size));
  }
`;
