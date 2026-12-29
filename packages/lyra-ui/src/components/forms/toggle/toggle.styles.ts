import { activeFill, disabledControl, focusRing, hoverFill } from '../../../internal/interactive-control.styles.js';
import { visuallyHidden } from '../../../internal/a11y.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-flex;
    vertical-align: middle;
    max-inline-size: 100%;
  }


  [part~='button'] {
    --_lr-toggle-border-default: transparent;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-toggle-gap, var(--lr-form-control-gap));
    /* WCAG 2.5.8: the whole button is the target, and both axes keep a 1.5rem floor so even an
       empty 2xs tier stays conformant. The inline floor also makes an icon-only toggle square; the
       opt-in token can only raise it, never drop below the conformant floor. */
    min-block-size: max(var(--lr-form-control-height), var(--lr-size-1-5rem));
    min-inline-size: max(
      var(--lr-toggle-min-inline-size, var(--lr-size-1-5rem)),
      var(--lr-form-control-height),
      var(--lr-size-1-5rem)
    );
    max-inline-size: 100%;
    margin: 0;
    padding-block: 0;
    padding-inline: var(--lr-toggle-padding-inline, var(--lr-space-s));
    /* Plain keeps a transparent border so geometry is identical across appearances, and the
       boundary becomes a system colour under forced colours. */
    border: var(--lr-border-width-thin) solid
      var(--lr-toggle-border-color, var(--_lr-toggle-border-default));
    border-radius: var(--lr-toggle-radius, var(--lr-form-control-radius));
    background: var(--lr-toggle-bg, transparent);
    color: var(--lr-toggle-color, var(--lr-color-text));
    font: inherit;
    font-size: var(--lr-form-control-font-size);
    font-weight: var(--lr-font-weight-medium);
    line-height: var(--lr-line-height-snug);
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }

  /* A control boundary, not a decorative edge (WCAG 1.4.11), so it keeps the full border token. */
  [part~='button'][data-appearance='outlined'] {
    --_lr-toggle-border-default: var(--lr-color-border);
  }

  /* The loud border is the pressed state's 3:1 indicator; a quiet fill alone would not meet
     WCAG 1.4.11 against the surface. */
  :host([pressed]) [part~='button'] {
    z-index: var(--lr-layer-content);
    background: var(--lr-toggle-pressed-bg, var(--lr-color-fill-quiet));
    color: var(--lr-toggle-pressed-color, var(--lr-color-on-quiet));
    border-color: var(--lr-toggle-pressed-border-color, var(--lr-color-border-loud));
  }

  :where([part~='button']):not(:disabled):hover {
    background: var(
      --lr-toggle-hover-bg,
      ${hoverFill('var(--lr-toggle-bg, transparent)')}

    );
  }

  :where([part~='button']):not(:disabled):active {
    background: ${activeFill('var( --lr-toggle-hover-bg, var(--lr-toggle-bg, transparent) )')};
  }

  :host([pressed]) :where([part~='button']):not(:disabled):hover {
    background: var(
      --lr-toggle-pressed-hover-bg,
      ${hoverFill('var(--lr-toggle-pressed-bg, var(--lr-color-fill-quiet))')}
    );
  }

  :host([pressed]) :where([part~='button']):not(:disabled):active {
    background: ${activeFill('var( --lr-toggle-pressed-hover-bg, var(--lr-toggle-pressed-bg, var(--lr-color-fill-quiet)) )')};
  }

  /* The ring sits one layer above a pressed neighbour, whose joined border overlaps this one. */
  [part~='button']:focus-visible {
    z-index: calc(var(--lr-layer-content) + 1);
    ${focusRing}
  }

  /* The host is not form-associated, so :host(:disabled) can never match; the native button can. */
  [part~='button']:disabled {
    ${disabledControl}
  }

  /* Joined runs are measured by the owning group from real geometry, so a separated, wrapped or
     vertically stacked toggle keeps all four corners. Logical properties mirror under RTL. */
  [part~='button'][data-run='start'] {
    border-start-end-radius: 0;
    border-end-end-radius: 0;
  }

  [part~='button'][data-run='middle'] {
    border-radius: 0;
  }

  [part~='button'][data-run='end'] {
    border-start-start-radius: 0;
    border-end-start-radius: 0;
  }

  [part~='button'][data-run='middle'],
  [part~='button'][data-run='end'] {
    margin-inline-start: calc(-1 * var(--lr-border-width-thin));
  }

  [part='label'] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* A detected icon-only label holds one glyph and no text, so there is nothing to ellipsize; the
     clip only cut a glow (filter: drop-shadow) painted around the glyph to the label's own box. */
  [part='label']:where([data-icon-only]) {
    overflow: visible;
  }

  [part='start'],
  [part='end'] {
    display: inline-flex;
    align-items: center;
    flex: none;
    min-inline-size: 0;
    max-inline-size: 40%;
    overflow: hidden;
  }
  [part='start']:where([data-textless]),
  [part='end']:where([data-textless]) {
    max-inline-size: 100%;
  }

  /* A crowded toolbar asks for the icon alone. The label stays the accessible name. */
  :host([data-compact]) [part='start'][data-graphic] + [part='label'] {
    ${visuallyHidden}
  }

  /* Last, so each rule here is at least as specific as the one it overrides. Pressed states keep
     system colours under the pointer, unpressed hover and press get outline affordances because
     the user agent replaces their backgrounds, and disabled reads as GrayText at full opacity. The
     pointer outlines skip a keyboard-focused button, whose focus ring is the stronger cue. */
  @media (forced-colors: active) {
    :where([part~='button']):not(:disabled):not(:focus-visible):hover {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: var(--lr-size-neg-1px);
    }

    :where([part~='button']):not(:disabled):not(:focus-visible):active {
      outline: var(--lr-border-width-medium) double Highlight;
    }

    :host([pressed]) [part~='button'],
    :host([pressed]) [part~='button']:is(:hover, :active) {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    :host([pressed]) [part~='button']:not(:disabled):is(:hover, :active):not(:focus-visible) {
      outline-color: HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }

    [part~='button']:disabled,
    :host([pressed]) [part~='button']:disabled {
      forced-color-adjust: none;
      background-color: Canvas;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
    }

    :host([pressed]) [part~='button']:disabled {
      outline: var(--lr-border-width-medium) solid GrayText;
      outline-offset: var(--lr-size-neg-1px);
    }
  }
`;
