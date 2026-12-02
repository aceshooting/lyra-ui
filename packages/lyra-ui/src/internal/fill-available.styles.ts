import { css } from 'lit';

/**
 * Lets a maximized surface hand its whole block size to the visuals it holds, so a chart, table or
 * diagram fills the height as well as the width. The provider is a size container that publishes
 * three inherited private values; every consumer reads them with its resting size as the
 * fallback, so outside a provider nothing changes and leaving it restores the original layout:
 *
 * - `--_lr-fill-block-size`: the provider's content block size, for a consumer's host.
 * - `--_lr-fill-stretch`: `100%`, for a part that should fill the host.
 * - `--_lr-fill-track`: `minmax(0, 1fr)`, for the grid row that holds the plot.
 *
 * Apply {@link fillAvailableProvider} only while the surface's block size is definite and
 * independent of its content (it adds size containment).
 */
export const fillAvailableProvider = css`
  container-type: size;
  --_lr-fill-block-size: 100cqb;
  --_lr-fill-stretch: 100%;
  --_lr-fill-track: minmax(0, 1fr);
`;
