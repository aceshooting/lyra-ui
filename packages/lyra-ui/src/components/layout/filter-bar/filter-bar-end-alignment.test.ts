import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-filter-bar.js';
import '../../lr-button.js';
import type { LyraFilterBar, LyraFilterBarFilterDefinition } from './filter-bar.class.js';

const filters: LyraFilterBarFilterDefinition[] = [
  { filterId: 'q', label: 'Query', type: 'text' },
];

const bottom = (node: Element): number => Math.round(node.getBoundingClientRect().bottom);

describe('filter-bar end actions', () => {
  it('omits validation spacers when no filter defines validation rules while keeping Save, Reset and the field aligned', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}>
      <lr-button slot="end" id="save">Save</lr-button>
    </lr-filter-bar>`);
    await el.updateComplete;
    const root = el.shadowRoot!;
    const save = el.querySelector('#save') as HTMLElement;
    const reset = root.querySelector('[part="reset-button"]') as HTMLElement;
    const field = root.querySelector('[part~="field"]') as HTMLElement;
    expect(root.querySelectorAll('.validation-spacer').length).to.equal(0);
    expect(bottom(save)).to.equal(bottom(reset));
    expect(bottom(save)).to.equal(bottom(field));
  });

  it('reserves validation spacers when any rendered filter declares required or date bounds', async () => {
    const validated: LyraFilterBarFilterDefinition[] = [
      { filterId: 'q', label: 'Query', type: 'text', required: true },
      { filterId: 'status', label: 'Status', type: 'select', options: [{ value: 'open', label: 'Open' }] },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${validated}>
      <lr-button slot="end" id="save">Save</lr-button>
    </lr-filter-bar>`);
    await el.updateComplete;
    const root = el.shadowRoot!;
    const save = el.querySelector('#save') as HTMLElement;
    const reset = root.querySelector('[part="reset-button"]') as HTMLElement;
    const field = root.querySelector('[part~="field"]') as HTMLElement;
    const spacer = field.querySelector('.validation-spacer') as HTMLElement;
    expect(root.querySelectorAll('.validation-spacer').length).to.equal(4);
    expect(bottom(save)).to.equal(bottom(reset));
    expect(bottom(save)).to.equal(Math.round(spacer.getBoundingClientRect().top));

    el.filters = [{ filterId: 'created', label: 'Created', type: 'date', min: '2025-01-01' }];
    await el.updateComplete;
    expect(root.querySelectorAll('.validation-spacer').length).to.be.greaterThan(0);

    el.filters = [
      { filterId: 'q', label: 'Query', type: 'text' },
      { filterId: 'tag', label: 'Tag', type: 'chip', required: true } as unknown as LyraFilterBarFilterDefinition,
    ];
    await el.updateComplete;
    expect(root.querySelectorAll('.validation-spacer').length, 'chip-only required never reserves a control-row spacer').to.equal(0);
  });

  it('wraps Reset and the end actions together at a narrow width', async () => {
    const el = await fixture<LyraFilterBar>(html`<div style="inline-size:16rem">
      <lr-filter-bar .filters=${filters}>
        <lr-button slot="end" id="save">Save search</lr-button>
      </lr-filter-bar>
    </div>`);
    const bar = el.querySelector('lr-filter-bar') as LyraFilterBar;
    await bar.updateComplete;
    const field = bar.shadowRoot!.querySelector('[part~="field"]') as HTMLElement;
    const reset = bar.shadowRoot!.querySelector('[part="reset-button"]') as HTMLElement;
    const save = bar.querySelector('#save') as HTMLElement;
    expect(reset.getBoundingClientRect().top, 'actions wrap below the field').to.be.greaterThan(
      field.getBoundingClientRect().bottom - 1
    );
    expect(bottom(save)).to.equal(bottom(reset));
  });
});
