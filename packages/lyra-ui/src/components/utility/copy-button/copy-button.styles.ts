import { visuallyHidden } from '../../../internal/a11y.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-flex;
  }
  [part='copy-button'] {
    display: inline-flex;
  }
  slot:not([name]) {
    display: contents;
  }
  /* The trigger IS an lr-icon-button now, so the hit-area floor, the radius, the hover/press mixes
     and the focus ring all come from that one component instead of being re-derived here. What
     stays is this button's own resting foreground, expressed through lr-icon-button's private
     --_lr-icon-button-color*-default tier rather than the public token itself, so a consumer
     setting --lr-icon-button-* on an ancestor, or on this part itself, still reaches it exactly as
     it reaches a standalone icon button. The press has no default here: it keeps the hover colour.
     The two outcome colours below stay on the public token directly (see their own comment): they
     are an unconditional state override, not a derived default.
     Every selector matches with ~= rather than =, because the trigger's part list gains a state
     token (base base-error) while the feedback state is showing. */
  [part~='base'] {
    --_lr-icon-button-color-default: var(--lr-color-text-quiet);
    --_lr-icon-button-color-hover-default: initial;
    --_lr-icon-button-color-hover-base: var(--lr-color-text);
  }
  /* Select the shared ladder only when requested. The scope input is re-resolved by the composed
     icon button's own token layer, including its coarse-pointer floor. Leave the public radius
     token free for consumer paint overrides and leave custom default-slot triggers untouched. */
  :host([size='2xs']) [part~='base'],
  :host([size='xs']) [part~='base'],
  :host([size='s']) [part~='base'],
  :host([size='small']) [part~='base'],
  :host([size='m']) [part~='base'],
  :host([size='medium']) [part~='base'],
  :host([size='l']) [part~='base'],
  :host([size='large']) [part~='base'],
  :host([size='xl']) [part~='base'] {
    --lr-icon-button-size-scope: var(--lr-form-control-height);
    --_lr-icon-button-radius-default: var(--lr-form-control-radius);
    font-size: var(--lr-form-control-font-size);
  }
  /* The outcome colours repaint the glyph while the composed control keeps its own hover/press
     background. Unlike the resting rule above (which only ever sets the PRIVATE
     --_lr-icon-button-color*-default tier), these declare the PUBLIC --lr-icon-button-color* token
     directly and unconditionally -- a direct declaration on this element always wins over the
     resting rule's default AND over whatever would otherwise be inherited from an ancestor, so an
     outcome colour is a hard override, not a themeable default: it wins regardless of selector
     specificity or source order relative to the resting rule (a different property is set by
     each), and it is not meant to be retunable by an ancestor's own --lr-icon-button-color* the way
     the resting tone is. The state token never appears without 'base' (the list is
     'base base-success'), so both tokens are named in the selector purely so a consumer's own
     ::part(base) rule still sees the same compound it always has.
     Each re-points the hover and press colours too: keyboard activation raises :active with no
     :hover, and the failure colour must not be repainted away by either. */
  [part~='base'][part~='base-success'] {
    --lr-icon-button-color: var(--success-color, var(--lr-color-success));
    --lr-icon-button-hover-color: var(--success-color, var(--lr-color-success));
    --lr-icon-button-active-color: var(--success-color, var(--lr-color-success));
  }
  [part~='base'][part~='base-error'] {
    --lr-icon-button-color: var(--error-color, var(--lr-color-danger));
    --lr-icon-button-hover-color: var(--error-color, var(--lr-color-danger));
    --lr-icon-button-active-color: var(--error-color, var(--lr-color-danger));
  }
  [part~='copy-icon'],
  [part~='success-icon'],
  [part~='error-icon'] {
    display: inline-flex;
  }
  [part~='copy-icon'] svg,
  [part~='success-icon'] svg,
  [part~='error-icon'] svg {
    display: block;
  }
  /* The outcome is announced, not shown: the button is icon-only, so the status text exists for
     assistive technology alone. Same clipped-1px pattern lr-pagination's live region uses. */
  [part='feedback'] {
    ${visuallyHidden}
  }

  [part='copy-icon'][data-pending] > svg {
    animation: var(
      --_lr-motion-animation,
      lr-copy-button-spin var(--lr-duration-ambient) var(--lr-easing-linear) infinite
    );
  }

  @media (prefers-reduced-motion: reduce) {
    [part='copy-icon'][data-pending] > svg {
      animation: none;
    }
  }

  @keyframes lr-copy-button-spin {
    to { transform: rotate(1turn); }
  }
`;
