import { expect, fixture } from '@open-wc/testing';
import { html, unsafeStatic } from 'lit/static-html.js';
import '../lr-condition-builder.js';
import '../lr-data-grid.js';
import '../lr-env-list.js';
import '../lr-pivot-table.js';
import '../lr-sequence-strip.js';
import '../lr-sparkline.js';
import '../lr-stat.js';
import '../lr-table.js';
import '../lr-treemap.js';
import '../lr-waterfall-chart.js';

/** An array whose own properties cannot be read, as a revoked or guarded proxy from another library. */
const unreadable = <T>(entries: T[]): T[] =>
  new Proxy(entries, { getOwnPropertyDescriptor() { throw new Error('unreadable'); } });

const CASES: ReadonlyArray<readonly [tag: string, property: string, entries: unknown[], base?: Record<string, unknown>]> = [
  ['lr-condition-builder', 'fields', [{ name: 'a', type: 'text' }]],
  ['lr-env-list', 'entries', [{ name: 'A', value: '1' }]],
  ['lr-pivot-table', 'data', [{ a: 1 }], { label: 'Pivot' }],
  ['lr-sequence-strip', 'items', [{ id: 'a', label: 'A' }], { label: 'Strip' }],
  ['lr-sparkline', 'values', [1, 2, 3], { label: 'Line' }],
  ['lr-stat', 'rows', [{ label: 'A', value: '1' }], { label: 'Stat' }],
  ['lr-table', 'columns', [{ key: 'a', label: 'A' }], { label: 'Table' }],
  ['lr-treemap', 'nodes', [{ id: 'a', label: 'A', value: 1 }], { label: 'Tree map' }],
  ['lr-waterfall-chart', 'steps', [{ id: 'a', label: 'A', value: 1 }], { label: 'Steps' }],
];

describe('arrays that cannot be read', () => {
  for (const [tag, property, entries, base] of CASES) {
    it(`${tag} shows ${property} as empty`, async () => {
      const name = unsafeStatic(tag);
      const mount = async (value: unknown): Promise<string> => {
        const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`<${name} aria-label="Data"></${name}>`);
        Object.assign(el, base, { [property]: value });
        await el.updateComplete;
        return el.shadowRoot!.textContent!.replace(/\s+/gu, ' ').trim();
      };
      expect(await mount(unreadable(entries))).to.equal(await mount([]));
    });
  }

  it('a condition keeps its field but no operators or values that cannot be read', async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-condition-builder']>(html`<lr-condition-builder></lr-condition-builder>`);
    el.fields = [{ name: 'a', type: 'enum', operators: unreadable(['eq']) as never }];
    el.value = { combinator: 'and', groups: unreadable([{ id: 'g', combinator: 'and', conditions: [] }]) as never,
      conditions: [{ id: 'c', field: 'a', operator: 'in', value: unreadable(['x']) as never }] };
    await el.updateComplete;
    expect(el.fields).to.deep.equal([{ name: 'a', type: 'enum' }]);
    expect(el.value.groups ?? []).to.deep.equal([]);
    expect(el.value.conditions[0]!.value).to.deep.equal([]);
  });
});
