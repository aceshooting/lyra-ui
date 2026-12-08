import { css } from 'lit';

export const styles = css`
  /* The clip-rect + 1px-box technique, not display: none or visibility: hidden -- those drop the
     content from the accessibility tree as well as the viewport, and the point here is that
     assistive technology still reaches it. The declarations match the shared visuallyHidden
     fragment, made important so author flow rules (margins, padding) cannot offset the box.
     Zero margin also keeps an RTL hidden box inside an LTR containing block's inline-end edge.

     Skip-link behaviour: once something inside takes focus the content must become visible, or a
     keyboard user lands on a control they cannot see. Scoping the hiding to the unfocused state
     leaves the revealed host free for the application's own padding, border and margin. */
  :host(:not(:focus-within)) {
    position: absolute !important;
    inset-block-start: 0 !important;
    inset-inline-start: 0 !important;
    inline-size: var(--lr-size-1px) !important;
    block-size: var(--lr-size-1px) !important;
    padding: 0 !important;
    margin: 0 !important;
    overflow: hidden !important;
    clip-path: inset(50%) !important;
    white-space: nowrap !important;
    border: 0 !important;
  }
`;
