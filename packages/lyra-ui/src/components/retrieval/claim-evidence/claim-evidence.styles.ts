import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRingInsetOffset, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { containerHost, limitNote, plainFrameSurface } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${containerHost}
  }
  [part='list'] {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: var(--lr-space-s);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  [part~='claim'] {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    min-inline-size: 0;
    overflow: hidden;
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-container);
    background: var(--lr-color-surface);
  }
  [part~='claim-selected'] {
    border-color: var(--lr-color-brand);
  }
  /* Density escape -- same convention as lr-source-card's and lr-entity-card's dense size tier. The
     tuned values sit in inline var() fallbacks, not a :host declaration (re-declared by every instance,
     shadowing ancestor values), so a list retunes every claim at once from outside; the fallbacks
     are the pre-existing values scaled down one step, so an unset claim renders unchanged. */
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='claim-trigger'] {
    padding: var(--lr-claim-evidence-compact-padding, var(--lr-space-xs));
    gap: var(--lr-claim-evidence-compact-gap, var(--lr-space-xs));
  }
  /* Strips the claim-row chrome for a claim nested inside an already-bordered or -backgrounded
     container -- the same escape hatch as sibling lr-source-card's and lr-entity-card's identical
     frame='plain' rule. */
  :host([frame='plain']) [part~='claim'] {
    ${plainFrameSurface}
  }
  :host([frame='plain']) [part~='claim-selected'] {
    outline: var(--lr-border-width-medium) solid var(--lr-color-brand);
    outline-offset: calc(-1 * var(--lr-border-width-medium));
  }
  @media (forced-colors: active) {
    [part~='claim-selected'],
    :host([frame='plain']) [part~='claim-selected'] {
      outline: var(--lr-border-width-medium) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
  [part='claim-trigger'] {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    gap: var(--lr-space-s);
    align-items: center;
    inline-size: 100%;
    ${iconHitTarget}
    padding: var(--lr-space-s);
    border: 0;
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    text-align: start;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='claim-trigger']:hover {
    background: var(--lr-color-surface-raised);
  }
  [part='claim-trigger']:active {
    background: ${activeFill('var(--lr-color-surface-raised)')};
  }
  /* Drawn wholly inside the trigger: the claim row clips its overflow, so any outward part of the
     ring (a themed offset narrower than the ring, or none) would be cut off. */
  [part='claim-trigger']:focus-visible {
    ${focusRingInsetOffset}
  }
  /* Caller prose may be RTL inside an LTR page or the reverse; isolate keeps its edge punctuation
     in place on every engine (WebKit does not isolate these boxes by default). */
  [part='claim-text'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    unicode-bidi: isolate;
  }
  [part='confidence'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    white-space: nowrap;
  }
  [part='explanation'], [part='evidence'] { grid-column: 1 / -1; }
  [part='explanation'] {
    min-inline-size: 0;
    margin: 0;
    padding: 0 var(--lr-space-s) var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
    unicode-bidi: isolate;
  }
  [part='evidence'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    align-items: center;
    padding: var(--lr-space-s);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part='evidence'] q {
    min-inline-size: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
    unicode-bidi: isolate;
  }
  /* One stacked column: the status badge keeps its own width instead of stretching across the row,
     and a long localized confidence wraps rather than being clipped. */
  @container ${compactContainerQuery} {
    [part='list'], [part='claim-trigger'] {
      grid-template-columns: minmax(0, 1fr);
    }
    [part='status'] {
      justify-self: start;
    }
    [part='confidence'] {
      min-inline-size: 0;
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }
  [part='limit'] {
    ${limitNote}
  }
  [part='evidence-toggle'] {
    ${iconHitTarget}
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--lr-color-brand);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='evidence-toggle']:hover {
    text-decoration: underline;
  }
  [part='evidence-toggle']:active {
    text-decoration: underline;
    background: ${activeFill('transparent')};
  }
  [part='evidence-toggle']:focus-visible {
    ${focusRingInsetOffset}
  }
  ${forcedColorsInteractiveOutline("[part='claim-trigger'], [part='evidence-toggle']")}
`;
