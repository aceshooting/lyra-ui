import { expect } from '@open-wc/testing';
import {
  MAX_FLOW_COLLECTION_ENTRIES,
  normalizeFlowStatus,
  normalizeFlowVariant,
  snapshotFlowDecorations,
  snapshotFlowEdges,
  snapshotFlowHandles,
  snapshotFlowNodes,
} from './flow-model.js';
import type { FlowEdge, FlowHandle, FlowNode } from '../components/data/flow-canvas/flow-types.js';

describe('normalizeFlowStatus', () => {
  it('accepts every known status and rejects unknown strings and non-strings', () => {
    expect(normalizeFlowStatus('pending')).to.equal('pending');
    expect(normalizeFlowStatus('running')).to.equal('running');
    expect(normalizeFlowStatus('success')).to.equal('success');
    expect(normalizeFlowStatus('error')).to.equal('error');
    expect(normalizeFlowStatus('denied')).to.equal('denied');
    expect(normalizeFlowStatus('bogus')).to.equal(null);
    expect(normalizeFlowStatus(42)).to.equal(null);
    expect(normalizeFlowStatus(undefined)).to.equal(null);
    expect(normalizeFlowStatus(null)).to.equal(null);
  });
});

describe('normalizeFlowVariant', () => {
  it('accepts every known variant and rejects unknown strings and non-strings', () => {
    expect(normalizeFlowVariant('neutral')).to.equal('neutral');
    expect(normalizeFlowVariant('brand')).to.equal('brand');
    expect(normalizeFlowVariant('success')).to.equal('success');
    expect(normalizeFlowVariant('warning')).to.equal('warning');
    expect(normalizeFlowVariant('danger')).to.equal('danger');
    expect(normalizeFlowVariant('accent')).to.equal(undefined);
    expect(normalizeFlowVariant(7)).to.equal(undefined);
    expect(normalizeFlowVariant(undefined)).to.equal(undefined);
  });
});

describe('snapshotFlowHandles', () => {
  it('returns undefined for a non-array input', () => {
    expect(snapshotFlowHandles(undefined)).to.equal(undefined);
    expect(snapshotFlowHandles('not-an-array' as unknown as readonly FlowHandle[])).to.equal(
      undefined,
    );
  });

  it('drops non-string, empty, and duplicate ids, keeping the first valid occurrence', () => {
    const handles: FlowHandle[] = [
      { id: 'in-1', label: 'First' },
      { id: '' },
      { id: '   ' },
      { id: 42 as unknown as string },
      { id: 'in-1', label: 'Duplicate' },
      { id: 'in-2' },
    ];
    const result = snapshotFlowHandles(handles)!;
    expect(result.map((handle) => handle.id)).to.deep.equal(['in-1', 'in-2']);
    expect(result[0]!.label).to.equal('First');
    expect(result.length).to.equal(2);
  });

  it('omits the label key entirely when no string label is supplied', () => {
    const [handle] = snapshotFlowHandles([{ id: 'plain' }])!;
    expect('label' in handle!).to.be.false;
  });

  it('skips a handle whose id accessor throws instead of aborting the whole collection', () => {
    const poisoned = {
      get id(): string {
        throw new Error('boom');
      },
    };
    const handles = [poisoned as unknown as FlowHandle, { id: 'safe' }];
    const result = snapshotFlowHandles(handles)!;
    expect(result.map((handle) => handle.id)).to.deep.equal(['safe']);
  });

  it('skips a null entry in the handle array without throwing', () => {
    const handles = [null as unknown as FlowHandle, { id: 'ok' }];
    const result = snapshotFlowHandles(handles)!;
    expect(result.map((handle) => handle.id)).to.deep.equal(['ok']);
  });

  it('freezes the returned array and each handle', () => {
    const result = snapshotFlowHandles([{ id: 'frozen' }])!;
    expect(Object.isFrozen(result)).to.be.true;
    expect(Object.isFrozen(result[0])).to.be.true;
  });

  it('caps retained handles at MAX_FLOW_COLLECTION_ENTRIES', () => {
    const handles: FlowHandle[] = Array.from({ length: MAX_FLOW_COLLECTION_ENTRIES + 5 }, (_, i) => ({
      id: `h${i}`,
    }));
    const result = snapshotFlowHandles(handles)!;
    expect(result.length).to.equal(MAX_FLOW_COLLECTION_ENTRIES);
  });
});

