import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import '../../lr-chat-viewport.js';
import type { LyraChatViewport } from './chat-viewport.class.js';
import { countCalls, recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('does not re-enroll 1,000 known messages on an unchanged observer arm', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport>${Array.from({length:1000}, (_, i) => html`<div>${i}</div>`)}</lr-chat-viewport>`);
  const probe = el as unknown as {knownProjectedNodes: WeakSet<Element>; armObservers(): void};
  const calls = countCalls(probe.knownProjectedNodes, 'add');
  try {
    probe.armObservers();
    expect(calls.calls).to.equal(0);
    recordScaleMeasurement('lr-chat-viewport', 'observer-arm@1000', {enrollments: calls.calls});
  } finally { calls.restore(); }
});

const rows = (count: number) => Array.from({ length: count }, (_, i) => html`<div>${i}</div>`);
const row = (text: string): HTMLElement => Object.assign(document.createElement('div'), { textContent: text });

for (const live of ['off', 'polite'] as const) it(`checks only the new message on each append, live ${live}`, async () => {
  const checks: number[] = [];
  for (const count of [100, 1000]) {
    const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport live=${live}>${rows(count)}</lr-chat-viewport>`);
    await aTimeout(50);
    const probe = el as unknown as { knownProjectedNodes: WeakSet<Element>; collectMessageElements(): Element[] };
    const known = countCalls(probe.knownProjectedNodes, 'has');
    const lists = countCalls(probe, 'collectMessageElements');
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])')!;
    const assigned = countCalls(slot, 'assignedElements');
    try {
      for (let i = 0; i < 20; i++) {
        el.append(row(`new ${i}`));
        await aTimeout(0);
      }
      checks.push(known.calls);
      expect(lists.calls, 'lists built').to.be.lessThan(3);
      expect(assigned.calls, 'reads of the whole slot').to.be.lessThan(3);
    } finally { known.restore(); lists.restore(); assigned.restore(); }
  }
  expect(checks[1]).to.equal(checks[0]);
  expect(checks[1]).to.be.lessThan(41);
});

it('still announces a child that moves into the transcript while another is added, each once', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport>${rows(3)}<div slot="elsewhere">moved</div></lr-chat-viewport>`);
  el.append(row('before'));
  await aTimeout(0);
  el.live = 'polite';
  await el.updateComplete;
  const said: Node[] = [];
  const probe = el as unknown as { announceProjectedNode(node: Node): void };
  probe.announceProjectedNode = (node) => { said.push(node); };
  const moved = el.querySelector('[slot]')!;
  moved.removeAttribute('slot');
  const added = row('added');
  el.append(added);
  await aTimeout(0);
  expect(said.length).to.equal(2);
  expect(said.includes(moved) && said.includes(added)).to.equal(true);
  el.querySelector('div')!.remove();
  el.append(row('last'));
  await aTimeout(0);
  expect(said.length).to.equal(3);
});
