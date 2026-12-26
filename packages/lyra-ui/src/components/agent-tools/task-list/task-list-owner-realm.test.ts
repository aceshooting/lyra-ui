import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import '../../lr-task-list.js';
import type { LyraTaskList, TaskItem } from '../../lr-task-list.js';

before(() => expectDevWarning('change-in-update'));

const items = (count: number): TaskItem[] => Array.from({ length: count }, (_, i) => ({ id: `t${i}`, label: `Task ${i}`, status: 'pending' }));
const rows = (el: LyraTaskList): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')];
const press = (target: HTMLElement, key: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init }));
};

it('admits a partly malformed plan', async () => {
  const hostile = [
    { id: 'a', label: 7, status: 'pending', children: [{ id: 'a1', label: 3, status: 'x', detail: 4 }, { id: 'a1', status: 'pending' }] },
    ...items(3),
  ] as unknown as TaskItem[];
  const el = await fixture<LyraTaskList>(html`<lr-task-list reorderable .items=${hostile}></lr-task-list>`);
  let requests = 0;
  el.addEventListener('lr-reorder', () => { requests += 1; });
  press(rows(el)[0]!, 'ArrowDown', { ctrlKey: true });
  expect(rows(el).length).to.be.greaterThan(0);
  expect(requests).to.equal(0);
});

it('keeps reorder keys and scrolling harmless when rows leave the page or the window', async () => {
  const box = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
    <lr-task-list reorderable .maxNodes=${5_000} .items=${items(1_200)}></lr-task-list></div>`);
  const el = box.querySelector<LyraTaskList>('lr-task-list')!;
  await nextFrame();
  await el.updateComplete;
  box.scrollTop = 4_000;
  box.dispatchEvent(new Event('scroll'));
  box.dispatchEvent(new Event('scroll'));
  box.style.display = 'none';
  await nextFrame();
  box.dispatchEvent(new Event('scroll'));
  box.style.display = '';
  const owner = document.implementation.createHTMLDocument();
  try {
    owner.body.append(el);
    el.items = items(1_300);
    await el.updateComplete;
    press(rows(el)[0]!, 'ArrowDown', { ctrlKey: true });
    await el.updateComplete;
    el.items = items(1_300);
    await el.updateComplete;
    expect(rows(el).length).to.be.greaterThan(0);
  } finally {
    el.remove();
  }
});

it('handles keyboard navigation, reorder shortcuts, and shadow-ancestor scrolling inside a same-origin iframe', async () => {
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size: 600px; block-size: 360px"></iframe>`);
  const frameDoc = iframe.contentDocument!;
  const scroller = frameDoc.createElement('div');
  scroller.style.blockSize = '240px';
  scroller.style.overflow = 'auto';
  const shadowHost = frameDoc.createElement('div');
  const shadow = shadowHost.attachShadow({ mode: 'open' });
  scroller.append(shadowHost);
  frameDoc.body.append(scroller);

  const el = document.createElement('lr-task-list') as LyraTaskList;
  el.reorderable = true;
  el.maxNodes = 5_000;
  el.items = items(300);
  shadow.append(el);
  await nextFrame();
  await el.updateComplete;

  const firstItem = rows(el)[0]!;
  expect(scroller instanceof HTMLElement).to.equal(false);
  expect(el.ownerDocument === frameDoc).to.equal(true);
  let reorders = 0;
  el.addEventListener('lr-reorder', () => { reorders += 1; });
  firstItem.focus();
  firstItem.dispatchEvent(new iframe.contentWindow!.KeyboardEvent('keydown', {
    key: 'ArrowDown', ctrlKey: true, bubbles: true, composed: true, cancelable: true,
  }));
  await el.updateComplete;
  expect(reorders).to.equal(1);

  scroller.scrollTop = scroller.scrollHeight;
  scroller.dispatchEvent(new iframe.contentWindow!.Event('scroll'));
  await nextFrame();
  await el.updateComplete;
  expect(rows(el).length).to.be.greaterThan(0);
});