describe('snapshotFlowNodes', () => {
  it('returns a frozen empty array for a non-array input', () => {
    const result = snapshotFlowNodes(undefined as unknown as readonly FlowNode[]);
    expect(result).to.deep.equal([]);
    expect(Object.isFrozen(result)).to.be.true;
  });

  it('drops non-string, empty, and duplicate ids, keeping the first valid occurrence', () => {
    const nodes: FlowNode[] = [
      { id: 'a' },
      { id: '' },
      { id: '   ' },
      { id: 9 as unknown as string },
      { id: 'a', type: 'duplicate-should-be-ignored' },
      { id: 'b' },
    ];
    const result = snapshotFlowNodes(nodes);
    expect(result.map((node) => node.id)).to.deep.equal(['a', 'b']);
  });

  it('omits type, position, data, accessibleLabel, inputs, outputs, and disabled keys when absent', () => {
    const [node] = snapshotFlowNodes([{ id: 'bare' }]);
    expect('type' in node!).to.be.false;
    expect('position' in node!).to.be.false;
    expect('data' in node!).to.be.false;
    expect('accessibleLabel' in node!).to.be.false;
    expect('inputs' in node!).to.be.false;
    expect('outputs' in node!).to.be.false;
    expect('disabled' in node!).to.be.false;
  });

  it('includes every optional field and freezes the position when supplied', () => {
    const [node] = snapshotFlowNodes([
      {
        id: 'full',
        type: 'task',
        position: { x: 3, y: 4 },
        data: { label: 'Full node' },
        accessibleLabel: 'Full node accessible label',
        inputs: [{ id: 'in' }],
        outputs: [{ id: 'out' }],
        disabled: true,
      },
    ]);
    expect(node!.type).to.equal('task');
    expect(node!.position).to.deep.equal({ x: 3, y: 4 });
    expect(Object.isFrozen(node!.position)).to.be.true;
    expect(node!.data).to.deep.equal({ label: 'Full node' });
    expect(node!.accessibleLabel).to.equal('Full node accessible label');
    expect(node!.inputs!.map((h) => h.id)).to.deep.equal(['in']);
    expect(node!.outputs!.map((h) => h.id)).to.deep.equal(['out']);
    expect(node!.disabled).to.equal(true);
  });

  it('drops a non-boolean disabled value', () => {
    const [node] = snapshotFlowNodes([
      { id: 'bad-disabled', disabled: 'yes' as unknown as boolean },
    ]);
    expect('disabled' in node!).to.be.false;
  });

  it('skips a node whose disabled accessor throws instead of aborting the whole collection', () => {
    const poisoned = {
      id: 'poisoned',
      get disabled(): boolean {
        throw new Error('boom');
      },
    };
    const result = snapshotFlowNodes([poisoned as unknown as FlowNode, { id: 'safe' }]);
    expect(result.map((node) => node.id)).to.deep.equal(['safe']);
  });

  it('retains finite negative coordinates on the canvas model', () => {
    const [node] = snapshotFlowNodes([
      { id: 'negative', position: { x: -100, y: -50 } },
    ]);
    expect(node!.position).to.deep.equal({ x: -100, y: -50 });
    expect(Object.isFrozen(node!.position)).to.be.true;
  });

  it('ignores a non-record data value instead of throwing or including it', () => {
    const [node] = snapshotFlowNodes([{ id: 'array-data', data: ['not', 'a', 'record'] as unknown as Record<string, unknown> }]);
    expect('data' in node!).to.be.false;
  });

  it('ignores node data whose prototype cannot be inspected', () => {
    const proxy = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error('hostile prototype');
        },
      }
    );
    const [node] = snapshotFlowNodes([
      { id: 'hostile-prototype', data: proxy as Record<string, unknown> },
    ]);
    expect('data' in node!).to.be.false;
  });

  it('keeps a safe empty data snapshot when descriptor enumeration fails', () => {
    const data = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('hostile data keys');
        },
      }
    );
    const [node] = snapshotFlowNodes([{ id: 'hostile-data', data }]);
    expect(node!.data).to.deep.equal({});
    expect(Object.isFrozen(node!.data)).to.be.true;
  });

  it('skips a node whose id accessor throws instead of aborting the whole collection', () => {
    const poisoned = {
      get id(): string {
        throw new Error('boom');
      },
    };
    const result = snapshotFlowNodes([poisoned as unknown as FlowNode, { id: 'safe' }]);
    expect(result.map((node) => node.id)).to.deep.equal(['safe']);
  });

  it('preserves cycles and shared references by identity when cloning node data', () => {
    const shared = { count: 1 };
    const cyclic: Record<string, unknown> = { name: 'root' };
    cyclic['self'] = cyclic;
    const data = { shared, alsoShared: shared, cyclic };
    const [node] = snapshotFlowNodes([{ id: 'graphy', data }]);
    const cloned = node!.data as Record<string, unknown>;
    expect(cloned['shared']).to.equal(cloned['alsoShared']);
    const clonedCyclic = cloned['cyclic'] as Record<string, unknown>;
    expect(clonedCyclic['self']).to.equal(clonedCyclic);
    expect(clonedCyclic).to.not.equal(cyclic);
  });

  it('leaves a non-plain leaf value (e.g. a Date) as the same opaque reference, unfrozen', () => {
    const when = new Date(2026, 0, 1);
    const [node] = snapshotFlowNodes([{ id: 'with-date', data: { when } }]);
    const cloned = node!.data as Record<string, unknown>;
    expect(cloned['when']).to.equal(when);
  });

  it('excludes non-enumerable and accessor-only properties from cloned data', () => {
    const data: Record<string, unknown> = { visible: 1 };
    Object.defineProperty(data, 'hidden', { value: 2, enumerable: false });
    Object.defineProperty(data, 'computed', { get: () => 3, enumerable: true });
    const [node] = snapshotFlowNodes([{ id: 'sparse', data }]);
    const cloned = node!.data as Record<string, unknown>;
    expect(Object.keys(cloned)).to.deep.equal(['visible']);
  });

  it('truncates nested data beyond the max collection depth, dropping the over-deep key entirely', () => {
    let cursor: Record<string, unknown> = { marker: 'deepest' };
    for (let i = 0; i < 20; i++) {
      cursor = { child: cursor };
    }
    const [node] = snapshotFlowNodes([{ id: 'deep', data: cursor }]);
    let level: Record<string, unknown> | undefined = node!.data as Record<string, unknown>;
    let depth = 0;
    while (level && 'child' in level) {
      level = level['child'] as Record<string, unknown> | undefined;
      depth++;
    }
    // The chain must be cut off well before all 20 levels are reproduced.
    expect(depth).to.be.lessThan(20);
    expect(level).to.not.have.property('marker', 'unreachable-if-untruncated');
  });

  it('caps retained data entries per object at MAX_FLOW_COLLECTION_ENTRIES', () => {
    const data: Record<string, unknown> = {};
    for (let i = 0; i < MAX_FLOW_COLLECTION_ENTRIES + 5; i++) data[`k${i}`] = i;
    const [node] = snapshotFlowNodes([{ id: 'wide', data }]);
    const cloned = node!.data as Record<string, unknown>;
    expect(Object.keys(cloned).length).to.equal(MAX_FLOW_COLLECTION_ENTRIES);
  });

  it('freezes cloned nested arrays and records within data', () => {
    const [node] = snapshotFlowNodes([{ id: 'nested', data: { list: [{ inner: true }] } }]);
    const cloned = node!.data as Record<string, unknown>;
    const list = cloned['list'] as unknown[];
    expect(Object.isFrozen(list)).to.be.true;
    expect(Object.isFrozen(list[0])).to.be.true;
  });
});

