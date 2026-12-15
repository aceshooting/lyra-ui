import { expect, fixture, html } from '@open-wc/testing';
import type { LyraTimeRange } from '../../lr-time-range.js';
import '../../lr-time-range.js';

const presets = [{ label: 'Early', start: 10, end: 20 }];
const handles = (el: LyraTimeRange) =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="slider"]')].map((handle) => handle.getAttribute('aria-invalid'));

it('never marks the handles invalid while the range is barred from validation', async () => {
  const el = await fixture<LyraTimeRange>(html`<lr-time-range></lr-time-range>`);
  el.setCustomValidity('Pick a narrower range');
  await el.updateComplete;
  expect(handles(el)).to.deep.equal(['true', 'true']);
  el.disabled = true;
  await el.updateComplete;
  expect(handles(el)).to.deep.equal(['false', 'false']);
  const form = await fixture<HTMLFormElement>(html`<form><fieldset disabled><lr-time-range></lr-time-range></fieldset></form>`);
  const nested = form.querySelector('lr-time-range')!;
  nested.setCustomValidity('Pick a narrower range');
  await nested.updateComplete;
  expect(handles(nested)).to.deep.equal(['false', 'false']);
});

it('restores the declared size when the attribute is removed', async () => {
  const el = await fixture<LyraTimeRange>(html`<lr-time-range size="l"></lr-time-range>`);
  el.removeAttribute('size');
  await el.updateComplete;
  expect(el.size).to.equal('m');
});

describe('preset commits after an input listener', () => {
  const cases: [string, (el: LyraTimeRange) => void][] = [
    ['disables the range', (el) => { el.disabled = true; }],
    ['detaches the range', (el) => { el.remove(); }],
    ['resets its form', (el) => { el.closest('form')!.reset(); }],
  ];
  for (const [name, act] of cases) {
    it(`emits no change when the listener ${name}`, async () => {
      const form = await fixture<HTMLFormElement>(html`<form><lr-time-range .presets=${presets}></lr-time-range></form>`);
      const el = form.querySelector('lr-time-range')!;
      const seen: string[] = [];
      el.addEventListener('input', () => { seen.push('input'); act(el); }, { once: true });
      el.addEventListener('change', () => seen.push('change'));
      el.addEventListener('lr-change', () => seen.push('lr-change'));
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="preset-button"]')!.click();
      expect(seen).to.deep.equal(['input']);
    });
  }

  it('commits the preset range when an input listener rewrites it', async () => {
    const el = await fixture<LyraTimeRange>(html`<lr-time-range .presets=${presets}></lr-time-range>`);
    el.addEventListener('input', () => { el.end = 15; }, { once: true });
    const changes: { start: number; end: number }[] = [];
    el.addEventListener('lr-change', (event) => changes.push({ start: event.detail.start, end: event.detail.end }));
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="preset-button"]')!.click();
    expect(changes).to.deep.equal([{ start: 10, end: 20 }]);
    expect([el.start, el.end]).to.deep.equal([10, 15]);
  });
});
