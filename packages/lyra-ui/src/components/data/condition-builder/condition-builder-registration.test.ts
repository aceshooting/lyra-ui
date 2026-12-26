import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-condition-builder.js';
import type { LyraConditionBuilder } from './condition-builder.class.js';

describe('lr-condition-builder lean icon-button registration', () => {
  it('renders slotted trash icons without registering lr-icon and removes rows and groups cleanly', async () => {
    const el = await fixture<LyraConditionBuilder>(
      html`<lr-condition-builder
        max-depth="1"
        .fields=${[{ name: 'status', label: 'Status', type: 'string' }]}
        .value=${{
          combinator: 'and',
          conditions: [{ id: 'c1', field: 'status', operator: 'eq', value: 'open' }],
          groups: [
            {
              id: 'g1',
              combinator: 'or',
              conditions: [{ id: 'c2', field: 'status', operator: 'eq', value: 'closed' }],
            },
          ],
        }}
      ></lr-condition-builder>`,
    );
    expect(customElements.get('lr-icon')).to.equal(undefined);
    expect(customElements.get('lr-icon-button')).to.not.equal(undefined);

    const removeBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
    const removeGroupBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="remove-group-button"]')!;
    expect(removeBtn.hasAttribute('icon')).to.equal(false);
    expect(removeGroupBtn.hasAttribute('icon')).to.equal(false);
    expect(removeBtn.querySelector('svg')).to.not.equal(null);
    expect(removeGroupBtn.querySelector('svg')).to.not.equal(null);
    expect(removeBtn.getAttribute('aria-label')).to.not.equal('');
    expect(removeGroupBtn.getAttribute('aria-label')).to.not.equal('');

    removeGroupBtn.click();
    await el.updateComplete;
    expect(el.value.groups?.length ?? 0).to.equal(0);

    removeBtn.click();
    await el.updateComplete;
    expect(el.value.conditions.length).to.equal(0);
    expect(customElements.get('lr-icon')).to.equal(undefined);
  });
});