describe('snapshotFlowEdges', () => {
  it('returns a frozen empty array for a non-array input', () => {
    const result = snapshotFlowEdges(undefined as unknown as readonly FlowEdge[]);
    expect(result).to.deep.equal([]);
    expect(Object.isFrozen(result)).to.be.true;
  });

  it('drops non-string, empty, and duplicate ids, keeping the first valid occurrence', () => {
    const edges: FlowEdge[] = [
      { id: 'e1', source: 'a', target: 'b' },
      { id: '', source: 'x', target: 'y' },
      { id: 'e1', source: 'ignored', target: 'ignored' },
      { id: 'e2', source: 'b', target: 'c' },
    ];
    const result = snapshotFlowEdges(edges);
    expect(result.map((edge) => edge.id)).to.deep.equal(['e1', 'e2']);
    expect(result[0]!.source).to.equal('a');
  });

  it('defaults source and target to an empty string when not a string, instead of dropping the edge', () => {
    const [edge] = snapshotFlowEdges([
      { id: 'dangling', source: undefined as unknown as string, target: 5 as unknown as string },
    ]);
    expect(edge!.source).to.equal('');
    expect(edge!.target).to.equal('');
  });

  it('references dangling node ids without error since edges do not validate against a node set', () => {
    const [edge] = snapshotFlowEdges([{ id: 'e', source: 'missing-1', target: 'missing-2' }]);
    expect(edge!.source).to.equal('missing-1');
    expect(edge!.target).to.equal('missing-2');
  });

  it('includes optional sourceHandle, targetHandle, label, and tone only when valid', () => {
    const [full] = snapshotFlowEdges([
      {
        id: 'full',
        source: 'a',
        target: 'b',
        sourceHandle: 'out',
        targetHandle: 'in',
        label: 'Edge label',
        tone: 'danger',
      },
    ]);
    expect(full!.sourceHandle).to.equal('out');
    expect(full!.targetHandle).to.equal('in');
    expect(full!.label).to.equal('Edge label');
    expect(full!.tone).to.equal('danger');

    const [bare] = snapshotFlowEdges([{ id: 'bare', source: 'a', target: 'b' }]);
    expect('sourceHandle' in bare!).to.be.false;
    expect('targetHandle' in bare!).to.be.false;
    expect('label' in bare!).to.be.false;
    expect('tone' in bare!).to.be.false;
  });

  it('drops an invalid tone rather than passing it through', () => {
    const [edge] = snapshotFlowEdges([
      { id: 'bad-tone', source: 'a', target: 'b', tone: 'accent' as unknown as FlowEdge['tone'] },
    ]);
    expect('tone' in edge!).to.be.false;
  });

  it('skips an edge whose id accessor throws instead of aborting the whole collection', () => {
    const poisoned = {
      get id(): string {
        throw new Error('boom');
      },
    };
    const result = snapshotFlowEdges([poisoned as unknown as FlowEdge, { id: 'safe', source: 'a', target: 'b' }]);
    expect(result.map((edge) => edge.id)).to.deep.equal(['safe']);
  });

  it('freezes the returned array and each edge', () => {
    const result = snapshotFlowEdges([{ id: 'e', source: 'a', target: 'b' }]);
    expect(Object.isFrozen(result)).to.be.true;
    expect(Object.isFrozen(result[0])).to.be.true;
  });
});

