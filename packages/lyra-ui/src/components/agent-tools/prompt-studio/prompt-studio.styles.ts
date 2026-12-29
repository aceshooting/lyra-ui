import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { forcedColorsInteractiveOutline, forcedColorsPart, forcedColorsSelectedOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { wideContainerQuery, compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { containerHost } from '../../../internal/layout-fragments.styles.js';
import { nativeSelectChevronStyles } from '../../../internal/native-select-chevron.styles.js';

export const styles: CSSResultGroup = [
  nativeSelectChevronStyles,
  css`
  :host { ${containerHost} }
  [part='base'] { display: flex; flex-direction: column; gap: var(--lr-space-m); }
  [part='size-notice'], [part='limit'] { margin: 0; color: var(--lr-color-text-quiet); overflow-wrap: anywhere; }
  [part='toolbar'] { display: flex; flex-wrap: wrap; gap: var(--lr-space-s); align-items: center; }
  [part='toolbar'] :is(h1, h2, h3, h4, h5, h6, .heading) { min-inline-size: 0; flex: 1; margin: 0; font-size: var(--lr-font-size-lg); font-weight: var(--lr-font-weight-bold); overflow-wrap: anywhere; }
  [part='editor'] { display: grid; grid-template-columns: minmax(0, 2fr) minmax(var(--lr-size-12rem), 1fr); gap: var(--lr-space-m); }
  [part='messages'] { display: flex; flex-direction: column; gap: var(--lr-space-s); margin: 0 0 var(--lr-space-s); padding: 0; list-style: none; }
  [part='message'] { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: var(--lr-space-xs); align-items: start; }
  [part='message-actions'] { display: flex; flex-direction: column; gap: var(--lr-space-xs); }
  [part='message-role'], [part='message-content'], [part='variable'] input {
    min-block-size: var(--lr-icon-button-size);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    ${interactiveTransition}
  }
  [part='message-content'] { min-block-size: var(--lr-size-6rem); padding: var(--lr-space-s); resize: vertical; }
  [part='message-role'] {
    padding-inline: var(--lr-space-s) var(--lr-space-l);
    cursor: pointer;
  }
  /* The browser paints the select's popup from these options; without an explicit surface/text
     pairing it falls back to UA colors -- a white panel in dark themes. */
  [part='message-role'] option { background: var(--lr-color-surface); color: var(--lr-color-text); }
  /* no-pressed-state: these three are field surfaces, not push targets -- pointer-down places a
     caret in the textarea and the text input, and hands the role select to the UA's own native
     option list, which paints its own pressed feedback for as long as the popup is open.
     :focus-visible carries the affordance in all three cases. */
  :where([part='message-role'], [part='message-content']):hover:where(:not(:disabled)),
  :where([part='variable']) input:hover:where(:not(:disabled)) {
    border-color: var(--lr-prompt-studio-field-hover-border-color, var(--lr-color-brand));
  }
  [part='variables'], [part='versions'] { display: flex; flex-direction: column; gap: var(--lr-space-xs); }
  [part='variables'] .subheading, [part='preview'] .subheading { margin: 0; font-size: var(--lr-font-size-m); }
  [part='variable'] { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--lr-space-xs); }
  [part='variable'] input { min-inline-size: 0; padding-inline: var(--lr-space-s); }
  [part='version'] {
    ${iconHitTarget}
    min-inline-size: 0;
    overflow-wrap: anywhere;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='version']:where(:hover:not(:disabled)) {
    background: var(--lr-color-surface-raised);
  }
  /* Pressed is the hover tint pushed a further --lr-color-mix-active toward --lr-color-mix-partner,
     which follows the text colour -- a distinctly deeper step in both light and dark themes. */
  [part='version']:where(:active:not(:disabled)) {
    background: ${activeFill('var(--lr-color-surface-raised)')};
  }
  [part='move-message-up'] svg { transform: rotate(-90deg); }
  [part='move-message-down'] svg { transform: rotate(90deg); }
  /* Glyph-only reorder actions. The data-agent-action qualifier outranks the shared action chrome,
     whose font: inherit would otherwise restore the line box the centring rule removes. */
  [part='move-message-up'][data-agent-action],
  [part='move-message-down'][data-agent-action],
  [part='remove-message'][data-agent-action] {
    display: inline-flex;
    ${iconCentring}
  }
  [part='version']:where([aria-pressed='true']) {
    border-color: var(--lr-prompt-studio-version-selected-border-color, var(--lr-color-brand));
    background: var(--lr-prompt-studio-version-selected-bg, var(--lr-color-brand-quiet));
    color: var(--lr-prompt-studio-version-selected-color, var(--lr-color-text));
  }
  /* Compose selected and pointer states without changing the part selector itself. */
  [part='version']:where([aria-pressed='true']):where(:hover:not(:disabled)) {
    background: var(
      --lr-prompt-studio-version-selected-hover-bg,
      ${hoverFill('var(--lr-prompt-studio-version-selected-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part='version']:where([aria-pressed='true']):where(:active:not(:disabled)) {
    background: ${activeFill(`var(--lr-prompt-studio-version-selected-hover-bg, ${hoverFill('var(--lr-prompt-studio-version-selected-bg, var(--lr-color-brand-quiet))').cssText})`)};
  }
  /* no-hover-state: programmatic focus fallback when all studio controls are unavailable. */
  [part='base']:focus-visible {
    ${focusRing}
  }
  [part='version']:focus-visible,
  [part='message-role']:focus-visible, [part='message-content']:focus-visible, [part='variable'] input:focus-visible {
    ${focusRing}
  }
  button:disabled, textarea:disabled, input:disabled, select:disabled { ${disabledControl} }
  [part='preview'] { padding: var(--lr-space-m); border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle); border-radius: var(--lr-radius); }
  [part='preview'] article { display: grid; grid-template-columns: var(--lr-size-6rem) minmax(0, 1fr); gap: var(--lr-space-s); padding-block: var(--lr-space-xs); }
  [part='preview'] pre { min-inline-size: 0; margin: 0; color: var(--lr-color-text); font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
  @container ${wideContainerQuery} { [part='editor'] { grid-template-columns: minmax(0, 1fr); } }
  @container ${compactContainerQuery} {
    [part='message'], [part='variable'], [part='preview'] article { grid-template-columns: minmax(0, 1fr); }
    [part='message-actions'] { flex-direction: row; justify-self: end; }
    [part='remove-message'] { justify-self: end; }
  }
  ${forcedColorsPart("[part='version'][aria-pressed='true']:where(:not(:disabled))")}
  ${forcedColorsInteractiveOutline("[part='version']:not(:disabled, [aria-pressed='true'])")}
  ${forcedColorsSelectedOutline("[part='version'][aria-pressed='true']:not(:disabled)")}
  @media (forced-colors: active) {
    [part='version']:disabled {
      background: Canvas;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
    [part='version'][aria-pressed='true']:disabled {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`,
];
