import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { blockHost, plainFrameBase } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  /* Card chrome behind inline var() fallbacks, same convention as the dense size tier below. The
     background fallback is transparent, which is what this card has always painted -- it takes
     the surface it sits on -- so an unset card renders unchanged while a consumer can now give it
     its own fill without a ::part(base) override. */
  [part='base'] {
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
    border: var(--lr-border-width-thin) solid
      var(--lr-commit-card-border-color, var(--lr-color-border-subtle));
    border-radius: var(--lr-commit-card-radius, var(--lr-radius-container));
    background: var(--lr-commit-card-bg, transparent);
    padding: var(--lr-space-m);
  }
  /* no-hover-state: programmatic focus-repair target */
  [part='base']:focus-visible {
    ${focusRing}
  }
  /* Density escape -- same convention as lr-agent-run's dense size tier. The tuned value sits behind an
     inline var() fallback, not a :host declaration, which every instance would re-declare and so
     shadow any ancestor value; the fallback is the pre-existing value, so an unset card renders
     unchanged. */
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='base'] {
    padding: var(--lr-commit-card-compact-padding, var(--lr-space-s));
  }
  /* MUST stay after the dense size rule: both selectors are :host(x) [part='base'] at equal
     specificity, so source order alone decides the padding when a card is both dense and
     frame="plain". plain is the stronger statement -- no chrome at all -- so it goes last.

     background: transparent is NOT redundant with the hook's transparent fallback above: it is
     what makes plain mean the same thing here as on every sibling card. Without it a consumer who
     sets --lr-commit-card-bg still gets a filled "plain" card, while lr-activity-feed,
     lr-agent-run, lr-result-card, lr-stack-trace, lr-task-list, lr-terminal, lr-thinking-panel and
     lr-chat-composer all drop the fill. */
  :host([frame='plain']) [part='base'] {
    ${plainFrameBase}
  }
  [part='subject'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='body'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    color: var(--lr-color-text-quiet);
    margin-block-start: var(--lr-space-xs);
    font-size: var(--lr-font-size-sm);
  }
  [part='meta'] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
    align-items: center;
    margin-block-start: var(--lr-space-xs);
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  [part='hash'] {
    font-family: var(--lr-font-mono);
  }
  [part='author'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  [part='additions'],
  [part='file-additions'] {
    color: var(--lr-color-success);
  }
  [part='deletions'],
  [part='file-deletions'] {
    color: var(--lr-color-danger);
  }
  [part='files-toggle'] {
    font: inherit;
    font-size: var(--lr-font-size-xs);
    background: none;
    border: none;
    color: var(--lr-color-brand);
    cursor: pointer;
    padding: var(--lr-space-xs) var(--lr-space-xs);
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  /* Pressed, here and on [part='file'] below, pushes the hovered tint a
     further --lr-color-mix-active toward --lr-color-mix-partner, which follows the text colour, so
     it reads as a distinctly deeper step than hover in both themes. */
  [part='files-toggle']:hover {
    background: var(--lr-color-brand-quiet);
  }
  [part='files-toggle']:active {
    background: ${activeFill('var(--lr-color-brand-quiet)')};
  }
  [part='files-toggle']:focus-visible {
    ${focusRing}
  }
  [part='file'] {
    box-sizing: border-box;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--lr-space-s);
    inline-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
    background: none;
    border: none;
    color: var(--lr-color-text);
    font: inherit;
    font-family: var(--lr-font-mono);
    text-align: start;
    cursor: pointer;
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  [part='file-path'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  .file-stats {
    flex: 0 0 auto;
    white-space: nowrap;
  }
  [part='file']:hover {
    background: var(--lr-color-brand-quiet);
  }
  [part='file']:active {
    background: ${activeFill('var(--lr-color-brand-quiet)')};
  }
  [part='file']:focus-visible {
    ${focusRing}
  }
  /* [data-agent-action] outranks the shared action sheet's font: inherit, which is adopted later. */
  [part='copy-button'][data-agent-action] {
    font-size: var(--lr-font-size-xs);
    --_lr-agent-action-fill: transparent;
    --_lr-agent-action-hover-base: var(--lr-color-brand-quiet);
    --_lr-agent-action-radius: var(--lr-radius-xs);
    --_lr-agent-action-padding-inline: var(--lr-space-xs);
  }
  [part='limit'] { margin: var(--lr-space-s) 0 0; color: var(--lr-color-text-quiet); }
  ${forcedColorsInteractiveOutline("[part='files-toggle']:not(:disabled), [part='file']:not(:disabled), [part='copy-button']:not(:disabled)")}
`;
