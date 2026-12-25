import { expect } from '@open-wc/testing';
import { adaptA2UiSurface } from './a2ui.js';

function widgetState(document: ReturnType<typeof adaptA2UiSurface>): unknown {
  return document?.bindingState;
}

it('maps an A2UI-style component graph into a versioned allowlisted widget document', () => {
  const document = adaptA2UiSurface(
    {
      surfaceId: 'answer-card',
      rootId: 'root',
      components: [
        { id: 'root', type: 'Column', children: ['title', 'action'] },
        { id: 'title', type: 'Text', text: 'Grounded answer' },
        {
          id: 'action',
          type: 'Button',
          text: 'Open',
          action: { id: 'open-source', payload: { sourceId: 'doc-1' } },
        },
      ],
      data: { selected: 'doc-1' },
    },
    { Column: 'col', Text: 'text', Button: 'button' },
  );

  expect(document?.version).to.equal('2');
  expect(document?.root.type).to.equal('col');
  expect(document?.root.children).to.have.lengthOf(2);
  expect((document?.root.children?.[1] as { actionId?: string }).actionId).to.equal('open-source');
  expect(widgetState(document)).to.deep.equal({ selected: 'doc-1' });
});

it('fails closed for unknown component types and dangling roots', () => {
  expect(adaptA2UiSurface(
    {
      rootId: 'root',
      components: [{ id: 'root', type: 'ArbitraryHtml', text: '<script>bad()</script>' }],
    },
    { Text: 'text' },
  )).to.equal(null);
  expect(adaptA2UiSurface({ rootId: 'missing', components: [] }, {})).to.equal(null);
});

it('drops cyclic, dangling, and unknown descendants while preserving the valid surface', () => {
  const document = adaptA2UiSurface(
    {
      rootId: 'root',
      components: [
        {
          id: 'root',
          type: 'Column',
          props: { gap: 'medium' },
          children: ['valid', 'cycle', 'missing', 'unknown'],
        },
        { id: 'valid', type: 'Text', text: 'Kept' },
        { id: 'cycle', type: 'Column', children: ['root'] },
        { id: 'unknown', type: 'ArbitraryHtml', text: '<script>bad()</script>' },
      ],
    },
    { Column: 'col', Text: 'text' },
  );

  expect(document?.root.props).to.deep.equal({ gap: 'medium' });
  expect(document?.root.children).to.have.lengthOf(2);
  expect(document?.root.children?.map((child) => typeof child === 'string' ? undefined : child.id))
    .to.deep.equal(['valid', 'cycle']);
  const cycle = document?.root.children?.[1];
  expect(typeof cycle === 'string' ? undefined : cycle?.children).to.equal(undefined);
  expect(document).to.not.have.property('state');
});

it('enforces component-count and traversal-depth ceilings', () => {
  const tooMany = Array.from({ length: 5001 }, (_, index) => ({
    id: `component-${index}`,
    type: 'Text',
  }));
  expect(adaptA2UiSurface(
    { rootId: 'component-0', components: tooMany },
    { Text: 'text' },
  )).to.equal(null);

  const deep = Array.from({ length: 35 }, (_, index) => ({
    id: `node-${index}`,
    type: 'Column',
    children: index < 34 ? [`node-${index + 1}`] : [],
  }));
  const document = adaptA2UiSurface(
    { rootId: 'node-0', components: deep },
    { Column: 'col' },
  );
  let node = document?.root;
  let depth = 0;
  while (node?.children?.[0]) {
    depth += 1;
    const child = node.children[0];
    node = typeof child === 'string' ? undefined : child;
  }
  expect(depth).to.equal(32);
  expect(node?.id).to.equal('node-32');
});

it('fails closed for malformed surfaces, component records, and type maps without throwing', () => {
  const values = [null, undefined, [], 'surface', {}, { rootId: 'root', components: [null] }];
  for (const value of values) {
    expect(() => adaptA2UiSurface(value as never, { Text: 'text' })).not.to.throw();
    expect(adaptA2UiSurface(value as never, { Text: 'text' })).to.equal(null);
  }
  expect(() => adaptA2UiSurface({ rootId: 'root', components: [] }, null as never)).not.to.throw();
  expect(adaptA2UiSurface({ rootId: 'root', components: [] }, null as never)).to.equal(null);
});

