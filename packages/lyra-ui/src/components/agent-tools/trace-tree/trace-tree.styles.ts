import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRingInset, focusRingInsetOffset, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { mediumContainerQuery, tightContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { containerHost, limitNote } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  /* Provider rows answer the same hover and press tokens as the built-in rows. */
  [part~='source-row'] {
    --_source-row-hover-fill: var(--lr-trace-tree-row-hover-bg);
    --_source-row-active-fill: var(--lr-trace-tree-row-pressed-bg, ${activeFill('var(--lr-trace-tree-row-hover-bg)')});
    padding-inline-start: min(
      calc(var(--source-depth) * var(--lr-space-m)),
      var(--lr-trace-tree-max-indent, var(--lr-size-12rem))
    );
  }
  [part~='source-label'] { flex: 1; }
  [part~='source-row']:where([data-active]) {
    --_source-row-fill: var(--lr-trace-tree-row-active-bg, var(--lr-color-brand-quiet));
    --_source-row-hover-fill: initial;
    --_source-row-active-fill: initial;
    color: var(--lr-trace-tree-row-active-color, var(--lr-color-text));
  }
  .source-span {
    display: flex; align-items: center; flex-wrap: wrap; gap: var(--lr-space-xs);
    min-inline-size: 0; inline-size: 100%; padding-block: var(--lr-space-xs);
  }
  .source-span [part='name'] { flex: 1; min-inline-size: var(--lr-size-4rem); }
  .source-span [part='detail']:empty { display: none; }
  .source-span [part='bar-track'] { inline-size: var(--_lr-trace-tree-bar-column); }
  .source-span:where([data-active]) { color: var(--lr-trace-tree-row-active-color, var(--lr-color-text)); }

  :host {
    ${containerHost}
    --_lr-trace-tree-detail-column: minmax(0, 0.75fr);
    --_lr-trace-tree-bar-column: var(--lr-size-6rem);
    --_lr-trace-tree-tokens-in-column: ;
    --_lr-trace-tree-tokens-out-column: ;
    --_lr-trace-tree-cost-column: ;
  }

  [part='base'][data-empty-detail] {
    --_lr-trace-tree-detail-column: ;
  }

  :host([without-bars]) {
    --_lr-trace-tree-bar-column: ;
  }

  :host([with-tokens]) {
    --_lr-trace-tree-tokens-in-column: var(--lr-size-3-5rem);
    --_lr-trace-tree-tokens-out-column: var(--lr-size-3-5rem);
  }

  :host([with-cost]) {
    --_lr-trace-tree-cost-column: var(--lr-size-3-5rem);
  }

  :host([frame='card']) [part~='base'] {
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
  }

  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='row'],
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='header'],
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) .source-span { padding-block: var(--lr-space-2xs); }

  [part='base'] {
    display: grid;
    column-gap: var(--lr-space-xs);
    overflow-x: auto;
    overflow-y: hidden;
    font: inherit;
    color: var(--lr-color-text);
  }

  [part='base'] {
    grid-template-columns:
      var(--lr-icon-button-size)
      var(--lr-size-1em)
      minmax(var(--lr-size-4rem), 1fr)
      var(--_lr-trace-tree-detail-column)
      max-content
      var(--_lr-trace-tree-bar-column)
      var(--lr-size-3-5rem)
      var(--_lr-trace-tree-tokens-in-column)
      var(--_lr-trace-tree-tokens-out-column)
      var(--_lr-trace-tree-cost-column);
  }
  [part='base'] > * {
    grid-column: 1 / -1;
  }
  /* Replaced rows would otherwise move the native scroll anchor, and the view, to the end. */
  [part='base']:has(> .virtual-spacer) {
    overflow-anchor: none;
  }
  .virtual-spacer {
    grid-column: 1 / -1;
    pointer-events: none;
  }
  [part='header'],
  [part='row'] {
    display: grid;
    grid-template-columns: subgrid;
    align-items: center;
    gap: var(--lr-space-xs);
    padding-block: var(--lr-space-xs);
    padding-inline-end: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    box-sizing: border-box;
  }

  [part='header'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }

  [part='row'] {
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='row']:hover {
    background: var(--lr-trace-tree-row-hover-bg, var(--lr-color-surface-raised));
  }
  [part='row']:focus-visible {
    ${focusRingInset}
  }
  [part='row'][data-active] {
    background: var(--lr-trace-tree-row-active-bg, var(--lr-color-brand-quiet));
  }
  /* The selected row needs its own hover step: plain [part='row']:hover above is (0,2,0), exactly
     what [part='row'][data-active] scores, and the active rule wins that tie on source order, so
     without this the selected row goes dead under the pointer. :where() keeps the state qualifier
     out of the specificity count, so this stays (0,2,0) and the ordering below still hands :active
     the press. Mixed from the active fill, not the plain-row hover fill, so a retinted
     --lr-trace-tree-row-active-bg carries into the hover step; same pattern as lr-tree-item. */
  [part='row']:where([data-active]):hover {
    background: ${hoverFill('var(--lr-trace-tree-row-active-bg, var(--lr-color-brand-quiet))')};
  }
  /* The row is the click target -- it selects a span, while the nested [part='toggle'] only expands
     it. Mixing the hovered tint a further --lr-color-mix-active toward --lr-color-mix-partner keeps
     it a deeper step than hover in both themes. Must stay after the [data-active] rule and its
     hover companion: all three are (0,2,0), so source order alone decides whether pressing the
     already-selected row shows any feedback. */
  [part='row']:active {
    background: var(--lr-trace-tree-row-pressed-bg, ${activeFill('var(--lr-trace-tree-row-hover-bg, var(--lr-color-surface-raised))')});
  }
  /* Pressing the active row mixes from the active fill, not the plain-row surface, so it never reads
     as deselected mid-click. :where() keeps it (0,2,0); MUST stay after the plain :active rule. */
  [part='row']:where([data-active]):active {
    background: ${activeFill('var(--lr-trace-tree-row-active-bg, var(--lr-color-brand-quiet))')};
  }

  /* text-quiet against brand-quiet lands at ~4.17:1 against the currently shipped default tokens,
     just under the WCAG AA 4.5:1 floor for normal-size text (recompute from
     internal/tokens/palette.styles.ts's ramp hexes if retheming -- this ratio moves with every
     ramp revision, most recently the 2026-08-01 OKLCH rewrite), though it passes against the plain
     non-active row background. Darkening the active tint would make it worse -- every failing
     foreground here is dark text -- so raise the foreground to full strength once the row is
     active, as lr-conversation-item does. --lr-color-text flips with the color scheme, so contrast
     rises in both. [data-status='pending'] is included because its color *is*
     --lr-color-text-quiet; the other statuses keep their semantic hue -- see the mix below. */
  /* The row tint transitions, so the text it lifts must transition with it: otherwise a row that
     just lost [data-active] snaps back to the quiet text while its tint is still fading out, and
     sits under the AA floor for the length of the fade. Same timing token, so both endpoints of
     every frame stay a valid pairing in either direction. */
  :is([part='detail'], [part='duration'], [part='tokens-in'], [part='tokens-out'], [part='cost'], [part='status-text']) {
    ${interactiveTransition}
  }
  :is([part='row'], [part~='source-row'])[data-active]
    :is([part='detail'], [part='duration'], [part='tokens-in'], [part='tokens-out'], [part='cost']),
  :is([part='row'], [part~='source-row'])[data-active]
    [part='status-text']:is([data-status='pending'], [data-status='incomplete'], [data-status='unknown']) {
    color: var(--lr-trace-tree-row-active-color, var(--lr-color-text));
  }

  /* The semantic status labels keep their hue on the active row -- hue is the fastest scan signal in
     a trace list -- but are pulled 25% toward the text color to clear the same AA floor. Against
     the currently shipped default tokens every tone already clears 4.5:1 unmixed and the mix pushes
     it a further full point or more above the floor in both color schemes (recompute from
     internal/tokens/palette.styles.ts's ramp hexes if retheming -- the exact ratio moves with every
     ramp revision, so no specific number is pinned here). Applied to every tone, not just whichever
     is nearest the floor at any given palette revision: retheming one --lr-color-* moves that
     ratio, so a per-status carve-out would silently re-break. --lr-color-text flips with the
     scheme, so one declaration darkens in light mode and lightens in dark. Scoped to
     [part='status-text'] rather than redefining the tokens inside the active row, which would
     re-point a consumer's own token override and drag [part='bar'] along with it. */
  :is([part='row'], [part~='source-row'])[data-active] [part='status-text'][data-status='success'] {
    color: color-mix(
      in srgb,
      var(--lr-trace-tree-success-color, var(--lr-color-success)) 75%,
      var(--lr-trace-tree-row-active-color, var(--lr-color-text))
    );
  }
  :is([part='row'], [part~='source-row'])[data-active] [part='status-text'][data-status='error'] {
    color: color-mix(
      in srgb,
      var(--lr-trace-tree-error-color, var(--lr-color-danger)) 75%,
      var(--lr-trace-tree-row-active-color, var(--lr-color-text))
    );
  }
  :is([part='row'], [part~='source-row'])[data-active] [part='status-text'][data-status='denied'] {
    color: color-mix(
      in srgb,
      var(--lr-trace-tree-denied-color, var(--lr-color-warning)) 75%,
      var(--lr-trace-tree-row-active-color, var(--lr-color-text))
    );
  }
  :is([part='row'], [part~='source-row'])[data-active] [part='status-text'][data-status='running'] {
    color: color-mix(
      in srgb,
      var(--lr-trace-tree-running-color, var(--lr-color-brand)) 75%,
      var(--lr-trace-tree-row-active-color, var(--lr-color-text))
    );
  }

  [part='toggle'] {
    /* Compact chevron glyph in an interactive box at the shared minimum tappable size -- the same
       small-glyph, padded-hit-box pattern as lr-code-block's and lr-json-viewer's [part='toggle'].
       */
    flex: 0 0 auto;
    font: inherit;
    inline-size: var(--lr-size-1-25rem);
    block-size: var(--lr-size-1-25rem);
    ${iconHitTarget}
    display: inline-flex;
    background: none;
    border: none;
    padding: 0;
    color: var(--lr-color-text-quiet);
    cursor: pointer;
    ${interactiveTransition}
    ${iconCentring}
  }
  [part='toggle']:hover {
    background: var(--lr-trace-tree-toggle-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='toggle']:active {
    background: ${activeFill('var(--lr-trace-tree-toggle-hover-bg, var(--lr-color-brand-quiet))')};
  }
  [part='toggle']:focus-visible {
    ${focusRingInsetOffset}
  }
  [part='toggle'][hidden] {
    display: inline-flex !important;
    visibility: hidden;
  }
  [part='row'][aria-expanded='true'] [part='toggle'] {
    transform: rotate(90deg);
  }
  :host(:dir(rtl)) [part='row']:not([aria-expanded='true']) [part='toggle'] {
    transform: rotate(180deg);
  }

  [part='icon'] {
    flex: 0 0 auto;
    display: inline-flex;
    color: var(--lr-color-text-quiet);
  }

  [part='name'] {
    min-inline-size: var(--lr-size-4rem);
    padding-inline-start: min(
      calc(var(--_lr-trace-tree-depth, 0) * var(--lr-space-l)),
      var(--lr-trace-tree-max-indent, var(--lr-size-12rem))
    );
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: var(--lr-trace-tree-name-white-space, nowrap);
    overflow-wrap: anywhere;
  }

  [part='detail'] {
    color: var(--lr-color-text-quiet);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [part='status-text'] {
    font-size: var(--lr-font-size-xs);
  }
  [part='status-text'][data-status='success'] {
    color: var(--lr-trace-tree-success-color, var(--lr-color-success));
  }
  [part='status-text'][data-status='error'] {
    color: var(--lr-trace-tree-error-color, var(--lr-color-danger));
  }
  [part='status-text'][data-status='denied'] {
    color: var(--lr-trace-tree-denied-color, var(--lr-color-warning));
  }
  [part='status-text'][data-status='running'] {
    color: var(--lr-trace-tree-running-color, var(--lr-color-brand));
  }
  [part='status-text']:is([data-status='pending'], [data-status='incomplete'], [data-status='unknown']) {
    color: var(--lr-trace-tree-pending-color, var(--lr-color-text-quiet));
  }

  [part='bar-track'] {
    position: relative;
    inline-size: 100%;
    block-size: var(--lr-size-0-5rem);
    background: var(--lr-trace-tree-bar-track-bg, var(--lr-color-surface-raised));
    border-radius: var(--lr-radius-xs);
    overflow: hidden;
  }
  [part='bar'] {
    position: absolute;
    inset-block: 0;
    inset-inline-start: min(var(--_lr-trace-tree-bar-start), max(0px, calc(100% - var(--lr-size-2px))));
    min-inline-size: var(--lr-size-2px);
    border-radius: inherit;
  }
  [part='bar'][data-status='success'] {
    background: var(--lr-trace-tree-success-color, var(--lr-color-success));
  }
  [part='bar'][data-status='error'] {
    background: var(--lr-trace-tree-error-color, var(--lr-color-danger));
  }
  [part='bar'][data-status='denied'] {
    background: var(--lr-trace-tree-denied-color, var(--lr-color-warning));
  }
  [part='bar']:is([data-status='pending'], [data-status='incomplete'], [data-status='unknown']) {
    background: var(--lr-trace-tree-pending-color, var(--lr-color-text-quiet));
  }
  [part='bar'][data-status='running'] {
    --_lr-trace-tree-running-fill: var(--lr-trace-tree-running-color, var(--lr-color-brand));
    --_lr-trace-tree-running-stripe: var(--lr-trace-tree-running-stripe-bg, var(--lr-color-brand-quiet));
    background-image: repeating-linear-gradient(
      45deg,
      var(--_lr-trace-tree-running-fill) 0 var(--lr-size-6px),
      var(--_lr-trace-tree-running-stripe) var(--lr-size-6px) calc(var(--lr-size-6px) * 2)
    );
    background-size: 200% 100%;
    animation: var(--_lr-motion-animation, lr-trace-tree-stripe
      var(--lr-trace-tree-stripe-speed, var(--lr-duration-ambient)) var(--lr-easing-linear) infinite);
  }
  /* background-position animates in physical coordinates, so RTL needs an explicit mirrored keyframe
     track to sweep inline-start -> inline-end too. */
  :host(:dir(rtl)) [part='bar'][data-status='running'] {
    animation-name: var(--_lr-motion-animation, lr-trace-tree-stripe-rtl);
  }
  @media (prefers-reduced-motion: reduce) {
    /* The RTL selector outranks the bare one: unsilenced, its animation-name would beat
       'animation: none'. */
    [part='bar'][data-status='running'],
    :host(:dir(rtl)) [part='bar'][data-status='running'] {
      animation: none;
      background-position: 0 0;
    }
  }
  @keyframes lr-trace-tree-stripe {
    to { background-position: calc(var(--lr-size-24px) * -1) 0; }
  }
  @keyframes lr-trace-tree-stripe-rtl {
    to { background-position: var(--lr-size-24px) 0; }
  }

  /* Every row is its own grid, so these tracks cannot size from content without breaking column
     alignment across rows; an over-wide value is clipped with an ellipsis instead of painting into
     the neighbouring column (the full text is on title and in the row's accessible name). */
  [part='duration'],
  [part='tokens-in'],
  [part='tokens-out'],
  [part='cost'] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: end;
    font-variant-numeric: tabular-nums;
    color: var(--lr-color-text-quiet);
  }

  [part='empty'] {
    padding: var(--lr-space-l);
  }

  [part='limit'] {
    ${limitNote}
  }

  @container ${mediumContainerQuery} {
    [part='tokens-in'],
    [part='tokens-out'],
    [part='cost'],
    [part='header'] .col-tokens,
    [part='header'] .col-cost {
      display: none;
    }
    [part='name'] {
      white-space: var(--lr-trace-tree-name-white-space, normal);
    }
    [part='base'] {
      grid-template-columns:
        var(--lr-icon-button-size)
        var(--lr-size-1em)
        minmax(var(--lr-size-4rem), 1fr)
        var(--_lr-trace-tree-detail-column)
        max-content
        var(--_lr-trace-tree-bar-column)
        var(--lr-size-3-5rem);
    }
  }
  @container ${tightContainerQuery} {
    [part='bar-track'],
    [part='header'] .col-bar {
      display: none;
    }
    [part='base'] {
      grid-template-columns:
        var(--lr-icon-button-size)
        var(--lr-size-1em)
        minmax(var(--lr-size-4rem), 1fr)
        var(--_lr-trace-tree-detail-column)
        max-content
        var(--lr-size-3-5rem);
    }
  }

  ${forcedColorsPart("[part~='row'][data-active], [part~='source-row'][data-active]", { insetFocus: true })}
  @media (forced-colors: active) {
    :is([part~='row'], [part~='source-row'])[data-active]
      :is(
        [part='detail'],
        [part='duration'],
        [part='tokens-in'],
        [part='tokens-out'],
        [part='cost'],
        [part='icon'],
        [part='toggle'],
        [part='status-text'],
        [part='status-text'][data-status]
      ),
    [part~='source-row'][data-active] .source-span {
      color: HighlightText;
    }
    [part~='row'][data-active] [part='toggle']:focus-visible {
      outline-color: HighlightText;
    }
    [part='bar'][data-status] {
      forced-color-adjust: none;
      box-sizing: border-box;
      background-color: Highlight;
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    [part='bar'][data-status='running'] {
      --_lr-trace-tree-running-fill: CanvasText;
      --_lr-trace-tree-running-stripe: Canvas;
    }
    [part='bar-track'] {
      background: Canvas;
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
