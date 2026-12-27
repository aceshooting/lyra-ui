import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-block;
    /* A maximized surface sizes the round gauge by its block size; max-inline-size keeps it square. */
    inline-size: var(--_lr-fill-block-size, var(--lr-size-8em));
    aspect-ratio: 1;
    max-inline-size: 100%;
  }
  :host([shape='linear']) {
    inline-size: var(--lr-size-12em);
    block-size: var(--lr-size-1-5em);
    aspect-ratio: auto;
  }
  /* An explicit size tier sets the host font size for the em-based frame and captions. */
  :host(:where([size])) {
    font-size: var(--lr-form-control-font-size);
  }
  :host([data-effective-variant='neutral']),
  :host([data-effective-variant='neutral']) [part='fill'] {
    --_lr-gauge-variant-fill: var(--lr-gauge-neutral-fill, var(--lr-color-neutral));
  }
  :host([data-effective-variant='brand']),
  :host([data-effective-variant='brand']) [part='fill'] {
    --_lr-gauge-variant-fill: var(--lr-gauge-brand-fill, var(--lr-color-brand));
  }
  :host([data-effective-variant='success']),
  :host([data-effective-variant='success']) [part='fill'] {
    --_lr-gauge-variant-fill: var(--lr-gauge-success-fill, var(--lr-color-success));
  }
  :host([data-effective-variant='warning']),
  :host([data-effective-variant='warning']) [part='fill'] {
    --_lr-gauge-variant-fill: var(--lr-gauge-warning-fill, var(--lr-color-warning));
  }
  :host([data-effective-variant='danger']),
  :host([data-effective-variant='danger']) [part='fill'] {
    --_lr-gauge-variant-fill: var(--lr-gauge-danger-fill, var(--lr-color-danger));
  }
  svg {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    overflow: visible;
  }
  [part='track'] {
    fill: none;
    stroke: var(--lr-gauge-track-color, var(--lr-color-border));
  }
  [part='base'],
  [part='fill'] {
    --_lr-gauge-fill: var(--lr-gauge-fill, var(--_lr-gauge-variant-fill, var(--lr-color-brand)));
  }
  [part='fill'] {
    fill: none;
    stroke: var(--_lr-gauge-fill);
    stroke-linecap: round;
    transition: var(--_lr-motion-animation, stroke-dashoffset var(--lr-transition-base));
  }
  :host([uncertain]) [part='fill'] {
    stroke: url(#gauge-uncertain-pattern) var(--_lr-gauge-fill);
  }
  .uncertain-background {
    fill: var(--_lr-gauge-fill);
  }
  .uncertain-stripe {
    stroke: var(--lr-gauge-uncertain-pattern, var(--lr-color-surface));
    stroke-width: var(--lr-border-width-medium);
  }
  .track-with-marks {
    overflow: hidden;
  }
  [part='threshold'] {
    stroke: var(--lr-color-text);
    stroke-width: var(--lr-border-width-thin);
  }
  .target-outline {
    stroke: var(--lr-color-surface);
    stroke-width: calc(var(--lr-border-width-medium) + 2 * var(--lr-border-width-thin));
  }
  [part='target'] {
    stroke: var(--lr-color-text);
    stroke-width: var(--lr-border-width-medium);
  }
  [part='value'] {
    font-size: var(--lr-size-1em);
    font-weight: var(--lr-font-weight-bold);
    text-anchor: middle;
    fill: var(--lr-color-text);
  }
  [part='value']:where([data-compact]) {
    font-size: calc(var(--lr-size-1em) * 0.7);
  }
  [part='label'] {
    font-size: calc(var(--lr-size-1em) * 0.625);
    text-anchor: middle;
    fill: var(--lr-color-text-quiet);
    text-transform: uppercase;
  }
  /* Use first-strong direction within captions so units stay in order under RTL. */
  [part='value'],
  [part='label'] {
    unicode-bidi: plaintext;
  }
  :host([shape='linear']) [part='fill'] {
    stroke-linecap: butt;
  }
  :host([shape='linear']) [part='value'],
  :host([shape='linear']) [part='label'] {
    font-size: var(--lr-size-0-5em);
  }
  :host([shape='linear']) [part='value'] {
    text-anchor: end;
  }
  :host([shape='linear']) [part='label'] {
    text-anchor: start;
  }
  /* --lr-color-neutral is the loud fill, which is the brand colour in the default look. The
     neutral foreground is grey-scale and keeps 3:1 against both the track and the surface; the
     neutral border grey is too close to the track. */
  :host([data-effective-variant='neutral']),
  :host([data-effective-variant='neutral']) [part='fill'] {
    --_lr-gauge-variant-fill: var(--lr-gauge-neutral-fill, var(--lr-color-neutral-on-normal));
  }
  @media (forced-colors: active) {
    [part='track'] {
      stroke: GrayText;
    }
    [part='fill'] {
      forced-color-adjust: none;
      stroke: Highlight;
    }
    :host([uncertain]) [part='fill'] {
      stroke: url(#gauge-uncertain-pattern) Highlight;
    }
    .uncertain-background {
      forced-color-adjust: none;
      fill: Highlight;
    }
    .uncertain-stripe {
      forced-color-adjust: none;
      stroke: HighlightText;
    }
    [part='threshold'],
    [part='target'] {
      forced-color-adjust: none;
      stroke: CanvasText;
    }
    .target-outline {
      forced-color-adjust: none;
      stroke: Canvas;
    }
    [part='value'],
    [part='label'] {
      fill: CanvasText;
    }
  }
`;
