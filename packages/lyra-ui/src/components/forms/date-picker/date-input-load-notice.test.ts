import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-date-input.js';
import type { LyraDateInput } from './date-input.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';

// Its own file: the calendar registers once per page, and here it must be missing at first.
it('shows a notice in the popup while the calendar is missing, and loads it on Retry', async () => {
  let online = false;
  defineLazyChildren('date-input', {
    'date-picker': () => (online ? import('../../lr-date-picker.js') : Promise.reject(new Error('offline'))),
  });
  const el = await fixture<LyraDateInput>(html`<lr-date-input label="Start" value="2026-03-02"></lr-date-input>`);
  const part = (name: string): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);
  await captureConsoleWarnings(async () => {
    void el.show();
    await waitUntil(() => part('load-retry') !== null, 'the notice');
  });
  expect(part('popup')!.contains(part('load-error'))).to.equal(true);
  online = true;
  await waitUntil(() => getComputedStyle(part('popup')!).visibility === 'visible', 'the open popup');
  part('load-retry')!.focus();
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('load-retry');
  part('load-retry')!.click();
  await waitUntil(() => part('load-retry') === null, 'the notice goes');
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'date-picker', 'focus moves to the calendar');
});
