import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-time-range.js';
import type { LyraTimeRange } from '../../lr-time-range.js';

describe('lr-time-range contracts', () => {
  it('contains same-task handle focus when an ancestor fieldset disables', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-time-range aria-label="Window" min="0" max="100" start="20" end="80"></lr-time-range>
      </fieldset>
    `);
    const el = fieldset.querySelector<LyraTimeRange>('lr-time-range')!;
    await el.updateComplete;
    let focusCount = 0;
    el.addEventListener('focus', () => { focusCount++; });

    fieldset.disabled = true;
    el.shadowRoot!.querySelector<HTMLElement>('[part="handle-start"]')!.dispatchEvent(
      new FocusEvent('focus', { bubbles: true, composed: true }),
    );
    expect(focusCount).to.equal(0);
  });

  it('restores default size on removal and normalizes invalid reflected size attributes', async () => {
    const el = await fixture<LyraTimeRange>(html`
      <lr-time-range aria-label="Window" size="bogus" min="0" max="100" start="10" end="50"></lr-time-range>
    `);
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');

    el.size = 'l';
    await el.updateComplete;
    el.removeAttribute('size');
    await el.updateComplete;
    expect(el.size).to.equal('m');
  });

  it('saturates keyboard shortcuts at bounds while preserving step <= 0 no-op behavior', async () => {
    const el = await fixture<LyraTimeRange>(html`
      <lr-time-range aria-label="Window" min="0" max="100" step="10" start="95" end="100"></lr-time-range>
    `);
    await el.updateComplete;
    const startHandle = el.shadowRoot!.querySelector<HTMLElement>('[part="handle-start"]')!;
    startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.start).to.equal(100);

    startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.start).to.equal(0);

    el.step = 0;
    await el.updateComplete;
    startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.start).to.equal(0);
  });
});