describe('snapshotFlowDecorations', () => {
  it('returns a frozen empty object for a non-record value', () => {
    expect(snapshotFlowDecorations(undefined)).to.deep.equal({});
    expect(snapshotFlowDecorations(null)).to.deep.equal({});
    expect(snapshotFlowDecorations([1, 2, 3])).to.deep.equal({});
    expect(snapshotFlowDecorations('string')).to.deep.equal({});
    expect(Object.isFrozen(snapshotFlowDecorations(undefined))).to.be.true;
  });

  it('drops an entry whose value is not a record or whose status is missing/invalid', () => {
    const result = snapshotFlowDecorations({
      good: { status: 'running' },
      notARecord: 'oops',
      missingStatus: { progress: 0.5 },
      invalidStatus: { status: 'nope' },
    });
    expect(Object.keys(result)).to.deep.equal(['good']);
  });

  it('includes optional progress, durationMs, and detail only when the right type is supplied', () => {
    const result = snapshotFlowDecorations({
      full: { status: 'success', progress: 0.75, durationMs: 1200, detail: 'ok' },
      bare: { status: 'pending', progress: 'not-a-number', durationMs: 'nope', detail: 42 },
    });
    expect(result['full']).to.deep.equal({
      status: 'success',
      progress: 0.75,
      durationMs: 1200,
      detail: 'ok',
    });
    expect(result['bare']).to.deep.equal({ status: 'pending' });
  });

  it('skips a key whose descriptor is accessor-only (no value) instead of throwing', () => {
    const value: Record<string, unknown> = {};
    Object.defineProperty(value, 'computed', { get: () => ({ status: 'running' }), enumerable: true });
    const result = snapshotFlowDecorations(value);
    expect(Object.keys(result)).to.deep.equal([]);
  });

  it('fails closed to a frozen empty object when enumerating keys throws', () => {
    const hostile = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('boom');
        },
      },
    );
    const result = snapshotFlowDecorations(hostile);
    expect(result).to.deep.equal({});
    expect(Object.isFrozen(result)).to.be.true;
  });

  it('skips a key whose own descriptor lookup throws instead of aborting the whole collection', () => {
    const hostile = new Proxy(
      { poisoned: { status: 'running' }, safe: { status: 'error' } },
      {
        getOwnPropertyDescriptor(target, prop) {
          if (prop === 'poisoned') throw new Error('boom');
          return Reflect.getOwnPropertyDescriptor(target, prop);
        },
      },
    );
    const result = snapshotFlowDecorations(hostile);
    expect(Object.keys(result)).to.deep.equal(['safe']);
  });

  it('freezes the returned object and each decoration', () => {
    const result = snapshotFlowDecorations({ a: { status: 'error' } });
    expect(Object.isFrozen(result)).to.be.true;
    expect(Object.isFrozen(result['a'])).to.be.true;
  });

  it('caps retained decoration keys at MAX_FLOW_COLLECTION_ENTRIES', () => {
    const value: Record<string, unknown> = {};
    for (let i = 0; i < MAX_FLOW_COLLECTION_ENTRIES + 5; i++) {
      value[`k${i}`] = { status: 'pending' };
    }
    const result = snapshotFlowDecorations(value);
    expect(Object.keys(result).length).to.equal(MAX_FLOW_COLLECTION_ENTRIES);
  });
});

