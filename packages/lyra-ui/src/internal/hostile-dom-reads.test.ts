import { expect, fixture, html } from '@open-wc/testing';
import { hasRealContent, nextId } from './a11y.js';
import { isKeyboardFocusEvent, lastInputModality, trackInputModality } from './focus-modality.js';
import { isRovingTargetAvailable, resolveListMove } from './list-navigation.js';
import { collectRenderedTree, DEFAULT_RENDERED_TREE_TRAVERSAL_LIMITS } from './rendered-tree-traversal.js';
import { revealWithinScrollParent } from './scroll-region.js';

const refuse = (): never => { throw new Error('unreadable'); };

it('keeps walking the tree past an element whose child list cannot be read', async () => {
  const page = await fixture<HTMLDivElement>(html`<div><section><b></b></section><article><i></i></article></div>`);
  Object.defineProperty(page.querySelector('section')!.childNodes, 'item', { configurable: true, value: refuse });
  const { elements } = collectRenderedTree(page as unknown as ShadowRoot, DEFAULT_RENDERED_TREE_TRAVERSAL_LIMITS,
    { work: 0 } as Parameters<typeof collectRenderedTree>[2], 'test');
  expect(elements.map(element => element.localName)).to.include.members(['section', 'article', 'i']);
  expect(elements.map(element => element.localName)).to.not.include('b');
});

it('treats a control whose :disabled state cannot be matched as available', async () => {
  const button = await fixture<HTMLButtonElement>(html`<button>Open</button>`);
  Object.defineProperty(button, 'matches', { configurable: true, value: refuse });
  expect(isRovingTargetAvailable(button)).to.equal(true);
  button.disabled = true;
  expect(isRovingTargetAvailable(button)).to.equal(false);
});

it('moves nowhere when a clamped strip has no available item at its edge', () => {
  const options = { count: 3, current: -1, orientation: 'vertical', clamp: true, backwardFromMissing: 'first' } as const;
  expect(resolveListMove('ArrowUp', { ...options, isAvailable: () => false })).to.equal(null);
  expect(resolveListMove('ArrowUp', { ...options, isAvailable: index => index === 2 })).to.equal(2);
});

it('recognizes keyboard focus on an event that cannot report its path', async () => {
  trackInputModality(document);
  const button = await fixture<HTMLButtonElement>(html`<button>Open</button>`);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  button.focus();
  expect(isKeyboardFocusEvent({ type: 'focusin', target: button } as unknown as Event)).to.equal(true);
  expect(isKeyboardFocusEvent({ type: 'focusin', target: null } as unknown as Event)).to.equal(false);
  expect(lastInputModality(document)).to.equal('keyboard');
});

it('counts elements and text as content, but not comments or blank text', () => {
  const comment = document.createComment('marker');
  expect(hasRealContent([comment, document.createTextNode('  \n')])).to.equal(false);
  expect(hasRealContent([comment, document.createTextNode(' a ')])).to.equal(true);
  expect(hasRealContent([comment, document.createElement('hr')])).to.equal(true);
});

it('refuses to reuse an id once the shared sequence is exhausted', () => {
  const before = nextId('sequence');
  const state = (window.top as unknown as Record<symbol, { counter: number }>)[Symbol.for('@aceshooting/lyra-ui.next-id-state.v1')]!;
  const { counter } = state;
  expect(before).to.equal(`lr-sequence-${counter}`);
  try {
    state.counter = Number.MAX_SAFE_INTEGER;
    expect(() => nextId('sequence')).to.throw(RangeError);
  } finally {
    state.counter = counter;
  }
  expect(nextId('sequence')).to.equal(`lr-sequence-${counter + 1}`);
});

it('scrolls nothing for an element outside any document', () => {
  const scroller = document.createElement('div');
  scroller.style.cssText = 'overflow: auto; block-size: 10px';
  const item = scroller.appendChild(document.createElement('p'));
  expect(() => revealWithinScrollParent(item, { block: 'center' })).to.not.throw();
  expect(scroller.scrollTop).to.equal(0);
});
