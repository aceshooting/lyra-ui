import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-button.js';
import '../../lr-prompt-input.js';
import type { LyraPromptInput } from './prompt-input.class.js';
import type { LyraChatComposer } from '../chat-composer/chat-composer.class.js';

const LABELS = ['Search the web', 'Add a document', 'Change the style', 'Read aloud'];
const composerOf = (el: Element): LyraChatComposer => el.shadowRoot!.querySelector<LyraChatComposer>('[part="composer"]')!;
const part = (el: Element, name: string): HTMLElement => composerOf(el).shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
const slots = (root: Element): string[] => [...root.querySelectorAll('lr-button')].map((button) => button.slot);
const folded = (root: Element): number => slots(root).filter((slot) => slot.endsWith('overflow')).length;
const buttons = (slot: string) => LABELS.map((label) =>
  html`<lr-button slot=${slot}><svg slot="start" width="16" height="16" aria-hidden="true"></svg>${label}</lr-button>`);

async function settle(): Promise<void> {
  for (let frame = 0; frame < 5; frame++) await nextFrame();
}
async function resize(el: HTMLElement, width: number): Promise<void> {
  el.style.inlineSize = `${width}px`;
  await settle();
}
/** Narrows `el` until its toolbar has at most `room`, and returns the width of `el` then. */
async function narrowTo(el: HTMLElement, room: number): Promise<number> {
  let width = 500;
  for (; width > 100; width -= 20) {
    await resize(el, width);
    if (part(el, 'toolbar').clientWidth <= room) break;
  }
  return width;
}

async function openPopup(el: Element): Promise<void> {
  await focusByKeyboard(part(el, 'toolbar-overflow-button'));
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => part(el, 'toolbar-overflow-popup').getBoundingClientRect().width > 0 &&
    getComputedStyle(part(el, 'toolbar-overflow-popup')).visibility === 'visible', 'the popup opens');
}

for (const dir of ['ltr', 'rtl']) {
  it(`folds the forwarded toolbar controls and brings them back (${dir})`, async () => {
    const el = await fixture<LyraPromptInput>(html`<lr-prompt-input dir=${dir} lang="en" toolbar-overflow="collapse"
      style="inline-size: 1000px">${buttons('toolbar')}</lr-prompt-input>`);
    await settle();
    const before = [...el.querySelectorAll('lr-button')];
    expect(folded(el)).to.equal(0);
    await resize(el, 170);
    expect(folded(el)).to.be.within(1, 3);
    const row = part(el, 'toolbar').getBoundingClientRect();
    for (const button of before.filter((item) => item.slot === 'toolbar')) {
      const { left, right } = button.getBoundingClientRect();
      expect([left >= row.left - 1, right <= row.right + 1]).to.deep.equal([true, true]);
    }

    await openPopup(el);
    const last = before.at(-1)!;
    expect(last.getBoundingClientRect().width).to.be.greaterThan(0);
    await expect(el).to.be.accessible();
    last.focus();
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => composerOf(el).shadowRoot!.activeElement === part(el, 'toolbar-overflow-button'), 'the button has the focus again');

    await resize(el, 1000);
    expect(slots(el)).to.deep.equal(LABELS.map(() => 'toolbar'));
    expect([...el.querySelectorAll('lr-button')].every((button, index) => button === before[index])).to.equal(true);
    await waitUntil(() => document.activeElement === last, 'the last control takes over from the button');

    await resize(el, 20);
    expect(folded(el), 'nothing is left in the toolbar slot').to.equal(4);
    expect(getComputedStyle(part(el, 'toolbar-overflow-button')).visibility).to.equal('visible');
    el.toolbarOverflow = 'wrap';
    await settle();
    expect(slots(el)).to.deep.equal(LABELS.map(() => 'toolbar'));
    expect(before.every((button) => button.getBoundingClientRect().width > 0)).to.equal(true);
  });
}

