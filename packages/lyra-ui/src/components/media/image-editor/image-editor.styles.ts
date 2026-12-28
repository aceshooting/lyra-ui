import { css } from 'lit';
import { activeFill, disabledControl, focusRing, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { nativeSelectOption } from '../../../internal/native-control-surface.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-32rem);
  }
  [part='base'], [part='controls'], .ranges, label {
    display: grid;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  [part='base'] {
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    padding: var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-container);
    overflow-wrap: anywhere;
  }
  canvas {
    display: block;
    inline-size: 100%;
    max-block-size: var(--lr-size-32rem);
    object-fit: contain;
    background: var(--lr-color-surface-raised);
  }
  .comparison-stage {
    display: grid;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  .comparison-stage > canvas { cursor: ew-resize; }
  :where(.comparison-stage) > canvas:hover { outline: var(--lr-border-width-thin) solid var(--lr-color-border-strong); }
  label { gap: var(--lr-space-2xs); }
  .adjustment {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(var(--lr-icon-button-size), var(--lr-size-4rem));
    align-items: end;
    gap: var(--lr-space-xs);
  }
  .actions { display: flex; flex-wrap: wrap; gap: var(--lr-space-xs); }
  .markup { display: flex; flex-wrap: wrap; gap: var(--lr-space-xs); min-inline-size: 0; }
  .markup > button:disabled { ${disabledControl} }
  /* Token probes for canvas markup colours keep authored values under forced colours; the
     preview substitutes system colours itself. */
  .markup-scope { forced-color-adjust: none; }
  input, select, button {
    max-inline-size: 100%;
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    font: inherit;
    accent-color: var(--lr-color-brand);
  }
  input { inline-size: 100%; margin: 0; }
  select, button {
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    padding-inline: var(--lr-space-s);
  }
  ${nativeSelectOption('select')}
  button {
    --_lr-image-editor-button-fill: var(--lr-color-surface-raised);
    background: var(--_lr-image-editor-button-fill);
    ${interactiveTransition}
  }
  button:where([aria-pressed='true']) { --_lr-image-editor-button-fill: var(--lr-color-brand-quiet); }
  button:where(:not(:disabled)) { cursor: pointer; }
  button:where(:not(:disabled)):hover, select:where(:not(:disabled)):hover, input:where(:not(:disabled)):hover {
    outline: var(--lr-border-width-thin) solid var(--lr-color-border-strong);
  }
  button:where(:not(:disabled)):active { background: ${activeFill('var(--_lr-image-editor-button-fill)')}; }
  /* Forced colours flatten the pressed fill into the resting button; the system selection pair
     keeps the pressed toggle distinguishable. A disabled pressed tool keeps the disabled colours,
     and system colours switch at once rather than trailing a forced-colours change. */
  @media (forced-colors: active) {
    button { transition: none; }
    button:where([aria-pressed='true']:not(:disabled)),
    button:where([aria-pressed='true']:not(:disabled)):active {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    button:where(:not(:disabled, :focus-visible)):active {
      outline: var(--lr-border-width-medium) double Highlight;
    }
  }
  button:focus-visible, select:focus-visible, input:focus-visible, canvas:focus-visible { ${focusRing} }
  .ranges { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='controls'],
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) .ranges { gap: var(--lr-space-xs); }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) .adjustment { align-items: center; }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) .adjustment > label {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: center;
    gap: var(--lr-space-xs);
  }
  [part='error'] { color: var(--lr-color-danger); font-size: var(--lr-font-size-sm); }
  @container ${mediumContainerQuery} {
    .ranges { grid-template-columns: minmax(0, 1fr); }
  }
`;
