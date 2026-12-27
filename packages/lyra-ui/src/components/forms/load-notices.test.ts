import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { inNewPage } from '../../../test/new-page.js';
import '../lr-date-picker.js';
import '../lr-period-picker.js';
import '../lr-rubric-form.js';
import '../lr-input.js';
import type { LyraInput } from './input/input.class.js';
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
  // The import can take longer than a second while many test files run.
  await waitUntil(() => part(host, 'load-error') === null, 'the notice goes when the code arrives', { timeout: 5000 });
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
    const { loadStagedKeypad } = el as unknown as { loadStagedKeypad: () => Promise<unknown> };
    Object.assign(el, { label: 'PIN', keypad: true, loadStagedKeypad: () => Promise.resolve(undefined) });
    const fieldset = document.createElement('fieldset');
    fieldset.append(el);
    document.body.append(fieldset);
    try {
      await el.updateComplete;
      expect(part(el, 'load-error') !== null).to.equal(true);
      await waitUntil(() => sinkTexts('assertive').includes(part(el, 'load-error')!.textContent!.trim()), 'the announcement');
      await expect(el).to.be.accessible();
      Object.assign(el, { loadStagedKeypad });
      const retry = part(el, 'load-retry') as HTMLButtonElement;
      for (const [owner, disabled] of [[fieldset, true], [fieldset, false], [el, true], [el, false]] as const) {
        owner.disabled = disabled;
        if (disabled) retry.click();
        await el.updateComplete;
        expect(retry.disabled, `${owner.localName} disabled: ${disabled}`).to.equal(disabled);
        expect(retry.isConnected, 'a disabled field does not load again').to.equal(true);
      }
      retry.click();
      await waitUntil(() => part(el, 'keypad') !== null, 'the keypad');
      expect(part(el, 'load-error') === null).to.equal(true);
      const key = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="keypad-key"]')].find((button) => button.textContent!.trim() === '7')!;
      key.click();
      expect(el.value).to.equal('7');
    } finally {
      fieldset.remove();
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
          .keys=${[{ key: 'tone', type: 'category', options: [{ value: 'Warm' }, { value: 'Neutral' }] }]}
        ></lr-rubric-form>`);
        await waitUntil(() => part(el, 'load-retry') !== null, 'the notice');
        el.disabled = true;
        await el.updateComplete;
        expect((part(el, 'load-retry') as HTMLButtonElement).disabled).to.equal(true);
        el.disabled = false;
        el.keys = [{ key: 'accuracy', type: 'score', min: 0, max: 5 }];
        await waitUntil(() => part(el, 'load-error') === null, 'the notice goes with the last category');
        el.keys = [{ key: 'tone', type: 'category', options: [{ value: 'Warm' }, { value: 'Neutral' }] }];
        await waitUntil(() => part(el, 'load-error') !== null, 'a new category misses its control again');
      });
    } finally {
      CustomElementRegistry.prototype.define = original;
    }
  });
});

it('loads the missing category control when Retry is pressed on lr-rubric-form', async () => {
  const result = await inNewPage<boolean[]>(`
    await load('components/lr-rubric-form.ts');
    const form = document.createElement('lr-rubric-form');
    form.keys = [{ key: 'tone', type: 'category', options: [{ value: 'Warm' }, { value: 'Neutral' }] }];
    document.body.append(form);
    await settle(form);
    const retry = () => form.shadowRoot.querySelector('[part="load-retry"]');
    const ready = () => form.shadowRoot.querySelector('lr-select').matches(':defined');
    const before = ready();
    releaseChunk();
    retry().click();
    await settle(form);
    return [before, ready(), retry() === null];
  `, { offline: 'components/lr-select' });
  expect(result).to.deep.equal([false, true, true]);
});
