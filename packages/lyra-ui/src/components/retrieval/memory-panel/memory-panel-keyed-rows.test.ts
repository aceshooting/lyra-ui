import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-memory-panel.js';
import type { LyraMemoryItem, LyraMemoryPanel } from '../../lr-memory-panel.js';

const item = (id: string): LyraMemoryItem => ({ id, text: `${id} memory` });

it('keeps keyboard focus on the same memory when an earlier memory is removed', async () => {
  const el = await fixture<LyraMemoryPanel>(html`<lr-memory-panel .longTerm=${[item('a'), item('b'), item('c')]}></lr-memory-panel>`);
  const removes = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="remove-button"]')];
  await focusByKeyboard(removes[1]!);
  el.longTerm = [item('b'), item('c')];
  await el.updateComplete;
  const focused = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(focused?.closest<HTMLElement>('[part="item"]')?.dataset['id']).to.equal('b');
});

it('clears pending controlled focus across disconnect so reconnecting does not steal focus', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <button type="button">Outside</button>
    <lr-memory-panel .longTerm=${[item('a'), item('b')]}></lr-memory-panel>
  </div>`);
  const outside = wrapper.querySelector('button')!;
  const el = wrapper.querySelector<LyraMemoryPanel>('lr-memory-panel')!;
  const removeFirst = el.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
  await focusByKeyboard(removeFirst);
  el.longTerm = [];
  el.remove();
  await focusByKeyboard(outside);
  wrapper.append(el);
  await el.updateComplete;
  expect(document.activeElement === outside).to.equal(true);
});

it('disambiguates repeated short-term promotion labels while caching collapsed context', async () => {
  const el = await fixture<LyraMemoryPanel>(html`<lr-memory-panel
    .shortTerm=${[
      { id: '1', text: 'Same   text' },
      { id: '2', text: 'Same\u00AD text' },
      { id: '3', text: 'Distinct\nitem' },
    ]}
  ></lr-memory-panel>`);
  const labels = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="add-button"]')]
    .map((button) => button.getAttribute('aria-label') ?? '');
  expect(labels.length).to.equal(3);
  expect(labels[0]).to.include('1');
  expect(labels[1]).to.include('2');
  expect(labels[2]).to.include('Distinct item');
  expect(labels[2]).to.not.include('3');
});

for (const property of ['shortTerm', 'longTerm'] as const) {
  it(`keeps focus in a ${property} row when the application only asks for the memories to be read again`, async () => {
    const el = await fixture<LyraMemoryPanel>(html`<lr-memory-panel .shortTerm=${[item('a'), item('b')]} .longTerm=${[item('c'), item('d')]}></lr-memory-panel>`);
    const row = el.shadowRoot!.querySelectorAll<HTMLElement>(`[data-scope="${property === 'shortTerm' ? 'short-term' : 'long-term'}"] [part="item"]`)[1]!;
    await focusByKeyboard(row.querySelector<HTMLElement>('[part="remove-button"]')!);
    el.requestUpdate(property);
    await el.updateComplete;
    const focused = el.shadowRoot!.activeElement as HTMLElement | null;
    expect(focused?.closest<HTMLElement>('[part="item"]')?.dataset['id']).to.equal(property === 'shortTerm' ? 'b' : 'd');
  });
}
