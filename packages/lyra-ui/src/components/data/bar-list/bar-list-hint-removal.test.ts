import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-bar-list.js';
import type { LyraBarList } from '../../lr-bar-list.js';

it('closes the hint and drops its description when the focused label control is removed', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" .items=${[
    { key: 'a', label: 'Alpha', value: 3, hint: 'First hint' }, { key: 'b', label: 'Beta', value: 2, hint: 'Second hint' },
  ]}><button slot="label-a">First category</button></lr-bar-list>`);
  const control = el.querySelector('button')!;
  const shown = (): number => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tooltip"]')].filter((tip) => !tip.hidden).length;
  await focusByKeyboard(control);
  await waitUntil(() => shown() === 1, 'keyboard focus opens the hint');
  control.remove();
  await waitUntil(() => shown() === 0, 'the hint closes with its control');
  await waitUntil(() => el.querySelectorAll('span[hidden]').length === 0, 'the description proxy leaves the host');
  expect(el.shadowRoot!.textContent).to.include('Alpha');
});

it('closes the hint when the focused label control is moved to another slot', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" .items=${[
    { key: 'a', label: 'Alpha', value: 3, hint: 'First hint' },
  ]}><button slot="label-a">First category</button></lr-bar-list>`);
  const control = el.querySelector('button')!;
  const tip = el.shadowRoot!.querySelector<HTMLElement>('[role="tooltip"]')!;
  await focusByKeyboard(control);
  await waitUntil(() => !tip.hidden, 'keyboard focus opens the hint');
  control.slot = 'unused';
  await waitUntil(() => tip.hidden, 'the hint closes');
  await waitUntil(() => el.querySelectorAll('span[hidden]').length === 0, 'the description proxy leaves the host');
});
