import { css } from 'lit';
import { inputFrame } from './input-frame.styles.js';

/** `<lr-duration-input>`'s sheet: the shared text-field frame of `lr-input`, without its clear,
 *  password and stepper actions, which a duration field does not render. */
export const styles = css`
  ${inputFrame}
`;
