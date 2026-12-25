import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-node-palette.js';
import type { LyraNodePalette } from '../../lr-node-palette.js';

it('keeps one roving stop when a disabled row handles a key after its item was replaced', async () => {
  const el = await fixture<LyraNodePalette>(html`<lr-node-palette .items=${[
    { type: 'one', label: 'One' }, { type: 'off', label: 'Off', disabled: true }, { type: 'two', label: 'Two' },
  ]}></lr-node-palette>`);
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-disabled="true"]')!;
  el.items = [{ type: 'three', label: 'Three' }];
  const event = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true, cancelable: true });
  row.dispatchEvent(event);
  expect(event.defaultPrevented).to.equal(true);
  await el.updateComplete;
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')];
  expect(rows.length).to.equal(1);
  expect(rows[0]!.tabIndex).to.equal(0);
});
