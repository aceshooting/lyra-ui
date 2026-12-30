import { fixture, html } from '@open-wc/testing';
import type { LyraMentionItem, LyraMentionPopover } from '../src/components/lr-mention-popover.js';
import { waitFor } from './frames.js';

export const ITEMS: LyraMentionItem[] = [
  { suggestionId: 'alice', label: 'Alice Johansson', description: 'Product design' },
  { suggestionId: 'bob', label: 'Bob Nakamura', icon: '🤖' },
  { suggestionId: 'carol', label: 'Carol Ibarra', description: 'Engineering' },
];

export type ReflectedTextarea = HTMLTextAreaElement & {
  ariaActiveDescendantElement?: Element | null;
  ariaControlsElements?: readonly Element[] | null;
};

export class MentionPopoverShadowHarness extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.append(document.createElement('lr-mention-popover'));
  }
}

export function listbox(el: LyraMentionPopover): HTMLElement {
  return el.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement;
}

export function rows(el: LyraMentionPopover): NodeListOf<HTMLElement> {
  return el.shadowRoot!.querySelectorAll('[part="option"]');
}

export async function openWithItems(items: LyraMentionItem[] = ITEMS): Promise<LyraMentionPopover> {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  const anchor = document.createElement('div');
  document.body.appendChild(anchor);
  el.anchor = anchor;
  el.items = items;
  el.open = true;
  await el.updateComplete;
  await waitFor(
    () => getComputedStyle(listbox(el)).visibility,
    (visibility) => visibility === 'visible',
  );
  return el;
}
