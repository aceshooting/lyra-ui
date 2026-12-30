import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-mention-popover.js';
import type { LyraMentionPopover } from '../../lr-mention-popover.js';

async function focusedPopover(textarea = false) {
  const root = await fixture<HTMLDivElement>(html`<div>
    ${textarea ? html`<textarea aria-label="Message">Hello</textarea>` : html`<input aria-label="Message">`}
    <lr-mention-popover data-lr-theme-scope style="--lr-transition-fast:0s"></lr-mention-popover>
  </div>`);
  const anchor = root.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
  const viewer = root.querySelector<LyraMentionPopover>('lr-mention-popover')!;
  await focusByKeyboard(anchor);
  viewer.anchor = anchor;
  viewer.items = [{ label: 'Ada', suggestionId: 'ada' }];
  viewer.open = true;
  await viewer.updateComplete;
  await waitUntil(() => getComputedStyle(viewer.activeDescendantElement!).visibility === 'visible');
  expect(await viewer.focusActiveOption()).to.equal(true);
  return { anchor, viewer };
}

it('returns focus to the live anchor when every retained suggestion becomes disabled', async () => {
  const { anchor, viewer } = await focusedPopover();
  viewer.items = [{ label: 'Unavailable', suggestionId: 'ada', disabled: true }];
  await viewer.updateComplete;
  await waitUntil(() => document.activeElement === anchor);
  expect(viewer.open).to.equal(true);
  expect(viewer.activeDescendantId).to.equal(null);
  expect(viewer.shadowRoot!.querySelector('[part="listbox"]')?.getAttribute('tabindex')).to.equal('-1');
  expect(viewer.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))).to.equal(false);
});

