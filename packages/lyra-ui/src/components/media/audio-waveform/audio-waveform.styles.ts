import { css } from 'lit';
import { iconActionStyles } from '../../../internal/icon-action.styles.js';
import {
  activeFill,
  activeTint,
  focusRing,
  focusRingInsetOffset,
  hoverFill,
  hoverTint,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { inlineSizeContainer, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  :host([hidden]) {
    display: none;
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  /* The time axis is physically left-to-right in every text direction, like native media
     controls; every inline position inside it therefore resolves to the left edge. */
  [part='track'] {
    position: relative;
    direction: ltr;
    isolation: isolate;
    /* Container units give the handles the track's own width to clamp against. */
    ${inlineSizeContainer}
    block-size: var(--lr-audio-waveform-height, var(--lr-size-4rem));
    min-inline-size: 0;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-audio-waveform-track-bg, var(--lr-color-surface-raised));
    overflow: hidden;
    touch-action: none;
    user-select: none;
  }
  /* Absolutely positioned so a canvas backing store never feeds back into the track's size. */
  [part='waveform'],
  [part='waveform-played'] {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;
  }
  [part='waveform-played'] {
    clip-path: inset(0 calc(100% - var(--_lr-audio-waveform-progress, 0%)) 0 0);
  }
  [part='rail'] {
    position: absolute;
    inset-inline: var(--lr-space-xs);
    inset-block-start: calc(50% - var(--lr-border-width-medium) / 2);
    block-size: var(--lr-border-width-medium);
    border-radius: var(--lr-border-width-medium);
    background: var(--lr-audio-waveform-wave-color, var(--lr-color-text-quiet));
    pointer-events: none;
  }
  [part='rail-played'] {
    block-size: 100%;
    inline-size: var(--_lr-audio-waveform-progress, 0%);
    border-radius: inherit;
    background: var(--lr-audio-waveform-played-color, var(--lr-color-brand));
  }
  [part='selection'] {
    position: absolute;
    inset-block: 0;
    inset-inline-start: var(--_lr-audio-waveform-selection-start);
    inline-size: var(--_lr-audio-waveform-selection-size);
    background: var(--lr-audio-waveform-selection-bg, color-mix(in srgb, var(--lr-color-brand) 16%, transparent));
    pointer-events: none;
  }
  [part='playhead'] {
    position: absolute;
    inset-block: 0;
    inline-size: var(--lr-border-width-medium);
    inset-inline-start: clamp(
      0px,
      calc(var(--_lr-audio-waveform-progress, 0%) - var(--lr-border-width-medium) / 2),
      calc(100% - var(--lr-border-width-medium))
    );
    background: var(--lr-audio-waveform-playhead-color, var(--lr-color-text));
    pointer-events: none;
  }
  [part='seek'] {
    position: absolute;
    inset: 0;
    ${iconHitTarget}
    cursor: pointer;
    background: transparent;
    ${interactiveTransition}
  }
  [part='seek']:where([aria-disabled='true']) {
    cursor: default;
  }
  [part='seek']:hover:where(:not([aria-disabled='true'])) {
    background: var(--lr-audio-waveform-seek-hover-bg, ${hoverTint('var(--lr-color-text)')});
  }
  [part='seek']:active:where(:not([aria-disabled='true'])) {
    background: var(--lr-audio-waveform-seek-active-bg, ${activeTint('var(--lr-color-text)')});
  }
  [part='seek']:focus-visible {
    ${focusRingInsetOffset}
  }
  /* Each handle is an icon-size hit target lying outside the selection beside its time, pulled back
     inside the track at the clip edges; the visible grip is a bar drawn at the exact time by the
     handle's own background, so hover and press repaint the handle itself. */
  [part='trim-start'],
  [part='trim-end'] {
    --_lr-audio-waveform-grip: var(--lr-audio-waveform-handle-color, var(--lr-color-brand));
    --_lr-audio-waveform-handle-time: calc(var(--_lr-audio-waveform-handle-ratio) * 100cqi);
    position: absolute;
    inset-block: 0;
    inset-inline-start: var(--_lr-audio-waveform-handle-box);
    ${iconHitTarget}
    inline-size: var(--lr-icon-button-size);
    background-color: transparent;
    background-image: linear-gradient(var(--_lr-audio-waveform-grip), var(--_lr-audio-waveform-grip));
    background-position:
      clamp(
        0px,
        calc(var(--_lr-audio-waveform-handle-time) - var(--_lr-audio-waveform-handle-box) - var(--lr-border-width-thick) / 2),
        calc(var(--lr-icon-button-size) - var(--lr-border-width-thick))
      )
      center;
    background-size: var(--lr-border-width-thick) 100%;
    background-repeat: no-repeat;
    cursor: ew-resize;
    touch-action: none;
    ${interactiveTransition}
  }
  [part='trim-start'] {
    --_lr-audio-waveform-handle-box: clamp(
      0px,
      calc(var(--_lr-audio-waveform-handle-time) - var(--lr-icon-button-size)),
      calc(100cqi - var(--lr-icon-button-size))
    );
  }
  [part='trim-end'] {
    --_lr-audio-waveform-handle-box: clamp(
      0px,
      var(--_lr-audio-waveform-handle-time),
      calc(100cqi - var(--lr-icon-button-size))
    );
  }
  /* Past the middle the start handle is the one that can still move away, so it sits in front. */
  [part='trim-start'][data-front] {
    z-index: var(--lr-layer-content);
  }
  /* forced-colors-contrast-ok: forced-colors rules below restore transparent background over the waveform with Highlight grip and outline */
  [part='trim-start']:hover:where(:not([aria-disabled='true'])),
  [part='trim-end']:hover:where(:not([aria-disabled='true'])) {
    --_lr-audio-waveform-grip: var(
      --lr-audio-waveform-handle-hover-color,
      ${hoverFill('var(--lr-audio-waveform-handle-color, var(--lr-color-brand))')}
    );
    background-color: ${hoverTint('var(--lr-audio-waveform-handle-color, var(--lr-color-brand))')};
  }
  /* forced-colors-contrast-ok: forced-colors rules below restore transparent background over the waveform with Highlight grip and outline */
  [part='trim-start']:active:where(:not([aria-disabled='true'])),
  [part='trim-end']:active:where(:not([aria-disabled='true'])) {
    --_lr-audio-waveform-grip: var(
      --lr-audio-waveform-handle-active-color,
      ${activeFill('var(--lr-audio-waveform-handle-color, var(--lr-color-brand))')}
    );
    background-color: ${activeTint('var(--lr-audio-waveform-handle-color, var(--lr-color-brand))')};
  }
  [part='trim-start']:focus-visible,
  [part='trim-end']:focus-visible {
    ${focusRingInsetOffset}
  }
  [part='trim-start'][aria-disabled='true'],
  [part='trim-end'][aria-disabled='true'] {
    cursor: default;
  }
  [part='controls'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs) var(--lr-space-s);
    min-inline-size: 0;
  }
  ${iconActionStyles("[part='play-button']")}
  [part='play-button'] {
    flex: none;
    font-size: var(--lr-font-size-lg);
  }
  [part='play-button']:focus-visible {
    ${focusRing}
  }
  [part='time'],
  [part='selection-text'] {
    min-inline-size: 0;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  [part='selection-text'] {
    color: var(--lr-color-text-quiet);
  }
  [part='empty'],
  [part='waveform-status'] {
    ${noticeText}
  }
  [part='error'] {
    margin-block: var(--lr-space-xs);
    color: var(--lr-color-danger);
    overflow-wrap: break-word;
  }
  @media (forced-colors: active) {
    [part='track'] {
      border-color: CanvasText;
    }
    [part='rail'] {
      forced-color-adjust: none;
      background: CanvasText;
    }
    [part='rail-played'],
    [part='playhead'] {
      forced-color-adjust: none;
      background: Highlight;
    }
    [part='selection'] {
      forced-color-adjust: none;
      background: transparent;
      outline: var(--lr-border-width-medium) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='trim-start'],
    [part='trim-end'],
    [part='trim-start']:hover:where(:not([aria-disabled='true'])),
    [part='trim-end']:hover:where(:not([aria-disabled='true'])),
    [part='trim-start']:active:where(:not([aria-disabled='true'])),
    [part='trim-end']:active:where(:not([aria-disabled='true'])) {
      forced-color-adjust: none;
      --_lr-audio-waveform-grip: Highlight;
      background-color: transparent;
    }
    [part='trim-start']:hover:where(:not([aria-disabled='true'], :focus-visible)),
    [part='trim-end']:hover:where(:not([aria-disabled='true'], :focus-visible)) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='trim-start']:active:where(:not([aria-disabled='true'], :focus-visible)),
    [part='trim-end']:active:where(:not([aria-disabled='true'], :focus-visible)) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='seek']:hover:where(:not([aria-disabled='true'], :focus-visible)) {
      outline: var(--lr-border-width-thin) solid Highlight;
    }
    [part='seek']:active:where(:not([aria-disabled='true'], :focus-visible)) {
      outline: var(--lr-border-width-medium) double Highlight;
    }
  }
`;
