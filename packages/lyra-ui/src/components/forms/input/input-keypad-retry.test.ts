import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-input.js';
import type { LyraInput } from './input.class.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

const MESSAGE = 'This component could not be loaded.';
const spoken = (): number => sinkTexts('assertive').filter((text) => text === MESSAGE).length;
const part = (el: Element, name: string): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);
// wait-reason: a second request or announcement would come late.
const pause = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 200); });

/** A field whose keypad and formatting code never arrives. */
async function offlineField(setup: Partial<LyraInput>): Promise<{ el: LyraInput; attempts: () => number }> {
  let attempts = 0;
  const el = document.createElement('lr-input') as LyraInput;
  Object.assign(el, { label: 'PIN', ...setup, loadStagedKeypad: () => { attempts += 1; return Promise.resolve(undefined); } });
  const parent = await fixture<HTMLDivElement>(html`<div></div>`);
  parent.append(el);
  await el.updateComplete;
  return { el, attempts: () => attempts };
}

// Its own file: the keypad code loads once per page, and here it must be missing.
describe('lr-input asks again for its keypad', () => {
  it('once for a mouse click on the retry button from outside the field', async () => {
    const { el, attempts } = await offlineField({ keypad: true });
    await waitUntil(() => part(el, 'load-retry') !== null, 'the notice');
    await pause();
    expect(attempts()).to.equal(1);
    const before = spoken();
    const box = part(el, 'load-retry')!.getBoundingClientRect();
    try {
      await sendMouse({ type: 'click', position: [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)] });
      await waitUntil(() => attempts() > 1, 'the retry');
      await pause();
      expect(attempts(), 'one request').to.equal(2);
      expect(spoken() - before, 'one announcement').to.equal(1);
      part(el, 'load-retry')!.blur();
      el.focus();
      await waitUntil(() => attempts() === 3, 'focus on the field still asks again');
    } finally {
      await resetMouse();
    }
  });

  it('when the keypad is switched on after only the formatting failed', async () => {
    const { el, attempts } = await offlineField({ formatValue: (value: string) => value });
    await pause();
    expect(attempts()).to.equal(1);
    expect(part(el, 'load-error') === null, 'formatting has no notice').to.equal(true);
    const before = spoken();
    el.keypad = true;
    await waitUntil(() => part(el, 'load-error') !== null, 'the notice');
    await waitUntil(() => spoken() === before + 1, 'the announcement');
    expect(attempts()).to.equal(2);
    el.hint = 'Four digits';
    await el.updateComplete;
    await pause();
    expect(attempts(), 'another update does not ask').to.equal(2);
  });
});