it('keeps focus in the listbox when disabled suggestions remain after the anchor is detached', async () => {
  const { anchor, viewer } = await focusedPopover();
  anchor.remove();
  viewer.items = [{ label: 'Unavailable', suggestionId: 'ada', disabled: true }];
  await viewer.updateComplete;
  await waitUntil(() => viewer.shadowRoot!.activeElement?.getAttribute('part') === 'listbox');
  expect(viewer.open).to.equal(true);
  expect(viewer.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(1);
  expect(viewer.activeDescendantId).to.equal(null);
});

it('finishes closing when a native editor rejects caret restoration', async () => {
  const { anchor, viewer } = await focusedPopover(true);
  const original = Object.getOwnPropertyDescriptor(anchor, 'setSelectionRange');
  let attempted = 0;
  Object.defineProperty(anchor, 'setSelectionRange', {
    configurable: true,
    value: () => { attempted += 1; throw new DOMException('Selection unavailable', 'InvalidStateError'); },
  });
  try {
    viewer.open = false;
    await viewer.updateComplete;
    expect(attempted).to.be.greaterThan(0);
    expect(document.activeElement === anchor).to.equal(true);
    expect(viewer.open).to.equal(false);
    expect(anchor.getAttribute('aria-autocomplete')).to.equal(null);
    expect(await viewer.focusActiveOption()).to.equal(false);
  } finally {
    if (original) Object.defineProperty(anchor, 'setSelectionRange', original);
    else Reflect.deleteProperty(anchor, 'setSelectionRange');
  }
});

it('closes safely when a caller-provided non-editor anchor rejects focus restoration', async () => {
  const root = await fixture<HTMLDivElement>(html`<div><button>Message</button><lr-mention-popover></lr-mention-popover></div>`);
  const anchor = root.querySelector('button')!;
  const viewer = root.querySelector<LyraMentionPopover>('lr-mention-popover')!;
  await focusByKeyboard(anchor);
  viewer.anchor = anchor;
  viewer.items = [{ label: 'Ada', suggestionId: 'ada' }];
  viewer.open = true;
  await viewer.updateComplete;
  expect(await viewer.focusActiveOption()).to.equal(true);
  let attempted = 0;
  Object.defineProperty(anchor, 'focus', {
    configurable: true,
    value: () => { attempted += 1; throw new Error('Anchor no longer accepts focus'); },
  });
  try {
    viewer.open = false;
    await viewer.updateComplete;
    expect(attempted).to.equal(1);
    expect(viewer.open).to.equal(false);
    expect(await viewer.focusActiveOption()).to.equal(false);
  } finally {
    Reflect.deleteProperty(anchor, 'focus');
  }
});

it('ignores a listbox click that lands outside every option', async () => {
  const { viewer } = await focusedPopover();
  let selections = 0;
  viewer.addEventListener('lr-mention-select', () => (selections += 1));
  const listbox = viewer.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
  listbox.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  await viewer.updateComplete;
  expect(selections).to.equal(0);
  expect(viewer.open).to.equal(true);
});

it('handles sparse item lists, nullish query, empty aria-activedescendant preservation, ownsFocus abort, windowless DOMRect fallback, and locale-emptied focusable listbox', async () => {
  // 1. Sparse arrays with holes preserve highlight on equal sparse assignment and reset cleanly on dense replacement (L127-128).
  const root = await fixture<HTMLDivElement>(html`<div>
    <textarea aria-label="Message" aria-activedescendant=""></textarea>
    <lr-mention-popover data-lr-theme-scope style="--lr-transition-fast:0s"></lr-mention-popover>
  </div>`);
  const textarea = root.querySelector<HTMLTextAreaElement>('textarea')!;
  const viewer = root.querySelector<LyraMentionPopover>('lr-mention-popover')!;
  await focusByKeyboard(textarea);
  viewer.anchor = textarea;
  type MentionList = LyraMentionPopover['items'];
  const sparse1: Array<{ suggestionId: string; label: string }> = [];
  sparse1[1] = { suggestionId: 'ada', label: 'Ada' };
  sparse1[2] = { suggestionId: 'grace', label: 'Grace' };
  viewer.items = sparse1 as unknown as MentionList;
  viewer.open = true;
  await viewer.updateComplete;
  expect(viewer.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }))).to.equal(true);
  await viewer.updateComplete;
  expect(viewer.activeDescendantElement?.getAttribute('data-id')).to.equal('grace');

  const sparse2: Array<{ suggestionId: string; label: string }> = [];
  sparse2[1] = { suggestionId: 'ada', label: 'Ada' };
  sparse2[2] = { suggestionId: 'grace', label: 'Grace' };
  viewer.items = sparse2 as unknown as MentionList;
  await viewer.updateComplete;
  expect(viewer.activeDescendantElement?.getAttribute('data-id')).to.equal('grace');

  viewer.items = [
    { suggestionId: 'new', label: 'New' },
    { suggestionId: 'ada', label: 'Ada' },
    { suggestionId: 'grace', label: 'Grace' },
  ];
  await viewer.updateComplete;
  expect(viewer.activeDescendantElement?.getAttribute('data-id')).to.equal('new');

  // 2. Nullish JS query binding does not throw and keeps all items visible (L982).
  (viewer as unknown as { query: unknown }).query = undefined;
  expect(viewer.filteredItems.length).to.equal(3);
  viewer.query = '';
  await viewer.updateComplete;

  // 3. focusActiveOption re-checks ownsFocus right before focusing the option (L1088).
  let checks = 0;
  const ok = await viewer.focusActiveOption({ ownsFocus: () => ++checks <= 2 });
  expect(ok).to.equal(false);
  expect(document.activeElement === textarea).to.equal(true);

  // 4. Closing preserves authored empty aria-activedescendant="" on the textarea (L829).
  viewer.open = false;
  await viewer.updateComplete;
  expect(textarea.hasAttribute('aria-activedescendant')).to.equal(true);
  expect(textarea.getAttribute('aria-activedescendant')).to.equal('');

  // 5. Locale change that empties filtered matches while _ownsFocus is true makes the empty listbox focusable (L1415).
  viewer.strings = { mentionSuggestions: 'Suggestions', noMatches: 'No matches' };
  viewer.locale = 'en';
  viewer.items = [{ suggestionId: 'dot', label: 'I' }];
  viewer.query = 'i';
  viewer.open = true;
  await viewer.updateComplete;
  await waitUntil(() => getComputedStyle(viewer.activeDescendantElement!).visibility === 'visible');
  expect(await viewer.focusActiveOption()).to.equal(true);
  viewer.locale = 'tr';
  await viewer.updateComplete;
  expect(viewer.shadowRoot!.querySelector('[part="listbox"]')?.getAttribute('tabindex')).to.equal('0');
  viewer.open = false;
  await viewer.updateComplete;

  // 6. Windowless document anchor with caretRect falls back to global DOMRect (L1304).
  const inertDoc = document.implementation.createHTMLDocument('');
  const surface = inertDoc.createElement('div') as HTMLElement & { caretRect?: () => { left: number; top: number; height: number } };
  inertDoc.body.append(surface);
  surface.caretRect = () => ({ left: 210, top: 48, height: 16 });
  const foreignViewer = await fixture<LyraMentionPopover>(
    html`<lr-mention-popover data-lr-theme-scope style="--lr-transition-fast:0s"></lr-mention-popover>`,
  );
  foreignViewer.anchor = surface;
  foreignViewer.items = [{ suggestionId: 'a', label: 'Ada' }];
  foreignViewer.open = true;
  await foreignViewer.updateComplete;
  const listbox = foreignViewer.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
  await waitUntil(() => Math.abs(listbox.getBoundingClientRect().left - 210) <= 2, 'windowless caretRect positioned');
  expect(foreignViewer.open).to.equal(true);
  foreignViewer.open = false;
  await foreignViewer.updateComplete;
});
