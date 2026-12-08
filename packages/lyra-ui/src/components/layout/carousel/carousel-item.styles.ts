import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }

  /* An owning carousel sets the private ratio on each slide: guaranteed-invalid in a horizontal
     carousel (so the inherited --aspect-ratio applies as before) and auto in a vertical one, whose
     slides are sized by the block allocation rather than by a ratio. */
  [part='base'] {
    min-inline-size: 0;
    aspect-ratio: var(--_lr-carousel-item-aspect-ratio, var(--aspect-ratio, auto));
  }
`;
