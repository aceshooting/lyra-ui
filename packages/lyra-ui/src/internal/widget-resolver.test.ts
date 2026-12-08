import { expect } from '@open-wc/testing';
import {
  readWidgetPointer,
  WIDGET_MAX_POINTER_LENGTH,
  WIDGET_MAX_POINTER_SEGMENTS,
} from './widget-resolver.js';
import { createWidgetDocument, resolveTree, WIDGET_MAX_STRING_LENGTH, type LyraWidgetNode, type ResolveContext } from './widget-document.js';
import { createWidgetTypeRegistry } from './widget-type-registry.js';

describe('readWidgetPointer', () => {
  const root = {
    title: 'Report',
    'a/b': 1,
    'm~n': 2,
    '': 'empty key',
    items: [{ name: 'first' }, { name: 'second' }],
    nothing: null,
  };

  it('resolves the document root, object members and array elements', () => {
    expect(readWidgetPointer(root, '') === root).to.equal(true);
    expect(readWidgetPointer(root, '/title')).to.equal('Report');
    expect(readWidgetPointer(root, '/items/1/name')).to.equal('second');
    expect(readWidgetPointer(root, '/')).to.equal('empty key');
    expect(readWidgetPointer(root, '/items/0')).to.deep.equal({ name: 'first' });
  });

  it('decodes ~0 and ~1 escapes and rejects any other escape', () => {
    expect(readWidgetPointer(root, '/a~1b')).to.equal(1);
    expect(readWidgetPointer(root, '/m~0n')).to.equal(2);
    expect(readWidgetPointer(root, '/m~2n')).to.equal(undefined);
    expect(readWidgetPointer(root, '/m~')).to.equal(undefined);
  });

  it('requires a leading slash for every non-empty pointer', () => {
    expect(readWidgetPointer(root, 'title')).to.equal(undefined);
    expect(readWidgetPointer(root, 'items/0')).to.equal(undefined);
    expect(readWidgetPointer(root, '/title')).to.equal('Report');
  });

  it('accepts only canonical, safe array indices inside the array', () => {
    for (const path of ['/items/01', '/items/-1', '/items/+1', '/items/1.5', '/items/1e0', '/items/ 1', '/items/2', '/items/9007199254740993']) {
      expect(readWidgetPointer(root, path), path).to.equal(undefined);
    }
    expect(readWidgetPointer(root, '/items/0/name')).to.equal('first');
  });

  it('never reaches through prototypes, inherited members, primitives or null', () => {
    const own = { constructor: 'own', prototype: 'own', safe: 'kept' };
    for (const path of ['/__proto__', '/prototype', '/constructor', '/toString', '/items/constructor', '/title/length', '/nothing/x', '/missing/deeper']) {
      expect(readWidgetPointer(root, path), path).to.equal(undefined);
    }
    expect(readWidgetPointer(own, '/constructor')).to.equal(undefined);
    expect(readWidgetPointer(own, '/prototype')).to.equal(undefined);
    expect(readWidgetPointer(own, '/safe')).to.equal('kept');
  });
});

describe('widget document prop boundaries', () => {
  const context = (bindingState: unknown = {}): ResolveContext =>
    ({ registry: createWidgetTypeRegistry([]), bindingState, warned: new Set(), warn: () => {} });

  it('keeps a JSON __proto__ prop as own data instead of re-parenting the snapshot', () => {
    const input = JSON.parse('{"type":"row","props":{"__proto__":{"gap":"l"},"wrap":"x"}}') as LyraWidgetNode;
    const props = createWidgetDocument(input).root.props!;
    expect(Object.getPrototypeOf(props) === Object.prototype).to.equal(true);
    expect(Object.hasOwn(props, '__proto__')).to.equal(true);
    const resolved = resolveTree(input, context());
    expect(resolved && 'props' in resolved ? Object.keys(resolved.props) : null).to.deep.equal([]);
  });

  it('treats an empty $bind as a root binding that needs a stable id', () => {
    expect(() => resolveTree({ type: 'text', props: { value: { $bind: '' } } }, context('state'))).to.throw(TypeError);
  });

  it('never resolves a pointer longer than the string ceiling or deeper than the segment ceiling', () => {
    const key = 'k'.repeat(WIDGET_MAX_STRING_LENGTH);
    expect(readWidgetPointer({ [key]: 1 }, `/${key}`)).to.equal(undefined);

    let deep: Record<string, unknown> = { leaf: 'ok' };
    for (let index = 0; index < WIDGET_MAX_POINTER_SEGMENTS - 1; index++) deep = { a: deep };
    const atLimit = `${'/a'.repeat(WIDGET_MAX_POINTER_SEGMENTS - 1)}/leaf`;
    expect(readWidgetPointer(deep, atLimit)).to.equal('ok');

    const tooDeep = { a: deep };
    const overLimit = `${'/a'.repeat(WIDGET_MAX_POINTER_SEGMENTS)}/leaf`;
    expect(readWidgetPointer(tooDeep, overLimit)).to.equal(undefined);
  });

  it('rejects over-length $bind pointers in both createWidgetDocument() and resolveTree()', () => {
    const overPath = `/${'x'.repeat(WIDGET_MAX_POINTER_LENGTH)}`;
    const node: LyraWidgetNode = { type: 'text', id: 't1', props: { value: { $bind: overPath, fallback: 'safe' } } };
    expect(() => createWidgetDocument(node)).to.throw(TypeError);
    expect(resolveTree(node, context())).to.equal(null);
  });
});

describe('createWidgetTypeRegistry getter stability', () => {
  it('reads each widget type definition property once so flipping getters cannot bypass validation', () => {
    let tagReads = 0;
    let actionReads = 0;
    let slotsReads = 0;
    let interactionReads = 0;
    const definition = {
      get tag() {
        return ++tagReads === 1 ? 'lr-demo-control' : 'script';
      },
      get interaction() {
        return (++interactionReads === 1 ? 'control' : 'none') as 'control' | 'none';
      },
      get action() {
        return ++actionReads === 1 ? { event: 'lr-action' } : { event: 'click' };
      },
      get slots() {
        return ++slotsReads === 1 ? ['header'] : [''];
      },
    };
    const registry = createWidgetTypeRegistry([['demo', definition]]);
    const stored = registry.get('demo')!;
    expect(tagReads).to.equal(1);
    expect(actionReads).to.equal(1);
    expect(slotsReads).to.equal(1);
    expect(interactionReads).to.equal(1);
    expect(stored.tag).to.equal('lr-demo-control');
    expect(stored.interaction).to.equal('control');
    expect(stored.action?.event).to.equal('lr-action');
    expect(stored.slots).to.deep.equal(['header']);
  });
});
