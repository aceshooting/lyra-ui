import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';
it('refreshes a stable unknown label callback after an explicit coalesced update', async () => {
  let label = 'Before';
  const el = await fixture<LyraSelect>(html`<lr-select label="Choice" with-unknown-option><lr-option value="known">Known</lr-option></lr-select>`);
  el.getUnknownLabel = () => label; el.value = 'missing'; await el.show(); await nextFrame(); await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="listbox"]')?.textContent).contain('Before');
  label = 'After'; el.label = 'Updated'; el.requestUpdate(); await el.updateComplete; await nextFrame();
  expect(el.shadowRoot!.querySelector('[part="listbox"]')?.textContent).contain('After');
});

it('resets to an option that arrived already selected after the control', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-select name="size" label="Size"></lr-select></form>`);
  const el = form.querySelector('lr-select')!;
  el.innerHTML = '<lr-option value="s">Small</lr-option><lr-option value="m" selected>Medium</lr-option>';
  await nextFrame();
  await el.updateComplete;
  expect(el.value).to.equal('m');
  el.value = 's';
  await el.updateComplete;
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal('m');
});
