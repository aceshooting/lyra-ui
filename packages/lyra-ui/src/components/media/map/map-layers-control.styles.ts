import { css } from 'lit';
import { activeFill, disabledControl, focusRingInset, interactiveTransition } from '../../../internal/interactive-control.styles.js';

export const mapLayersControlStyles = css`
  .map-layers-control {
    position: relative;
    min-inline-size: 0;
    max-inline-size: min(var(--lr-size-16rem), calc(100cqi - var(--lr-space-l)));
    border: var(--lr-map-control-border, var(--lr-border-width-thin) solid var(--lr-color-border));
    border-radius: var(--lr-map-control-radius, var(--lr-radius));
    color: var(--lr-map-control-color, var(--lr-color-text));
    box-shadow: var(--lr-map-control-shadow, var(--lr-shadow));
    backdrop-filter: var(--lr-map-control-backdrop-filter, none);
    font-size: var(--lr-font-size-sm);
  }
  [part='layers-trigger'], .map-layers-picker > summary {
    min-inline-size: var(--lr-map-control-size, var(--lr-icon-button-size));
    min-block-size: var(--lr-map-control-size, var(--lr-icon-button-size));
    align-content: center;
    padding-inline: var(--lr-space-s);
    cursor: pointer;
    overflow-wrap: anywhere;
    ${interactiveTransition}
  }
  [part='layers-trigger'] {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-xs);
    padding-inline: var(--lr-map-layers-trigger-padding-inline, var(--lr-space-s));
    border-radius: inherit;
    list-style: none;
    appearance: none;
  }
  [part='layers-trigger']::-webkit-details-marker {
    display: none;
  }
  [part='layers-trigger']::marker {
    content: '';
  }
  .map-layers-trigger-icon {
    display: var(--lr-map-layers-trigger-icon-display, block);
    flex: 0 0 auto;
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
    background: currentColor;
    mask: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Cpath d="M12 2 2 7l10 5 10-5-10-5ZM2 12l10 5 10-5M2 17l10 5 10-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/%3E%3C/svg%3E') center / contain no-repeat;
  }
  .map-layers-trigger-label {
    display: var(--lr-map-layers-trigger-label-display, inline);
  }
  @container (max-inline-size: 30rem) {
    [part='layers-trigger'] {
      padding-inline: var(--lr-map-layers-trigger-padding-inline, 0);
      gap: 0;
    }
    .map-layers-trigger-label {
      display: var(--lr-map-layers-trigger-label-display, none);
    }
  }
  details:where(:not([inert])) > [part='layers-trigger']:hover, .map-layers-picker:where(:not([data-disabled])) > summary:hover,
  .map-layers-option:where(:not(:has(input:disabled))):hover {
    background: var(--lr-map-control-hover-bg, var(--lr-color-brand-quiet));
  }
  details:where(:not([inert])) > [part='layers-trigger']:active, .map-layers-picker:where(:not([data-disabled])) > summary:active,
  .map-layers-option:where(:not(:has(input:disabled))):active {
    background: var(--lr-map-control-active-bg, ${activeFill('var(--lr-map-control-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='layers-trigger']:focus-visible, .map-layers-picker > summary:focus-visible {
    ${focusRingInset}
  }
  details:where([inert]) > [part='layers-trigger'] {
    ${disabledControl}
  }
  [part='layers-panel'] {
    display: grid;
    position: var(--lr-map-layers-panel-position, static);
    min-inline-size: 100%;
    inline-size: var(--lr-map-layers-panel-inline-size, max-content);
    max-inline-size: var(--lr-map-layers-panel-max-inline-size, min(var(--lr-size-16rem), calc(100cqi - var(--lr-space-l) - var(--lr-border-width-thin) - var(--lr-border-width-thin))));
    max-block-size: var(--lr-map-layers-panel-max-block-size, 45cqb);
    overscroll-behavior: contain;
    overflow: auto;
    padding: var(--lr-space-xs);
    gap: var(--lr-space-xs);
    border: var(--lr-map-layers-panel-border, none);
    border-radius: var(--lr-map-layers-panel-radius, inherit);
    background: var(--lr-map-layers-panel-bg, transparent);
    box-shadow: var(--lr-map-layers-panel-shadow, none);
    backdrop-filter: var(--lr-map-layers-panel-backdrop-filter, none);
  }
  .maplibregl-ctrl-top-left [part='layers-panel'] { inset-block-start: calc(100% + var(--lr-space-xs)); inset-inline-start: 0; }
  .maplibregl-ctrl-top-right [part='layers-panel'] { inset-block-start: calc(100% + var(--lr-space-xs)); inset-inline-end: 0; }
  .maplibregl-ctrl-bottom-left [part='layers-panel'] { inset-block-end: calc(100% + var(--lr-space-xs)); inset-inline-start: 0; }
  .maplibregl-ctrl-bottom-right [part='layers-panel'] { inset-block-end: calc(100% + var(--lr-space-xs)); inset-inline-end: 0; }
  [part='layers-panel'] fieldset {
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: none;
  }
  [part='layers-panel'] legend {
    padding-inline: var(--lr-space-xs);
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
  }
  .map-layers-option {
    display: flex;
    align-items: center;
    min-block-size: var(--lr-icon-button-size);
    padding-inline: var(--lr-space-xs);
    gap: var(--lr-space-xs);
    overflow-wrap: anywhere;
    ${interactiveTransition}
  }
  .map-layers-option input { margin: 0; accent-color: var(--lr-color-brand); }
  .map-layers-picker { margin-inline-start: var(--lr-space-m); }
  .map-layers-picker[data-standalone] { margin-inline-start: 0; }
  .map-layers-picker-value {
    margin-inline-start: var(--lr-space-xs);
    color: var(--lr-color-text-quiet);
  }
  .map-layers-picker[data-disabled] > summary { color: var(--lr-color-text-quiet); cursor: not-allowed; }
  .map-layers-option:where(:has(input:disabled)) {
    ${disabledControl}
  }
  .map-layers-swatch, .map-layers-icon { flex: 0 0 auto; }
  .map-layers-swatch {
    inline-size: var(--lr-size-0-75rem);
    block-size: var(--lr-size-0-75rem);
    border-radius: 50%;
    background: currentColor;
  }
  .map-layers-icon { inline-size: var(--lr-size-1rem); block-size: var(--lr-size-1rem); }
  @media (forced-colors: active) {
    .map-layers-picker[data-disabled] > summary,
    .map-layers-picker[data-disabled] > summary .map-layers-picker-value {
      color: GrayText;
    }
    span.map-layers-trigger-icon {
      forced-color-adjust: none;
    }
    span.map-layers-swatch {
      forced-color-adjust: none;
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    details:where(:not([inert])) > [part='layers-trigger']:where(:not(:focus-visible)):is(:hover, :active),
    .map-layers-picker:where(:not([data-disabled])) > summary:where(:not(:focus-visible)):is(:hover, :active),
    .map-layers-option:where(:not(:has(input:disabled)):not(:focus-within)):is(:hover, :active) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
