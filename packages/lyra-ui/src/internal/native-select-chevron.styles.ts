import { css } from 'lit';

/** Resets native `<select>` appearance so a themed chevron overlay owns the disclosure glyph. */
export const nativeSelectReset = css`
  appearance: none;
  -webkit-appearance: none;
  cursor: pointer;
`;

/** Positioned SVG chevron wrapper declarations aligned to the inline-end edge of a reset native `<select>`. */
export const nativeSelectChevron = css`
  position: absolute;
  inset-inline-end: var(--lr-space-xs);
  display: inline-flex;
  color: var(--lr-color-text-quiet);
  line-height: var(--lr-line-height-none);
  pointer-events: none;
`;

/**
 * Shared Constructable Stylesheet singleton for reset native `<select>` wrappers and decorative
 * inline-end SVG chevron overlays across components that pair a custom chevron with
 * `appearance: none` (`lr-prompt-studio`, `lr-av-player`, `lr-image-viewer`,
 * `lr-sequence-playback`, `lr-pagination`, `lr-data-grid`).
 *
 * Adopters include this sheet directly in their exported `CSSResultGroup` array to share one
 * compiled `CSSStyleSheet` instance without repeating wrapper positioning or chevron rotation rules.
 */
export const nativeSelectChevronStyles = css`
  :is(
    .message-role-wrapper,
    .rate-select-wrapper,
    .fit-control-wrapper,
    .rate-wrapper,
    .page-size-wrapper,
    [data-native-select-wrapper]
  ) {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  :is(
    .message-role-wrapper,
    .rate-select-wrapper,
    .fit-control-wrapper,
    .rate-wrapper,
    .page-size-wrapper,
    [data-native-select-wrapper]
  ) > select {
    appearance: none;
    -webkit-appearance: none;
  }
  :is(
    .message-role-chevron,
    .rate-select-chevron,
    .fit-control-chevron,
    .rate-chevron,
    .page-size-chevron,
    [data-native-select-chevron]
  ) {
    ${nativeSelectChevron}
  }
  :is(
    .message-role-chevron,
    .rate-select-chevron,
    .fit-control-chevron,
    .rate-chevron,
    .page-size-chevron,
    [data-native-select-chevron]
  ) svg {
    transform: rotate(90deg);
  }
`;