it('uses one output budget across repeated references and stops before unbounded fan-out', () => {
  const document = adaptA2UiSurface(
    {
      rootId: 'root',
      components: [
        { id: 'root', type: 'Column', children: Array.from({ length: 20 }, () => 'shared') },
        { id: 'shared', type: 'Text', text: 'Repeated' },
      ],
    },
    { Column: 'col', Text: 'text' },
    { maxOutputNodes: 10, maxChildrenPerComponent: 100 },
  );
  expect(document).to.equal(null);

  const oversizedChildren = adaptA2UiSurface(
    {
      rootId: 'root',
      components: [
        { id: 'root', type: 'Column', children: Array.from({ length: 101 }, () => 'shared') },
        { id: 'shared', type: 'Text' },
      ],
    },
    { Column: 'col', Text: 'text' },
    { maxOutputNodes: 500, maxChildrenPerComponent: 100 },
  );
  expect(oversizedChildren).to.equal(null);
});

it('recursively snapshots props, action payloads, and state across the adapter boundary', () => {
  const props = { nested: { value: 'original' } };
  const payload = { nested: { value: 'original' } };
  const data = { nested: { value: 'original' } };
  const document = adaptA2UiSurface(
    {
      rootId: 'root',
      components: [{ id: 'root', type: 'Button', props, action: { id: 'act', payload } }],
      data,
    },
    { Button: 'button' },
  );
  props.nested.value = 'mutated';
  payload.nested.value = 'mutated';
  data.nested.value = 'mutated';

  expect(document?.root.props).to.deep.equal({ nested: { value: 'original' } });
  expect(document?.root.payload).to.deep.equal({ nested: { value: 'original' } });
  expect(widgetState(document)).to.deep.equal({ nested: { value: 'original' } });
});

it('rejects non-serializable nested records without retaining provider aliases', () => {
  expect(adaptA2UiSurface(
    {
      rootId: 'root',
      components: [{ id: 'root', type: 'Text', props: { callback: () => undefined } }],
    },
    { Text: 'text' },
  )).to.equal(null);
});

describe('A2UI component validation', () => {
  const surface = (component: Record<string, unknown>) => ({
    rootId: 'root',
    components: [{ id: 'root', type: 'Box', ...component }],
  });
  const types = { Box: 'box' };

  it('rejects a surface whose root component carries malformed props, text or action data', () => {
    expect(adaptA2UiSurface(surface({}), types)?.root.type).to.equal('box');
    for (const component of [
      { props: 'loud' },
      { props: ['loud'] },
      { text: 42 },
      { action: 'open' },
      { action: {} },
      { action: { id: 7 } },
    ]) {
      expect(adaptA2UiSurface(surface(component), types), JSON.stringify(component)).to.equal(null);
    }
  });

  it('keeps an action payload only when the component declares one', () => {
    const bare = adaptA2UiSurface(surface({ action: { id: 'open' } }), types)?.root as unknown as Record<string, unknown>;
    expect(bare['actionId']).to.equal('open');
    expect(Object.hasOwn(bare, 'payload')).to.equal(false);
    const withPayload = adaptA2UiSurface(surface({ action: { id: 'open', payload: { target: 'doc-1' } } }), types)?.root as unknown as Record<string, unknown>;
    expect(withPayload['payload']).to.deep.equal({ target: 'doc-1' });
  });

  it('fails closed when the type map cannot be snapshotted or holds a non-string target', () => {
    expect(adaptA2UiSurface(surface({}), { Box: () => 'box' })).to.equal(null);
    expect(adaptA2UiSurface(surface({}), { Box: 7 })).to.equal(null);
    expect(adaptA2UiSurface(surface({}), null)).to.equal(null);
    expect(adaptA2UiSurface(surface({}), types)).to.not.equal(null);
  });
});


it('exposes controlled binding state separately from the version-two document', () => {
  const source = { name: 'Ada' };
  const result = adaptA2UiSurface({
    rootId: 'name',
    components: [{ id: 'name', type: 'Input', props: { value: { $bind: '/name' } } }],
    data: source,
  }, { Input: 'input' });
  expect(result?.bindingState).to.deep.equal({ name: 'Ada' });
  expect(Object.keys(result ?? {}).sort()).to.deep.equal(['bindingState', 'root', 'version']);
  source.name = 'Changed';
  expect(result?.bindingState).to.deep.equal({ name: 'Ada' });
  const explicitNull = adaptA2UiSurface({
    rootId: 'name', components: [{ id: 'name', type: 'Text' }], data: null,
  }, { Text: 'text' });
  expect(explicitNull?.bindingState).to.equal(null);
  const omitted = adaptA2UiSurface({
    rootId: 'name', components: [{ id: 'name', type: 'Text' }],
  }, { Text: 'text' });
  expect(omitted).not.to.have.property('bindingState');
});

it('does not interpret native A2UI lifecycle messages as helper surfaces', () => {
  for (const message of [
    { createSurface: { surfaceId: 'answer', catalogId: 'catalog' } },
    { updateComponents: { surfaceId: 'answer', components: [] } },
    { updateDataModel: { surfaceId: 'answer', value: { name: 'Ada' } } },
    { deleteSurface: { surfaceId: 'answer' } },
  ]) expect(adaptA2UiSurface(message, {})).to.equal(null);
});

