import { activeFill, focusRingShorthand, focusRingShorthandInsetOffset, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { glassSurfaceFor } from '../../../internal/glass-surface.styles.js';
import { inlineSizeContainer, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: block;
    min-inline-size: 0;
    /* Query container for the narrow-allocation rate-select cap below -- matches lr-video's own
       [part='controls'] select narrow-container pattern. */
    ${inlineSizeContainer}
    --_lr-av-player-transcript-height: var(--lr-size-16rem);
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='media'] {
    inline-size: 100%;
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface-raised);
  }
  [part='toolbar'] {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    --_lr-glass-surface-fill: var(--lr-color-surface);
    --_lr-glass-surface-resting-fill: transparent;
  }
  .rate-select-wrapper {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='rate-select'] {
    /* A flex item's default min-width:auto floors it at min-content -- for a native <select>, its
       widest <option> text, which localized playback-rate labels make long.
       inline-size/max-inline-size do not override that floor; min-inline-size:0 does. Shrinking is
       not a hard cross-engine guarantee once the option text is long enough, so the @container rule
       below backstops it with lr-video's [part='controls'] select pattern: a fixed max-inline-size
       once the host is narrow, independent of content length or available flex space. An explicit
       min-inline-size does the same, so the floor is the shared --lr-icon-button-size hit area
       (capped at the container) rather than 0, and the block axis keeps the same floor. */
    min-inline-size: min(100%, var(--lr-icon-button-size));
    min-block-size: var(--lr-icon-button-size);
    inline-size: 100%;
    max-inline-size: 100%;
    appearance: none;
    padding-inline: var(--lr-space-s) var(--lr-space-l);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
    cursor: pointer;
    ${interactiveTransition}
  }
  @container ${compactContainerQuery} {
    [part='rate-select'] {
      max-inline-size: var(--lr-size-8rem);
    }
  }
  [part='rate-select'] option {
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }
  [part='rate-select']:hover {
    background: var(--lr-av-player-rate-select-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='rate-select']:active {
    background: var(
      --lr-av-player-rate-select-active-bg,
      ${activeFill('var(--lr-av-player-rate-select-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part='rate-select']:focus-visible {
    ${focusRingShorthand}
  }
  .rate-select-chevron {
    position: absolute;
    inset-inline-end: var(--lr-space-xs);
    display: inline-flex;
    color: var(--lr-color-text-quiet);
    line-height: var(--lr-line-height-none);
    pointer-events: none;
  }
  .rate-select-chevron svg {
    transform: rotate(90deg);
  }
  .timeline-positioner {
    position: relative;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='timeline'] {
    block-size: var(--lr-size-3rem);
    /* The time axis stays physically LTR under RTL, matching native media controls -- a documented
       exception. */
    direction: ltr;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface-raised);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='timeline']:hover:where(:not([aria-disabled='true'])) {
    border-color: var(--lr-av-player-timeline-hover-border-color, var(--lr-color-brand));
  }
  /* The timeline is itself the seek target -- a pointer press scrubs -- so it earns a pressed state
     beyond the hover border: the surface shifts while the border keeps the hover accent. */
  [part='timeline']:active:where(:not([aria-disabled='true'])) {
    border-color: var(--lr-av-player-timeline-hover-border-color, var(--lr-color-brand));
    background: var(--lr-av-player-timeline-active-bg, ${activeFill('var(--lr-color-surface-raised)')});
  }
  [part='timeline']:focus-visible {
    ${focusRingShorthand}
  }
  [part='timeline'][aria-disabled='true'] {
    cursor: default;
  }
  [part='timeline'] canvas {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
  /* Inline var() fallbacks, not :host-declared properties, which every instance would re-declare and
     so shadow any ancestor value: a consumer retints just this component's marker tones without
     hijacking the shared --lr-color-success/warning/danger/brand tokens. Unset, each falls back to
     the color-mix() rendered before, so default rendering is unchanged. */
  /* Each tone sets a private marker-fill default; the public --lr-av-player-marker-fill stays an
     inherited/direct-host override at the use site. That indirection lets hover/active mix from
     whichever fill the marker actually has: mixing against the untoned default would flatten every
     toned marker to brand on hover, and per-tone pairs would be ten near-identical rules. Each fill
     still falls back through the untouched public --lr-av-player-*-bg knobs. */
  [part='timeline-marker'] {
    --_lr-av-player-marker-paint: max(var(--lr-border-width-medium), var(--_lr-av-player-marker-width));
    grid-area: 1 / 1;
    justify-self: start;
    inline-size: var(--_lr-av-player-marker-paint);
    block-size: 100%;
    margin-inline-start: min(var(--_lr-av-player-marker-start), calc(100% - var(--_lr-av-player-marker-paint)));
    border: none;
    padding: 0;
    cursor: pointer;
    --_lr-av-player-marker-fill: var(--lr-av-player-marker-bg, color-mix(in srgb, var(--lr-color-brand) 35%, transparent));
    --_lr-av-player-marker-paint-fill: var(--lr-av-player-marker-fill, var(--_lr-av-player-marker-fill));
    background: var(--_lr-av-player-marker-paint-fill);
    ${interactiveTransition}
  }
  .timeline-markers {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template: 100% / 100%;
    direction: ltr;
    pointer-events: none;
  }
  .timeline-markers [part='timeline-marker'] {
    pointer-events: auto;
  }
  /* The bar paints the true range; this pseudo-element is its pointer target, centred on the bar
     and kept inside the timeline (the unpositioned button leaves .timeline-markers as its box). */
  [part='timeline-marker']::before {
    --_lr-av-player-marker-target: min(100%, max(var(--lr-icon-button-size), var(--_lr-av-player-marker-paint)));
    content: '';
    position: absolute;
    inset-block: 0;
    ${iconHitTarget}
    min-inline-size: min(100%, var(--lr-icon-button-size));
    inline-size: var(--_lr-av-player-marker-target);
    inset-inline-start: clamp(0px, calc(var(--_lr-av-player-marker-start) + var(--_lr-av-player-marker-paint) / 2 - var(--_lr-av-player-marker-target) / 2), calc(100% - var(--_lr-av-player-marker-target)));
  }
  [part='timeline-playhead'] {
    position: absolute;
    inset-block: 0;
    inline-size: var(--lr-border-width-medium);
    inset-inline-start: clamp(0px, calc(var(--_lr-playhead-position) - var(--lr-border-width-medium) / 2), calc(100% - var(--lr-border-width-medium)));
    background: var(--lr-color-text);
    box-shadow: 0 0 0 var(--lr-border-width-thin) var(--lr-color-surface-raised);
    pointer-events: none;
  }
  /* Not filter: brightness(1.2), which multiplies every channel: it lightened a dark marker, did
     nothing to a fully saturated or pure-white fill, and applied to the subtree, dragging the
     marker's own label with it. */
  [part='timeline-marker']:hover {
    background: ${hoverFill('var(--_lr-av-player-marker-paint-fill)')};
  }
  [part='timeline-marker']:active {
    background: ${activeFill('var(--_lr-av-player-marker-paint-fill)')};
  }
  [part='timeline-marker'][data-tone='success'] { --_lr-av-player-marker-fill: var(--lr-av-player-marker-success-bg, color-mix(in srgb, var(--lr-color-success) 35%, transparent)); }
  [part='timeline-marker'][data-tone='warning'] { --_lr-av-player-marker-fill: var(--lr-av-player-marker-warning-bg, color-mix(in srgb, var(--lr-color-warning) 35%, transparent)); }
  [part='timeline-marker'][data-tone='danger'] { --_lr-av-player-marker-fill: var(--lr-av-player-marker-danger-bg, color-mix(in srgb, var(--lr-color-danger) 35%, transparent)); }
  [part='timeline-marker'][data-tone='neutral'] { --_lr-av-player-marker-fill: var(--lr-av-player-marker-neutral-bg, color-mix(in srgb, var(--lr-color-text) 25%, transparent)); }
  [part='timeline-marker'][data-active] {
    outline: var(--lr-border-width-medium) solid var(--lr-av-player-marker-active-color, var(--lr-color-brand));
    outline-offset: calc(-1 * var(--lr-border-width-medium));
  }
  [part='timeline-marker']:focus-visible {
    ${focusRingShorthand}
  }
  [part='transcript'] {
    --lr-virtual-list-height: var(--lr-av-player-transcript-height, var(--_lr-av-player-transcript-height));
  }
  /* renderCue() emits the cue parts into <lr-virtual-list>'s OWN shadow root, so a bare
     [part='cue'] here can never reach them -- it resolves against this component's tree, leaving
     each cue on the raw UA button appearance. The one-shadow-hop ::part() form matches, and
     exportparts on <lr-virtual-list> re-exposes the names to a consumer.

     State variants ride a part *list* (part="cue cue-current"), not an attribute: ::part() has
     part~= semantics, but Shadow Parts forbids an attribute selector after it, so
     ::part(cue)[aria-current='true'] is invalid CSS. aria-current/data-* stay on the button for
     semantics and scripting. */
  lr-virtual-list::part(cue) {
    display: block;
    inline-size: 100%;
    text-align: start;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: none;
    background: transparent;
    cursor: pointer;
    color: var(--lr-color-text);
    font: inherit;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    ${interactiveTransition}
  }
  /* Before ::part(cue-current) below, so the current cue's own background wins the specificity tie
     on source order even while hovered. A dedicated hook, not the bare shared token, mirroring
     --lr-av-player-cue-current-bg's own indirection immediately below: a consumer can retint just
     this row's hover/press feedback without hijacking --lr-color-brand-quiet library-wide. */
  lr-virtual-list::part(cue):hover {
    background: var(--lr-av-player-cue-hover-bg, var(--lr-color-brand-quiet));
  }
  /* Ahead of ::part(cue-current) for the same source-order reason: the current cue's own fill still
     wins over both transient states. Mixes from the SAME hover hook the rule above reads, so a
     retuned hover fill keeps its pressed step instead of snapping back to the brand default under
     the pointer when the hook is set. */
  lr-virtual-list::part(cue):active {
    background: ${activeFill('var(--lr-av-player-cue-hover-bg, var(--lr-color-brand-quiet))')};
  }
  /* After the hover/press rules at the same weight: a placeholder row is not a control. */
  /* no-pressed-state: an inert placeholder row neutralizes press feedback in this same rule. */
  lr-virtual-list::part(cue-unavailable),
  lr-virtual-list::part(cue-unavailable):hover,
  lr-virtual-list::part(cue-unavailable):active {
    background: transparent;
    color: var(--lr-color-text-quiet);
    cursor: default;
  }
  lr-virtual-list::part(cue-current) {
    background: var(--lr-av-player-cue-current-bg, var(--lr-color-brand-quiet));
  }
  lr-virtual-list::part(cue-match) {
    outline: var(--lr-border-width-thin) dashed var(--lr-av-player-cue-match-color, var(--lr-color-warning));
  }
  lr-virtual-list::part(cue-active-match) {
    outline: var(--lr-border-width-medium) solid var(--lr-av-player-cue-active-match-color, var(--lr-color-warning));
  }
  lr-virtual-list::part(cue):focus-visible {
    ${focusRingShorthandInsetOffset}
  }
  lr-virtual-list::part(cue-time) {
    color: inherit;
    font-size: var(--lr-font-size-xs);
    margin-inline-end: var(--lr-space-2xs);
  }
  lr-virtual-list::part(cue-speaker) {
    font-weight: var(--lr-font-weight-semibold);
    margin-inline-end: var(--lr-space-2xs);
  }
  lr-virtual-list::part(cue-speaker),
  lr-virtual-list::part(cue-text) {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='error'] {
    color: var(--lr-color-danger);
    padding: var(--lr-space-l);
    text-align: center;
  }
  /* Transient source-search progress: quiet supporting text, not an error. */
  .search-status {
    ${noticeText}
  }

  @media (forced-colors: active) {
    [part='rate-select']:is(:hover, :active) {
      border-style: double;
    }
    [part='rate-select']:hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
    }
    [part='rate-select']:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
    }
    [part='timeline-marker'] {
      border: var(--lr-border-width-thin) solid CanvasText;
      forced-color-adjust: auto;
    }
    [part='timeline-marker'][data-tone='success'] { border-style: double; }
    [part='timeline-marker'][data-tone='warning'] { border-style: dashed; }
    [part='timeline-marker'][data-tone='danger'] { border-style: dotted; }
    [part='timeline-marker'][data-tone='neutral'] { border-style: solid; }
    [part='timeline-marker'][data-tone='neutral']:not(:focus-visible) {
      outline: var(--lr-border-width-thin) dashed CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='timeline-marker'][data-active]:not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid Highlight;
    }
  }
  ${forcedColorsInteractiveOutline('[part=\'timeline\']:not([aria-disabled=\'true\'])')}
  ${forcedColorsInteractiveOutline('[part=\'timeline-marker\']')}
  ${forcedColorsInteractiveOutline('lr-virtual-list::part(cue)')}
  @media (forced-colors: active) {
    lr-virtual-list::part(cue-unavailable):hover:not(:focus-visible),
    lr-virtual-list::part(cue-unavailable):active:not(:focus-visible) {
      outline: none;
    }
  }

`, ...glassSurfaceFor("[part='toolbar']"), css`
  :host([controls-surface='clear']) [part='toolbar'] {
    /* The gradient and translucent fill are painted by the same owned control surface. */
    background-image: linear-gradient(
      color-mix(in srgb, var(--lr-mask-opaque) calc(max(var(--_lr-media-clear-scrim-start, 1), var(--_lr-preference-glass-opacity, 0)) * 100%), transparent),
      color-mix(in srgb, var(--lr-mask-opaque) calc(max(var(--_lr-media-clear-scrim-end, 1), var(--_lr-preference-glass-opacity, 0)) * 100%), transparent)
    );
    background-color: var(--_lr-media-clear-fill, transparent);
    border-radius: var(--lr-radius);
    padding: var(--lr-space-s);
    --_lr-av-player-clear-text: var(--_lr-media-clear-text, var(--lr-color-on-strong-overlay));
    color: var(--_lr-av-player-clear-text);
    --lr-focus-ring-color: var(--_lr-av-player-clear-text);
    --lr-focus-ring: var(--lr-focus-ring-width) solid var(--lr-focus-ring-color);
  }
  :host([controls-surface='clear']) [part='rate-select'] {
    /* The select rests transparent over the toolbar's clear fill, so its states step from that fill. */
    --_lr-av-rate-clear-hover: var(--lr-av-player-rate-select-hover-bg, ${hoverFill('var(--_lr-media-clear-fill, transparent)')});
    color: inherit;
    background: transparent;
    border-color: var(--_lr-media-clear-text, var(--lr-color-border));
  }
  :host([controls-surface='clear']) .rate-select-chevron { color: inherit; }
  :host([controls-surface='clear']) [part='rate-select']:where(:hover) {
    background: var(--_lr-av-rate-clear-hover);
  }
  :host([controls-surface='clear']) [part='rate-select']:where(:active) {
    background: var(--lr-av-player-rate-select-active-bg, ${activeFill('var(--_lr-av-rate-clear-hover)')});
  }
  :host([controls-surface='clear']) [part='rate-select'] option {
    color: var(--lr-color-text);
    background: var(--lr-color-surface);
  }
  /* Reduced transparency and increased contrast keep the themed treatment and only make its own
     scrim opaque: system colours belong to forced colours alone, where they follow the palette the
     user chose instead of overriding the theme with a light Canvas under a dark one. */
  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
    :host([controls-surface='clear']) [part='toolbar'] {
      --_lr-media-clear-scrim-start: 1;
      --_lr-media-clear-scrim-end: 1;
      background-color: var(--lr-mask-opaque);
    }
  }
  @media (forced-colors: active) {
    :host([controls-surface='clear']) [part='toolbar'] {
      background: Canvas;
      color: CanvasText;
      --lr-focus-ring-color: Highlight;
    }
    :host([controls-surface='clear']) [part='rate-select'] { border-color: ButtonText; }
  }

  ${forcedColorsPart('lr-virtual-list::part(cue-current)', { insetFocus: true })}
  @media (forced-colors: active) {
    lr-virtual-list::part(cue-current):hover,
    lr-virtual-list::part(cue-current):active {
      background-color: Highlight;
      color: HighlightText;
    }
    lr-virtual-list::part(cue-current):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    lr-virtual-list::part(cue-current):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='timeline-playhead'] {
      forced-color-adjust: none;
      background: Highlight;
      box-shadow: none;
      outline: var(--lr-border-width-thin) solid CanvasText;
    }
  }
`];
