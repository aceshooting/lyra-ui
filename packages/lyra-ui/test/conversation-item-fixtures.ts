import { fixture } from '@open-wc/testing';
import type { LyraConversationItem, LyraConversationItemEventMap } from '../src/components/lr-conversation-item.js';

export type RenameEvent = LyraConversationItemEventMap["lr-rename"];

export const renameCorrelation = (event: RenameEvent): string =>
  `${event.detail.conversationId}:${event.detail.label}`;

// The selectable region -- `role="button"`, click/keydown handlers, and
// (while not renaming) aria-current/aria-label -- lives on `[part="select-button"]`,
// not `[part="base"]` (a plain layout wrapper). See the class doc's
// nested-interactive note for why the rename button and `actions` slot are
// siblings of this element rather than descendants of it.
export function selectButtonEl(el: LyraConversationItem): HTMLElement {
  return el.shadowRoot!.querySelector('[part="select-button"]') as HTMLElement;
}

export async function fixtureItem(
  item: import("lit").TemplateResult
): Promise<LyraConversationItem> {
  return (await fixture(item)) as LyraConversationItem;
}
