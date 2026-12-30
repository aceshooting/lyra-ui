/** Names, announcements and cross-property checks of a generated view that follow its live values. */
import { expect, fixture, fixtureSync, html, waitUntil } from '@open-wc/testing';
import { createCatalog } from '../../src/catalog.js';
import type { LyraGenViewElement } from '../../src/gen-view.js';
import '../../src/gen-view.js';
import type { JsonValue, LyraGenNode, LyraGenSchema, LyraGenView } from '../../src/types.js';

const text: LyraGenSchema = { type: 'string', maxLength: 40 };
const number: LyraGenSchema = { type: 'number' };
customElements.define('gen-names-meter', class extends HTMLElement { label = ''; low = 0; high = 1; value = 0; });
const catalog = createCatalog({ id: 'names', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  panel: { tag: 'section', properties: { title: text }, children: true, accessibleName: { required: false, properties: ['title'] } },
  meter: { tag: 'gen-names-meter', properties: { label: { type: 'string', maxLength: 12 }, value: number }, accessibleName: { required: true, properties: ['label'], fromAncestor: ['panel'] } },
  range: { tag: 'gen-names-meter', properties: { low: number, high: number }, validateProperties: props => (Number(props['low']) > Number(props['high']) ? [{ path: '/low', message: 'low is above high', hint: 'Swap them.' }] : Number(props['low']) < 0 ? [{ path: '/low', message: 'low is negative' }] : []) },
  banner: { tag: 'gen-names-meter', properties: { message: text, value: number, busy: { type: 'boolean' } } },
  note: { tag: 'p', properties: {}, text: true },
  gauge: { tag: 'gen-names-meter', properties: { label: text }, fieldPurpose: 'general', bindings: { label: { event: 'input', property: 'label' } } },
  counter: { tag: 'gen-names-meter', properties: { value: text }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } } },
} });
const view = (children: readonly LyraGenNode[]): LyraGenView => ({ version: '1', surfaceId: 'names', revision: 0, catalog: { id: 'names', version: '1' }, root: { id: 'root', type: 'stack', children } });
interface Meter extends HTMLElement { label: string; low: number; value: number }
const node = (element: LyraGenViewElement, id: string): Meter => element.shadowRoot!.querySelector<Meter>(`[data-gen-id="${id}"]`)!;
async function mounted(children: readonly LyraGenNode[], liveData: JsonValue): Promise<{ element: LyraGenViewElement; diagnostics: { code: string; path: string; hint?: string }[] }> {
  const element = fixtureSync<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
  const diagnostics: { code: string; path: string; hint?: string }[] = [];
  for (const type of ['lr-gen-error', 'lr-gen-warning'] as const) element.addEventListener(type, event => diagnostics.push(...event.detail.diagnostics.map(({ code, path, hint }) => ({ code, path, ...(hint === undefined ? {} : { hint }) }))));
  element.liveData = liveData;
  element.document = view(children);
  await element.updateComplete;
  await waitUntil(() => element.status === 'ready', 'Generated view ready', { timeout: 5000 });
  return { element, diagnostics };
}

