import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { activeFill, disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { catalogPickerStyles } from '../catalog-picker-trigger.styles.js';

export const styles: CSSResultGroup = [
  catalogPickerStyles('voice-picker', css`flex: 1 1 auto;`, css``),
  css`

  :host {
    --_lr-voice-picker-gap-default: var(--lr-space-xs);
    --_lr-voice-picker-radius-default: var(--lr-form-control-radius);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~='preview-button'],
  [part~='option-preview'] {
    --_lr-vp-radius: var(--lr-voice-picker-radius, var(--_lr-voice-picker-radius-default));
    --_lr-vp-preview-hover-bg: var(--lr-voice-picker-preview-hover-bg, var(--lr-color-brand-quiet));
    --_lr-vp-preview-active-bg: ${activeFill('var(--lr-voice-picker-preview-hover-bg, var(--lr-color-brand-quiet))')};
    --_lr-vp-preview-hover-color: var(--lr-voice-picker-preview-hover-color, var(--lr-color-brand));
  }

  [part='form-control-label'] {
    overflow-wrap: anywhere;
  }

  .control-row {
    display: flex;
    align-items: stretch;
    gap: var(--lr-voice-picker-gap, var(--_lr-voice-picker-gap-default));
  }

  [part='preview-button'] {
    flex: 0 0 auto;
    display: inline-flex;
    inline-size: max(var(--lr-icon-button-size), var(--lr-form-control-height));
    /* Match either height override so the preview button tracks the trigger. */
    block-size: var(
      --lr-voice-picker-trigger-height,
      var(
        --lr-voice-picker-trigger-min-height,
        max(var(--lr-icon-button-size), var(--lr-form-control-height))
      )
    );
    ${iconHitTarget}
    /* The adjacent trigger's resting tokens, so retinting the field retints the preview with it. */
    border: var(--lr-border-width-thin) solid var(--lr-voice-picker-trigger-border-color, var(--lr-color-border));
    border-radius: var(--_lr-vp-radius);
    background: var(--lr-voice-picker-trigger-fill, var(--lr-color-surface));
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
    ${iconCentring}
  }
  [part='preview-button']:hover:where(:not(:disabled)) {
    border-color: var(--lr-voice-picker-trigger-hover-border-color, var(--lr-voice-picker-trigger-border-color, var(--lr-color-border)));
    background: var(--_lr-vp-preview-hover-bg);
    color: var(--_lr-vp-preview-hover-color);
  }
  [part='preview-button']:active:where(:not(:disabled)) {
    background: var(--_lr-vp-preview-active-bg);
    color: var(--_lr-vp-preview-hover-color);
  }
  [part='preview-button']:focus-visible {
    ${focusRing}
  }
  [part='preview-button']:disabled {
    ${disabledControl}
  }
  [part='preview-button'][data-playing] {
    border-color: var(--lr-voice-picker-preview-active-border-color, var(--lr-color-brand));
    color: var(--lr-voice-picker-preview-active-color, var(--lr-color-brand));
  }

  [part='option-icon'] {
    flex: 0 0 auto;
  }
  [part='option-label'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  [part='option']:where([data-browsed-preview]) [part='option-label'] > :first-child {
    text-decoration: underline;
  }
  [part='option-label'] > :first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='option-meta'] {
    font-size: var(--lr-size-0-6875rem);
    color: var(--lr-color-text-quiet);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='option']:where(:not([aria-disabled='true'])):is(:hover, :active) [part='option-meta'],
  [part='option'][data-active] [part='option-meta'] {
    color: var(--lr-color-text);
  }

  [part='option-preview'] {
    flex: 0 0 auto;
    display: inline-flex;
    ${iconCentring}
    ${iconHitTarget}
    border-radius: var(--_lr-vp-radius);
    color: var(--lr-color-text-quiet);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='option']:where(:not([aria-disabled='true'])):is(:hover, :active) [part='option-preview']:where(:not(:hover, :active)),
  [part='option'][data-active] [part='option-preview']:where(:not(:hover, :active)) {
    color: var(--lr-color-text);
  }
  [part='option-preview']:hover {
    background: var(--_lr-vp-preview-hover-bg);
    color: var(--_lr-vp-preview-hover-color);
  }
  [part='option-preview']:active {
    background: var(--_lr-vp-preview-active-bg);
    color: var(--_lr-vp-preview-hover-color);
  }

  [part='hint'],
  [part='error'] {
    overflow-wrap: anywhere;
  }

  /* Active and selected options paint Highlight / HighlightText in the shared stylesheet;
     secondary option text and the row preview action inherit that foreground so they stay
     legible against the system highlight, including while the preview action is hovered or pressed. */
  @media (forced-colors: active) {
    [part='preview-button']:hover:where(:not(:disabled)) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    [part='preview-button']:active:where(:not(:disabled)) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: HighlightText;
      color: HighlightText;
    }
    [part='preview-button'][data-playing]:not(:disabled) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: HighlightText;
      color: HighlightText;
    }
    [part='preview-button']:disabled {
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
    [part='preview-button'][data-playing]:disabled {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='option-preview']:is(:hover, :active) {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }
    [part='option']:is([aria-selected='true'], [data-active]):where(:not([aria-disabled='true'])) :is([part='option-meta'], [part='option-preview']),
    [part='option']:where(:not([aria-disabled='true'])):is(:hover, :active) :is([part='option-meta'], [part='option-preview']) {
      color: inherit;
    }
    [part='option'][aria-disabled='true'] :is([part='option-meta'], [part='option-preview']) {
      color: inherit;
    }
    [part='option']:is([aria-selected='true'], [data-active]):where(:not([aria-disabled='true'])) [part='option-preview']:is(:hover, :active),
    [part='option']:where(:not([aria-disabled='true'])):is(:hover, :active) [part='option-preview']:is(:hover, :active) {
      background: transparent;
      color: inherit;
    }
  }
`];
