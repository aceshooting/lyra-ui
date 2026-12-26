import { css, type CSSResultGroup } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';
import {
  formControlAdornments,
  formControlChrome,
  formControlLabelPlacement,
} from '../../../internal/form-control/chrome.styles.js';
import {
  formControlFieldTransition,
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextDirection,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  activeTint,
  disabledControl,
  focusRing,
  focusRingInsetOffset,
  focusRingOutlineFrom,
  formControlActionRow,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { glassSurfaceSheet } from '../../../internal/glass-surface.styles.js';
import { containerHost } from '../../../internal/layout-fragments.styles.js';
import { listboxPopupBase } from '../../../internal/listbox-field.styles.js';

export const styles: CSSResultGroup = [css`
  ${formControlTextDirection}
  ${formControlAppearance}
  :host {
    ${containerHost}
    min-inline-size: 0;
    max-inline-size: 100%;
    box-sizing: border-box;
    --_lr-search-query-input-padding: var(--lr-form-control-padding-block) var(--lr-space-xs);
    --_lr-search-query-input-font-size: var(--lr-form-control-font-size);
    --_lr-search-query-input-token-padding: var(--lr-space-2xs) var(--lr-space-xs);
    --_lr-search-query-input-gap: var(--lr-space-xs);
    --_lr-search-query-input-token-gap: var(--lr-space-2xs);
    --_lr-search-query-input-radius: var(--lr-form-control-radius);
    --_lr-search-query-input-token-radius: var(--lr-radius);
    --_lr-search-query-input-control-min-height: var(--lr-form-control-height);
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    --_lr-form-control-transition: var(
      --_lr-motion-animation,
      var(--lr-form-control-transition, none)
    );
  }
  @media (prefers-reduced-motion: reduce) {
    :host {
      --_lr-form-control-transition: none;
    }
  }
  :host([pill]) {
    --_lr-search-query-input-radius: var(--lr-radius-pill);
    --_lr-search-query-input-token-radius: var(--lr-radius-pill);
  }
  :host([size='2xs']) {
    --_lr-search-query-input-padding: var(--lr-form-control-padding-block) var(--lr-size-0-0625rem);
    --_lr-search-query-input-token-padding: 0 var(--lr-space-2xs);
  }
  :host([size='xs']) {
    --_lr-search-query-input-padding: var(--lr-form-control-padding-block) var(--lr-size-0-125rem);
    --_lr-search-query-input-token-padding: var(--lr-size-1px) var(--lr-space-2xs);
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-search-query-input-padding: var(--lr-form-control-padding-block) var(--lr-space-xs);
    --_lr-search-query-input-token-padding: var(--lr-space-2xs) var(--lr-space-xs);
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-search-query-input-padding: var(--lr-form-control-padding-block) var(--lr-space-m);
    --_lr-search-query-input-token-padding: var(--lr-space-xs) var(--lr-space-s);
  }
  :host([size='xl']) {
    --_lr-search-query-input-padding: var(--lr-form-control-padding-block) var(--lr-space-l);
    --_lr-search-query-input-token-padding: var(--lr-space-s) var(--lr-space-m);
  }

  [part='form-control'] {
    display: grid;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  ${formControlChrome}
  ${formControlLabelPlacement}
  ${formControlRequiredMarker}

  [part='input-wrapper'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
    box-sizing: border-box;
    gap: var(--lr-search-query-input-gap, var(--_lr-search-query-input-gap));
    min-block-size: var(
      --lr-search-query-input-control-height,
      var(
        --lr-search-query-input-control-min-height,
        var(--_lr-search-query-input-control-min-height)
      )
    );
    block-size: var(--lr-search-query-input-control-height, auto);
    padding: var(--lr-search-query-input-padding, var(--_lr-search-query-input-padding));
    font-size: var(--lr-search-query-input-font-size, var(--_lr-search-query-input-font-size));
    border: var(--lr-border-width-thin) solid
      var(--lr-search-query-input-border-color, var(--_lr-form-control-border-color));
    border-radius: var(--lr-search-query-input-radius, var(--_lr-search-query-input-radius));
    background: var(--lr-search-query-input-fill, var(--_lr-form-control-fill));
    color: var(--lr-color-text);
    cursor: text;
    ${formControlFieldTransition}
  }
  [part='input-wrapper']:focus-within {
    border-color: var(--lr-search-query-input-focus-border-color, var(--lr-color-brand));
    ${focusRing}
    ${focusRingOutlineFrom('--lr-form-control-focus-outline')}
    ${formControlFocusHalo}
  }
  :host(:disabled) [part='input-wrapper'] {
    ${disabledControl}
  }

  ${formControlAdornments('40%')}

  [part='tokens'] {
    display: contents;
  }

  [part='token'] {
    display: inline-flex;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    gap: var(--lr-search-query-input-token-gap, var(--_lr-search-query-input-token-gap));
    padding: var(--lr-search-query-input-token-padding, var(--_lr-search-query-input-token-padding));
    border-radius: var(--lr-search-query-input-token-radius, var(--_lr-search-query-input-token-radius));
    border: var(--lr-border-width-thin) solid transparent;
    background: var(--lr-search-query-input-token-bg, var(--lr-color-brand-quiet));
    color: var(--lr-search-query-input-token-color, var(--lr-color-text));
    line-height: var(--lr-line-height-snug);
  }
  [part='token'][data-negated] {
    background: var(--lr-search-query-input-negated-token-bg, var(--lr-color-danger-quiet));
    color: var(--lr-search-query-input-negated-token-color, var(--lr-color-text));
  }
  [part='token-key'] {
    flex: 0 0 auto;
    color: var(--lr-search-query-input-token-key-color, inherit);
    font-weight: var(--lr-font-weight-semibold);
    white-space: nowrap;
    direction: ltr;
    unicode-bidi: isolate;
  }
  [part='token-value'] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='token-remove'] {
    display: inline-flex;
    flex: 0 0 auto;
    ${iconHitTarget}
    padding: 0;
    border: 0;
    border-radius: var(--lr-search-query-input-token-radius, var(--_lr-search-query-input-token-radius));
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--lr-font-size-m);
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  [part='token-remove']:where(:not(:disabled)):hover {
    background: color-mix(in srgb, currentColor 16%, transparent);
  }
  [part='token-remove']:where(:not(:disabled)):active {
    background: ${activeTint('currentColor')};
  }
  [part='token-remove']:focus-visible {
    ${focusRingInsetOffset}
  }
  [part='token-remove']:disabled {
    cursor: default;
  }
  :host(:disabled) [part='token-remove'] {
    cursor: not-allowed;
  }

  [part='input'] {
    flex: 1 1 var(--lr-search-query-input-input-inline-size, var(--lr-size-8rem));
    min-inline-size: var(--lr-search-query-input-min-input-inline-size, var(--lr-size-4rem));
    padding-block: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    text-align: start;
  }
  [part='input']::placeholder {
    color: var(--lr-search-query-input-placeholder-color, var(--lr-color-text-quiet));
  }

  .actions {
    ${formControlActionRow}
    gap: var(--lr-space-2xs);
    margin-inline-start: auto;
  }

  [part='clear-button'],
  [part='submit-button'] {
    display: inline-flex;
    flex: 0 0 auto;
    box-sizing: border-box;
    ${iconHitTarget}
    padding: var(--lr-space-2xs);
    border: 0;
    border-radius: var(--lr-search-query-input-radius, var(--_lr-search-query-input-radius));
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  [part='clear-button']:where(:not(:disabled)):hover,
  [part='submit-button']:where(:not(:disabled)):hover {
    color: var(--lr-color-text);
    background: var(--lr-search-query-input-action-hover-bg, var(--lr-color-surface-raised));
  }
  [part='clear-button']:where(:not(:disabled)):active,
  [part='submit-button']:where(:not(:disabled)):active {
    color: var(--lr-color-text);
    background: ${activeFill('var(--lr-search-query-input-action-hover-bg, var(--lr-color-surface-raised))')};
  }
  [part='clear-button']:focus-visible,
  [part='submit-button']:focus-visible {
    ${focusRing}
  }
  [part='clear-button']:disabled,
  [part='submit-button']:disabled {
    ${disabledControl}
  }

  ${listboxPopupBase}
  [part='listbox'] {
    position: fixed;
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high)));
    box-shadow: var(--lr-search-query-input-shadow, var(--lr-overlay-shadow-anchored, var(--lr-shadow-m)));
    visibility: hidden;
    transition: var(--_lr-motion-animation, initial);
  }
  [part='listbox'][data-positioned] {
    visibility: visible;
  }
  [part='option'] {
    box-sizing: border-box;
    justify-content: space-between;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  [part='option']:hover,
  [part='option'][data-active] {
    background: var(--lr-search-query-input-option-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='option']:is(:hover, [data-active]) [part='option-description'],
  [part='option']:is(:hover, [data-active]) [part='option-meta'] {
    color: var(--lr-color-text);
  }
  [part='option']:active {
    background: ${activeFill('var(--lr-search-query-input-option-hover-bg, var(--lr-color-brand-quiet))')};
  }
  .option-main {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  [part='option-label'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-weight: var(--lr-font-weight-medium);
  }
  [part='option-description'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  [part='option-meta'] {
    flex: 0 0 auto;
    padding: 0 var(--lr-space-xs);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text-quiet);
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-xs);
    white-space: nowrap;
    direction: ltr;
    unicode-bidi: isolate;
  }

  @container ${compactContainerQuery} {
    [part='input-wrapper'] {
      gap: var(--lr-space-2xs);
      padding-inline: var(--lr-space-2xs);
    }
    [part='input'] {
      flex-basis: var(--lr-size-6rem);
      min-inline-size: var(--lr-size-3rem);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='listbox'],
    [part='listbox'][data-positioned] {
      transition: none !important;
      transform: none;
    }
    [part='token-remove'],
    [part='clear-button'],
    [part='submit-button'],
    [part='option'] {
      transition: none;
    }
  }

`, glassIndependentRootStyles, ...glassSurfaceSheet, css`
  ${formControlInvalidBorder(css`[part='input-wrapper']`, css`--lr-search-query-input-invalid-border-color`)}
  ${formControlTouchFontFloor(css`[part='input']`)}

  ${forcedColorsInteractiveOutline(
    "[part='token-remove']:where(:not(:disabled)), [part='clear-button']:where(:not(:disabled)), [part='submit-button']:where(:not(:disabled))"
  )}
  @media (forced-colors: active) {
    [part='input-wrapper']:focus-within {
      ${focusRing}
    }
    :host([appearance='filled']) [part='input-wrapper'],
    :host([appearance='accent']) [part='input-wrapper'],
    :host([appearance='plain']) [part='input-wrapper'] {
      border-color: ButtonText;
    }
    [part='token'] {
      border-color: CanvasText;
    }
    [part='token'][data-negated] {
      border-style: dashed;
    }
    :host(:disabled) [part='input-wrapper'],
    :host(:disabled) [part='token'] {
      border-color: GrayText;
    }
    [part='option'][aria-selected='true'],
    [part='option'][data-active],
    [part='option']:hover,
    [part='option']:active {
      forced-color-adjust: none;
      background-color: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    [part='option']:is([aria-selected='true'], [data-active], :hover, :active) [part='option-description'],
    [part='option']:is([aria-selected='true'], [data-active], :hover, :active) [part='option-meta'] {
      color: inherit;
      background-color: transparent;
    }
  }
`];