it('folds controls that another component forwards through both slots, and only then', async () => {
  for (const both of [true, false]) {
    const page = await fixture<HTMLElement>(html`<div lang="en">${buttons('tools')}</div>`);
    page.attachShadow({ mode: 'open' }).innerHTML = `<lr-prompt-input toolbar-overflow="collapse" style="inline-size: 170px">
      <slot name="tools" slot="toolbar"></slot>${both ? '<slot name="tools-overflow" slot="toolbar-overflow"></slot>' : ''}
    </lr-prompt-input>`;
    const el = page.shadowRoot!.querySelector('lr-prompt-input')!;
    await el.updateComplete;
    await settle();
    if (both) expect(folded(page)).to.be.within(1, 3);
    else expect(folded(page)).to.equal(0);
    await resize(el, 1000);
    expect(slots(page)).to.deep.equal(LABELS.map(() => 'tools'));
  }
});

it('counts the fallback of a forwarded slot that nobody fills', async () => {
  const page = await fixture<HTMLElement>(html`<div lang="en"></div>`);
  page.attachShadow({ mode: 'open' }).innerHTML = `<style>button { box-sizing: border-box; flex: none; inline-size: 110px; }</style>
    <lr-prompt-input toolbar-overflow="collapse" style="inline-size: 1000px">
      <slot name="tools" slot="toolbar"><button id="fallback">One</button></slot><slot name="tools-overflow" slot="toolbar-overflow"></slot>
      <button id="direct" slot="toolbar">Two</button>
    </lr-prompt-input>`;
  const el = page.shadowRoot!.querySelector('lr-prompt-input')!;
  await el.updateComplete;
  await settle();
  const direct = page.shadowRoot!.querySelector<HTMLElement>('#direct')!;
  expect(direct.slot).to.equal('toolbar');
  const toolbar = part(el, 'toolbar');
  await narrowTo(el, 190);
  expect(direct.slot, 'room for one and the button').to.equal('toolbar-overflow');
  const row = toolbar.getBoundingClientRect();
  const fallback = page.shadowRoot!.querySelector('#fallback')!.getBoundingClientRect();
  expect(fallback.width).to.be.closeTo(110, 1);
  expect([fallback.left >= row.left - 1, fallback.right <= row.right + 1]).to.deep.equal([true, true]);
  await resize(el, 1000);
  expect(direct.slot).to.equal('toolbar');
});

it('keeps the first control of a forwarded slot that has a fallback on the row', async () => {
  const page = await fixture<HTMLElement>(html`<div lang="en">${['One', 'Two', 'Three'].map((label) =>
    html`<button slot="tools" style="box-sizing: border-box; flex: none; inline-size: 110px">${label}</button>`)}</div>`);
  page.attachShadow({ mode: 'open' }).innerHTML = `<lr-prompt-input toolbar-overflow="collapse" style="inline-size: 1000px">
      <slot name="tools" slot="toolbar"><button id="fallback">None</button></slot><slot name="tools-overflow" slot="toolbar-overflow"></slot>
    </lr-prompt-input>`;
  const el = page.shadowRoot!.querySelector('lr-prompt-input')!;
  await el.updateComplete;
  await settle();
  const places = (): string[] => [...page.children].map((button) => button.slot);
  const fallbackWidth = (): number => page.shadowRoot!.querySelector('#fallback')!.getBoundingClientRect().width;
  const narrow = await narrowTo(el, 190);
  for (const width of [narrow, narrow - 60]) {
    await resize(el, width);
    expect(places(), `width of ${width}`).to.deep.equal(['tools', 'tools-overflow', 'tools-overflow']);
    expect(fallbackWidth()).to.equal(0);
    expect(part(el, 'toolbar-overflow-button').getBoundingClientRect().width).to.be.greaterThan(0);
  }
  page.firstElementChild!.remove();
  await settle();
  expect(places(), 'the next one takes its place').to.deep.equal(['tools', 'tools-overflow']);
  await resize(el, 1000);
  expect(places()).to.deep.equal(['tools', 'tools']);
  expect([...page.children].map((button) => button.textContent)).to.deep.equal(['Two', 'Three']);
});

it('wraps the toolbar unless told otherwise', async () => {
  const el = await fixture<LyraPromptInput>(html`<lr-prompt-input style="inline-size: 170px">${buttons('toolbar')}</lr-prompt-input>`);
  await settle();
  expect([el.toolbarOverflow, el.hasAttribute('toolbar-overflow'), folded(el), part(el, 'toolbar-overflow-button') === null])
    .to.deep.equal(['wrap', false, 0, true]);
  el.setAttribute('toolbar-overflow', 'unknown');
  expect(el.toolbarOverflow).to.equal('wrap');
});
