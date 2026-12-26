import { css } from 'lit';
import {
  activeFill,
  disabledControl,
  focusRing,
  focusRingInsetOffset,
  hoverFill,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { containerHost, limitNote, tintedQuietText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${containerHost}
    min-inline-size: 0;
    max-inline-size: 100%;
    font-family: var(--lr-font);
    color: var(--lr-color-text);
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    max-inline-size: 100%;
    border: var(--lr-border-width-thin) solid
      var(--lr-log-viewer-border-color, var(--lr-color-border-subtle));
    border-radius: var(--lr-log-viewer-radius, var(--lr-radius));
    background: var(--lr-log-viewer-surface-color, var(--lr-color-surface));
    overflow: hidden;
  }

  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid
      var(--lr-log-viewer-border-color, var(--lr-color-border-subtle));
    background: var(--lr-log-viewer-toolbar-bg, var(--lr-color-surface-raised));
    min-inline-size: 0;
  }

  [part='search-group'] {
    display: flex;
    align-items: center;
    flex: 1 1 var(--lr-size-12rem);
    min-inline-size: 0;
    gap: var(--lr-space-2xs);
    padding-inline-start: var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
  }

  [part='search-group']:focus-within {
    border-color: var(--lr-color-brand);
  }

  [part='search-icon'] {
    display: inline-flex;
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-none);
  }

  [part='search-input'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border: 0;
    background: transparent;
    color: var(--lr-color-text);
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-sm);
  }

  [part='search-input']:focus-visible {
    ${focusRingInsetOffset}
  }

  [part='match-nav'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }

  [part='match-count'] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    white-space: nowrap;
    padding-inline: var(--lr-space-xs);
  }

  .match-prev-glyph {
    display: inline-flex;
    transform: rotate(-90deg);
  }

  .match-next-glyph {
    display: inline-flex;
    transform: rotate(90deg);
  }

  [part='level-filters'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }

  [part='actions'] {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs);
    margin-inline-start: auto;
    min-inline-size: 0;
  }

  /* Icon-only controls: hit area + centring + private resting/hover/press states. */
  [part='search-clear'],
  [part='prev-match'],
  [part='next-match'],
  [part='copy-button'],
  [part='expand-button'] {
    --_lr-lv-icon-bg: var(--lr-color-surface);
    --_lr-lv-icon-hover-bg: var(
      --lr-log-viewer-button-hover-bg,
      ${hoverFill('var(--lr-color-surface)')}
    );
    --_lr-lv-icon-active-bg: var(
      --lr-log-viewer-button-active-bg,
      ${activeFill('var(--lr-log-viewer-button-hover-bg, var(--lr-color-surface))')}
    );
    ${iconHitTarget}
    ${iconCentring}
    display: inline-flex;
    flex: 0 0 auto;
    padding: 0;
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius-xs);
    background: var(--_lr-lv-icon-bg);
    color: var(--lr-color-text-quiet);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }

  [part='prev-match'],
  [part='next-match'] {
    border-color: var(--lr-color-border);
  }

  [part='copy-button'],
  [part='expand-button'] {
    --_lr-lv-icon-bg: transparent;
    border-radius: 0;
  }

  [part='copy-button'][data-copy-state='success'] {
    color: var(--lr-color-success);
  }

  [part='copy-button'][data-copy-state='error'] {
    color: var(--lr-color-danger);
  }

  [part='search-clear']:where(:not(:disabled)):hover,
  [part='prev-match']:where(:not(:disabled)):hover,
  [part='next-match']:where(:not(:disabled)):hover,
  [part='copy-button']:where(:not(:disabled)):hover,
  [part='expand-button']:hover {
    background: var(--_lr-lv-icon-hover-bg);
    color: var(--lr-color-text);
  }

  [part='search-clear']:where(:not(:disabled)):active,
  [part='prev-match']:where(:not(:disabled)):active,
  [part='next-match']:where(:not(:disabled)):active,
  [part='copy-button']:where(:not(:disabled)):active,
  [part='expand-button']:active {
    background: var(--_lr-lv-icon-active-bg);
    color: var(--lr-color-text);
  }

  [part='search-clear']:focus-visible,
  [part='prev-match']:focus-visible,
  [part='next-match']:focus-visible,
  [part='copy-button']:focus-visible,
  [part='expand-button']:focus-visible {
    ${focusRingInsetOffset}
  }

  [part='prev-match']:disabled,
  [part='next-match']:disabled,
  [part='export-button']:disabled {
    ${disabledControl}
  }

  /* Toolbar toggle and action buttons. */
  [part~='regex-toggle'],
  [part~='level-filter'],
  [part~='wrap-toggle'],
  [part~='follow-toggle'],
  [part='export-button'] {
    --_lr-lv-btn-bg: var(--lr-color-surface);
    --_lr-lv-btn-border: var(--lr-color-border);
    --_lr-lv-btn-color: var(--lr-color-text);
    --_lr-lv-btn-hover-bg: var(
      --lr-log-viewer-button-hover-bg,
      ${hoverFill('var(--lr-color-surface)')}
    );
    --_lr-lv-btn-active-bg: var(
      --lr-log-viewer-button-active-bg,
      ${activeFill('var(--lr-log-viewer-button-hover-bg, var(--lr-color-surface))')}
    );
    ${iconHitTarget}
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-2xs);
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--_lr-lv-btn-border);
    border-radius: var(--lr-radius-xs);
    background: var(--_lr-lv-btn-bg);
    color: var(--_lr-lv-btn-color);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-medium);
    line-height: var(--lr-line-height-compact);
    cursor: pointer;
    white-space: nowrap;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }

  [part~='regex-toggle'] {
    border: 0;
    border-inline-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: 0;
    font-family: var(--lr-font-mono);
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part~='regex-toggle-active'],
  [part~='level-filter-active'],
  [part~='wrap-toggle-active'],
  [part~='follow-toggle-active'] {
    ${tintedQuietText}
    --_lr-lv-btn-bg: var(--lr-log-viewer-toggle-active-bg, var(--lr-color-brand-quiet));
    --_lr-lv-btn-border: var(--lr-color-brand);
    --_lr-lv-btn-color: var(--lr-color-text);
    --_lr-lv-btn-hover-bg: ${hoverFill('var(--lr-log-viewer-toggle-active-bg, var(--lr-color-brand-quiet))')};
    --_lr-lv-btn-active-bg: ${activeFill('var(--lr-log-viewer-toggle-active-bg, var(--lr-color-brand-quiet))')};
  }

  [part~='regex-toggle']:where(:not(:disabled)):hover,
  [part~='level-filter']:where(:not(:disabled)):hover,
  [part~='wrap-toggle']:where(:not(:disabled)):hover,
  [part~='follow-toggle']:where(:not(:disabled)):hover,
  [part='export-button']:where(:not(:disabled)):hover {
    background: var(--_lr-lv-btn-hover-bg);
  }

  [part~='regex-toggle']:where(:not(:disabled)):active,
  [part~='level-filter']:where(:not(:disabled)):active,
  [part~='wrap-toggle']:where(:not(:disabled)):active,
  [part~='follow-toggle']:where(:not(:disabled)):active,
  [part='export-button']:where(:not(:disabled)):active {
    background: var(--_lr-lv-btn-active-bg);
  }

  [part~='regex-toggle']:focus-visible,
  [part~='level-filter']:focus-visible,
  [part~='wrap-toggle']:focus-visible,
  [part~='follow-toggle']:focus-visible,
  [part='export-button']:focus-visible {
    ${focusRing}
  }

  [part='level-count'] {
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }

  .level-dot {
    inline-size: var(--lr-size-6px);
    block-size: var(--lr-size-6px);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-neutral);
    flex: 0 0 auto;
  }

  .level-dot[data-level='trace'] {
    background: var(--lr-color-text-quiet);
  }

  .level-dot[data-level='debug'] {
    background: var(--lr-color-neutral);
  }

  .level-dot[data-level='info'] {
    background: var(--lr-color-brand);
  }

  .level-dot[data-level='warn'] {
    background: var(--lr-color-warning);
  }

  .level-dot[data-level='error'],
  .level-dot[data-level='fatal'] {
    background: var(--lr-color-danger);
  }

  .action-icon,
  .warning-icon {
    display: inline-flex;
    flex: 0 0 auto;
    line-height: var(--lr-line-height-none);
  }

  [part='regex-warning'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    margin: 0;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-warning);
    background: var(--lr-color-warning-quiet);
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-xs);
  }

  [part='limit'] {
    ${limitNote}
    margin: 0;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid
      var(--lr-log-viewer-border-color, var(--lr-color-border-subtle));
  }

  [part='viewport-wrap'] {
    position: relative;
    min-inline-size: 0;
  }

  [part='viewport'] {
    block-size: var(--lr-log-viewer-height, var(--lr-size-24rem));
    overflow: auto;
    /* The component keeps the first visible row in place itself; two corrections would add up. */
    overflow-anchor: none;
    min-inline-size: 0;
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-normal);
  }

  [part='list'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 100%;
    inline-size: max-content;
  }

  :host([wrap]) [part='list'] {
    inline-size: 100%;
  }

  .spacer {
    flex: 0 0 auto;
    pointer-events: none;
  }

  [part~='entry'] {
    display: flex;
    flex-direction: column;
    border-block-end: var(--lr-border-width-thin) solid
      var(--lr-log-viewer-row-border-color, var(--lr-color-border-subtle));
    min-inline-size: 0;
  }

  [part='row-header'] {
    display: flex;
    align-items: stretch;
    min-inline-size: 0;
  }

  [part~='row'] {
    --_lr-lv-row-bg: transparent;
    --_lr-lv-row-hover-bg: var(
      --lr-log-viewer-row-hover-bg,
      ${hoverFill('var(--lr-color-surface)')}
    );
    --_lr-lv-row-active-bg: var(
      --lr-log-viewer-row-active-bg,
      ${activeFill('var(--lr-log-viewer-row-hover-bg, var(--lr-color-surface))')}
    );
    ${iconHitTarget}
    flex: 1 1 auto;
    display: flex;
    align-items: flex-start;
    gap: var(--lr-space-2xs);
    min-inline-size: var(--lr-icon-button-size);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: 0;
    border-inline-start: var(--lr-size-3px) solid transparent;
    background: var(--_lr-lv-row-bg);
    color: var(--lr-color-text);
    font: inherit;
    text-align: start;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }

  [part~='row-level-warn'] {
    ${tintedQuietText}
    --_lr-lv-row-bg: var(--lr-log-viewer-warn-row-bg, var(--lr-color-warning-quiet));
    --_lr-lv-row-hover-bg: ${hoverFill('var(--lr-log-viewer-warn-row-bg, var(--lr-color-warning-quiet))')};
    --_lr-lv-row-active-bg: ${activeFill('var(--lr-log-viewer-warn-row-bg, var(--lr-color-warning-quiet))')};
  }

  [part~='row-level-error'],
  [part~='row-level-fatal'] {
    ${tintedQuietText}
    --_lr-lv-row-bg: var(--lr-log-viewer-error-row-bg, var(--lr-color-danger-quiet));
    --_lr-lv-row-hover-bg: ${hoverFill('var(--lr-log-viewer-error-row-bg, var(--lr-color-danger-quiet))')};
    --_lr-lv-row-active-bg: ${activeFill('var(--lr-log-viewer-error-row-bg, var(--lr-color-danger-quiet))')};
  }

  [part~='row-selected'] {
    ${tintedQuietText}
    --_lr-lv-row-bg: var(--lr-log-viewer-row-selected-bg, var(--lr-color-brand-quiet));
    --_lr-lv-row-hover-bg: ${hoverFill('var(--lr-log-viewer-row-selected-bg, var(--lr-color-brand-quiet))')};
    --_lr-lv-row-active-bg: ${activeFill('var(--lr-log-viewer-row-selected-bg, var(--lr-color-brand-quiet))')};
  }

  [part~='row-level-warn'] [part='timestamp'],
  [part~='row-level-warn'] [part='source'],
  [part~='row-level-error'] [part='timestamp'],
  [part~='row-level-error'] [part='source'],
  [part~='row-level-fatal'] [part='timestamp'],
  [part~='row-level-fatal'] [part='source'],
  [part~='row-selected'] [part='timestamp'],
  [part~='row-selected'] [part='source'],
  [part~='row']:hover [part='timestamp'],
  [part~='row']:hover [part='source'] {
    color: var(--lr-color-text);
  }

  [part~='row']:hover {
    ${tintedQuietText}
    background: var(--_lr-lv-row-hover-bg);
  }

  [part~='row']:active {
    background: var(--_lr-lv-row-active-bg);
  }

  [part~='row']:focus-visible {
    ${focusRingInsetOffset}
  }

  [part~='row-match'] {
    border-inline-start-color: var(--lr-color-warning);
  }

  [part~='row-active-match'] {
    border-inline-start-color: var(--lr-color-brand);
  }

  [part='expand-icon'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
    color: var(--lr-color-text-quiet);
    transition: var(--_lr-motion-animation, transform var(--lr-transition-fast));
  }

  [part='expand-icon'].expanded {
    transform: rotate(90deg);
  }

  :host(:dir(rtl)) [part='expand-icon']:not(.expanded) {
    transform: scaleX(-1);
  }

  /* The disclosure fills the row's padding, so its hit area adds no height. */
  [part='expand-button'],
  .expand-spacer {
    flex: 0 0 auto;
    margin-inline-start: calc(-1 * var(--lr-space-xs));
  }

  [part='expand-button'] {
    margin-block: calc(-1 * var(--lr-space-xs));
  }

  .expand-spacer {
    inline-size: var(--lr-icon-button-size);
  }

  .row-content {
    flex: 1 1 auto;
    display: flex;
    align-items: baseline;
    gap: var(--lr-space-2xs) var(--lr-space-xs);
    min-inline-size: 0;
    margin-block: auto;
  }

  :host([wrap]) .row-content {
    flex-basis: 0;
    flex-wrap: wrap;
  }

  [part='timestamp'] {
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    white-space: nowrap;
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part~='level'] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    padding: 0 var(--lr-space-xs);
    border-radius: var(--lr-radius-xs);
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
    text-transform: uppercase;
    white-space: nowrap;
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text-quiet);
  }

  [part~='level-info'] {
    background: var(--lr-color-brand-quiet);
    color: var(--lr-color-text);
  }

  [part~='level-warn'] {
    background: var(--lr-color-warning-quiet);
    color: var(--lr-color-text);
  }

  [part~='level-error'] {
    background: var(--lr-color-danger-quiet);
    color: var(--lr-color-text);
  }

  [part~='level-fatal'] {
    background: var(--lr-color-danger);
    color: var(--lr-color-on-danger);
  }

  [part='source'] {
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
    font-weight: var(--lr-font-weight-medium);
    white-space: nowrap;
  }

  :host([wrap]) [part='source'] {
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: 50%;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  [part='note'] {
    flex: 0 0 auto;
    padding: 0 var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    color: var(--lr-color-text);
    font-family: var(--lr-font);
    font-size: var(--lr-font-size-xs);
    white-space: nowrap;
  }

  :host([wrap]) [part='note'] {
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: 50%;
    white-space: normal;
    overflow-wrap: break-word;
  }

  [part='message'] {
    flex: 1 1 auto;
    white-space: pre;
    cursor: text;
  }

  /* A message without this much room beside the other facts starts on its own line. */
  :host([wrap]) [part='message'] {
    flex-basis: var(--lr-size-12rem);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    min-inline-size: 0;
  }

  [part~='match'] {
    background: var(--lr-color-warning-quiet);
    color: var(--lr-color-text);
    border-radius: var(--lr-radius-xs);
    padding-inline: var(--lr-size-1px);
  }

  [part~='match-active'] {
    background: var(--lr-color-brand);
    color: var(--lr-color-on-brand);
  }

  [part='detail'] {
    padding: var(--lr-space-xs) var(--lr-space-m) var(--lr-space-s);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    background: var(--lr-color-surface-raised);
    overflow-x: auto;
    min-inline-size: 0;
  }

  [part='fields-table'] {
    inline-size: 100%;
    border-collapse: collapse;
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-xs);
  }

  [part='field-row'] {
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }

  [part='field-row']:last-child {
    border-block-end: 0;
  }

  [part='field-key'] {
    padding-block: var(--lr-space-2xs);
    padding-inline-end: var(--lr-space-s);
    padding-inline-start: calc(var(--_lr-log-field-depth, 0) * var(--lr-space-l));
    text-align: start;
    vertical-align: top;
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text-quiet);
    white-space: nowrap;
  }

  [part='field-value'] {
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    text-align: start;
    vertical-align: top;
    color: var(--lr-color-text);
    overflow-wrap: anywhere;
  }

  [part='field-value'][data-value-type='string'] {
    white-space: pre-wrap;
  }

  [part='field-value'][data-value-type='null'],
  [part='field-value'][data-value-type='undefined'],
  [part='field-value'][data-value-type='circular'],
  [part='field-value'][data-value-type='truncated'] {
    color: var(--lr-color-text-quiet);
    font-style: italic;
  }

  [part='field-value-truncated'] {
    display: block;
    color: var(--lr-color-text-quiet);
    font-family: var(--lr-font);
    font-style: italic;
  }

  [part='fields-truncated'] {
    margin: var(--lr-space-xs) 0 0;
    color: var(--lr-color-text-quiet);
    font-family: var(--lr-font);
    font-size: var(--lr-font-size-xs);
  }

  [part='empty'] {
    display: flex;
    align-items: center;
    justify-content: center;
    min-block-size: var(--lr-size-10rem);
    padding: var(--lr-space-l);
    color: var(--lr-color-text-quiet);
    font-family: var(--lr-font);
    font-size: var(--lr-font-size-sm);
    text-align: center;
  }

  [part='jump-to-latest'] {
    --_lr-lv-jump-bg: var(--lr-log-viewer-jump-bg, var(--lr-color-brand));
    --_lr-lv-jump-hover-bg: var(
      --lr-log-viewer-jump-hover-bg,
      ${hoverFill('var(--lr-log-viewer-jump-bg, var(--lr-color-brand))')}
    );
    --_lr-lv-jump-active-bg: var(
      --lr-log-viewer-jump-active-bg,
      ${activeFill('var(--lr-log-viewer-jump-hover-bg, var(--lr-color-brand))')}
    );
    ${iconHitTarget}
    position: absolute;
    inset-block-end: var(--lr-space-s);
    inset-inline-end: var(--lr-space-s);
    z-index: var(--lr-layer-content);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: var(--lr-space-xs) var(--lr-space-m);
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius-pill);
    background: var(--_lr-lv-jump-bg);
    color: var(--lr-color-on-brand);
    font-family: var(--lr-font);
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
    box-shadow: var(--lr-shadow-m);
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }

  [part='jump-to-latest']:hover {
    background: var(--_lr-lv-jump-hover-bg);
  }

  [part='jump-to-latest']:active {
    background: var(--_lr-lv-jump-active-bg);
  }

  [part='jump-to-latest']:focus-visible {
    ${focusRing}
  }

  @container ${mediumContainerQuery} {
    [part='toolbar'] {
      padding: var(--lr-space-xs);
    }

    [part='search-group'] {
      flex-basis: 100%;
    }

    [part='actions'] {
      margin-inline-start: 0;
    }

    [part~='row'] {
      padding-inline: var(--lr-space-xs);
    }

    :host([wrap]) [part='source'],
    :host([wrap]) [part='note'] {
      max-inline-size: 100%;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='expand-icon'],
    [part='search-clear'],
    [part='prev-match'],
    [part='next-match'],
    [part='copy-button'],
    [part='expand-button'],
    [part~='regex-toggle'],
    [part~='level-filter'],
    [part~='wrap-toggle'],
    [part~='follow-toggle'],
    [part='export-button'],
    [part~='row'],
    [part='jump-to-latest'] {
      transition: none;
    }
  }

  @media (forced-colors: active) {
    [part='base'],
    [part='search-group'],
    [part~='level'],
    [part='detail'],
    [part='jump-to-latest'] {
      border-color: CanvasText;
    }

    [part~='regex-toggle-active'],
    [part~='level-filter-active'],
    [part~='wrap-toggle-active'],
    [part~='follow-toggle-active'],
    [part~='match-active'] {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    [part~='regex-toggle-active']:not(:focus-visible),
    [part~='level-filter-active']:not(:focus-visible),
    [part~='wrap-toggle-active']:not(:focus-visible),
    [part~='follow-toggle-active']:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }

    [part~='regex-toggle-active']:focus-visible,
    [part~='level-filter-active']:focus-visible,
    [part~='wrap-toggle-active']:focus-visible,
    [part~='follow-toggle-active']:focus-visible {
      outline-color: HighlightText;
    }

    [part~='regex-toggle']:where(:not(:disabled)):hover,
    [part~='level-filter']:where(:not(:disabled)):hover,
    [part~='wrap-toggle']:where(:not(:disabled)):hover,
    [part~='follow-toggle']:where(:not(:disabled)):hover,
    [part='export-button']:where(:not(:disabled)):hover,
    [part='search-clear']:where(:not(:disabled)):hover,
    [part='prev-match']:where(:not(:disabled)):hover,
    [part='next-match']:where(:not(:disabled)):hover,
    [part='copy-button']:where(:not(:disabled)):hover,
    [part='expand-button']:hover,
    [part='jump-to-latest']:hover {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    [part~='regex-toggle']:where(:not(:disabled)):active,
    [part~='level-filter']:where(:not(:disabled)):active,
    [part~='wrap-toggle']:where(:not(:disabled)):active,
    [part~='follow-toggle']:where(:not(:disabled)):active,
    [part='export-button']:where(:not(:disabled)):active,
    [part='search-clear']:where(:not(:disabled)):active,
    [part='prev-match']:where(:not(:disabled)):active,
    [part='next-match']:where(:not(:disabled)):active,
    [part='copy-button']:where(:not(:disabled)):active,
    [part='expand-button']:active,
    [part='jump-to-latest']:active {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
      border-color: HighlightText;
    }

    [part~='level-filter-active'] [part='level-count'],
    [part~='level-filter']:where(:not(:disabled)):is(:hover, :active) [part='level-count'],
    [part='expand-button']:is(:hover, :active) [part='expand-icon'] {
      color: HighlightText;
    }

    [part~='level-filter-active'] .level-dot,
    [part~='level-filter']:where(:not(:disabled)):is(:hover, :active) .level-dot {
      background: HighlightText;
    }

    /* Outlined, not filled: a fill would hide the reader's text selection. */
    [part~='row']:hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }

    [part~='row-selected']:not(:focus-visible),
    [part~='row']:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }

    [part~='row-match'] {
      border-inline-start: var(--lr-size-3px) dashed CanvasText;
    }

    [part~='row-active-match'] {
      border-inline-start: var(--lr-size-3px) solid Highlight;
    }

    [part~='match'] {
      outline: var(--lr-border-width-thin) solid CanvasText;
    }

    [part='prev-match']:disabled,
    [part='next-match']:disabled,
    [part='export-button']:disabled {
      background: Canvas;
      color: GrayText;
      border-color: GrayText;
      opacity: 1;
    }
  }
`;
