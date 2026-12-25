import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { createCatalog, dashboardCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode, LyraGenView } from '../../src/types.js';

type Control = HTMLElement & Record<string, unknown> & { updateComplete: Promise<unknown> };
type Props = Record<string, JsonValue>;
const dashboard = dashboardCatalog();
const view = (catalog: LyraGenCatalog, children: readonly LyraGenNode[], revision = 0): LyraGenView =>
  ({ version: '1', surfaceId: 'reader', revision, catalog: { id: catalog.id, version: catalog.version }, root: { id: 'root', type: 'stack', children } });
const node = (element: LyraGenViewElement, id: string): Control => element.shadowRoot!.querySelector<Control>(`[data-gen-id="${id}"]`)!;

async function mounted(catalog: LyraGenCatalog, children: readonly LyraGenNode[], live: JsonValue = {}): Promise<LyraGenViewElement> {
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .liveData=${live} .document=${view(catalog, children)}></lr-gen-view>`);
  await waitUntil(() => element.status === 'ready', 'Generated components loaded', { timeout: 10000 });
  return element;
}
async function publish(element: LyraGenViewElement, children: readonly LyraGenNode[]): Promise<void> {
  element.document = view(element.catalog!, children, element.document!.revision + 1);
  await element.whenSettled();
}

/** Nodes around the one under test: one shows live data, one is bound and one only changes with a revision. */
const around = (subject: LyraGenNode, note = 'First'): LyraGenNode[] => [
  subject,
  { id: 'live', type: 'stat', props: { label: 'Load', value: '-' }, liveReads: { value: '/load' } },
  { id: 'bound', type: 'input', props: { label: 'Bound', value: '' }, bindings: { value: '/bound' } },
  { id: 'note', type: 'text', text: note },
];
/** Everything that renders the view again and leaves the node under test as it was authored. */
async function renderAgain(element: LyraGenViewElement, subject: LyraGenNode, check: (after: string) => void): Promise<void> {
  element.liveData = { load: '61' };
  await waitUntil(() => node(element, 'live')['value'] === '61', 'The live value shows');
  check('a live value');
  const bound = node(element, 'bound');
  bound['value'] = 'typed';
  const change = oneEvent(element, 'lr-gen-state-change');
  bound.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));
  await change;
  await element.updateComplete;
  check('an edit of another control');
  await publish(element, around(subject, 'Second'));
  expect(node(element, 'note').textContent).to.equal('Second');
  check('a revision of another node');
}

/** Properties a component changes itself when the reader uses it: `[role, other props, property, authored, reader's, revised]`. */
const selfChanged: readonly [string, Props, string, JsonValue, JsonValue, JsonValue, Partial<LyraGenNode>?][] = [
  ['alert', { closable: true }, 'open', true, false, false, { text: 'Partial data' }],
  ['details', { summary: 'Method' }, 'open', true, false, false],
  ['data-grid', { label: 'Hosts', columns: [{ field: 'c0', label: 'Host' }], data: [{ c0: 'web-1' }], paginate: true }, 'pageSize', 5, 50, 20],
  ['code-block', { label: 'Helper', code: 'run()', collapsible: true }, 'collapsed', true, false, false],
  ['source-list', { label: 'Sources', sourceCount: 1 }, 'expanded', true, false, false],
  ['chat-message', { collapsible: true }, 'collapsed', true, false, false, { text: 'Answer' }],
  ['chat-viewport', { accessibleLabel: 'Conversation' }, 'follow', true, false, false],
  ['poll-status', { active: true, nextInMs: 60_000 }, 'paused', true, false, false],
];
/** Values of controls the view does not bind: `[role, other props, property, authored, reader's, revised, event]`. */
const unbound: readonly [string, Props, string, JsonValue, JsonValue, JsonValue, string][] = [
  ['input', { label: 'Name' }, 'value', 'Ada', 'Grace', 'Edsger', 'lr-input'],
  ['textarea', { label: 'Notes' }, 'value', 'Ada', 'Grace', 'Edsger', 'lr-input'],
  ['switch', {}, 'checked', true, false, false, 'lr-change'],
  ['slider', { label: 'Limit', min: 0, max: 100 }, 'value', 10, 60, 30, 'lr-input'],
  ['search', { label: 'Find' }, 'query', 'cats', 'dogs', 'birds', 'lr-input'],
  ['segmented', { label: 'Period', items: [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }] }, 'value', 'day', 'week', 'month', 'lr-change'],
  ['time-range', { min: 0, max: 24, start: 2, startLabel: 'From', endLabel: 'To' }, 'end', 18, 9, 20, 'lr-input'],
  ['number-input', { label: 'Threshold' }, 'valueAsNumber', 250, 300, 400, 'lr-input'],
  ['bar-list', { label: 'Hosts', selectable: true, items: [{ key: 'a', label: 'A', value: 1 }, { key: 'b', label: 'B', value: 2 }, { key: 'c', label: 'C', value: 3 }] }, 'selected', 'a', 'b', 'c', 'lr-selection-change'],
];
const texts: Readonly<Record<string, Partial<LyraGenNode>>> = { switch: { text: 'Remind me' } };

describe('generated view after a reader changed a component', () => {
  const rows = [...selfChanged.map(([role, props, property, first, reader, revised, extra]) => ({ role, props, property, first, reader, revised, event: '', extra })),
    ...unbound.map(([role, props, property, first, reader, revised, event]) => ({ role, props, property, first, reader, revised, event, extra: texts[role] }))];
  for (const { role, props, property, first, reader, revised, event, extra } of rows) {
    it(`keeps ${role} ${property} as the reader left it until a revision changes the authored value`, async () => {
      const subject = (value: JsonValue): LyraGenNode => ({ id: 'subject', type: role, props: { ...props, [property]: value }, ...extra });
      const element = await mounted(dashboard, around(subject(first)));
      const control = node(element, 'subject');
      const member = dashboard.components[role]!.elementProperties?.[property] ?? property;
      const shown = (): string => JSON.stringify(node(element, 'subject')[member]);
      expect(shown()).to.equal(JSON.stringify(first));
      if (property === 'valueAsNumber') control['value'] = String(reader); else control[member] = reader;
      if (event) control.dispatchEvent(new CustomEvent(event, { bubbles: true, composed: true, detail: {} }));
      await control.updateComplete;
      await renderAgain(element, subject(first), after => expect(shown(), after).to.equal(JSON.stringify(reader)));
      expect(node(element, 'subject') === control).to.equal(true);
      await publish(element, around(subject(revised)));
      expect(shown(), 'the revised value').to.equal(JSON.stringify(revised));
      await publish(element, around(subject(first)));
      expect(shown(), 'the first value again').to.equal(JSON.stringify(first));
    });
  }

  it('keeps an alert closed and a section folded with the controls the reader uses', async () => {
    const alert: LyraGenNode = { id: 'subject', type: 'alert', props: { closable: true }, text: 'Partial data' };
    const element = await mounted(dashboard, [...around(alert), { id: 'section', type: 'details', props: { summary: 'Method', open: true }, children: [{ id: 'inside', type: 'text', text: 'Averages.' }] }]);
    node(element, 'subject').shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!.click();
    node(element, 'section').shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!.click();
    await waitUntil(() => node(element, 'subject')['open'] === false && node(element, 'section')['open'] === false, 'Both close');
    element.liveData = { load: '61' };
    await waitUntil(() => node(element, 'live')['value'] === '61', 'The live value shows');
    expect(node(element, 'subject')['open']).to.equal(false);
    expect(node(element, 'section')['open']).to.equal(false);
  });

  it('keeps an accordion section as the reader left it', async () => {
    const accordion = (expanded: boolean): LyraGenNode => ({ id: 'accordion', type: 'accordion', props: { mode: 'multiple' }, children: [
      { id: 'subject', type: 'accordion-item', props: { label: 'One', expanded }, children: [{ id: 'one-text', type: 'text', text: 'First' }] },
    ] });
    const element = await mounted(dashboard, around(accordion(true)));
    node(element, 'subject')['expanded'] = false;
    await renderAgain(element, accordion(true), after => expect(node(element, 'subject')['expanded'], after).to.equal(false));
    await publish(element, around(accordion(false)));
    await publish(element, around(accordion(true)));
    expect(node(element, 'subject')['expanded']).to.equal(true);
  });

  it('returns an unbound field to its authored value on a native form reset', async () => {
    const form: LyraGenNode = { id: 'form', type: 'form', props: { ariaLabel: 'Details' }, children: [{ id: 'subject', type: 'input', props: { label: 'Name', name: 'name', value: 'Ada' } }] };
    const element = await mounted(dashboard, around(form));
    const control = node(element, 'subject');
    control['value'] = 'Grace';
    control.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));
    await renderAgain(element, form, after => expect(control['value'], after).to.equal('Grace'));
    (node(element, 'form') as unknown as HTMLFormElement).reset();
    await waitUntil(() => control['value'] === 'Ada', 'The authored value returns');
  });

  it('still restores a bound control whose edit a controlled host does not accept', async () => {
    const element = await mounted(dashboard, [{ id: 'bound', type: 'input', props: { label: 'Bound', value: 'Own' }, bindings: { value: '/bound' } }]);
    element.controlled = true;
    element.bindingState = { bound: 'Host' };
    await waitUntil(() => node(element, 'bound')['value'] === 'Host', 'The host value shows');
    node(element, 'bound')['value'] = 'Refused';
    node(element, 'bound').dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));
    await waitUntil(() => node(element, 'bound')['value'] === 'Host', 'The host value returns');
  });
});

