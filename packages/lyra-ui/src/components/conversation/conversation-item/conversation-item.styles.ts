import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { iconActionStyles } from '../../../internal/icon-action.styles.js';
import { activeFill, focusRing, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    font-size: var(--lr-font-size-md-sm);
    line-height: var(--lr-line-height-1-4);
  }

  /* Plain layout wrapper, no ARIA role: [part='select-button'] alone is the interactive/selectable
     region, kept free of focusable descendants (class doc's nested-interactive note). Row-level
     hover/active backgrounds live here so hovering anywhere -- rename/actions controls included --
     highlights the whole row. */
  [part~='base'] {
    position: relative;
    display: flex;
    /* Undeclared on :host -- a consumer opts a whole list into e.g. 'center' at an ancestor
       without this component ever picking a new default. flex-start (today's only behavior)
       reads right for the common multi-line row (title + excerpt): centering that against a
       single-line trailing action would misalign the title's own baseline. A row that is
       reliably single-line (no excerpt, no wrapping title) is the case 'center' is for -- kept in
       sync with [part='select-button'] below, which lays out the same row's content. */
    align-items: var(--lr-conversation-item-align, flex-start);
    gap: var(--lr-space-xs);
    padding: var(--lr-space-s) var(--lr-space-m);
    border-radius: var(--lr-radius);
    ${interactiveTransition}
  }
  :host([disabled]) [part='select-button'] {
    cursor: not-allowed;
    opacity: var(--lr-opacity-disabled);
  }
  [part='active-indicator'] {
    position: absolute;
    inset-block: 0;
    inset-inline: var(--lr-conversation-item-active-indicator-inset-inline, 0 auto);
    inline-size: var(--lr-conversation-item-active-indicator-width, var(--lr-size-2px));
    border-radius: var(--lr-radius-xs);
    background: var(--lr-conversation-item-active-indicator-color, var(--lr-color-brand));
    pointer-events: none;
    z-index: var(--lr-layer-content);
  }
  /* Density escape for the dense size tier (s and smaller). Tuned values sit in inline var()
     fallbacks, not a :host declaration (re-declared per instance, shadowing ancestor values), so a
     sidebar list retunes every row from outside; each fallback is the prior value one step down, so
     an unset row is unchanged. MUST precede the :host([active]) rules below -- equal specificity,
     so source order alone decides any declaration they share, and active is the stronger appearance
     statement.

     The dense tier deliberately skips [part='rename-button']'s min-inline-size/min-block-size (the shared
     --lr-icon-button-size target floor -- lower that token at an ancestor instead),
     [part='start']'s min sizes, and the excerpt/timestamp font sizes (already the smallest steps
     here; retune via the host's inherited font-size). The excerpt stays visible too: single-line
     ellipsised and ?hidden-bindable per row, it costs one line, and hiding it is a consumer
     decision. */
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part~='base'] {
    padding: var(--lr-conversation-item-compact-padding, var(--lr-space-xs) var(--lr-space-s));
    gap: var(--lr-conversation-item-compact-gap, var(--lr-space-2xs));
  }
  /* base-menu-open: a menu opened from the actions slot sits in the browser top layer, where
     Chromium and WebKit stop matching :hover on this row while the pointer is inside the menu. The
     row keeps its hover tint for as long as the menu is open instead of dropping it mid-choice.
     (0,1,0), so the pressed and active rules below still win exactly as they win over hover. */
  :host(:where(:not([disabled])):hover) [part~='base'],
  [part~='base-menu-open'] {
    background: var(--lr-conversation-item-hover-bg, color-mix(in srgb, var(--lr-color-text) 6%, transparent));
  }
  /* Pressed. :host(:active) is the transient pointer/keyboard press; :host([active]) below is 'this
     is the open session'. The press tint is the hover tint escalated to --lr-color-mix-active
     toward --lr-color-mix-partner (which tracks the text color), so it moves the right way on light
     and dark surfaces alike. :active propagates up from the pressed [part='select-button'], so this
     plain wrapper div answers a press the way it answers hover. */
  :host(:where(:not([disabled])):active) [part~='base'] {
    background: var(--lr-conversation-item-pressed-bg, ${activeFill('var(--lr-conversation-item-hover-bg, transparent)')});
  }
  /* Both rules above are (0,3,0), like this one, so being written last hands this rule BOTH
     contests: an active-and-hovered row keeps the stronger active tint instead of two backgrounds
     competing. Right for hover, wrong for press -- hence the rule below. */
  :host([active]) [part~='base'] {
    background: var(--lr-conversation-item-active-bg, var(--lr-color-brand-quiet));
  }
  /* The open session's own held state: without it the already-open row answers a click with
     nothing, because the rule above declares the same background the generic :host(:active) rule
     does and out-ranks it on source order. Hover is droppable once a row is visibly open; a press
     ('your click landed') is not. (0,4,0) via the extra :active inside :host(), so it settles
     against the [active] rule on specificity, not ordering. The mix starts from
     --lr-conversation-item-active-bg rather than transparent, so retinting the active row deepens
     THAT colour, not the stock one. */
  :host([active]:where(:not([disabled])):active) [part~='base'] {
    background: ${activeFill('var(--lr-conversation-item-active-bg, var(--lr-color-brand-quiet))')};
  }

  /* The thread-list row retains this tint while its actions menu is open. The tint's contrast is
     too close to quiet text for the timestamp, so promote secondary text for the same held state. */
  /* no-pressed-state: excerpt, status and timestamp are passive text; press feedback belongs to the row.
     no-transition-needed: promote the text immediately to preserve contrast as the row tint lands. */
  :host(:where(:not([disabled])):hover) [part='excerpt'],
  :host(:where(:not([disabled])):hover) [part='status'],
  :host(:where(:not([disabled])):hover) [part='timestamp'],
  [part~='base-menu-open'] [part='excerpt'],
  [part~='base-menu-open'] [part='status'],
  [part~='base-menu-open'] [part='timestamp'] {
    color: var(--lr-color-text);
  }
  /* text-quiet on brand-quiet is ~4.25:1, under the WCAG AA 4.5:1 floor for normal-size text,
     though it passes against the plain non-active background. Same fix as lr-attachment-chip's
     [part='size'] and lr-chat-message's [part='footer']: full-strength text color once active.
     Keep this after hover/menu-open so the explicit active-color hook retains precedence. */
  :host([active]) [part='excerpt'],
  :host([active]) [part='status'],
  :host([active]) [part='timestamp'] {
    color: var(--lr-conversation-item-active-color, var(--lr-color-text));
  }

  [part='select-button'] {
    display: flex;
    align-items: var(--lr-conversation-item-align, flex-start);
    gap: var(--lr-space-s);
    flex: 1 1 auto;
    min-inline-size: 0;
    cursor: pointer;
    outline: none; /* the visible ring below targets [part='select-button'] directly */
    -webkit-tap-highlight-color: transparent;
  }
  [part='start'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    min-inline-size: var(--lr-size-1-5rem);
    min-block-size: var(--lr-size-1-5rem);
  }
  [part='select-button']:focus-visible {
    ${focusRing}
  }

  [part='content'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    display: flex;
    flex-direction: column;
    gap: var(--lr-size-0-125rem);
  }
  /* The label/excerpt/meta column's inter-row gap collapses entirely: the three lines carry their
     own line-height, so the hairline goes first. No var() hatch -- no smaller step to retune to. */
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='content'] {
    gap: 0;
  }

  [part='label'] {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text);
  }

  [part='label-input'] {
    display: block;
    inline-size: 100%;
    padding: var(--lr-size-0-125rem) var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-brand);
    border-radius: calc(var(--lr-radius) * 0.6);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='label-input']:focus-visible {
    ${focusRing}
  }

  [part='excerpt'] {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  /* The author-origin display: block above beats the UA stylesheet's [hidden] { display: none }
     regardless of specificity, so without this the ?hidden binding is a visual no-op. Same as
     [part='actions'][hidden] below and lr-timeline-item's [part='timestamp'][hidden] and
     [part='description'][hidden]. [part='meta'] declares no display, so UA [hidden] handling
     applies. */
  :host(:dir(ltr)) :is([part='label'], [part='excerpt']) {
    text-align: left;
  }
  :host(:dir(rtl)) :is([part='label'], [part='excerpt']) {
    text-align: right;
  }

  [part='status'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-2xs);
    flex: 0 0 auto;
    white-space: nowrap;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    font-variant-numeric: tabular-nums;
  }
  /* The tone needs only the 3:1 of a graphic; the elapsed time beside it stays text-coloured. */
  :host([status='running']:not([active], [disabled])) [part='status'] svg {
    color: var(--lr-color-brand);
  }
  :host([status='waiting']:not([active], [disabled])) [part='status'] svg {
    color: var(--lr-color-warning);
  }
  :host([status='error']:not([active], [disabled])) [part='status'] svg {
    color: var(--lr-color-danger);
  }
  :host([status='running']) [part='status'] svg {
    animation: var(--_lr-motion-animation, lr-conversation-item-spin var(--lr-duration-ambient) var(--lr-easing-linear) infinite);
  }
  @keyframes lr-conversation-item-spin {
    to {
      transform: rotate(360deg);
    }
  }

  [part='timestamp'] {
    flex: 0 0 auto;
    white-space: nowrap;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    font-variant-numeric: tabular-nums;
  }

  ${iconActionStyles("[part='rename-button']", {
    color: 'var(--lr-color-text-quiet)',
    hoverBackground: 'var(--lr-color-surface-raised)',
    hoverColor: 'var(--lr-color-text)',
    activeBackground: activeFill('var(--lr-icon-button-hover-bg, var(--lr-color-surface-raised))').cssText,
    activeColor: 'var(--lr-icon-button-hover-color, var(--lr-color-text))',
  })}
  [part='rename-button'] {
    --_lr-icon-button-radius-default: var(--lr-radius-xs);
    flex: 0 0 auto;
    -webkit-tap-highlight-color: transparent;
  }
  [part='rename-button'] svg {
    display: block;
  }

  [part='actions'] {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
  }

  /* The open row's tint and bar are author fills that forced colours drop, so the row takes the
     shared system-colour state paint and the bar and descendants contrast with it. */
  ${forcedColorsPart(":host([active]:not([disabled])) [part~='base'], :host([active]:where(:not([disabled])):active) [part~='base']")}
  @media (forced-colors: active) {
    :host(:not([active]):where(:not([disabled])):hover) [part~='base']:not(:focus-visible),
    :host(:not([active])) [part~='base-menu-open'] {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host(:not([active]):where(:not([disabled])):active) [part~='base']:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    :host([disabled]) [part~='base'] {
      background: Canvas;
      color: GrayText;
      opacity: 1;
    }
    :host([disabled][active]) [part~='base'] {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host([disabled]) [part='select-button'],
    :host([disabled]) :is([part='label'], [part='excerpt'], [part='status'], [part='timestamp']) {
      color: GrayText;
    }
    :host([active]:not([disabled])) :is([part='label'], [part='excerpt'], [part='status'], [part='timestamp']) {
      color: HighlightText;
    }
    :host([active]:not([disabled])) [part='select-button']:focus-visible {
      outline-color: HighlightText;
    }
    :host([active]:not([disabled])) [part='active-indicator'] {
      background-color: HighlightText;
    }
    :host([active][disabled]) [part='active-indicator'] {
      background-color: GrayText;
    }
  }
`;
