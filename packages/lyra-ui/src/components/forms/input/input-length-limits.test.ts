import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-input.js';
import type { LyraInput } from './input.class.js';

it('forwards only usable length limits to the native input', async () => {
  const el = await fixture<LyraInput>(html`<lr-input label="Code" value="abcd"></lr-input>`);
  const forwarded = async (limit: unknown): Promise<(string | null)[]> => {
    el.minlength = el.maxlength = limit as number;
    await el.updateComplete;
    return [el.input!.getAttribute('minlength'), el.input!.getAttribute('maxlength')];
  };
  for (const limit of [Number.NaN, Number.POSITIVE_INFINITY, -1, 'x']) {
    expect(await forwarded(limit), String(limit)).to.deep.equal([null, null]);
    expect(el.validity.valid, String(limit)).to.equal(true);
  }
  expect(await forwarded(4.8)).to.deep.equal(['4', '4']);
  // The native integer parser stops at the exponent, so "1e+21" would allow a single character.
  el.minlength = undefined;
  el.maxlength = 1e21;
  await el.updateComplete;
  expect(el.input!.getAttribute('maxlength')).to.equal(String(Number.MAX_SAFE_INTEGER));
});
