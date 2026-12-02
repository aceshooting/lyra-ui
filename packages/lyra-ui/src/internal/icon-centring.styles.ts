import { css } from 'lit';

/**
 * Centres an icon glyph in its button-like box (an icon button, a toggle, a clear or remove
 * control, a tick or status box). Interpolate it into the box's rule beside a flex or grid
 * `display`; `check:icon-centring` fails a template that renders an icon-only control whose part
 * does not use it.
 *
 * - `place-items` and `place-content` centre the glyph on both axes, under flex and grid alike.
 * - `line-height: 0` removes the line box, so neither an inherited line-height nor the baseline
 *   gap under an inline `<svg>` (or under the inline wrapper span around it) pushes the glyph off
 *   the box's centre.
 *
 * Every glyph in `icons.ts` and every named `lr-icon` glyph is geometrically centred in its
 * viewBox (`check:icon-centring` measures them), so centring the box centres the ink.
 */
export const iconCentring = css`
  place-items: center;
  place-content: center;
  line-height: 0;
`;
