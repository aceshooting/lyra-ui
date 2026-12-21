import { expect, fixture, html } from '@open-wc/testing';
import type { LyraFilterBar, LyraFilterBarCustomControlContext, LyraFilterBarFilterDefinition } from './filter-bar.class.js';
import '../../lr-filter-bar.js';

async function mount(filters: unknown): Promise<LyraFilterBar> {
  const bar = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters as LyraFilterBarFilterDefinition[]}></lr-filter-bar>`);
  await bar.updateComplete;
  return bar;
}

describe('lr-filter-bar definition and value boundaries', () => {
  it('drops a custom definition without a control record and keeps a class-based adapter by identity', async () => {
    class Adapter {
      readonly clearValue = '';
      valueFromEvent(): string { return 'picked'; }
      formatValue(value: unknown): string { return `<${String(value)}>`; }
    }
    const adapter = new Adapter();
    const bar = await mount([
      { filterId: 'missing', label: 'Missing', type: 'custom' },
      { filterId: 'empty', label: 'Empty', type: 'custom', custom: null },
      { filterId: 'region', label: 'Region', type: 'custom', custom: { adapter, render: () => html`<span data-region></span>` } },
    ]);
    expect(bar.filters.map(filter => filter.filterId)).to.deep.equal(['region']);
    expect((bar.filters[0] as { custom: { adapter: unknown } }).custom.adapter === adapter).to.equal(true);
    bar.value = { region: 'north' };
    await bar.updateComplete;
    expect(bar.shadowRoot!.querySelector('[part="chip"]')!.textContent).to.include('<north>');
  });

  it('drops a menu choice whose fields cannot be inspected and keeps its siblings', async () => {
    const hostile = new Proxy({ value: 'hidden', label: 'Hidden' }, {
      getOwnPropertyDescriptor() { throw new Error('inspection refused'); },
    });
    const bar = await mount([{ filterId: 'teams', label: 'Teams', type: 'checkbox-menu',
      options: [{ value: 'core', label: 'Core' }, hostile, { value: 'infra', label: 'Infra' }] }]);
    const options = (bar.filters[0] as { options: readonly { value: string }[] }).options;
    expect(options.map(option => option.value)).to.deep.equal(['core', 'infra']);
    expect(bar.shadowRoot!.querySelectorAll('lr-dropdown-item').length).to.equal(2);
  });

  it('ignores a value set through a custom control while the bar is disabled', async () => {
    let context: LyraFilterBarCustomControlContext | undefined;
    const bar = await mount([{ filterId: 'region', label: 'Region', type: 'custom', custom: {
      adapter: { valueFromEvent: () => '', clearValue: '' },
      render: (value: LyraFilterBarCustomControlContext) => { context = value; return html`<span></span>`; },
    } }]);
    const inputs: unknown[] = [];
    bar.addEventListener('lr-input', event => { inputs.push(event.detail.value); });
    bar.disabled = true;
    await bar.updateComplete;
    context!.setValue('north');
    expect(bar.value).to.deep.equal({});
    expect(inputs).to.deep.equal([]);
    bar.disabled = false;
    await bar.updateComplete;
    context!.setValue('south');
    expect(inputs).to.deep.equal([{ region: 'south' }]);
  });

  it('replays a bounded number of value entries onto a later schema', async () => {
    const bar = await mount([{ filterId: 'first', label: 'First', type: 'text' }, { filterId: 'last', label: 'Last', type: 'text' }]);
    const value: Record<string, string> = { first: 'kept' };
    for (let index = 0; index < 10_000; index += 1) value[`extra-${index}`] = 'x';
    value['last'] = 'past the limit';
    bar.value = value;
    expect(bar.value).to.deep.equal({ first: 'kept', last: 'past the limit' });
    bar.filters = [...bar.filters].reverse();
    expect(bar.value).to.deep.equal({ first: 'kept' });
    bar.value = { last: 'alone' };
    bar.filters = [...bar.filters].reverse();
    expect(bar.value).to.deep.equal({ last: 'alone' });
  });

  it('keeps one entry when the same menu choice is checked twice before the menu re-renders', async () => {
    const bar = await mount([{ filterId: 'teams', label: 'Teams', type: 'checkbox-menu',
      options: [{ value: 'core', label: 'Core' }, { value: 'infra', label: 'Infra' }] }]);
    const rows = [...bar.shadowRoot!.querySelectorAll<HTMLElement & { select(): void }>('lr-dropdown-item')];
    rows[0]!.select();
    rows[0]!.select();
    rows[1]!.select();
    expect(bar.value).to.deep.equal({ teams: ['core', 'infra'] });
  });

  it('restores the rejected text after a move and leaves a bar removed again in the same task alone', async () => {
    const bar = await mount([{ filterId: 'query', label: 'Query', type: 'text' }]);
    bar.value = { query: 'committed' };
    await bar.updateComplete;
    const field = bar.shadowRoot!.querySelector<HTMLElement & { value: string }>('lr-input[data-filter-id="query"]')!;
    const other = await fixture<HTMLElement>(html`<div></div>`);
    field.value = 'draft';
    other.append(bar);
    bar.remove();
    await Promise.resolve();
    await Promise.resolve();
    expect(field.value).to.equal('draft');
    other.append(bar);
    await Promise.resolve();
    await bar.updateComplete;
    expect(field.value).to.equal('committed');
  });
});
