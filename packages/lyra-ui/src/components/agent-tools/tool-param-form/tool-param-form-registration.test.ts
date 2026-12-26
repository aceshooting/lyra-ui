import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm } from './tool-param-form.class.js';

describe('lr-tool-param-form lazy sub-tag registration', () => {
  it('loads lr-number-input and lr-select only when the schema renders those field types', async () => {
    const el = await fixture<LyraToolParamForm>(
      html`<lr-tool-param-form
        .schema=${{
          type: 'object',
          properties: { query: { type: 'string', title: 'Query' } },
        }}
      ></lr-tool-param-form>`,
    );
    expect(customElements.get('lr-select')).to.equal(undefined);
    expect(customElements.get('lr-number-input')).to.equal(undefined);

    el.schema = {
      type: 'object',
      properties: {
        query: { type: 'string', title: 'Query' },
        limit: { type: 'integer', title: 'Limit', minimum: 1, maximum: 50 },
      },
    };
    await el.updateComplete;
    expect(customElements.get('lr-number-input')).to.not.equal(undefined);
    expect(el.shadowRoot!.querySelector('lr-number-input')?.matches(':defined')).to.equal(true);
    expect(customElements.get('lr-select')).to.equal(undefined);

    el.schema = {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['fast', 'accurate'] },
        verbose: { type: 'boolean' },
      },
    };
    await el.updateComplete;
    expect(customElements.get('lr-select')).to.not.equal(undefined);
    expect(el.shadowRoot!.querySelector('lr-select')?.matches(':defined')).to.equal(true);
    el.formResetCallback();
    await el.updateComplete;
    expect(el.value).to.deep.equal({});
  });
});
