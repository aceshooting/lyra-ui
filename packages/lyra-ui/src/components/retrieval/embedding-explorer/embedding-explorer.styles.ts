import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { focusRingShorthand, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { containerHost, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${containerHost}
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
  }

  /* The block size is the consumer's --lr-embedding-explorer-height, else the height property's
     private --_lr-embedding-explorer-height written on the host. An SVG height presentation attribute cannot carry it (any stylesheet declaration
     outranks a presentation attribute), and an inline block-size on the SVG would hide the value
     from consumers rethemeing through the custom property. The auto fallback is the viewBox's
     aspect-ratio-preserved size. */
  [part='plot'] {
    display: block;
    inline-size: 100%;
    block-size: var(--lr-embedding-explorer-height, var(--_lr-embedding-explorer-height, auto));
    overflow: visible;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
  }

  [part='point'] {
    cursor: pointer;
    outline: none;
  }

  /* The ring is drawn on the marker, not on the point group, and transition is not inherited, so
     the easing sits on the element whose stroke the hover, focus and press rules change. */
  .point-marker {
    transition: stroke var(--lr-transition-fast), stroke-width var(--lr-transition-fast);
  }

  .point-hit {
    fill: none;
    /* WebKit excludes fully transparent and zero-length SVG strokes from native pointer hit-testing. */
    stroke: var(--lr-color-text);
    stroke-opacity: 0.001;
    stroke-width: var(--lr-size-24px);
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
    pointer-events: stroke;
  }

  [part='point']:hover,
  [part='point']:focus-visible {
    outline: none;
  }

  [part='point']:hover .point-marker,
  [part='point']:focus-visible .point-marker {
    stroke: var(--lr-color-text);
    stroke-width: var(--lr-border-width-medium);
  }

  /* Pressed thickens the ring the hover/focus rule above draws rather than retinting it: that ring
     is already --lr-color-text, exactly what --lr-color-mix-partner tracks, so a mix toward the
     partner resolves back to its starting colour, leaving width as the one axis that reads
     stronger. Placed after the hover rule so it wins at equal specificity while a point is hovered
     and held -- UNSELECTED points only; a selected one is out-ranked by the rule below and
     escalates after it. */
  [part='point']:active .point-marker {
    stroke: var(--lr-color-text);
    stroke-width: var(--lr-border-width-thick);
  }

  [part='point'][data-selected='true'] .point-marker {
    stroke: var(--lr-embedding-explorer-selected-stroke, var(--lr-color-brand));
    stroke-width: var(--lr-border-width-medium);
  }

  /* A selected point's own pointer/focus escalation, needed because the three rules above are all
     (0,3,0), exactly like the selected rule, which is written last and so won both contests: a
     selected point acknowledged neither a press nor a focus. The focus half is an accessibility
     defect -- [part='point'] and the :hover/:focus-visible rule both declare outline: none, so this
     marker stroke IS the whole focus indicator. The escalation stays in the WIDTH channel, leaving
     the selected stroke colour alone so the point still reads as selected; --lr-focus-ring-color
     would be no help, resolving by default to --lr-color-brand -- the colour the selected ring
     already uses. The press step is one thin hair above thick because the ramp stops at thick, in
     tokens rather than a literal so a retuned scale carries it. */
  [part='point'][data-selected='true']:hover .point-marker,
  [part='point'][data-selected='true']:focus-visible .point-marker {
    stroke-width: var(--lr-border-width-thick);
  }
  [part='point'][data-selected='true']:active .point-marker {
    stroke-width: calc(var(--lr-border-width-thick) + var(--lr-border-width-thin));
  }

  [part='bin'] {
    cursor: pointer;
    outline: none;
    ${iconHitTarget}
  }
  .bin-region { fill: var(--lr-color-brand); }
  /* Round caps and a non-zero span keep a collapsed bin clickable across engines, and a
     non-scaling stroke keeps the target at the full CSS size however far the plot is scaled down. */
  .bin-hit {
    stroke: var(--lr-color-text);
    stroke-opacity: 0.001;
    stroke-width: var(--lr-icon-button-size);
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
    pointer-events: stroke;
  }
  .bin-axis { stroke: var(--lr-color-brand); stroke-opacity: 1; stroke-width: var(--lr-border-width-medium); }
  [part='bin']:hover .bin-axis,
  [part='bin']:focus-visible .bin-axis { stroke: var(--lr-color-text); stroke-width: var(--lr-border-width-thick); }
  [part='bin']:hover .bin-region,
  [part='bin']:focus-visible .bin-region {
    stroke: var(--lr-color-text);
    stroke-width: var(--lr-border-width-medium);
  }
  [part='bin']:active .bin-region { stroke-width: var(--lr-border-width-thick); }
  [part='limit'] { ${noticeText} }
  [part='error'] { ${noticeText} color: var(--lr-color-danger); }

  .engine-viewport { display: grid; min-inline-size: 0; }
  .engine-viewport > * { grid-area: 1 / 1; }
  [part='engine'] {
    inline-size: 100%;
    block-size: var(--lr-embedding-explorer-height, var(--_lr-embedding-explorer-height, var(--lr-size-20rem)));
    min-block-size: var(--lr-size-12rem);
    overflow: hidden;
    border-radius: var(--lr-radius-xs);
  }
  [part='engine'] canvas { display: block; inline-size: 100%; block-size: 100%; }
  [part='engine-notice'] { color: var(--lr-color-text-quiet); overflow-wrap: anywhere; }
  [part='engine-notice'] p { margin: 0; }
  [part='rows'] { display: flex; flex-direction: column; min-inline-size: 0; }
  [part='row'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
    align-items: center;
    ${iconHitTarget}
    padding: var(--lr-space-xs);
    overflow-wrap: anywhere;
    cursor: pointer;
    color: var(--lr-color-text);
    background: var(--lr-color-surface);
  }
  [part='row']:where([aria-selected='true']) { background: var(--lr-embedding-explorer-row-selected-bg, var(--lr-color-brand-fill-quiet)); font-weight: var(--lr-font-weight-bold); }
  [part='row']:hover { text-decoration: underline; }
  [part='row']:focus-visible { ${focusRingShorthand} }
  [part='row']:active { outline: var(--lr-border-width-medium) solid var(--lr-color-brand); }
  [part='pagination'] { display: flex; flex-wrap: wrap; align-items: center; gap: var(--lr-space-s); }
  [part='page-button'] {
    ${interactiveTransition}
    ${iconHitTarget}
    padding: var(--lr-space-xs) var(--lr-space-s);
    color: var(--lr-color-text);
    background: var(--lr-color-surface);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    font: inherit;
    cursor: pointer;
  }
  [part='page-button']:hover:where(:not(:disabled)) { text-decoration: underline; }
  [part='page-button']:focus-visible { ${focusRingShorthand} }
  [part='page-button']:active:where(:not(:disabled)) { border-color: var(--lr-color-brand); }
  [part='page-button']:disabled { background: var(--lr-embedding-explorer-page-disabled-bg, var(--lr-color-surface)); cursor: default; opacity: var(--lr-opacity-disabled); }
  [part='legend']::part(item) { padding: 0; color: var(--lr-color-text-quiet); }
  [part='legend']::part(label) { overflow-wrap: anywhere; white-space: normal; }

  [part='empty'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
  }

  @container ${compactContainerQuery} {
    [part='plot'] {
      min-block-size: var(--lr-size-12rem);
    }
  }
  @media (forced-colors: active) {
    .point-marker {
      forced-color-adjust: none;
    }
    [part='page-button']:disabled {
      opacity: 1;
      border-color: GrayText;
      color: GrayText;
    }
  }
  /* The selected row's tint and weight alone do not survive forced colors. */
  ${forcedColorsPart('[part="row"][aria-selected="true"]')}
`;
