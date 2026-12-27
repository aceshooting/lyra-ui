import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.styles.js';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { containerHost } from '../../../internal/layout-fragments.styles.js';
import { focusRingInset } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    /* An unnamed inline-size query container, so the label-auto rule at the end of this sheet reacts
       to the bar's own allocated width rather than the viewport's -- a filter bar is as likely to
       sit in a narrow side panel or a dialog as across a full page. See that rule's own note on why
       a container-name cannot be used here; the shared host fragment also keeps the intrinsic
       inline-size fallback that stops a shrink-to-fit parent collapsing the bar to a sliver. */
    ${containerHost}
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  /* One height and font size for every filter type and the reset button. The height replaces each
     size tier's floor on the composed control's own ladder, whose unset fallback is the tier's own
     theme-chained value, so an unset token changes nothing. The div is the wrapper of a custom
     filter: a Lyra control sets its own defaults on its host, so the values must be set there. */
  [part='filter-control'],
  div[part='filter-control'] *,
  .checkbox-menu lr-button,
  [part='reset-button'] {
    --lr-form-control-height-2xs: var(--lr-filter-bar-control-height, var(--lr-theme-form-control-height-2xs, var(--lr-size-1-25rem)));
    --lr-form-control-height-xs: var(--lr-filter-bar-control-height, var(--lr-theme-form-control-height-xs, var(--lr-size-1-5rem)));
    --lr-form-control-height-s: var(--lr-filter-bar-control-height, var(--lr-theme-form-control-height-s, var(--lr-size-2rem)));
    --lr-form-control-height-m: var(--lr-filter-bar-control-height, var(--lr-theme-form-control-height-m, var(--lr-size-2-25rem)));
    --lr-form-control-height-l: var(--lr-filter-bar-control-height, var(--lr-theme-form-control-height-l, var(--lr-size-2-5rem)));
    --lr-form-control-height-xl: var(--lr-filter-bar-control-height, var(--lr-theme-form-control-height-xl, var(--lr-size-3-5rem)));
    /* The field font size fills each control's private default tier, behind its own public font
       token, so a value set on an ancestor through that token still wins and an unset token falls
       back to the same shared form-control size the control reads itself. */
    --_lr-button-font-size: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
  }
  [part='filter-control'],
  div[part='filter-control'] * {
    --_lr-input-font-size-default: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
    --_lr-select-font-size: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
    --_lr-combobox-font-size: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
    --_lr-date-input-font-size: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
  }
  /* Only a custom filter renders these. The last token stays unset with the public one, so the two
     controls with their own size tiers keep them. */
  div[part='filter-control'] * {
    --_lr-textarea-font-size: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
    --_lr-search-query-input-font-size: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
    --_lr-tree-select-font-size: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
    --_lr-key-value-input-font-size: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
    --_lr-segmented-font-size: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
    --_lr-locale-picker-font-size-default: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
    --_lr-known-date-field-font-size: var(--lr-filter-bar-control-font-size, var(--lr-form-control-font-size));
    --_lr-field-font-size: var(--lr-filter-bar-control-font-size);
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-filter-bar-row-gap, var(--lr-space-s));
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  /* no-hover-state: the group surface takes focus only by script, when a reset or chip removal
     leaves nothing else to focus, and is not a pointer target. The ring stays inside it. */
  [part='base']:focus-visible {
    ${focusRingInset}
  }
  [part='controls'] {
    display: flex;
    flex-wrap: wrap;
    /* end, not center/stretch: every composed control (lr-select, lr-combobox, lr-date-input,
       lr-input) draws its own label above its own field, so aligning on the field row keeps the
       label-less reset button flush with them. */
    align-items: flex-end;
    gap: var(--lr-filter-bar-gap, var(--lr-space-s));
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  /* [part~=], not [part=]: the field wrapper's part attribute is now a token list ("field
     field-<filterId>"), matching how the exported ::part(field) selector itself matches -- one
     token in the list, not the whole attribute value. */
  [part~='field'] {
    flex: 1 1 var(--lr-filter-bar-field-basis, var(--lr-size-12rem));
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  /* Reset and the end actions are one wrapping unit, so a narrow bar never splits them. */
  .actions {
    display: flex;
    flex: 0 0 auto;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--lr-filter-bar-gap, var(--lr-space-s));
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  /* Both columns reserve the same trailing validation-spacer as a field wrapper, so their buttons
     sit on the field frames' bottom edge. */
  [part='end'] {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    align-items: flex-start;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  .end-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--lr-filter-bar-gap, var(--lr-space-s));
    min-inline-size: 0;
  }
  [part='filter-control'] {
    inline-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='filter-control']::part(start) {
    color: var(--lr-filter-bar-control-start-color, var(--lr-color-text-quiet));
  }
  .checkbox-menu lr-button::part(start) {
    color: var(--lr-filter-bar-control-start-color, inherit);
  }
  /* The checkbox-menu branch is the one built-in filter whose composed control (lr-dropdown)
     brings no label/error chrome of its own, so this wrapper stacks the trigger and the revealed
     required error the way every other branch's own control already does internally. */
  .checkbox-menu {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  /* lr-dropdown's own trigger wrapper is display: inline-block, the right default for an overlay
     hung off an inline control. A filter field is not one: shrink-to-fit lets the trigger resolve
     to the button's max-content width and overflow the field wrapper (measured: a 192px field with
     an 899px trigger) instead of truncating inside it, and it is also the box the button's
     inline-size: 100% below resolves against. Blocking it out is what puts the trigger back inside
     the field and gives the ellipsis rules further down something to act on. */
  .checkbox-menu lr-dropdown::part(trigger) {
    display: block;
    min-inline-size: 0;
  }
  /* The trigger. Sized on the lr-button HOST, while the field-frame part name is forwarded off its
     internal base instead (see CHECKBOX_MENU_TRIGGER_EXPORT_PARTS): the host is inline-block and
     paints no chrome of its own, so a part name on it would be silently inert. This branch renders
     exactly one lr-button inside .checkbox-menu -- the trigger. */
  .checkbox-menu lr-button {
    inline-size: 100%;
    min-inline-size: 0;
  }
  /* lr-button's own gap sits BETWEEN its start/label/end wrappers, not inside the label wrapper --
     and this trigger slots two runs into that one wrapper (the field label and the selection
     summary), which would otherwise butt together with no separation at all ("TeamsCore and
     Design"). Laying the wrapper out as a flex row supplies the separation and, just as
     importantly, blockifies both runs: overflow, text-overflow and min-inline-size are all ignored
     on a non-replaced INLINE box, so the truncation rule below only takes effect once they are
     flex items. */
  .checkbox-menu lr-button::part(label) {
    display: flex;
    align-items: baseline;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  /* Reserve the field name before measuring the space available for its selection. */
  .checkbox-menu [part='filter-control-label'] {
    flex: none;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .checkbox-menu [part='filter-control-input'] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .checkbox-menu [part='filter-control-error'] {
    margin-block-start: var(--lr-space-xs);
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-danger);
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
  .validation-spacer {
    display: block;
    block-size: var(--lr-size-1-5rem);
  }
  .reset-field {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    align-items: flex-start;
  }
  [part='status'] {
    flex: 0 0 auto;
  }
  [part='active-filters'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-filter-bar-chip-gap, var(--lr-space-xs));
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='chips'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    max-inline-size: 100%;
    inline-size: 100%;
  }
  [part='chips']::part(base) {
    gap: var(--lr-filter-bar-chip-gap, var(--lr-chip-group-gap, var(--lr-space-xs)));
  }
  [part='chip'] {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='chip']::part(base) {
    font-size: var(--lr-filter-bar-chip-font-size, var(--lr-chip-font-size, var(--lr-font-size-sm)));
    padding: var(
      --lr-filter-bar-chip-padding,
      var(--lr-chip-padding-block, var(--lr-size-0-25rem))
        var(--lr-chip-padding-inline, var(--lr-space-s))
    );
  }
  /* lr-chip has no disabled property to bind ?disabled to, unlike the other composed controls
     here; render() drops its \`removable\` affordance while the bar is disabled, so nothing
     clickable is left to gate and this only adds the dimmed treatment every other disabled
     sub-control gets. Shared library-wide disabled-state token -- see
     lr-checkbox/lr-select/lr-menu-item. */
  :host([disabled]) [part='chip'] {
    opacity: var(--lr-opacity-disabled);
  }
  /* labelVisibility: 'auto'. Below this allocation a filter marked data-label-auto keeps its label
     in the DOM -- and therefore keeps naming its control -- while the text itself is clipped away,
     reclaiming the stacked label row for a narrow panel, dialog or split pane.

     - The query is UNNAMED, and must stay that way. Every element it targets sits behind at least
       one shadow boundary relative to this stylesheet: the ::part arm reaches into the composed
       control's own shadow root, and the checkbox-menu arm's label span is slotted into the
       composed lr-button, so its flat-tree parent is a slot inside THAT shadow root. Safari/WebKit
       resolves an unnamed query container across those boundaries correctly but fails to find a
       NAMED one, so a container-name here silently no-ops the whole feature on one engine while
       Chromium and Firefox stay green (measured on all three: named clips a same-root target
       everywhere, and a cross-boundary target only in Chromium and Firefox). The cost of dropping
       the name is that the query binds to the nearest ancestor query container, so no composed
       control between the bar and its label may become one; the wide-allocation test is the guard,
       since each field is far narrower than the threshold and would clip immediately.

     - The threshold is a literal, uniquely among this component's themeable values. A container
       query's prelude is an at-rule prelude, where var() is never substituted -- a
       @container (max-inline-size: var(--token)) rule parses and then silently never matches, which
       is precisely the class of inert CSS that is invisible to every gate. So the value stays where
       it can be read, in rem, matching every other container query in this library. */
  @container ${mediumContainerQuery} {
    [data-label-auto]::part(form-control-label),
    [data-label-auto] [part='filter-control-label'] {
      ${visuallyHidden}
    }
  }
`;
