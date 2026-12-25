import { expect } from '@open-wc/testing';
import { createWidgetDocument, resolveTree, type LyraWidgetNode, type ResolvedElement } from './widget-document.js';
import { createWidgetTypeRegistry } from './widget-type-registry.js';
import { WIDGET_MAX_DEPTH, WIDGET_MAX_NODES, WIDGET_MAX_POINTER_LENGTH } from './widget-resolver.js';

const registry = createWidgetTypeRegistry([['field', { tag: 'lr-demo-field', props: { value: 'string' }, interaction: 'none' }]]);
const node = (value: unknown): LyraWidgetNode => ({ type: 'field', id: 'bound', props: { value } }) as LyraWidgetNode;

describe('widget document bindings and budgets', () => {
  it('keeps a record whose $bind is not text as an ordinary value, and refuses unreadable or oversized bindings', () => {
    const opaque = { $bind: 7 };
    expect(createWidgetDocument(node(opaque)).root.props!['value'] === opaque).to.equal(true);
    const hostile = { $bind: '/a' };
    Object.defineProperty(hostile, 'fallback', { enumerable: true, get() { throw new Error('unreadable'); } });
    expect(() => createWidgetDocument(node(hostile))).to.throw(TypeError);
    expect(() => createWidgetDocument(node({ $bind: `/${'a'.repeat(WIDGET_MAX_POINTER_LENGTH)}` }))).to.throw(TypeError);
  });

  it('resolves bindings, and passes nothing for one whose path is not text', () => {
    const context = { registry, bindingState: { name: 'Ada' }, warned: new Set<string>(), warn: () => {} };
    const bound = resolveTree(node({ $bind: '/name' }), context) as ResolvedElement;
    expect(bound.props['value']).to.equal('Ada');
    const malformed = resolveTree(node({ $bind: 7 }), context) as ResolvedElement;
    expect(typeof malformed.props['value']).to.not.equal('object');
  });

  it('drops children beyond the depth and node budgets and keeps the rest', () => {
    let deep: LyraWidgetNode = { type: 'field' } as LyraWidgetNode;
    for (let level = 0; level < WIDGET_MAX_DEPTH + 5; level++) deep = { type: 'field', children: [deep] } as LyraWidgetNode;
    let depth = 0;
    for (let current: LyraWidgetNode | undefined = createWidgetDocument(deep).root; current?.children?.length; depth++) {
      current = current.children[0] as LyraWidgetNode;
    }
    expect(depth).to.be.lessThan(WIDGET_MAX_DEPTH + 5);
    const context = { registry, bindingState: {}, warned: new Set<string>(), warn: () => {} };
    const wide = resolveTree({ type: 'field', children: Array.from({ length: WIDGET_MAX_NODES + 10 }, () => 'text') } as unknown as LyraWidgetNode, context) as ResolvedElement;
    expect(wide.children.length).to.be.lessThan(WIDGET_MAX_NODES + 1).and.greaterThan(0);
  });
});

it('leaves out document nodes past the depth and node limits', () => {
  let deep: LyraWidgetNode = { type: 'text' };
  for (let level = 0; level < WIDGET_MAX_DEPTH + 5; level++) deep = { type: 'row', children: [deep] };
  let levels = 0;
  for (let node: LyraWidgetNode | undefined = createWidgetDocument(deep).root; node; node = node.children?.[0] as LyraWidgetNode | undefined) levels++;
  expect(levels).to.equal(WIDGET_MAX_DEPTH + 1);
  const wide = createWidgetDocument({ type: 'row', children: Array.from({ length: WIDGET_MAX_NODES + 10 }, () => ({ type: 'text' })) });
  expect(wide.root.children).to.have.length(WIDGET_MAX_NODES - 1);
});
