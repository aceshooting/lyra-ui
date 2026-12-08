import { tag } from '../../../internal/prefix.js';

/**
 * Reserved attribute marking a light-DOM row wrapper the virtual list created in
 * `row-projection="light"` mode, so consumer CSS, DOM diffing and snapshot tests can recognise a
 * library-owned light-DOM node. `::part()` cannot address one -- a projected row is in the
 * document's tree, not a shadow tree -- so this replaces `closest('[part="row"]')` for a delegated
 * listener in that mode. Built through `tag()`, exactly like `ANNOUNCEMENT_SINK_ATTRIBUTE`.
 */
export const VIRTUAL_LIST_ROW_ATTRIBUTE = `data-${tag('virtual-list-row')}`;

/** Reserved attribute marking the projected sticky-band wrapper. Same rationale as
 *  {@linkcode VIRTUAL_LIST_ROW_ATTRIBUTE}. */
export const VIRTUAL_LIST_STICKY_ATTRIBUTE = `data-${tag('virtual-list-sticky')}`;
