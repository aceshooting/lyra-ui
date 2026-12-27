import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-date-input.js';
import type { LyraDateInput } from './date-input.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';

// Its own file: the calendar registers once per page, and here it must be missing at first.
it('shows a notice in the popup once the calendar failed to load, not before, and loads it on Retry', async () => {
  let online = false;
  let fail: ((error: Error) => void) | undefined;
  defineLazyChildren('date-input', {
    'date-picker': () => (online ? import('../../lr-date-picker.js') : fail ? Promise.reject(new Error('offline')) : new Promise((_, reject) => { fail = reject; })),
  });
  const el = await fixture<LyraDateInput>(html`<lr-date-input label="Start" value="2026-03-02"></lr-date-input>`);
  const part = (name: string): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);
  await captureConsoleWarnings(async () => {
    void el.show();
    await waitUntil(() => fail !== undefined, 'the calendar is requested');
    // wait-reason: an unwanted notice would come with a later update.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(part('load-error') === null, 'no notice while the calendar loads').to.equal(true);
    fail!(new Error('offline'));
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
