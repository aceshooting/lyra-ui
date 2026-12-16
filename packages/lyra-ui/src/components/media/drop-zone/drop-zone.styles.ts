import { css } from 'lit';
import { interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { dropzoneSizeLadder, dropzoneVerdictForcedColors } from '../../../internal/dropzone.styles.js';

export const styles = css`
  :host {
    display: block;
    position: relative;
    min-inline-size: 0;
  }
  ${dropzoneSizeLadder}
  [part="base"] {
    display: contents;
  }
  [part="overlay"] {
    position: absolute;
    inset: 0;
    z-index: var(--lr-layer-content);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--lr-drop-zone-overlay-gap, var(--lr-space-xs));
    box-sizing: border-box;
    padding: var(--lr-drop-zone-overlay-padding, var(--_lr-dropzone-padding));
    border: var(--lr-border-width-medium) dashed
      var(--lr-drop-zone-overlay-border-color, var(--lr-color-brand));
    border-radius: var(--lr-drop-zone-radius, var(--lr-radius));
    background: var(--lr-drop-zone-overlay-bg, color-mix(in srgb, var(--lr-color-brand) 8%, transparent));
    color: var(--lr-drop-zone-overlay-color, var(--lr-color-text));
    font-size: var(--lr-drop-zone-overlay-font-size, var(--_lr-dropzone-font-size));
    text-align: center;
    overflow: hidden;
    pointer-events: none;
    ${interactiveTransition}
  }
  [part="overlay"][hidden] {
    display: none;
  }
  /* Attached to a for/target element: the zone adds no box of its own, and the overlay is a fixed
     box laid over the visible part of the target's border box from script (drop-zone.class.ts
     positionTargetOverlay), so it can sit anywhere in the tree relative to the region it covers.
     Anchored at the containing block's top-left corner, so the script can read that origin back
     from the overlay's own box. Physical offsets, because the measured rects are physical. */
  :host(:state(targeted)) {
    display: contents;
  }
  :host(:state(targeted)) [part="overlay"] {
    position: fixed;
    inset: 0 auto auto 0;
    z-index: var(--lr-drop-zone-overlay-z-index, var(--lr-layer-dropdown));
  }
  [part="overlay-icon"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: var(--lr-drop-zone-overlay-icon-size, var(--_lr-dropzone-icon-size));
  }
  [part="overlay-text"],
  [part="rejection"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  [part="overlay"][data-drag-state="accept"] {
    border-color: var(--lr-drop-zone-accept-border-color, var(--lr-color-success));
    background: var(--lr-drop-zone-accept-bg, color-mix(in srgb, var(--lr-color-success) 12%, transparent));
  }
  [part="overlay"][data-drag-state="reject"] {
    border-color: var(--lr-drop-zone-reject-border-color, var(--lr-color-danger));
    background: var(--lr-drop-zone-reject-bg, color-mix(in srgb, var(--lr-color-danger) 12%, transparent));
  }
  ${dropzoneVerdictForcedColors('[part="overlay"]')}
  [part="rejection"] {
    margin-block-start: var(--lr-space-xs);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
  }
  [part="rejection"] ul {
    margin: 0;
    padding-inline-start: var(--lr-space-m);
  }
`;
