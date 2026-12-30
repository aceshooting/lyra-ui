import { activeFill, focusRing, focusRingInset, focusRingInsetOffset, focusRingOffsetInset, focusRingOutline } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { containerHost, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${containerHost}
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~='actions'],
  [part~='cancel'],
  [part~='retry'],
  [part~='run'],
  [part~='run-row'],
  [part~='run-trigger'] {
    --_lr-sp-bg: var(--lr-subagent-panel-bg, var(--lr-color-surface));
    --_lr-sp-border: var(--lr-subagent-panel-border-color, var(--lr-color-border));
    --_lr-sp-active-bg: ${activeFill('var(--lr-subagent-panel-hover-bg, var(--lr-color-surface-raised))')};
  }
  [part='list'], .navigation-children { display: flex; flex-direction: column; gap: var(--lr-space-xs); margin: 0; padding: 0; list-style: none; }
  .navigation-children { margin-block-start: var(--lr-space-xs); }
  [part='run-row'].navigation-row { align-items: center; gap: var(--lr-space-xs); padding: var(--lr-space-s); background: var(--_lr-sp-bg); }
  [part='run-link'] { display: inline-flex; align-items: center; justify-self: start; min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size); max-inline-size: 100%; color: var(--lr-color-brand); }
  [part='run-link']:hover { text-decoration-thickness: var(--lr-border-width-thick); }
  [part='run-link']:active { color: var(--lr-color-text); }
  [part='run-link']:focus-visible { ${focusRingInsetOffset} }
  [part='detail'] { grid-column: 1 / -1; overflow-wrap: anywhere; }
  /* Run-row chrome behind private :host aliases, same convention as the dense size tier below:
     each fallback is the pre-existing token, so an unset panel paints exactly as before while a
     transcript can retune every nested run row without a ::part(run) override. */
  /* Reserve room for the row even when its logical nesting outgrows the panel. Descendant
     controls query the remaining row allocation rather than the unindented panel width. */
  [part~='run'] { margin-inline-start: min(calc(var(--lr-subagent-depth, 0) * var(--lr-space-l)), max(0px, calc(100% - var(--lr-size-12rem)))); container-type: inline-size; contain-intrinsic-inline-size: var(--lr-size-12rem); border: var(--lr-border-width-thin) solid var(--_lr-sp-border); border-radius: var(--lr-subagent-panel-radius, var(--lr-radius)); overflow: hidden; }
  [part~='run-selected'] {
    border-color: var(--lr-subagent-panel-selected-border-color, var(--lr-color-brand));
  }
  [part='run-row'] { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
  [part='run-trigger'] {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--lr-space-xs); min-inline-size: 0; min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-s); border: 0; background: var(--_lr-sp-bg); color: var(--lr-color-text); font: inherit; text-align: start; cursor: pointer;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  /* Hover carries its own hook rather than the resting one: a transcript that retunes the resting
     fill to a dark surface would otherwise flash the stock light --lr-color-surface-raised on
     hover, so the resting hook could not be used coherently on its own. The fallback is the
     pre-existing token, so an unretuned panel paints exactly as before. */
  [part='run-trigger']:hover {
    background: var(--lr-subagent-panel-hover-bg, var(--lr-color-surface-raised));
  }
  /* Pressed is the hover tint pushed a further --lr-color-mix-active toward --lr-color-mix-partner,
     which follows the text colour -- a distinctly deeper step in both light and dark themes. It
     mixes from the hover hook, not the raw token, so a retuned hover keeps its deeper press. */
  [part='run-trigger']:active {
    background: var(--_lr-sp-active-bg);
  }
  [part='run-trigger']:focus-visible { ${focusRingInsetOffset} }
  [part='label'], [part='task'], [part='model'] { min-inline-size: 0; overflow-wrap: break-word; }
  :host([truncate]) [part='label'] { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  [part='task'], [part='model'] { grid-column: 1 / -1; color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm); }
  [part='progress'] {
    grid-column: 1 / -1;
    block-size: var(--lr-size-0-25rem);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-subagent-panel-progress-track, var(--lr-color-border));
    overflow: hidden;
  }
  [part='progress'] > span {
    display: block;
    block-size: 100%;
    background: var(--lr-subagent-panel-progress-fill, var(--lr-color-brand));
  }
  [part='actions'] { display: flex; }
  [part='cancel'], [part='retry'] {
    --_lr-agent-action-fill: var(--_lr-sp-bg);
    --_lr-agent-action-hover-base: var(--lr-subagent-panel-hover-bg, var(--lr-color-surface-raised));
    --_lr-agent-action-separator-color: var(--_lr-sp-border);
    --_lr-agent-action-padding-inline: var(--lr-space-xs);
  }
  [part='cancel'] { display: inline-flex; ${iconCentring} }
  /* The same hover fill as the row beside them; the shared action would mix it once more. */
  button[data-agent-action]:is([part='cancel'], [part='retry']):where(:not(:disabled, :active)):hover {
    background: var(--lr-button-hover-bg, var(--lr-subagent-panel-hover-bg, var(--lr-color-surface-raised)));
  }
  /* Density escape -- same convention as lr-task-list/lr-stack-trace/lr-thinking-panel/
     lr-terminal's dense size tier. Values sit behind inline var() fallbacks, not :host declarations that
     every instance re-declares and so shadows an ancestor value, so a transcript can retune every
     embedded panel at once. */
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) :is(.navigation-row, [part='run-trigger']) {
    padding: var(--lr-subagent-panel-compact-trigger-padding, var(--lr-space-2xs) var(--lr-space-s));
    gap: var(--lr-subagent-panel-compact-trigger-gap, var(--lr-space-2xs));
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='task'], :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='model'] {
    font-size: var(--lr-subagent-panel-compact-font-size, var(--lr-font-size-2xs));
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='cancel'], :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='retry'] {
    padding: var(--lr-subagent-panel-compact-action-padding, var(--lr-space-2xs));
  }
  /* Chrome escape -- same convention as siblings' frame="plain": drops each run row's own
     border/radius so a panel nested in a container that already draws a border (a message
     bubble, an agent-run panel) doesn't double it. */
  :host([frame="plain"]) [part~='run'] {
    border: 0;
    border-radius: 0;
  }
  /* With the frame gone the border-colour cue for the selected run would vanish with it, so the
     selected row keeps an inline-start rule in the same token. Logical, so it mirrors under RTL.
     MUST stay after the plain rule above: both are equal-specificity. */
  :host([frame="plain"]) [part~='run-selected'] {
    border-inline-start: var(--lr-border-width-thick) solid var(--lr-subagent-panel-selected-border-color, var(--lr-color-brand));
  }
  /* no-hover-state: the run row is a roving-focus treeitem that only takes focus from the keyboard
     or by script; its pointer target is [part='run-trigger'], which carries the hover. Inset so the
     row's own overflow clip and the list gap never cut the ring. */
  [part~='run']:focus-visible {
    ${focusRingInset}
  }
  /* no-hover-state: the empty state takes focus only by script when the last run goes away. */
  [part='empty']:focus-visible {
    ${focusRing}
  }
  [part='limit'] {
    ${noticeText}
  }
  /* Density escape -- same convention as lr-task-list/lr-stack-trace/lr-thinking-panel/
     lr-terminal's dense size tier. Values sit behind inline var() fallbacks, not :host declarations that
     every instance re-declares and so shadows an ancestor value, so a transcript can retune every
     embedded panel at once. */
  @container ${compactContainerQuery} {
    [part~='run'] { margin-inline-start: min(calc(var(--lr-subagent-depth, 0) * var(--lr-space-s)), max(0px, calc(100% - var(--lr-size-12rem)))); }
    [part='run-trigger'] {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
    }
    [part='run-trigger'] > [part='label'] { flex: 1 0 auto; max-inline-size: 100%; }
    /* Shares the first line with the status, which moves down only when fewer characters would show. */
    :host([truncate]) [part='run-trigger'] > [part='label'] { flex: 1 1 var(--lr-size-6ch); }
    [part='run-trigger'] > [part='status'] { flex: 0 0 auto; }
    [part='run-trigger'] > :is([part='task'], [part='model']) { flex: 1 0 100%; max-inline-size: 100%; }
    [part='status'] { justify-self: start; min-inline-size: 0; max-inline-size: 100%; }
    [part='run-row'] { grid-template-columns: minmax(0, 1fr); }
    :host([truncate]) [part='run-row'].navigation-row { grid-template-columns: minmax(0, 1fr) auto; }
    [part='actions']:has(> button) {
      background: var(--_lr-sp-bg);
      border-block-start: var(--lr-border-width-thin) solid var(--_lr-sp-border);
    }
    [part='actions'] > button:is([part='cancel'], [part='retry']) {
      border-inline-start: 0;
      --_lr-agent-action-padding-inline: var(--lr-space-s);
    }
    [part='actions'] > button:is([part='cancel'], [part='retry']) + button {
      border-inline-start: var(--lr-border-width-thin) solid var(--_lr-sp-border);
    }
  }

  ${forcedColorsInteractiveOutline("[part='run-trigger']")}
  @media (forced-colors: active) {
    [part~='run-selected'] {
      ${focusRingOutline('Highlight')}
      ${focusRingOffsetInset}
    }
    [part='progress'] > span {
      forced-color-adjust: none;
      background: Highlight;
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    [part='progress'] {
      background: Canvas;
      outline: var(--lr-border-width-thin) solid CanvasText;
    }
  }
`;
