import { expect } from '@open-wc/testing';
import {
  createWidgetDocument,
  resolveTree,
  WIDGET_MAX_STRING_LENGTH,
  type LyraWidgetNode,
  type ResolveContext,
  type ResolvedElement,
} from './widget-document.js';
import { createWidgetTypeRegistry, type LyraWidgetTypeRegistry } from './widget-type-registry.js';

function makeContext(
  registry: LyraWidgetTypeRegistry = createWidgetTypeRegistry(),
  bindingState: unknown = {},
  warnings: string[] = [],
): ResolveContext {
  return {
    registry,
    bindingState,
    warned: new Set<string>(),
    warn: (message: string) => warnings.push(message),
  };
}

describe('widget-document resolveTree security and diagnostics', () => {
  it('ignores inherited Object.prototype entries when looking up binding events in filterMappedProps', () => {
    const registry = createWidgetTypeRegistry([
      [
        'field',
        {
          tag: 'lr-demo-field',
          props: { value: 'string', toString: 'string' as const },
          interaction: 'control',
          bindings: { value: { event: 'lr-change' } },
        },
      ],
    ]);
    const originalEvent = Object.getOwnPropertyDescriptor(Function.prototype, 'event');
    Object.defineProperty(Function.prototype, 'event', {
      configurable: true,
      writable: true,
      value: 'lr-spoofed-event',
    });
    try {
      const resolved = resolveTree(
        {
          type: 'field',
          id: 'f1',
          props: { toString: { $bind: '/label' } },
        },
        makeContext(registry, { label: 'hello' }),
      ) as ResolvedElement | null;
      expect(resolved).to.not.equal(null);
      expect(resolved?.bindings).to.deep.equal([{ prop: 'toString', path: '/label', event: undefined }]);
    } finally {
      if (originalEvent) Object.defineProperty(Function.prototype, 'event', originalEvent);
      else Reflect.deleteProperty(Function.prototype, 'event');
    }
  });

  it('skips disallowed props before resolving $bind pointers against bindingState', () => {
    const registry = createWidgetTypeRegistry([
      [
        'card',
        {
          tag: 'lr-demo-card',
          props: { label: 'string' },
          interaction: 'none',
        },
      ],
    ]);
    let secretReads = 0;
    const bindingState = {};
    Object.defineProperty(bindingState, 'secret', {
      enumerable: true,
      get() {
        secretReads += 1;
        throw new Error('disallowed prop must never touch bindingState');
      },
    });
    const warnings: string[] = [];
    const resolved = resolveTree(
      {
        type: 'card',
        id: 'c1',
        props: {
          label: 'Visible',
          disallowed: { $bind: '/secret' },
        },
      },
      makeContext(registry, bindingState, warnings),
    ) as ResolvedElement | null;

    expect(secretReads).to.equal(0);
    expect(resolved?.props).to.deep.equal({ label: 'Visible' });
    expect(resolved?.bindings).to.deep.equal([]);
    expect(warnings.some((message) => message.includes('disallowed'))).to.equal(true);
  });

  it('reads only own node fields in snapshotNode while allowing own throwing getters to propagate', () => {
    const registry = createWidgetTypeRegistry([
      [
        'action-card',
        {
          tag: 'lr-demo-action-card',
          props: { label: 'string' },
          slots: ['header'],
          interaction: 'control',
          action: { event: 'lr-press' },
        },
      ],
    ]);

    // Inherited `type` is ignored, so the node is structurally invalid.
    const inheritedType = Object.create({ type: 'text' }) as LyraWidgetNode;
    expect(resolveTree(inheritedType, makeContext(registry))).to.equal(null);

    // Inherited id/slot/actionId/payload/props/children and prototype getters are never read.
    let protoReads = 0;
    const proto: Record<string, unknown> = {
      id: 'proto-id',
      slot: 'header',
      actionId: 'hijack',
      payload: { secret: true },
      props: { label: 'from-prototype' },
      children: ['from-prototype'],
    };
    Object.defineProperty(proto, 'payload', {
      enumerable: true,
      get() {
        protoReads += 1;
        throw new Error('prototype getter should never run');
      },
    });
    const node = Object.assign(Object.create(proto) as Record<string, unknown>, {
      type: 'action-card',
    }) as unknown as LyraWidgetNode;
    const resolved = resolveTree(node, makeContext(registry)) as ResolvedElement | null;
    expect(protoReads).to.equal(0);
    expect(resolved).to.not.equal(null);
    expect(resolved?.nodeId).to.equal(undefined);
    expect(resolved?.slot).to.equal(undefined);
    expect(resolved?.actionId).to.equal(undefined);
    expect(resolved?.payload).to.equal(undefined);
    expect(resolved?.props).to.deep.equal({});
    expect(resolved?.children).to.deep.equal([]);

    // Own throwing getters still propagate to the caller.
    const ownThrowing = { type: 'action-card' } as Record<string, unknown>;
    Object.defineProperty(ownThrowing, 'id', {
      enumerable: true,
      get() {
        throw new Error('own getter exploded');
      },
    });
    expect(() => resolveTree(ownThrowing as unknown as LyraWidgetNode, makeContext(registry))).to.throw(
      'own getter exploded',
    );
  });

  it('truncates over-long $bind.fallback values with a string-cap warning in resolveTree while keeping silent admission truncation in createWidgetDocument', () => {
    const overLong = 'z'.repeat(WIDGET_MAX_STRING_LENGTH + 64);
    const registry = createWidgetTypeRegistry([
      [
        'card',
        {
          tag: 'lr-demo-card',
          props: { label: 'string' },
          interaction: 'none',
        },
      ],
    ]);

    const textWarnings: string[] = [];
    const textCtx = makeContext(registry, {}, textWarnings);
    const textResolved = resolveTree(
      {
        type: 'text',
        id: 't1',
        props: { value: { $bind: '/missing', fallback: overLong } },
      },
      textCtx,
    ) as ResolvedElement | null;
    expect((textResolved?.props['value'] as string).length).to.equal(WIDGET_MAX_STRING_LENGTH);
    expect(textWarnings.some((message) => message.includes('string cap'))).to.equal(true);
    expect(textCtx.warned.has('__string-cap__:__text-value__')).to.equal(true);

    const mappedWarnings: string[] = [];
    const mappedCtx = makeContext(registry, {}, mappedWarnings);
    const mappedResolved = resolveTree(
      {
        type: 'card',
        id: 'c1',
        props: { label: { $bind: '/missing', fallback: overLong } },
      },
      mappedCtx,
    ) as ResolvedElement | null;
    expect((mappedResolved?.props['label'] as string).length).to.equal(WIDGET_MAX_STRING_LENGTH);
    expect(mappedWarnings.some((message) => message.includes('string cap'))).to.equal(true);
    expect(mappedCtx.warned.has('__string-cap__:card:label')).to.equal(true);

    // When bindingState resolves a short value, an unused over-long fallback emits no warning.
    const unusedWarnings: string[] = [];
    const unusedResolved = resolveTree(
      {
        type: 'card',
        id: 'c2',
        props: { label: { $bind: '/present', fallback: overLong } },
      },
      makeContext(registry, { present: 'short' }, unusedWarnings),
    ) as ResolvedElement | null;
    expect(unusedResolved?.props['label']).to.equal('short');
    expect(unusedWarnings).to.deep.equal([]);

    // createWidgetDocument() admission still truncates $bind.fallback directly.
    const doc = createWidgetDocument({
      type: 'text',
      id: 't2',
      props: { value: { $bind: '/missing', fallback: overLong } },
    });
    expect((doc.root.props?.['value'] as { fallback: string }).fallback.length).to.equal(WIDGET_MAX_STRING_LENGTH);
  });

  it('reads an optional field set to undefined as absent, in a document and in resolveTree', () => {
    const plain: LyraWidgetNode = { type: 'col', children: [{ type: 'text', props: { value: 'A' } }] };
    const spelled = {
      type: 'col', id: undefined, slot: undefined, actionId: undefined, props: undefined,
      children: [{ type: 'text', props: { value: 'A' }, children: undefined }],
    } as unknown as LyraWidgetNode;
    expect(createWidgetDocument(spelled)).to.deep.equal(createWidgetDocument(plain));
    expect(resolveTree(spelled, makeContext())).to.deep.equal(resolveTree(plain, makeContext()));
    for (const key of ['id', 'slot', 'actionId', 'props', 'children']) {
      const invalid = { type: 'col', [key]: null } as unknown as LyraWidgetNode;
      expect(() => createWidgetDocument(invalid), key).to.throw(TypeError);
      expect(resolveTree(invalid, makeContext()), key).to.equal(null);
    }
  });
});
