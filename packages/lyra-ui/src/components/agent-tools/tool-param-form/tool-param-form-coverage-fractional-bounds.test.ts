import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm } from '../../lr-tool-param-form.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';

const numberInput = (el: LyraToolParamForm, key: string): LyraNumberInput =>
  el.shadowRoot!.querySelector(`[part="field"][data-key="${key}"]`)!.querySelector<LyraNumberInput>('lr-number-input')!;

describe('<lr-tool-param-form> fractional numeric bounds', () => {
  it('rounds integer bounds inward and keeps fractional number bounds exact', async () => {
    const schema = {
      type: 'object',
      properties: {
        retries: { type: 'integer', minimum: 0.5, maximum: 4.5 },
        ratio: { type: 'number', minimum: 0.25, maximum: 0.75 },
        floor: { type: 'number', minimum: 1.5 },
        ceiling: { type: 'integer', maximum: 9.9 },
      },
    };
    const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`);
    const bounds = ['retries', 'ratio', 'floor', 'ceiling'].map((key) => {
      const input = numberInput(el, key);
      return [input.min, input.max];
    });
    expect(bounds).to.deep.equal([[1, 4], [0.25, 0.75], [1.5, undefined], [undefined, 9]]);
  });
});