describe('lr-gen-view names and checks from live values', () => {
  it('names a part after the nearest titled panel, also when only the title changes or no longer fits', async () => {
    const meter = (id: string, extra: Partial<LyraGenNode> = {}): LyraGenNode => ({ id, type: 'meter', liveReads: { value: '/value' }, ...extra });
    const { element } = await mounted([{ id: 'panel', type: 'panel', props: { title: 'Sales' }, liveReads: { title: '/title' }, children: [meter('inherits'), meter('named', { props: { label: 'Own' } }), meter('labelled', { props: { label: '' }, a11y: { label: 'Spoken' } }), { id: 'still', type: 'meter', props: { value: 7 } }] }], { value: 1 });
    const names = (): string[] => ['inherits', 'named', 'labelled', 'still'].map(id => node(element, id).label);
    expect(names()).to.deep.equal(['Sales', 'Own', 'Spoken', 'Sales']);
    element.liveData = { value: 2, title: 'Costs' };
    await waitUntil(() => names()[0] === 'Costs');
    element.liveData = { value: 3, title: 'Costs' };
    await waitUntil(() => node(element, 'inherits').value === 3);
    expect(names()).to.deep.equal(['Costs', 'Own', 'Spoken', 'Costs']);
    element.liveData = { value: 4, title: 'A title too long for a meter' };
    await waitUntil(() => node(element, 'inherits').value === 4);
    expect(names()[0]).to.not.equal('A title too long for a meter');
    expect(node(element, 'panel').title).to.equal('A title too long for a meter');
  });

  it('fails only the node whose live values contradict each other, with the path and hint of the check', async () => {
    const { element, diagnostics } = await mounted([{ id: 'range', type: 'range', props: { low: 1, high: 5 }, liveReads: { low: '/low' } }, { id: 'n', type: 'note', text: 'Kept' }], { low: 2 });
    element.liveData = { low: 9 };
    await element.updateComplete;
    expect(diagnostics.map(({ code, path, hint }) => [code, path, hint])).to.deep.equal([['props.invalid', '/root/children/0/props/low', 'Swap them.']]);
    expect(node(element, 'range').getAttribute('part')).to.equal('error');
    expect(node(element, 'n').textContent).to.equal('Kept');
    diagnostics.length = 0;
    element.liveData = { low: -1 };
    await element.updateComplete;
    expect(diagnostics).to.deep.equal([{ code: 'props.invalid', path: '/root/children/0/props/low' }]);
    element.liveData = { low: 3 };
    await waitUntil(() => element.status === 'ready' && node(element, 'range').low === 3);
  });

  it('announces what a live part without text shows, and nothing for a hidden or silent one', async () => {
    const said = (): string => [...document.querySelectorAll('[data-lr-live-region="polite"]')].map(region => region.textContent ?? '').join(' ');
    const live = (id: string, liveReads: Record<string, string>, extra: Partial<LyraGenNode> = {}): LyraGenNode => ({ id, type: 'banner', liveReads, a11y: { live: 'polite' }, ...extra });
    const { element } = await mounted([
      live('message', { message: '/message' }), live('value', { value: '/value' }), live('busy', { busy: '/busy' }), { ...live('plain', {}), liveReads: undefined } as unknown as LyraGenNode,
      live('hidden', { message: '/secret' }, { a11y: { live: 'polite', hidden: true } }),
    ].map(child => JSON.parse(JSON.stringify(child)) as LyraGenNode), { message: 'Idle', value: 1, busy: false, secret: 'one' });
    // The announcer keeps only the latest text of a burst, so each part changes on its own.
    let shown: Record<string, JsonValue> = { message: 'Idle', value: 1, busy: false, secret: 'one' };
    for (const [change, spoken] of [[{ message: 'Import finished' }, 'Import finished'], [{ value: 4711 }, '4711'], [{ busy: true, secret: 'Never spoken', message: 'Export finished' }, 'Export finished']] as const) {
      element.liveData = shown = { ...shown, ...change };
      await waitUntil(() => said().includes(spoken), spoken, { timeout: 3000 });
    }
    expect(said()).to.not.include('Never spoken');
    expect(said()).to.not.include('true');
  });

  it('leaves hidden parts out of the text of a live group, and says nothing for a group that is hidden itself', async () => {
    const said = (): string => [...document.querySelectorAll('[data-lr-live-region="polite"]')].map(region => region.textContent ?? '').join(' ');
    const group = (id: string, text: string, extra: Partial<LyraGenNode> = {}): LyraGenNode => ({ id, type: 'stack', a11y: { live: 'polite' }, ...extra, children: [{ id: `${id}-entry`, type: 'note', text }, { id: `${id}-secret`, type: 'note', text: `${text} unseen`, a11y: { hidden: true } }] });
    const children = (text: string): LyraGenNode[] => [group('open', `${text} open`), { id: 'outer', type: 'stack', a11y: { hidden: true }, children: [group('inner', `${text} inner`)] }];
    const { element } = await mounted(children('Old'), {});
    const shown = element.document!;
    element.document = { ...shown, revision: shown.revision + 1, root: { ...shown.root, children: children('New') } };
    await waitUntil(() => said().includes('New open'), 'group announced', { timeout: 3000 });
    expect(said()).to.not.match(/unseen|inner/u);
  });

  it('announces the content of a live group when it changes', async () => {
    const said = (): string => [...document.querySelectorAll('[data-lr-live-region="polite"]')].map(region => region.textContent ?? '').join(' ');
    const group = (text: string): LyraGenNode => ({ id: 'group', type: 'stack', a11y: { live: 'polite' }, children: [{ id: 'entry', type: 'note', text }] });
    const { element } = await mounted([group('Two orders')], {});
    const shown = element.document!;
    element.document = { ...shown, revision: shown.revision + 1, root: { ...shown.root, children: [group('Three orders')] } };
    await waitUntil(() => said().includes('Three orders'), 'group announced', { timeout: 3000 });
  });

  it('keeps the authored value of a compute whose input is missing, and counts a missing entry of a list as null', async () => {
    const { element, diagnostics } = await mounted([
      { id: 'alone', type: 'note', text: 'Authored' }, { id: 'one', type: 'banner', props: { message: 'Authored' }, computes: { message: { fn: 'pluralCategory', arg: { source: 'live', pointer: '/count' } } } },
      { id: 'list', type: 'banner', computes: { value: { fn: 'count', arg: [{ source: 'live', pointer: '/count' }, { value: 2 }] } } },
    ], {});
    const shown = (): unknown[] => [(node(element, 'one') as unknown as { message?: string }).message, node(element, 'list').value];
    expect([shown(), diagnostics]).to.deep.equal([['Authored', 2], []]);
    element.liveData = { count: 1 };
    await waitUntil(() => shown()[0] === 'one');
    expect(shown()).to.deep.equal(['one', 2]);
  });

  it('refuses a bound part whose own default is not what its schema promises', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog}></lr-gen-view>`);
    const paths: string[] = [];
    element.addEventListener('lr-gen-error', event => paths.push(...event.detail.diagnostics.map(({ code, path }) => `${code} ${path}`)));
    // The gauge starts with an empty label, as its schema says; the counter starts with the number 0 where a text is promised.
    element.document = view([{ id: 'gauge', type: 'gauge', bindings: { label: '/label' } }, { id: 'counter', type: 'counter', bindings: { value: '/value' } }]);
    // The diagnostic can fire while the render is still preparing its next slice.
    await element.updateComplete;
    expect(paths).to.deep.equal(['state.schema /root/children/1/props/value']);
    expect([node(element, 'gauge').label, element.status]).to.deep.equal(['', 'error']);
  });
});
