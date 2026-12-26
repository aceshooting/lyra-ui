import { css } from 'lit';
import { wideContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { focusRingShorthandInset, hoverFill } from '../../../internal/interactive-control.styles.js';
import { containerHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${containerHost}
    --_lr-document-compare-pane-max-height: var(--lr-size-24rem);
  }

  [part="base"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
    color: var(--lr-color-text);
  }

  [part="diff"] {
    display: block;
  }

  [part="panes"] {
    display: flex;
    gap: var(--lr-space-m);
    align-items: stretch;
  }

  [part="pane-old"],
  [part="pane-new"] {
    flex: 1 1 0;
    min-inline-size: 0;
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    /* The control border, not the decorative subtle tier: the pane is an unfilled tabindex='0'
       scroll region, so this edge is the only resting boundary of a focusable widget. */
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    padding: var(--lr-space-m);
    /* The max-height property wins over the public custom property when set, which is what its
       documented "overrides it declaratively" contract promises. It arrives on its own private
       channel rather than the component writing the public token from runtime code: writing a
       documented consumer input inline would beat a consumer's own host rule for it and invert the
       cascade they expect. */
    max-block-size: var(
      --_lr-document-compare-pane-max-height-attr,
      var(
        --lr-document-compare-pane-max-height,
        var(--_lr-document-compare-pane-max-height)
      )
    );
    overflow-x: hidden;
    overflow-y: auto;
    transition: border-color var(--lr-transition-fast);
  }
  [part="pane-old"]:focus-visible,
  [part="pane-new"]:focus-visible {
    ${focusRingShorthandInset}
  }
  /* no-pressed-state: each pane is a role='region' scroll container with tabindex='0' and no
     activation behaviour -- the strengthened border marks which pane the wheel and keys will
     scroll, and a mousedown has nothing to acknowledge. */
  [part="pane-old"]:hover,
  [part="pane-new"]:hover {
    border-color: ${hoverFill('var(--lr-color-border-strong)')};
  }

  [part="pane-header"] {
    font-weight: var(--lr-font-weight-semibold);
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    text-transform: uppercase;
    letter-spacing: var(--lr-size-0-02em);
    /* A long unbreakable file name wraps instead of being clipped by the pane's hidden x-overflow. */
    overflow-wrap: anywhere;
  }

  [part="pane-empty"] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }

  @container ${wideContainerQuery} {
    [part="panes"] {
      flex-direction: column;
    }
    [part="pane-old"],
    [part="pane-new"] {
      flex-basis: auto;
    }
  }
  [part="error"] {
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
  }
  @media (forced-colors: active) {
    /* no-pressed-state: scroll region panes carry no activation press behavior. */
    [part="pane-old"]:hover,
    [part="pane-new"]:hover {
      border-color: Highlight;
    }
  }
`;
