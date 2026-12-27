import { css, type CSSResultGroup } from 'lit';
import { compactContainerQuery, mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import {
  forcedColorsInteractiveOutline,
  forcedColorsPart,
  forcedColorsSelected,
} from '../../../internal/forced-colors.styles.js';
import { iconActionStyles, outlinedActionStyles } from '../../../internal/icon-action.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  activeFillDoubled,
  activeTint,
  disabledControl,
  focusRing,
  focusRingShorthand,
  hoverFill,
  hoverFillDoubled,
  hoverTint,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import {
  containerHost,
  plainFrameBase,
  tintedQuietText,
  wrapGuard,
} from '../../../internal/layout-fragments.styles.js';
import { nativeSelectChevronStyles } from '../../../internal/native-select-chevron.styles.js';

export const styles: CSSResultGroup = [
  nativeSelectChevronStyles,
  css`
    :host {
      ${containerHost}
      color: var(--lr-color-text);
    }

    :host([size='2xs']),
    :host([size='xs']) {
      --_lr-audio-player-padding: var(--lr-space-xs);
      --_lr-audio-player-gap: var(--lr-space-xs);
    }

    :host([size='s']),
    :host([size='small']) {
      --_lr-audio-player-padding: var(--lr-space-s);
      --_lr-audio-player-gap: var(--lr-space-xs);
    }

    :host([size='l']),
    :host([size='large']) {
      --_lr-audio-player-padding: var(--lr-space-l);
      --_lr-audio-player-gap: var(--lr-space-m);
    }

    :host([size='xl']) {
      --_lr-audio-player-padding: var(--lr-space-xl);
      --_lr-audio-player-gap: var(--lr-space-m);
    }

    [part='base'] {
      display: flex;
      flex-direction: column;
      gap: var(--_lr-audio-player-gap, var(--lr-space-s));
      min-inline-size: 0;
      max-inline-size: 100%;
      padding: var(--lr-audio-player-padding, var(--_lr-audio-player-padding, var(--lr-space-m)));
      border: var(--lr-border-width-thin) solid var(--lr-audio-player-border-color, var(--lr-color-border));
      border-radius: var(--lr-audio-player-radius, var(--lr-radius-container));
      background: var(--lr-audio-player-bg, var(--lr-color-surface));
      white-space: normal;
    }

    :host([frame='plain']) [part='base'] {
      ${plainFrameBase}
    }

    :host([compact]) [part='base'] {
      padding: var(--lr-audio-player-padding, var(--lr-space-xs) var(--lr-space-s));
      gap: var(--lr-space-xs);
    }

    [part='audio'] {
      display: none;
    }

    [part='header'] {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--lr-space-xs);
      min-inline-size: 0;
      max-inline-size: 100%;
    }

    .header-lead {
      display: flex;
      align-items: center;
      gap: var(--lr-space-xs);
      flex: 1 1 auto;
      min-inline-size: 0;
    }

    .track-meta {
      display: flex;
      flex-direction: column;
      gap: var(--lr-space-2xs);
      flex: 1 1 auto;
      min-inline-size: 0;
    }

    [part='title'] {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--lr-color-text);
      font-size: var(--lr-font-size-sm);
      font-weight: var(--lr-font-weight-semibold);
      line-height: var(--lr-line-height-snug);
    }

    [part='subtitle'] {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-xs);
      line-height: var(--lr-line-height-snug);
    }

    :host(:dir(ltr)) [part='title'],
    :host(:dir(ltr)) [part='subtitle'],
    :host(:dir(ltr)) [part='playlist-title'],
    :host(:dir(ltr)) [part='playlist-meta'] {
      text-align: left;
    }

    :host(:dir(rtl)) [part='title'],
    :host(:dir(rtl)) [part='subtitle'],
    :host(:dir(rtl)) [part='playlist-title'],
    :host(:dir(rtl)) [part='playlist-meta'] {
      text-align: right;
    }

    .header-actions {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: var(--lr-space-2xs);
    }

    [part='controls'] {
      display: flex;
      flex-direction: column;
      gap: var(--lr-space-xs);
      min-inline-size: 0;
      max-inline-size: 100%;
    }

    [part='progress'] {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--lr-space-xs);
      min-inline-size: 0;
      max-inline-size: 100%;
      /* Elapsed playback time stays physically left-to-right across text directions. */
      direction: ltr;
    }

    [part='time-current'],
    [part='time-duration'] {
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-xs);
      font-variant-numeric: tabular-nums;
      line-height: var(--lr-line-height-none);
      white-space: nowrap;
    }

    [part='seek'],
    [part='volume'] {
      ${iconHitTarget}
      margin: 0;
      accent-color: var(--lr-audio-player-accent, var(--lr-color-brand));
      background: transparent;
      border-radius: var(--lr-radius-xs);
      cursor: pointer;
      ${interactiveTransition}
    }

    [part='seek'] {
      inline-size: 100%;
      min-inline-size: min(100%, var(--lr-icon-button-size));
    }

    [part='volume'] {
      inline-size: var(--lr-size-5rem);
      max-inline-size: 100%;
    }

    [part='seek']:where(:not(:disabled)):hover,
    [part='volume']:where(:not(:disabled)):hover {
      background: ${hoverTint('var(--lr-color-text)')};
    }

    [part='seek']:where(:not(:disabled)):active,
    [part='volume']:where(:not(:disabled)):active {
      background: ${activeTint('var(--lr-color-text)')};
    }

    [part='seek']:focus-visible,
    [part='volume']:focus-visible {
      ${focusRingShorthand}
    }

    [part='seek']:disabled,
    [part='volume']:disabled {
      ${disabledControl}
    }

    .controls-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--lr-space-xs);
      min-inline-size: 0;
      max-inline-size: 100%;
    }

    [part='transport'] {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--lr-space-2xs);
      min-inline-size: 0;
    }

    .secondary-controls {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--lr-space-xs);
      min-inline-size: 0;
    }

    [part='volume-control'] {
      display: inline-flex;
      align-items: center;
      gap: var(--lr-space-2xs);
      min-inline-size: 0;
    }

    ${iconActionStyles("[part='play-button']", {
      background: 'var(--lr-audio-player-accent, var(--lr-color-brand))',
      color: 'var(--lr-color-on-brand)',
      hoverBackground: hoverFillDoubled('var(--lr-audio-player-accent, var(--lr-color-brand))').cssText,
      activeBackground: activeFillDoubled('var(--lr-audio-player-accent, var(--lr-color-brand))').cssText,
    })}

    [part='play-button'] {
      flex: none;
      --_lr-icon-button-radius-default: var(--lr-radius-pill);
    }

    ${outlinedActionStyles(":is([part='skip-backward-button'], [part='skip-forward-button'])", {
      padding: 'var(--lr-space-2xs) var(--lr-space-xs)',
      extra:
        'display: inline-flex; flex: none; gap: var(--lr-space-2xs); font-size: var(--lr-font-size-xs); font-variant-numeric: tabular-nums;',
    })}

    [part='skip-backward-button'],
    [part='skip-forward-button'] {
      ${iconCentring}
    }

    .skip-icon {
      display: inline-flex;
      flex: none;
      line-height: var(--lr-line-height-none);
    }

    .skip-label {
      line-height: var(--lr-line-height-none);
    }

    /* The row mirrors, so its directional glyphs do too. */
    :host(:dir(rtl)) :is([part='previous-button'], [part='next-button'], .skip-icon) svg {
      transform: scaleX(-1);
    }

    [part='previous-button'],
    [part='next-button'],
    [part='mute-button'],
    [part='download-button'],
    [part='close-button'] {
      flex: none;
      --_lr-icon-button-border-default: var(--lr-border-width-thin) solid var(--lr-color-border);
    }

    ${iconActionStyles(
      ":where([part='previous-button'], [part='next-button'], [part='mute-button'], [part='download-button'], [part='close-button'])",
      {
        background: 'var(--lr-color-surface)',
        color: 'var(--lr-color-text)',
        hoverBackground: hoverFill('var(--lr-color-surface)').cssText,
        activeBackground: activeFill('var(--lr-color-surface)').cssText,
      },
    )}

    [part='mute-button'][aria-pressed='true'] {
      background: var(--lr-color-brand-quiet);
      color: var(--lr-color-brand);
      border: var(--lr-border-width-thin) solid var(--lr-color-brand);
    }

    [part='mute-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):hover {
      background: ${hoverFill('var(--lr-color-brand-quiet)')};
    }

    [part='mute-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):active {
      background: ${activeFill('var(--lr-color-brand-quiet)')};
    }

    .rate-select-wrapper {
      /* Pin numeric multiplier labels like '1×' to LTR so RTL bidi never flips them to '×1'. */
      direction: ltr;
    }

    [part='rate-select'] {
      min-inline-size: min(100%, var(--lr-icon-button-size));
      min-block-size: var(--lr-icon-button-size);
      max-inline-size: 100%;
      padding-block: var(--lr-space-2xs);
      padding-inline: var(--lr-space-s) var(--lr-space-l);
      border: var(--lr-border-width-thin) solid var(--lr-color-border);
      border-radius: var(--lr-radius);
      background: var(--lr-color-surface);
      color: var(--lr-color-text);
      font: inherit;
      font-size: var(--lr-font-size-xs);
      font-variant-numeric: tabular-nums;
      line-height: var(--lr-line-height-compact);
      text-overflow: ellipsis;
      overflow: hidden;
      white-space: nowrap;
      cursor: pointer;
      ${interactiveTransition}
    }

    [part='rate-select'] option {
      background: var(--lr-color-surface);
      color: var(--lr-color-text);
    }

    [part='rate-select']:where(:not(:disabled)):hover {
      background: ${hoverFill('var(--lr-color-surface)')};
    }

    [part='rate-select']:where(:not(:disabled)):active {
      background: ${activeFill('var(--lr-color-surface)')};
    }

    [part='rate-select']:focus-visible {
      ${focusRing}
    }

    [part='rate-select']:disabled {
      ${disabledControl}
    }

    [part='empty'],
    [part='error'] {
      margin: 0;
      padding-block: var(--lr-space-xs);
      padding-inline: var(--lr-space-s);
      border-radius: var(--lr-radius-xs);
      font-size: var(--lr-font-size-sm);
      line-height: var(--lr-line-height-normal);
      text-align: start;
      ${wrapGuard}
    }

    [part='empty'] {
      color: var(--lr-color-text-quiet);
      background: var(--lr-color-surface-raised);
      border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    }

    [part='error'] {
      color: var(--lr-color-danger);
      background: var(--lr-color-danger-quiet);
      border: var(--lr-border-width-thin) solid var(--lr-color-danger);
    }

    [part='playlist'] {
      display: grid;
      gap: var(--lr-space-2xs);
      margin: 0;
      padding: var(--lr-space-xs);
      max-block-size: var(--lr-audio-player-playlist-max-height, var(--lr-size-18rem));
      overflow: auto;
      list-style: none;
      border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
      border-radius: var(--lr-radius);
      background: var(--lr-color-surface-raised);
    }

    [part='playlist-item'] {
      inline-size: 100%;
      ${iconHitTarget}
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--lr-space-xs);
      align-items: center;
      padding-block: var(--lr-space-xs);
      padding-inline: var(--lr-space-s);
      border: var(--lr-border-width-thin) solid transparent;
      border-radius: var(--lr-radius-xs);
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
      ${interactiveTransition}
    }

    [part='playlist-item']:where(:not(:disabled)):hover {
      border-color: var(--lr-color-border-strong);
      background: var(
        --lr-audio-player-item-hover-bg,
        ${hoverFill('var(--lr-color-surface)')}
      );
    }

    [part='playlist-item']:where(:not(:disabled)):active {
      background: var(
        --lr-audio-player-item-active-bg,
        ${activeFill('var(--lr-audio-player-item-hover-bg, var(--lr-color-surface))')}
      );
    }

    [part='playlist-item']:where(:not([aria-current='true']):not(:disabled)):is(:hover, :active)
      :is([part='playlist-index'], [part='playlist-meta'], [part='playlist-duration']) {
      color: var(--lr-color-text);
    }

    [part='playlist-item']:focus-visible {
      ${focusRingShorthand}
    }

    [part='playlist-item']:where([aria-current='true']) {
      border-color: var(--lr-audio-player-item-current-border-color, var(--lr-color-brand));
      background: var(--lr-audio-player-item-current-bg, var(--lr-color-brand-fill-quiet));
      ${tintedQuietText}
    }

    [part='playlist-item']:where([aria-current='true']:not(:disabled)):hover {
      border-color: var(--lr-audio-player-item-current-border-color, var(--lr-color-brand));
      background: ${hoverFill('var(--lr-audio-player-item-current-bg, var(--lr-color-brand-fill-quiet))')};
    }

    [part='playlist-item']:where([aria-current='true']:not(:disabled)):active {
      border-color: var(--lr-audio-player-item-current-border-color, var(--lr-color-brand));
      background: ${activeFill('var(--lr-audio-player-item-current-bg, var(--lr-color-brand-fill-quiet))')};
    }

    [part='playlist-item']:disabled {
      color: var(--lr-color-text-quiet);
      ${disabledControl}
    }

    [part='playlist-index'] {
      min-inline-size: var(--lr-size-1-5em);
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-xs);
      font-variant-numeric: tabular-nums;
      text-align: end;
    }

    .playlist-copy {
      min-inline-size: 0;
      display: grid;
      gap: var(--lr-space-2xs);
    }

    [part='playlist-title'] {
      min-inline-size: 0;
      overflow: hidden;
      color: inherit;
      font-size: var(--lr-font-size-sm);
      font-weight: var(--lr-font-weight-semibold);
      line-height: var(--lr-line-height-snug);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    [part='playlist-meta'] {
      min-inline-size: 0;
      overflow: hidden;
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-xs);
      line-height: var(--lr-line-height-snug);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    [part='playlist-duration'] {
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-xs);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    :host([compact]) [part='controls'] {
      gap: var(--lr-space-2xs);
    }

    @container ${mediumContainerQuery} {
      [part='volume'] {
        display: none;
      }

      [part='rate-select'] {
        max-inline-size: var(--lr-size-6rem);
      }

      .controls-row {
        justify-content: space-between;
      }
    }

    @container ${compactContainerQuery} {
      [part='base'] {
        padding: var(--lr-audio-player-padding, var(--lr-space-xs));
      }

      :host([compact]) [part='subtitle'] {
        display: none;
      }

      .controls-row {
        justify-content: center;
      }
    }

    ${forcedColorsSelected}
    ${forcedColorsPart("[part='playlist-item'][aria-current='true']:where(:not(:disabled):not([aria-disabled='true']))")}
    ${forcedColorsInteractiveOutline("[part='seek']:not(:disabled), [part='volume']:not(:disabled)")}

    @media (forced-colors: active) {
      [part='base'],
      [part='playlist'],
      [part='empty'],
      [part='error'] {
        background: Canvas;
        color: CanvasText;
        border-color: CanvasText;
      }

      [part='play-button'] {
        border: var(--lr-border-width-thin) solid ButtonText;
      }

      [part='play-button']:disabled,
      [part='previous-button']:disabled,
      [part='next-button']:disabled,
      [part='mute-button']:disabled,
      [part='close-button']:disabled,
      [part='rate-select']:disabled {
        background: Canvas;
        color: GrayText;
        border-color: GrayText;
        opacity: 1;
      }

      [part='mute-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])),
      [part='mute-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):hover,
      [part='mute-button'][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])):active {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
        border-color: Highlight;
      }

      [part='mute-button'][aria-pressed='true']:focus-visible {
        outline-color: HighlightText;
      }

      [part='rate-select']:where(:not(:disabled)):hover:not(:focus-visible) {
        outline: var(--lr-border-width-thin) solid Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-thin));
      }

      [part='rate-select']:where(:not(:disabled)):active:not(:focus-visible) {
        outline: var(--lr-border-width-medium) double Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }

      [part='playlist-item']:where(:not([aria-current='true']):not(:disabled):not([aria-disabled='true']):not(:focus-visible)):hover {
        outline: var(--lr-border-width-thin) solid Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-thin));
      }

      [part='playlist-item']:where(:not([aria-current='true']):not(:disabled):not([aria-disabled='true']):not(:focus-visible)):active {
        outline: var(--lr-border-width-medium) double Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }

      [part='playlist-item'][aria-current='true']:where(:not(:disabled):not([aria-disabled='true'])) [part='playlist-index'],
      [part='playlist-item'][aria-current='true']:where(:not(:disabled):not([aria-disabled='true'])) [part='playlist-meta'],
      [part='playlist-item'][aria-current='true']:where(:not(:disabled):not([aria-disabled='true'])) [part='playlist-duration'] {
        color: HighlightText;
      }

      [part='playlist-item']:disabled {
        background: Canvas;
        color: GrayText;
        opacity: 1;
      }

      [part='playlist-item']:disabled [part='playlist-index'],
      [part='playlist-item']:disabled [part='playlist-meta'],
      [part='playlist-item']:disabled [part='playlist-duration'] {
        color: inherit;
      }
    }
  `,
];
