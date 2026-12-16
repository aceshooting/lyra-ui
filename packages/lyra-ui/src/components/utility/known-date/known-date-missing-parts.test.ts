import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-known-date.js';
import type { LyraKnownDate, LyraKnownDateParts } from '../../lr-known-date.js';

it('shows empty fields for missing parts and for parts that are not a record', async () => {
  const el = await fixture<LyraKnownDate>(html`<lr-known-date label="Born"></lr-known-date>`);
  const shown = async (parts: unknown): Promise<string[]> => {
    el.parts = parts as LyraKnownDateParts;
    await el.updateComplete;
    return ['day', 'month', 'year'].map(name => el.shadowRoot!.querySelector<HTMLInputElement>(`input[data-field="${name}"]`)!.value);
  };
  expect(await shown({ day: 4, month: 5, year: 2024 })).to.deep.equal(['4', '5', '2024']);
  expect(await shown({ year: '2024' })).to.deep.equal(['', '', '2024']);
  expect(await shown({ day: '4' })).to.deep.equal(['4', '', '']);
  expect(await shown(null)).to.deep.equal(['', '', '']);
});
