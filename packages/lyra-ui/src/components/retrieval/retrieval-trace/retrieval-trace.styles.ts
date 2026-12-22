import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disclosureChevron, focusRingInset, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { containerHost, limitNote, wrapGuard } from '../../../internal/layout-fragments.styles.js';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';

export const styles = css`
  :host {
    ${containerHost}
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
  }

  [part='timeline'] {
    display: block;
  }

  [part='evidence-list'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
  }

  [part='evidence-row'] {
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-container);
    overflow: hidden;
  }
  [part='evidence-row'][data-active] {
    border-color: var(--lr-retrieval-trace-active-border-color, var(--lr-color-brand));
  }

  [part='evidence-toggle'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    box-sizing: border-box;
    ${iconHitTarget}
    inline-size: 100%;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: none;
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
    text-align: start;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='evidence-toggle']:hover {
    background: var(--lr-color-surface-raised);
  }
  [part='evidence-toggle']:active {
    background: ${activeFill('var(--lr-color-surface-raised)')};
  }
  [part='evidence-toggle']:focus-visible {
    ${focusRingInset}
  }

  [part='evidence-toggle'] > :last-child {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  [part='evidence-toggle-icon'] {
    flex: none;
    color: var(--lr-color-text-quiet);
  }
  ${disclosureChevron({
    glyph: "[part='evidence-toggle-icon']",
    expanded: "[part='evidence-toggle'][aria-expanded='true'] [part='evidence-toggle-icon']",
    collapsedRtl: ":host(:dir(rtl)) [part='evidence-toggle']:not([aria-expanded='true']) [part='evidence-toggle-icon']",
  })}

  [part='evidence-body'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s);
    padding-block-start: 0;
  }
  [part='evidence-body'][hidden] {
    display: none;
  }

  [part='evidence-text'] {
    ${wrapGuard}
    margin: 0;
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-sm);
  }

  [part~='evidence-metadata'] {
    display: grid;
    /* A key column never takes more than its share, so a long unbroken key wraps beside its value. */
    grid-template-columns: fit-content(40%) minmax(0, 1fr);
    gap: var(--lr-space-2xs) var(--lr-space-s);
    margin: 0;
    font-size: var(--lr-font-size-xs);
  }
  [part~='evidence-metadata-row'] {
    display: contents;
  }
  [part~='evidence-metadata-key'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
  }
  [part~='evidence-metadata-value'] {
    margin: 0;
    color: var(--lr-color-text);
    word-break: break-word;
  }
  [part~='evidence-metadata-key'],
  [part~='evidence-metadata-value'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  @container ${compactContainerQuery} {
    [part='evidence-toggle'] {
      font-size: var(--lr-font-size-xs);
    }
    [part~='evidence-metadata'] {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='evidence-toggle'] {
    padding-block: var(--lr-space-2xs);
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='evidence-body'] {
    padding: var(--lr-space-xs);
    padding-block-start: 0;
  }
  :host([frame='plain']) [part='evidence-row'] {
    border: 0;
    border-radius: 0;
  }
  :host([frame='plain']) [part='evidence-row'][data-active] {
    outline: var(--lr-border-width-medium) solid var(--lr-retrieval-trace-active-border-color, var(--lr-color-brand));
    outline-offset: calc(-1 * var(--lr-border-width-medium));
  }
  /* Forced colors flatten the active border to the same system color as every other row. */
  @media (forced-colors: active) {
    [part='evidence-row'][data-active],
    :host([frame='plain']) [part='evidence-row'][data-active] {
      outline: var(--lr-border-width-medium) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }

  [part='limit'] {
    ${limitNote}
    margin: 0;
  }
  ${forcedColorsInteractiveOutline("[part='evidence-toggle']")}
`;