describe('flow snapshot hostile keys', () => {
  it('drops symbol keys and keys whose descriptor cannot be read from node data', () => {
    const hidden = Symbol('hidden');
    const data = new Proxy({ kept: 1, unreadable: 2, [hidden]: 3 } as Record<PropertyKey, unknown>, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'unreadable') throw new Error('descriptor trap');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const [node] = snapshotFlowNodes([{ id: 'n', data }]);
    expect(Object.keys(node!.data!)).to.deep.equal(['kept']);
    expect(Object.getOwnPropertySymbols(node!.data!)).to.have.length(0);
  });

  it('drops symbol keys from run decorations', () => {
    const decorations = snapshotFlowDecorations({ [Symbol('hidden')]: { status: 'success' }, a: { status: 'running' } });
    expect(Object.keys(decorations)).to.deep.equal(['a']);
    expect(Object.getOwnPropertySymbols(decorations)).to.have.length(0);
  });
});

describe('flow snapshot hostile and foreign collections', () => {
  const trapped = (items: unknown[], key: string): unknown[] => new Proxy(items, {
    getOwnPropertyDescriptor(target, property) {
      if (property === key) throw new Error('descriptor trap');
      return Reflect.getOwnPropertyDescriptor(target, property);
    },
    get(target, property, receiver) {
      if (property === 'length' || property === 'slice' || property === '0') throw new Error('get trap');
      return Reflect.get(target, property, receiver) as unknown;
    },
  });
  const entries = (): unknown[] => [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('fails closed on a collection whose length cannot be inspected', () => {
    expect(snapshotFlowNodes(trapped(entries(), 'length')).length).to.equal(0);
    expect(snapshotFlowEdges(trapped(entries(), 'length')).length).to.equal(0);
    expect(snapshotFlowHandles(trapped(entries(), 'length'))?.length).to.equal(0);
  });

  it('skips only the entry that cannot be inspected and never runs element getters', () => {
    expect(snapshotFlowNodes(trapped(entries(), '1')).map((node) => node.id)).to.deep.equal(['a', 'c']);
    expect(snapshotFlowEdges(trapped(entries(), '1')).map((edge) => edge.id)).to.deep.equal(['a', 'c']);
    expect(snapshotFlowHandles(trapped(entries(), '1'))!.map((handle) => handle.id)).to.deep.equal(['a', 'c']);
    let reads = 0;
    const accessor = entries();
    Object.defineProperty(accessor, '0', { get: () => { reads++; return { id: 'x' }; } });
    expect(snapshotFlowNodes(accessor).map((node) => node.id)).to.deep.equal(['b', 'c']);
    expect(reads).to.equal(0);
  });

  it('retains position, data and decoration records created in another realm', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const foreign = frame.contentWindow!.JSON.parse(
        '{"node":{"id":"n","position":{"x":4,"y":5},"data":{"nested":{"value":1}}},"decorations":{"n":{"status":"running","progress":40}}}',
      ) as { node: FlowNode; decorations: Record<string, unknown> };
      const [node] = snapshotFlowNodes([foreign.node]);
      expect(node!.position).to.deep.equal({ x: 4, y: 5 });
      expect((node!.data!['nested'] as Record<string, unknown>)['value']).to.equal(1);
      expect(Object.isFrozen(node!.data!['nested'])).to.equal(true);
      expect(snapshotFlowDecorations(foreign.decorations)['n']).to.deep.equal({ status: 'running', progress: 40 });
    } finally {
      frame.remove();
    }
  });
});

it('reports truncated node metadata once however many nodes lose fields', () => {
  let reports = 0;
  const big = () => Object.fromEntries(Array.from({ length: MAX_FLOW_COLLECTION_ENTRIES + 1 }, (_, index) => [`f${index}`, index]));
  const nodes = snapshotFlowNodes([
    { id: 'a', position: { x: 0, y: 0 }, data: { first: big(), second: big() } },
  ] as unknown as FlowNode[], () => { reports += 1; });
  expect(nodes).to.have.length(1);
  expect(reports).to.equal(1);
});
