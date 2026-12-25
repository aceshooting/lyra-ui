import { expect } from '@open-wc/testing';
import { html, noChange, nothing } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { repeat } from 'lit/directives/repeat.js';
import { snapshotFilterDefinitions, snapshotFilterFieldValue } from './filter-bar-snapshot.js';
import type { LyraFilterBarFilterDefinition } from './filter-bar-types.js';

const icon = (value: unknown): unknown =>
  (snapshotFilterDefinitions([{ id: 'f', label: 'F', icon: value } as unknown as LyraFilterBarFilterDefinition])[0] as { icon?: unknown }).icon;

describe('filter bar icon snapshots', () => {
  it('keeps text, templates, directives and lists of them', () => {
    expect([icon('x'), icon(3), icon(nothing), icon(noChange)]).to.deep.equal(['x', 3, nothing, noChange]);
    const element = document.createElement('i');
    expect(icon(element) === element).to.equal(true);
    const directive = icon(html`<i class=${classMap({ on: true })}></i>`) as { values: { _$litDirective$: unknown; values: unknown[] }[] };
    expect(typeof directive.values[0]!._$litDirective$).to.equal('function');
    expect(directive.values[0]!.values).to.deep.equal([{ on: true }]);
    expect(icon(repeat([1], () => 'r'))).to.have.property('values');
    expect(icon([html`<b></b>`, 'text'])).to.have.lengthOf(2);
  });

  it('drops icons that could throw or run accessors while rendering', () => {
    const accessor = { get values(): never { throw new Error('read'); } };
    const real = html`<i>${1}</i>`;
    let deep: unknown = 'x';
    for (let i = 0; i < 12; i += 1) deep = [deep];
    const guarded = Object.defineProperty(['a'], 0, { get: () => 'a' });
    for (const hostile of [
      Number.NaN, () => 'x', 5n, {}, deep, guarded, new Array(5_000).fill('x'),
      { _$litType$: 9 }, { _$litType$: 1, strings: ['a'], values: [] }, { ...real, values: [Symbol('s')] },
      { _$litDirective$: 'x' }, { _$litDirective$: classMap }, Object.assign(Object.create(null), { _$litDirective$: classMap, values: 'x' }),
      Object.defineProperties({ _$litDirective$: classMap }, Object.getOwnPropertyDescriptors(accessor)),
      { _$litDirective$: classMap, values: guarded }, { _$litDirective$: classMap, values: new Array(5_000).fill(1) },
    ]) expect(icon(hostile)).to.equal(undefined);
  });

  it('keeps a hole in directive arguments and drops arguments whose length cannot be read', () => {
    const sparse: unknown[] = [];
    sparse[1] = 'x';
    expect(icon({ _$litDirective$: classMap, values: sparse })).to.have.property('values').that.deep.equals([undefined, 'x']);
    const unreadable = new Proxy([], { getOwnPropertyDescriptor: () => { throw new Error('read'); } });
    expect(icon({ _$litDirective$: classMap, values: unreadable })).to.equal(undefined);
  });

  it('returns no filters or value for revoked and non-array input', () => {
    const { proxy, revoke } = Proxy.revocable([], {});
    revoke();
    expect(snapshotFilterDefinitions(proxy as never)).to.deep.equal([]);
    expect(snapshotFilterDefinitions({} as never)).to.deep.equal([]);
    expect([snapshotFilterFieldValue(proxy), snapshotFilterFieldValue(4), snapshotFilterFieldValue(true)]).to.deep.equal([undefined, undefined, true]);
  });

  it('keeps holes as undefined and drops lists whose length cannot be read', () => {
    const lengthless = new Proxy(['a'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('denied');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const sparse = new Array<unknown>(2);
    sparse[1] = 'b';
    const template = html`<i>${'a'}${'b'}</i>`;
    expect([icon(lengthless), icon({ ...template, values: lengthless })]).to.deep.equal([undefined, undefined]);
    expect([...(icon(sparse) as unknown[])]).to.deep.equal([undefined, 'b']);
    expect([...(icon({ ...template, values: sparse }) as { values: unknown[] }).values]).to.deep.equal([undefined, 'b']);
    const listener = () => 'x';
    expect((icon(html`<i @click=${listener}></i>`) as { values: unknown[] }).values[0] === listener).to.equal(true);
  });
});
