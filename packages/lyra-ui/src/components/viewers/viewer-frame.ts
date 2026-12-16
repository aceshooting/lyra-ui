import { css, unsafeCSS, type CSSResult } from 'lit';
import { activeFill, focusRingShorthand, hoverFill, iconHitTarget, interactiveTransition } from '../../internal/interactive-control.styles.js';

/** Shared frame for document viewers with a bordered surface. */
export const viewerFrameStyles = css`
  [part="base"] {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    overflow: hidden;
  }
`;

/** Shared visible error text for document viewers' `[part="error"]`. */
export const viewerErrorStyles = css`
  [part="error"] {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
  }
`;

/** Shared muted empty-state note for document viewers' `.empty-note`. */
export const viewerEmptyNoteStyles = css`
  .empty-note {
    margin: 0;
    padding: var(--lr-space-m);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }
`;

/**
 * Shared `[part="download-link"]` button-styled anchor shared by `<lr-document-viewer>` and
 * `<lr-document-preview>`, parameterized by the component's unprefixed tag for hover/active tokens.
 */
export function viewerDownloadLinkStyles(tag: string, extra: CSSResult = css``): CSSResult {
  const hoverToken = unsafeCSS(`--lr-${tag}-download-link-hover-bg`);
  const hoverDefault = unsafeCSS(`--_lr-${tag}-download-link-hover-bg`);
  const activeToken = unsafeCSS(`--lr-${tag}-download-link-active-bg`);
  const activeDefault = unsafeCSS(`--_lr-${tag}-download-link-active-bg`);
  return css`
    :host {
      ${hoverDefault}: ${hoverFill('var(--lr-color-brand)')};
      ${activeDefault}: ${activeFill('var(--lr-color-brand)')};
    }

    [part="download-link"] {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      ${iconHitTarget}
      box-sizing: border-box;
      padding-inline: var(--lr-space-m);
      border: var(--lr-border-width-thin) solid var(--lr-color-brand);
      border-radius: var(--lr-radius);
      background: var(--lr-color-brand);
      color: var(--lr-color-on-brand);
      font: inherit;
      font-weight: var(--lr-font-weight-semibold);
      text-decoration: none;
      ${interactiveTransition}
      ${extra}
    }

    [part="download-link"]:hover {
      background: var(${hoverToken}, var(${hoverDefault}));
    }

    [part="download-link"]:active {
      background: var(${activeToken}, var(${activeDefault}));
    }

    [part="download-link"]:focus-visible {
      ${focusRingShorthand}
    }
  `;
}
