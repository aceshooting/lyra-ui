import { activeFill, focusRing } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  [part='limit'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    overflow-wrap: anywhere;
  }
  :host {
    ${blockHost}
  }
  [part='base'] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    gap: var(--lr-stat-gap, var(--lr-space-xs));
    padding: var(--lr-stat-padding, var(--lr-space-m));
    /* A passive tile's edge is decorative, so it rests on the subtle tier. A linked tile is one
       whole-tile control whose edge is its only visible boundary at rest (WCAG 2.2 SC 1.4.11), so
       [href] re-points the private edge to the control tier -- through a custom property rather
       than a border-color declaration, so the (0,1,0) hover and pressed rules below still win on
       source order. Same split as lr-card's passive and actionable edges. */
    border: var(--lr-border-width-thin) solid var(--_lr-stat-edge, var(--lr-stat-border-color, var(--lr-color-border-subtle)));
    border-radius: var(--lr-stat-radius, var(--lr-radius));
    /* The RESTING tile's own hook, alongside the padding/gap levers above and the pressed state's
       existing --lr-stat-link-active-bg -- the tier a dashboard actually sits at all day was the
       only one with no lever, so retinting one board meant a ::part(base) rule or an app-wide
       --lr-color-surface change. frame='plain' still wins below: it opts out of chrome entirely. */
    background: var(--lr-stat-bg, var(--lr-color-surface));
    box-shadow: var(--lr-stat-shadow, none);
    block-size: 100%;
    box-sizing: border-box;
    color: inherit;
    text-decoration: none;
  }
  .linked-shell {
    position: relative;
    min-inline-size: 0;
    max-inline-size: 100%;
    block-size: 100%;
  }
  /* --lr-stat-align: one keyword (start, center, end) for the stacked tile's cross axis, its text,
     the value row and the self-aligned icon and trend chips. */
  [part='base'],
  .linked-content {
    align-items: var(--lr-stat-align, normal);
    text-align: var(--lr-stat-align, inherit);
  }
  /* Structural rows keep the full tile width whatever --lr-stat-align says: the actions stay at the
     inline end, breakdown rows keep their label and value apart, and a slotted sparkline still
     sizes to the tile. */
  :host(:not([orientation='horizontal'])) :is(.label-row[data-actions], [part='rows'], [part='spark']) {
    align-self: stretch;
  }
  .linked-shell > [part='base'] {
    position: absolute;
    inset: 0;
    z-index: var(--lr-layer-base);
  }
  /* Content is a sibling of the stretched native link: built-in regions pass pointer input through
     to it, public slots re-enable hit testing so their own controls stay operable, and the class
     delegates plain slotted content's click to the link so it is no dead patch. */
  .linked-content {
    position: relative;
    z-index: var(--lr-layer-content);
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    gap: var(--lr-stat-gap, var(--lr-space-xs));
    padding: var(--lr-stat-padding, var(--lr-space-m));
    block-size: 100%;
    box-sizing: border-box;
    pointer-events: none;
  }
  .linked-content slot,
  .linked-content [title] {
    pointer-events: auto;
  }
  [part='base'][href] {
    --_lr-stat-edge: var(--lr-stat-border-color, var(--lr-color-border));
    cursor: pointer;
    transition: border-color var(--lr-transition-fast), box-shadow var(--lr-transition-fast);
  }
  /* :where() zeroes everything but :hover, leaving both branches at (0,1,0) -- tied with the
     resting [part='base'] rule above, which they therefore beat on source order, and with the
     pressed rule below, which therefore takes the tile while the pointer is down. The shell branch
     covers a pointer resting on hit-testable slotted content, a sibling of the stretched anchor
     that never makes the anchor itself :hover. Wrapping the whole shell selector in :where() would
     zero :hover too, and the resting border would then win outright. */
  :where([part='base'][href]):hover,
  :where(.linked-shell):hover > :where([part='base']) {
    border-color: var(--lr-stat-link-hover-border-color, var(--lr-color-brand));
    /* A hovered tile is resting chrome, not an overlay, so the lift stops at the card step. */
    box-shadow: var(--lr-stat-link-hover-shadow, var(--lr-shadow-s));
  }
  /* Pressed keeps the hovered border and lift and layers a translucent tint over the resting
     background rather than passing --lr-stat-bg through color-mix(), so gradient backgrounds stay
     valid while explicit --lr-stat-link-active-bg overrides still win directly. */
  :where([part='base'][href]):active {
    border-color: var(
      --lr-stat-link-active-border-color,
      var(--lr-stat-link-hover-border-color, var(--lr-color-brand))
    );
    box-shadow: var(--lr-stat-link-active-shadow, var(--lr-stat-link-hover-shadow, var(--lr-shadow-s)));
    background: var(
      --lr-stat-link-active-bg,
      linear-gradient(${activeFill('transparent')}, ${activeFill('transparent')}),
        var(--lr-stat-bg, var(--lr-color-surface))
    );
  }
  [part='base'][href]:focus-visible {
    ${focusRing}
  }
  /* The icon chip paints nothing by default; its tokens let a themed tile give the leading glyph a
     sized, tinted, rounded backdrop. flex-start keeps a painted chip hugging the glyph instead of
     stretching across the column. */
  [part='icon'] {
    align-self: var(--lr-stat-align, flex-start);
    font-size: var(--lr-stat-icon-size, inherit);
    /* The chip's own box, separate from the glyph's font-size above. Unset, both axes stay auto and
       the chip hugs its glyph exactly as before. Set, border-box makes the token the painted outer
       size, padding included, and align-content/text-align centre the glyph's line box in it;
       both are inert at the auto default, where the box is exactly as large as its content. */
    inline-size: var(--lr-stat-icon-box-size, auto);
    block-size: var(--lr-stat-icon-box-size, auto);
    box-sizing: border-box;
    align-content: center;
    text-align: center;
    padding: var(--lr-stat-icon-padding, 0);
    border-radius: var(--lr-stat-icon-radius, 0);
    background: var(--lr-stat-icon-bg, transparent);
    color: var(--lr-stat-icon-color, var(--lr-color-text-quiet));
  }
  [part='icon'][hidden] {
    display: none;
  }
  [part='label'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-size: var(--lr-stat-label-font-size, var(--lr-font-size-xs));
    font-weight: var(--lr-stat-label-font-weight, var(--lr-font-weight-semibold));
    text-transform: var(--lr-stat-label-text-transform, uppercase);
    letter-spacing: var(--lr-stat-label-letter-spacing, var(--lr-size-0-04em));
    line-height: var(--lr-stat-label-line-height, inherit);
    color: var(--lr-stat-label-color, var(--lr-color-text-quiet));
  }
  /* An empty label part still takes [part='base']'s gap, leaving a blank line above the value --
     collapse it the way icon/sub/spark/caption/rows do. */
  [part='label'][hidden] {
    display: none;
  }
  /* Transparent to layout until the actions slot is filled, so the label keeps its own place in
     the stack (or on the horizontal baseline row). */
  .label-row {
    display: contents;
  }
  .label-row[data-actions] {
    display: flex;
    align-items: flex-start;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  .label-row[data-actions] [part='label'] {
    flex: 1 1 auto;
  }
  [part='actions'] {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: var(--lr-space-2xs);
    margin-inline-start: auto;
  }
  [part='actions'][hidden] {
    display: none;
  }
  [part='value-row'] {
    display: flex;
    flex-wrap: wrap;
    min-inline-size: 0;
    align-items: var(--lr-stat-value-row-align, baseline);
    justify-content: var(--lr-stat-align, normal);
    gap: var(--lr-stat-value-row-gap, var(--lr-space-xs));
  }
  /* The preformatted strings are first-strong bidi runs, so 2.4 MiB/s and -3.2% keep their
     order under an RTL base direction. */
  [part='value-skeleton'] {
    inline-size: var(--lr-stat-skeleton-width, calc(var(--lr-size-2-5ch) * 2));
    block-size: 1lh;
    max-inline-size: 100%;
  }
  [part='value'],
  [part='row-value'] {
    unicode-bidi: plaintext;
  }
  [part='value'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-size: var(--lr-stat-value-font-size, var(--lr-font-size-2xl));
    font-weight: var(--lr-stat-value-font-weight, var(--lr-font-weight-bold));
    font-family: var(--lr-stat-value-font-family, inherit);
    font-variant-numeric: tabular-nums;
    letter-spacing: var(--lr-stat-value-letter-spacing, normal);
    line-height: var(--lr-stat-value-line-height, inherit);
    margin: var(--lr-stat-value-margin, 0);
    text-decoration: var(--lr-stat-value-text-decoration, none);
    /* The neutral headline's own colour; the variant, emphasis and prose rules below still win. */
    color: var(--lr-stat-value-color, inherit);
  }
  :host([truncate]) [part='value'] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* [part='value']/[part='row-value'] take tabindex="0" whenever exactValue/row.exactValue is set
     (stat.class.ts), so they need their own visible focus ring. */
  [part='value']:focus-visible,
  [part='row-value']:focus-visible {
    ${focusRing}
  }
  /* Mouse twin of the :focus-visible rule above: only the [tabindex] state (exactValue/
     row.exactValue set, so there is a tooltip to reveal) gets a hover affordance; a value with
     nothing to reveal stays inert, like its lack of a focus ring. :where() zeroes the [tabindex]
     contribution, leaving :hover at (0,1,0) -- below the :host([variant='...']) [part='value']
     colour rules at (0,2,0), so a coloured stat keeps its variant colour hovered. */
  /* no-pressed-state: the [tabindex] only lets a keyboard user reach the exact value a mouse
     user hovers the title tooltip for -- no click handler, nothing to activate, which is what cursor: help
     says. A value part inside a linked stat never takes the tabindex; the anchor owns the
     interaction and its pressed state above covers it. */
  :where([part='value'][tabindex]):hover,
  :where([part='row-value'][tabindex]):hover {
    color: var(--lr-stat-value-hover-color, var(--lr-color-brand));
    cursor: help;
  }
  /* Browsers show no title tooltip on keyboard focus, so a keyboard-focused exact-value stop (or
     a linked stat's card link) reveals its exact value in place on its own line; pointer users
     keep the title tooltip. The span is the value's accessible description either way. */
  .exact-reveal {
    display: none;
  }
  [part='value']:focus-visible ~ .exact-reveal,
  [part='row-value']:focus-visible ~ .exact-reveal,
  .linked-shell > [part='base']:focus-visible + .linked-content [part='value-row'] > .exact-reveal {
    display: block;
    flex-basis: 100%;
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-family: var(--lr-stat-value-font-family, inherit);
    font-variant-numeric: tabular-nums;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  /* An empty unit takes no place in the value row, so it adds no trailing gap. */
  [part='unit'][hidden] {
    display: none;
  }
  [part='unit'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-family: var(--lr-stat-unit-font-family, inherit);
    font-weight: var(--lr-stat-unit-font-weight, inherit);
    font-size: var(--lr-stat-unit-font-size, var(--lr-font-size-md-sm));
    color: var(--lr-stat-unit-color, var(--lr-color-text-quiet));
  }
  [part='trend'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-xs);
    font-size: var(--lr-stat-trend-font-size, var(--lr-font-size-sm));
    font-weight: var(--lr-stat-trend-font-weight, var(--lr-font-weight-semibold));
    border-radius: var(--lr-stat-trend-radius, var(--lr-radius));
    padding: var(--lr-stat-trend-padding, var(--lr-size-0-05rem) var(--lr-size-0-4rem));
    align-self: var(--lr-stat-align, flex-start);
  }
  [part='trend'][data-direction='up'] svg {
    transform: rotate(-90deg);
  }
  [part='trend'][data-direction='down'] svg {
    transform: rotate(90deg);
  }
  /* Scoped cssprops falling back to today's exact shared-token values, so retinting the trend pill
     leaves the headline value's variant="success"/"danger" tint below -- which reads its own
     --lr-stat-value-success-color/-danger-color -- alone, and vice versa. */
  [part='trend'][data-polarity='good'] {
    color: var(--lr-stat-trend-good-color, var(--lr-color-success));
    background: var(--lr-stat-trend-good-bg, color-mix(in srgb, var(--lr-color-success) 8%, transparent));
  }
  [part='trend'][data-polarity='bad'] {
    color: var(--lr-stat-trend-bad-color, var(--lr-color-danger));
    background: var(--lr-stat-trend-bad-bg, color-mix(in srgb, var(--lr-color-danger) 8%, transparent));
  }
  :host([variant='brand']) [part='value'] {
    color: var(--lr-stat-value-brand-color, var(--lr-color-brand));
  }
  :host([variant='success']) [part='value'] {
    color: var(--lr-stat-value-success-color, var(--lr-color-success));
  }
  :host([variant='warning']) [part='value'] {
    color: var(--lr-stat-value-warning-color, var(--lr-color-warning));
  }
  :host([variant='danger']) [part='value'] {
    color: var(--lr-stat-value-danger-color, var(--lr-color-danger));
  }
  [part='spark'] {
    /* Consumers compose their own <lr-sparkline slot="spark">; this part only reserves width. */
    display: block;
    margin: var(--lr-stat-spark-margin, 0);
  }
  [part='spark'][hidden] {
    display: none;
  }
  [part='sub'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    color: var(--lr-stat-sub-color, inherit);
    font-size: var(--lr-stat-sub-font-size, var(--lr-font-size-sm));
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='sub'][hidden] {
    display: none;
  }
  [part='caption'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-size: var(--lr-stat-caption-font-size, var(--lr-font-size-sm));
    color: var(--lr-stat-caption-color, var(--lr-color-text-quiet));
  }
  [part='caption'][hidden] {
    display: none;
  }
  [part='rows'] {
    display: flex;
    min-inline-size: 0;
    flex-direction: column;
    /* Tighter than the card's own --lr-space-xs gap so the breakdown list reads as one nested
       group, not siblings of equal weight with label/value/caption. */
    gap: var(--lr-stat-rows-gap, var(--lr-size-0-125rem));
  }
  [part='rows'][hidden] {
    display: none;
  }
  [part='row'] {
    display: flex;
    flex-wrap: var(--lr-stat-row-flex-wrap, wrap);
    min-inline-size: 0;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--lr-stat-row-gap, var(--lr-space-xs));
    font-size: var(--lr-stat-row-font-size, var(--lr-font-size-sm));
  }
  [part='row-label'] {
    flex: 1 1 0;
    min-inline-size: 0;
    white-space: var(--lr-stat-row-label-white-space, normal);
    overflow-wrap: var(--lr-stat-row-label-overflow-wrap, anywhere);
    color: var(--lr-color-text-quiet);
  }
  [part='row-value'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    white-space: var(--lr-stat-row-value-white-space, normal);
    overflow-wrap: var(--lr-stat-row-value-overflow-wrap, anywhere);
    font-family: var(--lr-stat-row-value-font-family, var(--lr-stat-value-font-family, inherit));
    font-variant-numeric: tabular-nums;
    font-weight: var(--lr-font-weight-semibold);
  }
  :host([row-wrap='nowrap']) [part='row'] {
    flex-wrap: var(--lr-stat-row-flex-wrap, nowrap);
  }
  /* No :host() prefix: Firefox does not update a :has(:focus-visible) behind one. */
  [part='row']:has([part='row-value']:focus-visible) {
    flex-wrap: wrap;
  }
  :host([row-wrap='nowrap']) [part='row-label'] {
    white-space: var(--lr-stat-row-label-white-space, nowrap);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  :host([row-wrap='nowrap']) [part='row-value'] {
    flex: none;
    white-space: var(--lr-stat-row-value-white-space, nowrap);
  }
  :host([row-wrap='stack']) [part='row'] {
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    gap: var(--lr-stat-row-gap, 0);
  }
  :host([row-wrap='stack']) [part='row-label'] {
    flex: 0 0 auto;
  }
  /* Orthogonal to the status variant: an accent edge marking a stat emphasized (e.g. the
     "headline" of a group) regardless of status color. */
  :host([emphasis]) [part='base'] {
    border-inline-start: var(--lr-border-width-thick) solid var(--lr-stat-emphasis-border-color, var(--lr-color-brand));
  }
  /* Status semantics win over emphasis: tint the value brand only when no variant claims it. A
     removed or unsupported variant attribute reads as neutral, the property's normalized value. */
  :host([emphasis]:not([variant='brand'], [variant='success'], [variant='warning'], [variant='danger'])) [part='value'] {
    color: var(--lr-stat-emphasis-value-color, var(--lr-color-brand));
  }
  :host([prose]) [part='value'] {
    font-size: var(--lr-stat-prose-value-font-size, var(--lr-size-0-9375rem));
    font-weight: var(--lr-stat-prose-value-font-weight, var(--lr-font-weight-normal));
    font-family: var(--lr-stat-prose-value-font-family, inherit);
    line-height: var(--lr-stat-prose-value-line-height, var(--lr-stat-value-line-height, inherit));
    color: var(--lr-stat-prose-value-color, var(--lr-color-text-quiet));
  }
  :host([prose]) [part='unit'] {
    display: none;
  }
  /* Small density uses the shared size ladder. Keep one :host([x]) selector per spelling so
     plain-frame padding and the horizontal column gap win by source order. */
  :host([size='2xs']) [part='base'],
  :host([size='xs']) [part='base'],
  :host([size='s']) [part='base'],
  :host([size='small']) [part='base'] {
    padding: var(--lr-stat-padding, var(--lr-space-s));
    gap: var(--lr-stat-gap, var(--lr-size-0-125rem));
  }
  :host([size='2xs']) .linked-content,
  :host([size='xs']) .linked-content,
  :host([size='s']) .linked-content,
  :host([size='small']) .linked-content {
    padding: var(--lr-stat-padding, var(--lr-space-s));
    gap: var(--lr-stat-gap, var(--lr-size-0-125rem));
  }
  /* MUST stay after the compact density: both are :host([x]) [part='base'], equal specificity, so
     source order alone decides the padding when a stat is both, and plain ("no chrome at all")
     wins. block-size: 100% is dropped deliberately -- filling an arbitrarily tall parent is card
     behavior; a chrome-less stat sits at content height so it drops inline in prose or a toolbar.
     The emphasis accent edge is card chrome and goes with the border; the emphasis brand value
     tint still applies. */
  :host([frame='plain']) [part='base'] {
    padding: var(--lr-stat-padding, 0);
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    block-size: auto;
  }
  :host([frame='plain']) .linked-shell,
  :host([frame='plain']) .linked-content {
    block-size: auto;
  }
  :host([frame='plain']) .linked-content {
    padding: var(--lr-stat-padding, 0);
  }
  /* The card's border-shift-plus-lift affordance does not read on a border-less, background-less
     box, so a linked plain stat underlines its headline value instead. The :focus-visible outline
     above needs no border and still applies. */
  :host([frame='plain']) [part='base'][href]:hover,
  :host([frame='plain']) .linked-shell:hover > [part='base'] {
    box-shadow: none;
  }
  /* Stripped for the hover treatment's reason: a lift shadow with no surface under it reads as a
     smudge, and a fill puts back the box frame="plain" exists to remove. The thicker underline
     below carries the press. */
  :host([frame='plain']) [part='base'][href]:active {
    box-shadow: none;
    background: transparent;
  }
  :host([frame='plain']) .linked-shell:hover .linked-content [part='value'],
  :host([frame='plain']) [part='base'][href]:focus-visible + .linked-content [part='value'] {
    text-decoration: underline;
  }
  /* Pressed thickens the underline rather than recolouring the value: the value already carries
     the status variant's colour, and overriding it for a click would read as a state change. */
  :host([frame='plain']) [part='base'][href]:active + .linked-content [part='value'] {
    text-decoration: underline;
    text-decoration-thickness: var(--lr-border-width-medium);
  }
  /* fill: the host takes its parent's block size (a grid track, a flex item, a sized cell) and the
     caption, with anything after it, drops to the block end, so a row of tiles lines up both edges.
     After frame='plain' on purpose: an explicit fill also stretches a chrome-less stat. */
  :host([fill]) {
    block-size: 100%;
  }
  :host([fill]) [part='base'],
  :host([fill]) .linked-shell,
  :host([fill]) .linked-content {
    block-size: 100%;
  }
  :host([fill]:not([orientation='horizontal']):not([fill-anchor='value'])) [part='caption'] {
    margin-block-start: auto;
  }
  :host([fill][fill-anchor='value']:not([orientation='horizontal'])) [part='value-row'] {
    margin-block-start: auto;
  }
  :host([orientation='horizontal']) [part='base'] {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--lr-stat-column-gap, var(--lr-space-s));
  }
  :host([orientation='horizontal']) .linked-content {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--lr-stat-column-gap, var(--lr-space-s));
  }
  /* The trend pill opts out of baseline alignment when stacked; on a single baseline row it has to
     sit on that baseline like everything else. */
  :host([orientation='horizontal']) [part='trend'],
  :host([orientation='horizontal']) [part='icon'] {
    align-self: baseline;
  }
  /* A breakdown list and a sparkline have no place on a text baseline, so they claim a full line
     and stay stacked beneath the horizontal row. */
  :host([orientation='horizontal']) [part='spark'],
  :host([orientation='horizontal']) [part='rows'] {
    flex-basis: 100%;
  }
  @media (prefers-reduced-motion: reduce) {
    [part='base'][href] {
      transition: none;
    }
  }
  /* Forced colors drop the translucent pill fill, so a system-colour edge keeps its outline. */
  @media (forced-colors: active) {
    [part='trend'][data-polarity] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }
`;
