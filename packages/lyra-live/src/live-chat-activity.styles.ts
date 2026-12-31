import { css } from 'lit';

/** What the activity display adds to the styles of `<lr-live-chat>` once it has loaded. */
export const styles = css`
  /* What stays of the activity shrinks from the height of the block it replaces. */
  .settled { transition: block-size var(--lr-transition-base); }
  .reasoning:not(:defined) { display: none; }
  .reasoning-text { white-space: pre-wrap; overflow-wrap: anywhere; }
  .activity {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    row-gap: var(--lr-space-2xs);
    --_lr-activity-row: var(--lr-live-chat-activity-row-size, calc(1lh + var(--lr-space-2xs)));
    /* One width for the whole wait: the bubble does not resize with every tool name. */
    inline-size: var(--lr-size-20rem);
    max-inline-size: 100%;
    font-size: var(--lr-font-size-sm);
  }
  .activity-headline { display: flex; align-items: baseline; gap: var(--lr-space-xs); margin: 0; }
  .activity-label {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--lr-font-weight-medium);
    mask-image: linear-gradient(100deg, var(--lr-mask-opaque) 40%, color-mix(in srgb, var(--lr-mask-opaque) var(--lr-live-chat-activity-shimmer, 45%), transparent), var(--lr-mask-opaque) 60%);
    mask-size: 300% 100%;
    mask-position: 100% 0;
    animation: var(--_lr-motion-animation, live-activity-in var(--lr-duration-base) var(--lr-easing-standard), live-activity-shimmer calc(var(--lr-duration-ambient) * 1.5) linear infinite);
  }
  :host(:dir(rtl)) .activity-label { animation-direction: normal, reverse; }
  .activity-time,
  .activity-ms,
  .activity-count {
    flex: none;
    /* Muted, but legible on the reply fill. */
    color: color-mix(in oklab, var(--lr-color-text-quiet), var(--lr-color-text));
    font-variant-numeric: tabular-nums;
  }
  .activity-time,
  .activity-ms { margin-inline-start: auto; }
  .settled .reasoning { --lr-thinking-panel-compact-header-padding: var(--lr-space-2xs) var(--lr-space-xs); }
  .activity .reasoning {
    display: block;
    color: color-mix(in oklab, var(--lr-color-text-quiet), var(--lr-color-text));
    --lr-thinking-panel-max-block-size: calc(var(--_lr-activity-lines) * 1lh);
    --lr-thinking-panel-compact-body-padding: 0;
  }
  .activity .reasoning::part(header) { display: none; }
  .activity .reasoning::part(body) { border: 0; overscroll-behavior: auto; }
  .activity .reasoning + .activity-steps { margin-block-start: var(--lr-space-xs); }
  .activity-steps {
    position: relative;
    margin: 0;
    padding: 0;
    list-style: none;
    max-block-size: calc(var(--_lr-activity-rows) * var(--_lr-activity-row));
    overflow: hidden auto;
    overflow-anchor: none;
    scrollbar-width: thin;
    mask-image: linear-gradient(transparent, var(--lr-mask-opaque) var(--_lr-fade-above, 0%), var(--lr-mask-opaque) calc(100% - var(--_lr-fade-below, 0%)), transparent);
  }
  .activity-steps[data-above] { --_lr-fade-above: var(--lr-size-1rem); }
  .activity-steps[data-below] { --_lr-fade-below: var(--lr-size-1rem); }
  .activity-steps:focus-visible {
    mask-image: none;
    outline: var(--lr-focus-ring-width) solid var(--lr-focus-ring-color);
    outline-offset: calc(-1 * var(--lr-focus-ring-width));
  }
  .activity-steps li {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    box-sizing: border-box;
    block-size: var(--_lr-activity-row);
    /* A line rises inside its own box: a moved box would make the list scroll. */
    overflow: clip;
    animation: var(--_lr-motion-animation, live-activity-rise var(--lr-transition-base));
  }
  .activity-name { flex: 0 1 auto; min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; unicode-bidi: plaintext; }
  .activity-summary {
    flex: 0 2 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: color-mix(in oklab, var(--lr-color-text-quiet), var(--lr-color-text));
  }
  .activity-mark { flex: none; box-sizing: border-box; inline-size: var(--lr-size-1em); block-size: var(--lr-size-1em); }
  .activity-steps [data-state='done'] .activity-mark { color: var(--lr-color-success); }
  .activity-steps [data-state='error'] .activity-mark {
    padding: calc(var(--lr-size-1em) * 0.15);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-danger);
    color: var(--lr-color-on-danger);
    --lr-icon-stroke-width: 3.5;
  }
  .activity-failed { flex: none; color: var(--lr-color-danger); }
  .activity-steps :is([data-state='running'], [data-state='asking']) .activity-mark {
    border: var(--lr-size-2px) solid var(--lr-color-brand);
    border-radius: var(--lr-radius-pill);
  }
  .activity-steps [data-state='running'] .activity-mark {
    border-inline-end-color: transparent;
    animation: var(--_lr-motion-animation, live-activity-turn var(--lr-duration-icon) linear infinite);
  }
  @keyframes live-activity-in {
    from { opacity: 0.6; transform: translateY(var(--lr-space-2xs)); }
  }
  @keyframes live-activity-rise {
    /* Readable from the start: the headline names this step already. */
    from { opacity: 0.6; padding-block-start: var(--lr-space-xs); }
  }
  @keyframes live-activity-shimmer {
    to { mask-position: 0% 0; }
  }
  @keyframes live-activity-turn {
    to { transform: rotate(1turn); }
  }
  @media (forced-colors: active) {
    .activity-label,
    .activity-steps { mask-image: none; }
    .activity-steps :is([data-state='running'], [data-state='asking']) .activity-mark { border-color: CanvasText; }
    .activity-steps [data-state='running'] .activity-mark { border-inline-end-color: Canvas; }
  }
  @media (prefers-reduced-motion: reduce) {
    .activity-label,
    .activity-steps li,
    .activity-steps .activity-mark { animation: none; }
    .activity-label { mask-image: none; }
    .settled { transition: none; }
  }
`;