it('decouples tree traversal maxDepth from input envelope snapshot depth', () => {
  const shallowTree = adaptA2UiSurface(
    {
      rootId: 'n0',
      components: [
        {
          id: 'n0',
          type: 'Column',
          props: { meta: { deep: { level: 1 } } },
          action: { id: 'act', payload: { nested: { flag: true } } },
          children: ['n1'],
        },
        { id: 'n1', type: 'Column', children: ['n2'] },
        { id: 'n2', type: 'Column', children: ['n3'] },
        { id: 'n3', type: 'Text', text: 'Truncated' },
      ],
    },
    { Column: 'col', Text: 'text' },
    { maxDepth: 2 },
  );
  expect(shallowTree).to.not.equal(null);
  const n1 = shallowTree?.root.children?.[0];
  const n2 = typeof n1 === 'string' ? undefined : n1?.children?.[0];
  expect(typeof n2 === 'string' ? undefined : n2?.id).to.equal('n2');
  expect(typeof n2 === 'string' ? undefined : n2?.children).to.equal(undefined);

  const deepChain = Array.from({ length: 37 }, (_, index) => ({
    id: `deep-${index}`,
    type: 'Column',
    children: index < 36 ? [`deep-${index + 1}`] : [],
  }));
  const deepTree = adaptA2UiSurface(
    { rootId: 'deep-0', components: deepChain },
    { Column: 'col' },
    { maxDepth: 36 },
  );
  let node = deepTree?.root;
  let depth = 0;
  while (node?.children?.[0]) {
    depth += 1;
    const child = node.children[0];
    node = typeof child === 'string' ? undefined : child;
  }
  expect(depth).to.equal(36);
  expect(node?.id).to.equal('deep-36');
});

it('rejects empty or untrimmed root, component, and action identifiers', () => {
  for (const invalid of ['', ' ', ' root', 'root ', '\troot']) {
    expect(adaptA2UiSurface(
      { rootId: invalid, components: [{ id: invalid, type: 'Text' }] },
      { Text: 'text' },
    ), JSON.stringify(invalid)).to.equal(null);
    expect(adaptA2UiSurface(
      { rootId: 'root', components: [{ id: 'root', type: 'Button', action: { id: invalid } }] },
      { Button: 'button' },
    ), `action ${JSON.stringify(invalid)}`).to.equal(null);
  }
});

it('assigns collision-free ids and independent props/payload clones across repeated DAG visits', () => {
  const document = adaptA2UiSurface(
    {
      rootId: 'root',
      components: [
        { id: 'root', type: 'Column', children: ['left', 'right', 'shared#2'] },
        { id: 'left', type: 'Column', children: ['shared'] },
        { id: 'right', type: 'Column', children: ['shared'] },
        {
          id: 'shared',
          type: 'Button',
          props: { nested: { label: 'Shared' } },
          action: { id: 'open', payload: { item: { id: 1 } } },
        },
        { id: 'shared#2', type: 'Text', text: 'Pre-existing' },
      ],
    },
    { Column: 'col', Button: 'button', Text: 'text' },
  );

  expect(document).to.not.equal(null);
  const left = document?.root.children?.[0];
  const right = document?.root.children?.[1];
  const existing = document?.root.children?.[2];
  const firstVisit = typeof left === 'string' ? undefined : left?.children?.[0];
  const secondVisit = typeof right === 'string' ? undefined : right?.children?.[0];
  if (!firstVisit || typeof firstVisit === 'string' || !secondVisit || typeof secondVisit === 'string') {
    throw new Error('Expected two DAG button nodes');
  }

  expect(firstVisit.id).to.equal('shared');
  expect(secondVisit.id).to.equal('shared#3');
  expect(typeof existing === 'string' ? undefined : existing?.id).to.equal('shared#2');
  expect(firstVisit.props === secondVisit.props).to.equal(false);
  expect(firstVisit.payload === secondVisit.payload).to.equal(false);

  (firstVisit.props?.['nested'] as Record<string, unknown>)['label'] = 'Mutated';
  (firstVisit.payload as { item: Record<string, unknown> }).item['id'] = 99;
  expect(secondVisit.props).to.deep.equal({ nested: { label: 'Shared' } });
  expect(secondVisit.payload).to.deep.equal({ item: { id: 1 } });
});

it('refuses a component without a usable id or type', () => {
  for (const component of [{ id: ' root', type: 'Text' }, { id: '', type: 'Text' }, { id: 'root', type: 7 }, { id: 'root' }]) {
    expect(adaptA2UiSurface({ rootId: 'root', components: [component] }, { Text: 'text' }), JSON.stringify(component)).to.equal(null);
  }
});
