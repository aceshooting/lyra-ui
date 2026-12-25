import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-dialog.js';
import '../components/lr-input.js';
import '../components/lr-checkbox.js';
import type { LyraDialog } from '../components/overlays/dialog/dialog.class.js';

const described = (target: Element): (string | null)[] =>
  ((target as HTMLElement & { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements ?? []).map((el) => el.id);

it('has the host description in the first render and in the update that adds one', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <p id="hd-text">Delivery takes two days.</p>
    <lr-input aria-describedby="hd-text" label="Street"></lr-input>
    <lr-checkbox>Express</lr-checkbox>
  </div>`);
  const input = wrapper.querySelector('lr-input')!;
  await input.updateComplete;
  expect(described(input.shadowRoot!.querySelector('input')!)).to.include('hd-text');
  const checkbox = wrapper.querySelector('lr-checkbox')!;
  checkbox.setAttribute('aria-describedby', 'hd-text');
  await checkbox.updateComplete;
  expect(described(checkbox.shadowRoot!.querySelector('input,[role="checkbox"]')!)).to.include('hd-text');

  const dialog = document.createElement('lr-dialog') as LyraDialog;
  dialog.label = 'Ship';
  dialog.append(document.createElement('button'));
  dialog.setAttribute('aria-describedby', 'hd-text');
  const atFocus: (string | null)[][] = [];
  dialog.addEventListener('lr-initial-focus', () => {
    atFocus.push(described(dialog.shadowRoot!.querySelector('[role="dialog"]')!));
  });
  wrapper.append(dialog);
  await dialog.show();
  expect(atFocus.flat(), 'described before focus moves in').to.include('hd-text');
  await dialog.hide();
});
