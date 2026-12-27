import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-date-input.js';
import '../lr-date-picker.js';
import '../lr-period-picker.js';
import '../lr-rubric-form.js';
import '../lr-input.js';
import type { LyraInput } from './input/input.class.js';
import type { LyraDateInput } from './date-picker/date-input.class.js';
import type { LyraDatePicker } from './date-picker/date-picker.class.js';
import type { LyraPeriodPicker } from './period-picker/period-picker.class.js';
import type { LyraRubricForm } from './rubric-form/rubric-form.class.js';
import { defineLazyChildren } from '../../internal/lazy-children.js';
import { captureConsoleWarnings } from '../../../test/expected-dev-warnings.js';
import { sinkTexts } from '../../../test/announcements.js';

type Host = HTMLElement & { readonly updateComplete: Promise<unknown> };
const part = (host: Element, name: string): HTMLElement | null => host.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);

/** Fails the loads of `owner` until `restore()`; the child's tag must not be registered yet. */
function failing(owner: string, child: string, load: () => Promise<unknown>): () => void {
  let online = false;
  defineLazyChildren(owner, { [child]: () => (online ? load() : Promise.reject(new Error('offline'))) });
  return () => { online = true; };
}

async function expectNoticeThenRecovery<T extends Host>(mount: () => Promise<T>, restore: () => void): Promise<T> {
  let host!: T;
  await captureConsoleWarnings(async () => {
    host = await mount();
    await host.updateComplete;
    await waitUntil(() => part(host, 'load-error') !== null, 'the notice');
    expect(part(host, 'load-error')!.textContent!.trim()).to.not.equal('');
    part(host, 'load-retry')!.click();
    await host.updateComplete;
    await host.updateComplete;
    expect(part(host, 'load-error') !== null, 'still missing after a failed retry').to.equal(true);
  });
  restore();
  const retry = part(host, 'load-retry')!;
  retry.focus();
  retry.click();
  await waitUntil(() => part(host, 'load-error') === null, 'the notice goes when the code arrives');
  await waitUntil(() => host.matches(':focus-within'), 'focus stays in the control');
  return host;
}

// Its own file: a child registers once per page, and here it must be missing at first. The time
// field comes first, because a calendar that loads would bring the later cases their children.
describe('a form control whose inner part cannot be loaded', () => {
  it('shows a notice with a retry in lr-date-picker', async () => {
    const restore = failing('date-picker', 'time-input', () => import('../lr-time-input.js'));
    const el = await expectNoticeThenRecovery(() => fixture<LyraDatePicker>(
      html`<lr-date-picker mode="range" with-time value="2026-03-02/2026-03-04"></lr-date-picker>`,
    ), restore);
    await expect(el).to.be.accessible();
  });

  it('shows a notice with a retry in the lr-period-picker popup', async () => {
    const restore = failing('period-picker', 'known-date', () => import('../lr-known-date.js'));
    await expectNoticeThenRecovery(async () => {
      const el = await fixture<LyraPeriodPicker>(html`<lr-period-picker value="custom:2026-03-02/2026-03-04"></lr-period-picker>`);
      part(el, 'trigger')!.click();
      return el;
    }, restore);
  });

  it('shows a notice with a retry in lr-input when the keypad is missing', async () => {
    const el = document.createElement('lr-input') as LyraInput;
    Object.assign(el, { label: 'PIN', keypad: true, loadStagedKeypad: () => Promise.resolve(undefined) });
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(part(el, 'load-error') !== null).to.equal(true);
      await waitUntil(() => sinkTexts('assertive').includes(part(el, 'load-error')!.textContent!.trim()), 'the announcement');
      await expect(el).to.be.accessible();
      const runtime = await import('./input/input-staged-keypad-runtime.js');
      Object.assign(el, { loadStagedKeypad: () => Promise.resolve(runtime) });
      part(el, 'load-retry')!.click();
      await waitUntil(() => part(el, 'load-error') === null, 'the notice goes');
    } finally {
      el.remove();
    }
  });

  it('shows a notice in lr-rubric-form when a category control is missing', async () => {
    const original = CustomElementRegistry.prototype.define;
    CustomElementRegistry.prototype.define = function (name, ...rest) {
      if (name === 'lr-select') throw new Error('offline');
      original.call(this, name, ...rest);
    };
    try {
      await captureConsoleWarnings(async () => {
        const el = await fixture<LyraRubricForm>(html`<lr-rubric-form
          .keys=${[{ key: 'tone', type: 'category', options: ['Warm', 'Neutral'] }]}
        ></lr-rubric-form>`);
        await waitUntil(() => part(el, 'load-retry') !== null, 'the notice');
      });
    } finally {
      CustomElementRegistry.prototype.define = original;
    }
  });

  it('shows no notice while the parts load', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input label="Start" value="2026-03-02"></lr-date-input>`);
    await el.show();
    await el.updateComplete;
    expect(part(el, 'date-picker') !== null && part(el, 'load-error') === null).to.equal(true);
  });
});