/** Counts how often it left the document, as an embedded frame or an open list would notice. */
class CountingChild extends HTMLElement { left = 0; disconnectedCallback(): void { this.left++; } }
customElements.define('gen-counting-child', CountingChild);

describe('generated view children that stay', () => {
  let loaded: () => void = () => {};
  const catalog = createCatalog({ id: 'placed', version: '1', components: {
    stack: { tag: 'div', properties: {}, children: true },
    kept: { tag: 'gen-counting-child', properties: { title: { type: 'string' } } },
    other: { tag: 'p', properties: {} },
    slow: { tag: 'section', properties: {}, load: () => new Promise<void>(resolve => { loaded = resolve; }) },
  } });
  const kept = (id: string): LyraGenNode => ({ id, type: 'kept' });
  const order = (element: LyraGenViewElement): string => [...node(element, 'root').children].map(child => (child as HTMLElement).dataset['genId']).join(' ');
  const left = (element: LyraGenViewElement, ...ids: string[]): number[] => ids.map(id => node(element, id)['left'] as number);

  it('leaves them in the document when an earlier one is removed, replaced or added', async () => {
    const element = await mounted(catalog, [kept('a'), kept('b'), kept('c'), kept('d')]);
    await publish(element, [kept('b'), kept('c'), kept('d')]);
    expect(order(element)).to.equal('b c d');
    expect(left(element, 'b', 'c', 'd'), 'after a removal').to.deep.equal([0, 0, 0]);
    await publish(element, [{ id: 'b', type: 'other' }, kept('c'), kept('d')]);
    expect(order(element)).to.equal('b c d');
    expect(node(element, 'b').localName).to.equal('p');
    expect(left(element, 'c', 'd'), 'after a replacement').to.deep.equal([0, 0]);
    await publish(element, [kept('e'), { id: 'b', type: 'other' }, kept('c'), kept('f'), kept('d')]);
    expect(order(element)).to.equal('e b c f d');
    expect(left(element, 'c', 'd'), 'after additions').to.deep.equal([0, 0]);
    await publish(element, [kept('d'), kept('c')]);
    expect(order(element)).to.equal('d c');
  });

  it('leaves them in the document when a loading placeholder before them is replaced', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view(catalog, [{ id: 'late', type: 'slow' }, kept('a'), kept('b')])}></lr-gen-view>`);
    await waitUntil(() => node(element, 'late')?.getAttribute('part') === 'loading', 'The placeholder shows');
    loaded();
    await waitUntil(() => element.status === 'ready', 'The component loads');
    expect(node(element, 'late').localName).to.equal('section');
    expect(order(element)).to.equal('late a b');
    expect(left(element, 'a', 'b')).to.deep.equal([0, 0]);
  });

  it('leaves the remaining rows of a live list in the document when its first row goes', async () => {
    const rows = (from: number): JsonValue => ({ rows: Array.from({ length: 5 }, (_, index) => ({ id: from + index })) });
    const list: LyraGenNode = { id: 'list', type: 'stack', repeat: { from: 'live', items: '/rows', key: '/id' }, children: [kept('row')] };
    const element = await mounted(catalog, [list], rows(1));
    const row = (id: number): Control => node(element, `row@n${id}`);
    element.liveData = rows(2);
    await waitUntil(() => row(6) !== null, 'The new row shows');
    expect([...node(element, 'list').children].map(child => (child as HTMLElement).dataset['genId']).join(' ')).to.equal('row@n2 row@n3 row@n4 row@n5 row@n6');
    expect([2, 3, 4, 5].map(id => row(id)['left'])).to.deep.equal([0, 0, 0, 0]);
  });

  it('keeps an order the reader chose until the document gives another one, and drops it with the property', async () => {
    if (!customElements.get('gen-reader-sorter')) customElements.define('gen-reader-sorter', class extends HTMLElement { order = 'none'; });
    const sorted = createCatalog({ id: 'sorted', version: '1', components: {
      stack: { tag: 'div', properties: {}, children: true }, text: { tag: 'p', properties: {}, text: true },
      sorter: { tag: 'gen-reader-sorter', properties: { order: { type: 'string' } }, initialProperties: ['order'], fieldPurpose: 'general', bindings: { order: { event: 'order', property: 'order' } } },
    } });
    const children = (note: string, order?: string): LyraGenNode[] => [{ id: 's', type: 'sorter', ...(order === undefined ? {} : { props: { order } }) }, { id: 'n', type: 'text', text: note }];
    const element = await mounted(sorted, children('1', 'up'));
    const sorter = node(element, 's');
    sorter['order'] = 'down';
    sorter.dispatchEvent(new Event('order'));
    await publish(element, children('2', 'up'));
    expect(sorter['order']).to.equal('down');
    await publish(element, children('3', 'left'));
    expect(sorter['order']).to.equal('left');
    await publish(element, children('4'));
    expect(sorter['order']).to.equal('none');
  });
});
