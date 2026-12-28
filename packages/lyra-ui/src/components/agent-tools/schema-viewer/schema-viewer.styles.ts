import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, hoverFill } from '../../../internal/interactive-control.styles.js';
import { containerHost, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host { ${containerHost} }
  ul { display: flex; flex-direction: column; gap: var(--lr-space-xs); margin: 0; padding-inline-start: 0; list-style: none; }
  [part='tree'] { padding-inline-start: 0; }
  [part~='node'] {
    --_lr-schema-indent: min(
      calc(var(--_lr-schema-depth, 0) * var(--lr-space-s)),
      var(--lr-json-schema-viewer-max-indent, var(--lr-size-12rem))
    );
    min-inline-size: 0;
    border-inline-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    padding-inline-start: 0;
  }
  [part~='node'] > :not(ul:not([part='constraints'])) {
    margin-inline-start: var(--_lr-schema-indent);
    max-inline-size: calc(100% - var(--_lr-schema-indent));
  }
  [part~='node-selected'] {
    border-inline-start-color: var(--lr-json-schema-viewer-selected-border-color, var(--lr-color-brand));
  }
  [part='node-trigger'] {
    --_lr-schema-trigger-selected-bg: var(--lr-json-schema-viewer-selected-bg, var(--lr-color-brand-quiet));
    display: flex; flex-wrap: wrap; gap: var(--lr-space-xs); align-items: center; inline-size: 100%; min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-xs); border: 0; border-radius: var(--lr-radius); background: transparent; color: var(--lr-color-text); font: inherit; text-align: start; cursor: pointer;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  [part='node-trigger']:hover { background: var(--lr-color-surface-raised); }
  /* Pressed pushes the hovered tint a further --lr-color-mix-active toward
     --lr-color-mix-partner, which follows the text colour, so it reads as a distinctly deeper
     step than hover in either theme. */
  [part='node-trigger']:active {
    background: ${activeFill('var(--lr-color-surface-raised)')};
  }
  [part='node-trigger']:where([aria-pressed='true']) { background: var(--_lr-schema-trigger-selected-bg); }
  [part='node-trigger']:where([aria-pressed='true']):hover { background: ${hoverFill('var(--_lr-schema-trigger-selected-bg)')}; }
  [part='node-trigger']:where([aria-pressed='true']):active { background: ${activeFill('var(--_lr-schema-trigger-selected-bg)')}; }
  ${forcedColorsPart("[part='node-trigger'][aria-pressed='true']")}
  ${forcedColorsInteractiveOutline("[part='node-trigger']:not([aria-pressed='true'])")}
  [part='node-trigger']:focus-visible { ${focusRing} }
  [part='name'] { min-inline-size: 0; overflow-wrap: break-word; }
  [part='description'], [part='issue'] { margin: var(--lr-space-2xs) var(--lr-space-xs); font-size: var(--lr-font-size-sm); overflow-wrap: break-word; }
  [part='description'] { color: var(--lr-color-text-quiet); }
  [part='description'] > [part='name'] { color: var(--lr-color-text); }
  [part='issue-path'] { font-family: var(--lr-font-mono); overflow-wrap: anywhere; }
  [part='issue'] {
    padding: var(--lr-space-xs);
    border-inline-start: var(--lr-border-width-thick) solid
      var(--lr-json-schema-viewer-error-border-color, var(--lr-color-danger));
    background: var(--lr-json-schema-viewer-error-bg, var(--lr-color-danger-quiet));
  }
  [part='issue'][data-severity='warning'] {
    border-inline-start-style: dashed;
    border-inline-start-color: var(--lr-json-schema-viewer-warning-border-color, var(--lr-color-warning));
    background: var(--lr-json-schema-viewer-warning-bg, var(--lr-color-warning-quiet));
  }
  [part='issue'][data-severity='info'] {
    border-inline-start-style: dotted;
    border-inline-start-color: var(--lr-json-schema-viewer-info-border-color, var(--lr-color-brand));
    background: var(--lr-json-schema-viewer-info-bg, var(--lr-color-brand-quiet));
  }
  [part='constraints'] { display: flex; flex-flow: row wrap; gap: var(--lr-space-xs); padding: var(--lr-space-xs); color: var(--lr-color-text-quiet); font-family: var(--lr-font-mono); font-size: var(--lr-font-size-xs); }
  [part='constraints'] > li { min-inline-size: 0; max-inline-size: 100%; overflow-wrap: anywhere; white-space: pre-wrap; }
  [part='omitted-keywords'],
  [part='depth-limit'] {
    margin: var(--lr-space-2xs) var(--lr-space-xs);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    overflow-wrap: anywhere;
  }
  @container ${compactContainerQuery} {
    [part~='node'] {
      --_lr-schema-indent: min(
        calc(var(--_lr-schema-depth, 0) * var(--lr-space-xs)),
        var(--lr-json-schema-viewer-max-indent, var(--lr-size-12rem))
      );
    }
  }
  [part='limit'],
  [part='issue-limit'],
  [part='incomplete'] {
    ${noticeText}
  }
`;
