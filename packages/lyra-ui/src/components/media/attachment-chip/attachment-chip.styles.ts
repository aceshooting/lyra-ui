import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import {
  activeFill,
  focusRingShorthand,
  hoverTint,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-flex;
    max-inline-size: 100%;
    --_lr-attachment-chip-accent: var(--lr-color-text-quiet);
    --_lr-attachment-chip-bg: var(--lr-color-surface);
    --_lr-attachment-chip-border: var(--lr-color-border-subtle);
    --_lr-attachment-chip-compact-thumbnail-size: var(--lr-size-1-75rem);
    --_lr-attachment-chip-compact-font-size: var(--lr-font-size-xs);
    --_lr-attachment-chip-compact-gap: var(--lr-size-0-25rem);
    --_lr-attachment-chip-spinner-duration: var(--lr-duration-ambient) var(--lr-easing-linear);
    --_lr-attachment-chip-compact-padding: var(--lr-size-0-125rem) var(--lr-space-xs);
    --_lr-attachment-chip-padding: var(--lr-space-xs) var(--lr-space-s);
    --_lr-attachment-chip-compact-thumbnail-only-padding: var(--lr-size-0-125rem);
  }

  /* Small density uses size s and the steps below it. Each spelling keeps equal specificity. */
  :host([size='2xs']) [part='base'],
  :host([size='xs']) [part='base'],
  :host([size='s']) [part='base'],
  :host([size='small']) [part='base'] {
    border: none;
    border-radius: var(--lr-radius-pill);
    padding: var(--lr-attachment-chip-compact-padding, var(--_lr-attachment-chip-compact-padding));
    font-size: var(--lr-attachment-chip-compact-font-size, var(--_lr-attachment-chip-compact-font-size));
    gap: var(--lr-attachment-chip-compact-gap, var(--_lr-attachment-chip-compact-gap));
  }
  :host([size='2xs']) [part='thumbnail'],
  :host([size='xs']) [part='thumbnail'],
  :host([size='s']) [part='thumbnail'],
  :host([size='small']) [part='thumbnail'] {
    inline-size: var(--lr-attachment-chip-compact-thumbnail-size, var(--_lr-attachment-chip-compact-thumbnail-size));
    block-size: var(--lr-attachment-chip-compact-thumbnail-size, var(--_lr-attachment-chip-compact-thumbnail-size));
  }
  /* Action buttons keep the shared hit-area floor at the compact density, though the thumbnail
     shrinks. */
  :host([size='2xs']) [part='retry-button'],
  :host([size='xs']) [part='retry-button'],
  :host([size='s']) [part='retry-button'],
  :host([size='small']) [part='retry-button'],
  :host([size='2xs']) [part='preview-button'],
  :host([size='xs']) [part='preview-button'],
  :host([size='s']) [part='preview-button'],
  :host([size='small']) [part='preview-button'],
  :host([size='2xs']) [part='remove-button'],
  :host([size='xs']) [part='remove-button'],
  :host([size='s']) [part='remove-button'],
  :host([size='small']) [part='remove-button'] {
    ${iconHitTarget}
  }
  [part='meta'][hidden] {
    display: none;
  }
  /* Keyed off [part='meta'][hidden] via :has(), not just the compact density plus thumbnail-only:
     thumbnail-only only actually hides [part='meta'] for an image-mime attachment at the compact
     density (see the class doc), and a non-image chip still renders the text row and needs the
     ordinary compact padding around it. The :has() test already implies the compact density; the
     :host([thumbnail-only]) qualifier keeps this rule above the compact padding rules. */
  :host([thumbnail-only]) [part='base']:has([part='meta'][hidden]) {
    padding: var(--lr-attachment-chip-compact-thumbnail-only-padding, var(--_lr-attachment-chip-compact-thumbnail-only-padding));
  }

  :host([status='uploading']) {
    --_lr-attachment-chip-accent: var(--lr-color-brand);
    --_lr-attachment-chip-bg: var(--lr-color-brand-quiet);
    --_lr-attachment-chip-border: transparent;
  }
  :host([status='error']) {
    --_lr-attachment-chip-accent: var(--lr-color-danger);
    --_lr-attachment-chip-bg: var(--lr-color-danger-quiet);
    --_lr-attachment-chip-border: transparent;
  }
  /* Optional neutral-positive tint for a finished upload -- subtler than 'uploading'/'error',
     since nothing is left for the user to act on. */
  :host([status='success']) {
    --_lr-attachment-chip-accent: var(--lr-color-success);
    --_lr-attachment-chip-bg: var(--lr-color-success-quiet);
    --_lr-attachment-chip-border: transparent;
  }

  [part='base'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
    max-inline-size: 100%;
    box-sizing: border-box;
    padding: var(--lr-attachment-chip-padding, var(--_lr-attachment-chip-padding));
    border: var(--lr-border-width-thin) solid var(--lr-attachment-chip-border, var(--_lr-attachment-chip-border));
    border-radius: var(--lr-radius);
    background: var(--lr-attachment-chip-bg, var(--_lr-attachment-chip-bg));
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-snug);
    ${interactiveTransition}
  }

  [part='thumbnail'] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    inline-size: var(--lr-attachment-chip-thumbnail-size, var(--lr-icon-button-size));
    block-size: var(--lr-attachment-chip-thumbnail-size, var(--lr-icon-button-size));
    overflow: hidden;
    border-radius: var(--lr-attachment-chip-thumbnail-radius, calc(var(--lr-radius) * 0.6));
    background: var(--lr-attachment-chip-thumbnail-bg, var(--lr-color-surface));
    color: var(--lr-attachment-chip-accent, var(--_lr-attachment-chip-accent));
  }
  [part='thumbnail'] img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
    display: block;
  }
  [part='thumbnail'] svg {
    display: block;
  }

  [part='meta'] {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
    gap: var(--lr-size-0-125rem);
  }
  [part='name'] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text);
  }
  [part='size'] {
    /* Full-strength text, not --lr-color-text-quiet -- this sits on the per-status *-quiet tint
       backgrounds above (e.g. danger-quiet), where text-quiet's gray fails WCAG AA against several
       of them even though it passes against the plain resting surface. Same fix as
       lr-tool-call-chip's identical [part='duration']/[part='category']. */
    color: var(--lr-color-text);
    font-variant-numeric: tabular-nums;
  }
  [part='status-text'] {
    color: var(--lr-attachment-chip-accent, var(--_lr-attachment-chip-accent));
    font-weight: var(--lr-font-weight-semibold);
  }

  [part='progress'] {
    flex: 0 0 auto;
    inline-size: var(--lr-size-3-5rem);
    block-size: var(--lr-space-xs);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-border);
    overflow: hidden;
  }
  [part='progress-fill'] {
    block-size: 100%;
    border-radius: inherit;
    background: var(--lr-attachment-chip-accent, var(--_lr-attachment-chip-accent));
    transition: inline-size var(--lr-transition-base);
  }

  [part='spinner'] {
    flex: 0 0 auto;
    display: inline-block;
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
    border-radius: 50%;
    border: var(--lr-border-width-medium) solid var(--lr-color-border);
    border-block-start-color: var(--lr-attachment-chip-accent, var(--_lr-attachment-chip-accent));
    animation: var(--_lr-motion-animation, lr-attachment-chip-spin var(--lr-attachment-chip-spinner-duration, var(--_lr-attachment-chip-spinner-duration)) infinite);
  }

  [part='retry-button'],
  [part='preview-button'],
  [part='remove-button'] {
    flex: 0 0 auto;
    display: inline-flex;
    /* Full --lr-icon-button-size floor, not the min()-capped --lr-size-1-75rem compromise some
       inline/dense controls use -- an attachment chip is wide enough for its action buttons to
       meet a standalone icon button's tappable floor, matching [part='thumbnail'] above, which
       already sizes to this token. */
    ${iconHitTarget}
    padding: 0;
    border: none;
    border-radius: calc(var(--lr-radius) * 0.6);
    background: transparent;
    /* Full-strength text, matching [part='size'] above so [part='remove-button'] stays legible
       against the per-status *-quiet tint backgrounds as well as the resting surface. */
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    ${interactiveTransition}
    ${iconCentring}
  }
  [part='retry-button'] {
    color: var(--lr-color-danger);
  }
  [part='preview-button'] {
    color: var(--lr-color-brand);
    font-size: var(--lr-font-size-md-sm);
  }
  :where([part='retry-button']):hover,
  :where([part='preview-button']):hover,
  :where([part='remove-button']):hover {
    background: var(--lr-attachment-chip-action-hover-bg, ${hoverTint('var(--lr-color-text)')});
  }
  /* Pressed carries the same tint further: --lr-color-mix-active (22%) against the hover rule's
     --lr-color-mix-hover (12%), mixed from the buttons' own transparent fill, so the step is
     plainly visible while one theme knob still flattens or exaggerates every pressed state in
     the library. */
  :where([part='retry-button']):active,
  :where([part='preview-button']):active,
  :where([part='remove-button']):active {
    background: var(
      --lr-attachment-chip-action-active-bg,
      ${activeFill('var(--lr-attachment-chip-action-hover-bg, transparent)')}
    );
  }
  [part='retry-button']:focus-visible,
  [part='preview-button']:focus-visible,
  [part='remove-button']:focus-visible {
    ${focusRingShorthand}
  }
  [part='retry-button'] svg,
  [part='preview-button'] svg,
  [part='remove-button'] svg {
    display: block;
  }

  @keyframes lr-attachment-chip-spin {
    to {
      transform: rotate(360deg);
    }
  }
  /* The interactive transition token already flattens under reduced motion. */
  @media (prefers-reduced-motion: reduce) {
    [part='progress-fill'] {
      transition: none !important;
    }
    [part='spinner'] {
      animation: none !important;
    }
  }

  @media (forced-colors: active) {
    [part='base'] {
      forced-color-adjust: auto;
      border-color: CanvasText;
    }
    /* The compact density drops its border, but under forced colors the background no longer
       separates the chip from the page, so the thin system-color edge returns. Same specificity
       as the compact rule and declared ahead of the status rules, which then restyle only the
       edge's style and colour at this same thin width. */
    :host([size='2xs']) [part='base'],
    :host([size='xs']) [part='base'],
    :host([size='s']) [part='base'],
    :host([size='small']) [part='base'] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    :host([status='uploading']) [part='base'] {
      border-style: dashed;
      border-color: Highlight;
    }
    :host([status='error']) [part='base'] {
      border-style: double;
      border-color: Mark;
    }
    :host([status='success']) [part='base'] {
      border-style: solid;
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    /* The upload progress is data: its track and fill would both take the page background, so
       the track gets a CanvasText edge and the fill keeps a Highlight paint. */
    [part='progress'] {
      outline: var(--lr-border-width-thin) solid CanvasText;
    }
    [part='progress-fill'] {
      forced-color-adjust: none;
      background-color: Highlight;
    }
    /* Forcing would paint the track and the moving arc the same colour, hiding the rotation. */
    [part='spinner'] {
      forced-color-adjust: none;
      border-color: CanvasText;
      border-block-start-color: Highlight;
    }
  }
  ${forcedColorsInteractiveOutline("[part='retry-button']:not(:disabled), [part='preview-button']:not(:disabled), [part='remove-button']:not(:disabled)")}
`;
