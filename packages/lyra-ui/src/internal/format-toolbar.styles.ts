import { css, type CSSResultGroup } from 'lit';
import {
  formControlFieldTransition,
  formControlFocusHalo,
  formControlTextWrap,
} from './form-control.styles.js';
import { iconActionStyles } from './icon-action.styles.js';
import { iconHitTarget } from './interactive-control.styles.js';

/**
 * Shared Constructable Stylesheet group for formatting toolbar actions and RTL mirroring of
 * directional glyphs (undo, redo, quote, bulleted list).
 */
export const formatToolbarButtonStyles: CSSResultGroup = [
  iconActionStyles("[part~='toolbar-button']"),
  css`
    [part~='toolbar-button'] {
      ${iconHitTarget}
    }
    [part~='toolbar-icon'] {
      display: inline-flex;
    }
    /* The wrapping part turns, so a replaced or restyled glyph mirrors too. */
    :host(:dir(rtl)) :is(
      [part~='toolbar-button-undo'],
      [part~='toolbar-button-redo'],
      [part~='toolbar-button-quote'],
      [part~='toolbar-button-bulleted-list']
    ) [part~='toolbar-icon'] {
      transform: scaleX(-1);
    }
  `,
];

/**
 * Shared Constructable Stylesheet for framed formatting editors (`lr-markdown-editor` and
 * `lr-rich-text-editor`). Covers host defaults, form-control wrapper layout, bordered editor frame,
 * focus-within/hover border feedback, header bar, toolbar/formatting groups, and form-chrome text
 * wrapping. Adopting editors map their component-scoped tokens onto `--_lr-editor-*` on `:host`.
 */
export const formattedEditorChromeStyles = css`
  :host {
    display: block;
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    --_lr-form-control-transition: var(--lr-form-control-transition, border-color var(--lr-transition-fast));
  }
  [part='form-control'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
    border: var(--lr-border-width-thin) solid var(--_lr-editor-border-color, var(--lr-color-border));
    border-radius: var(--_lr-editor-radius, var(--lr-form-control-radius, var(--lr-radius)));
    background: var(--_lr-editor-fill, var(--lr-color-surface));
    color: var(--lr-color-text);
    overflow: hidden;
    ${formControlFieldTransition}
  }
  [part='base']:focus-within {
    border-color: var(--_lr-editor-focus-border-color, var(--lr-color-brand));
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }
  /* no-pressed-state: pressing inside the text surface places a caret; focus is its acting state. */
  :host(:where(:not(:disabled))) [part='base']:hover:where(:not(:focus-within)) {
    border-color: var(--_lr-editor-hover-border-color, var(--lr-color-brand));
  }
  [part='header'] {
    border-block-end: var(--lr-border-width-thin) solid var(--_lr-editor-border-color, var(--lr-color-border));
    background: var(--_lr-editor-toolbar-fill, transparent);
    padding: var(--lr-space-2xs);
  }
  [part='toolbar'],
  [part='formatting'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--_lr-editor-toolbar-gap, var(--lr-space-2xs));
    min-inline-size: 0;
  }
  [part='form-control'],
  [part='form-control-label'],
  [part~='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }
`;
