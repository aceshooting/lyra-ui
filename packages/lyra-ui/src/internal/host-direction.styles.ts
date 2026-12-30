import { css } from 'lit';

/** Lets the `dir` attribute of a component win over a contradicting CSS `direction` of the page, as it does
 *  in the component's own geometry, keyboard order and `:dir()` rules. A `direction` without a `dir` on the
 *  same element still applies. */
export const hostDirection = css`
  :host([dir="rtl" i]) {
    direction: rtl !important;
  }
  :host([dir="ltr" i]) {
    direction: ltr !important;
  }
`;
