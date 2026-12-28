import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-time-input.js';
import type { LyraTimeInput } from './time-input.class.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';

function segment(el: LyraTimeInput, name: string): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>(`[data-segment="${name}"]`)!;
}

describe('lr-time-input reduced motion, disconnect buffer reset, bitmask grid, without-picker, and tokens', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
  });

  it('revalidates a dirty time immediately when the default shifts the step grid', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-time-input step="3600" value="09:00"></lr-time-input></form>`);
    const el = form.querySelector('lr-time-input')!;
    el.value = '10:00';
    await el.updateComplete;
    el.defaultValue = '09:30';
    expect(form.checkValidity()).to.equal(false);
    await el.updateComplete;
    expect(form.checkValidity()).to.equal(false);
    el.defaultValue = '09:00';
    expect(form.checkValidity()).to.equal(true);
    expect(el.value).to.equal('10:00');
  });

  for (const [min, step] of [['09:00:30', 60], ['09:00', 90]] as const) {
    it(`offers reachable seconds from a blank grid starting at ${min} with step ${step}`, async () => {
      const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" min=${min} step=${step}></lr-time-input>`);
      await el.show();
      for (const [column, value] of [['hour', 10], ['minute', 16], ['second', 30]]) {
        const option = el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-column="${column}"][data-value="${value}"]`);
        expect(option !== null, String(column)).to.equal(true);
        option!.click();
        await el.updateComplete;
      }
      expect(el.value).to.equal('10:16:30');
      expect(el.validity.valid).to.equal(true);
    });
  }

  it('prevents --show-duration from bypassing prefers-reduced-motion: reduce when popup opens', async () => {
    await setReducedMotion('reduce');
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input value="09:30" style="--show-duration: 300ms;"></lr-time-input>
    `);
    await el.show();
    await el.updateComplete;

    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    const durationMs = Number.parseFloat(getComputedStyle(popup).transitionDuration) * 1000;
    expect(durationMs).to.be.lessThan(10);
  });

  it('clears the pending digit buffer on disconnect so reconnecting starts fresh', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input locale="en-GB" hour-format="24" value="09:30"></lr-time-input>
    `);
    await el.updateComplete;

    const hour = segment(el, 'hour');
    hour.focus();
    hour.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(hour.textContent?.trim()).to.equal('1');

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;

    const reconnectedHour = segment(el, 'hour');
    expect(reconnectedHour.textContent?.trim()).to.equal('01');

    reconnectedHour.focus();
    reconnectedHour.dispatchEvent(new KeyboardEvent('keydown', { key: '4', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.value).to.equal('04:30');
  });

  it('projects bounded step="1" columns accurately through the bitmask grid index', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input hour-format="24" step="1" min="09:58:20" max="10:01:40" value="09:58:30"></lr-time-input>
    `);
    await el.show();
    await el.updateComplete;

    const columns = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="column"]'));
    expect(columns).to.have.lengthOf(3);

    const hours = Array.from(columns[0]!.querySelectorAll<HTMLElement>('[role="option"]')).map((o) => Number(o.dataset['value']));
    const minutes = Array.from(columns[1]!.querySelectorAll<HTMLElement>('[role="option"]')).map((o) => Number(o.dataset['value']));
    const seconds = Array.from(columns[2]!.querySelectorAll<HTMLElement>('[role="option"]')).map((o) => Number(o.dataset['value']));

    // At 09:58:30, 10:58:30 is out of range so only hour 9 matches minute 58 + second 30.
    expect(hours).to.deep.equal([9]);
    expect(minutes).to.deep.equal([58, 59]);
    // At 09:58:xx, seconds 20..59 are valid.
    expect(seconds[0]).to.equal(20);
    expect(seconds[seconds.length - 1]).to.equal(59);
    expect(seconds).to.have.lengthOf(40);
  });

  it('omits the expand button and blocks opening when without-picker is set', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input value="10:15" without-picker></lr-time-input>
    `);
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="expand-button"]') === null).to.equal(true);
    await el.show();
    await el.updateComplete;
    expect(el.open).to.equal(false);

    // Toggling without-picker on while open closes the popup.
    el.withoutPicker = false;
    await el.updateComplete;
    expect(Boolean(el.shadowRoot!.querySelector('[part="expand-button"]'))).to.equal(true);
    await el.show();
    expect(el.open).to.equal(true);
    el.withoutPicker = true;
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });

  it('applies --lr-time-input-popup-padding and --lr-time-input-padding-inline-end tokens', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input
        value="10:15"
        style="--lr-time-input-popup-padding: 20px; --lr-time-input-padding-inline-end: 24px;"
      ></lr-time-input>
    `);
    await el.show();
    await el.updateComplete;

    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="time-input"]')!;
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(getComputedStyle(row).paddingInlineEnd).to.equal('24px');
    expect(getComputedStyle(popup).paddingTop).to.equal('20px');
  });
});
