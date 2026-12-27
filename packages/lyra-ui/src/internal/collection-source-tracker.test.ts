import { expect, fixture, html } from '@open-wc/testing';
import { CollectionSourceTracker, SnapshotProperty, snapshotOptionalProperty } from './collection-source-tracker.js';

it('tracks only the latest source per property without replacing it on snapshot round trips', () => {
  const tracker = new CollectionSourceTracker();
  const snapshot: unknown[] = [];
  const first: unknown[] = [];
  const second: unknown[] = [];
  expect(tracker.isRebind('rows', first, snapshot)).to.equal(false);
  expect(tracker.isRebind('rows', first, snapshot)).to.equal(true);
  expect(tracker.isRebind('columns', first, snapshot)).to.equal(false);
  expect(tracker.isRebind('rows', snapshot, snapshot)).to.equal(true);
  expect(tracker.isRebind('rows', first, snapshot)).to.equal(true);
  expect(tracker.isRebind('rows', second, snapshot)).to.equal(false);
  expect(tracker.isRebind('rows', first, snapshot)).to.equal(false);
  expect(tracker.isRebind('columns', first, snapshot)).to.equal(true);
});

it('checks a source without remembering it until it is recorded', () => {
  const tracker = new CollectionSourceTracker();
  const snapshot: unknown[] = [];
  const source: unknown[] = [];
  expect(tracker.matches('rows', source, snapshot)).to.equal(false);
  expect(tracker.matches('rows', source, snapshot)).to.equal(false);
  expect(tracker.matches('rows', snapshot, snapshot)).to.equal(true);
  tracker.record('rows', source);
  expect(tracker.matches('rows', source, snapshot)).to.equal(true);
  tracker.record('rows', 7);
  expect(tracker.matches('rows', source, snapshot)).to.equal(false);
  expect(tracker.matches('rows', 7, snapshot)).to.equal(true);
});

it('preserves strict-equality rebinding for primitive invalid inputs and callable sources', () => {
  const tracker = new CollectionSourceTracker();
  const snapshot: unknown[] = [];
  for (const value of [undefined, null, false, 0, 'invalid', Symbol('invalid'), 1n, () => {}]) {
    expect(tracker.isRebind('rows', value, snapshot)).to.equal(false);
    expect(tracker.isRebind('rows', value, snapshot)).to.equal(true);
  }
  expect(tracker.isRebind('rows', NaN, snapshot)).to.equal(false);
  expect(tracker.isRebind('rows', NaN, snapshot)).to.equal(false);
  expect(tracker.isRebind('rows', -0, snapshot)).to.equal(false);
  expect(tracker.isRebind('rows', 0, snapshot)).to.equal(true);
});

it('recognizes cross-realm and revoked proxy identities without inspecting their properties', async () => {
  const tracker = new CollectionSourceTracker();
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const foreign = frame.contentDocument!.createElement('div');
  const snapshot: unknown[] = [];
  expect(tracker.isRebind('rows', foreign, snapshot)).to.equal(false);
  expect(tracker.isRebind('rows', foreign, snapshot)).to.equal(true);
  const { proxy, revoke } = Proxy.revocable([], {
    get() { throw new Error('source properties must not be inspected'); },
    getPrototypeOf() { throw new Error('source prototype must not be inspected'); },
  });
  expect(tracker.isRebind('rows', proxy, snapshot)).to.equal(false);
  revoke();
  expect(tracker.isRebind('rows', proxy, snapshot)).to.equal(true);
  expect(tracker.isRebind('columns', proxy, snapshot)).to.equal(false);
});

describe('SnapshotProperty', () => {
  it('normalizes a new source once, publishes before requestUpdate and skips rebinds', () => {
    let normalized = 0;
    const property = new SnapshotProperty<readonly string[]>([], (input) => {
      normalized += 1;
      return Object.freeze(Array.isArray(input) ? input.filter((v): v is string => typeof v === 'string') : []);
    });
    const updates: Array<[PropertyKey | undefined, unknown, readonly string[]]> = [];
    const host = { requestUpdate: (name?: PropertyKey, old?: unknown) => updates.push([name, old, property.read()]) };
    const source = ['a', 1, 'b'];
    expect(property.assign(host, 'items', source)).to.equal(true);
    expect(property.read()).to.deep.equal(['a', 'b']);
    expect(updates.length).to.equal(1);
    expect(updates[0]![0]).to.equal('items');
    expect(updates[0]![2] === property.read()).to.equal(true);
    expect(property.assign(host, 'items', source)).to.equal(false);
    expect(property.assign(host, 'items', property.read())).to.equal(false);
    expect(normalized).to.equal(1);
    const before = property.read();
    expect(property.assign(host, 'items', ['c'])).to.equal(true);
    expect(updates[1]![1] === before).to.equal(true);
    expect(property.assign(host, 'items', source)).to.equal(true);
    expect(property.assign(host, 'items', null)).to.equal(true);
    expect(property.assign(host, 'items', null)).to.equal(false);
    expect(property.assign(host, 'items', 'x')).to.equal(true);
    expect(property.assign(host, 'items', 'x')).to.equal(false);
    expect(normalized).to.equal(5);
  });

  it('keeps the latest snapshot when normalization reentrantly replaces the property', () => {
    const updates: Array<readonly string[]> = [];
    const replacement = ['newer'];
    const property = new SnapshotProperty<readonly string[]>([], (input) => {
      if (!Array.isArray(input)) return Object.freeze([]);
      const items: string[] = [];
      for (let index = 0; index < input.length; index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(input, String(index));
        if (descriptor && 'value' in descriptor && typeof descriptor.value === 'string') {
          items.push(descriptor.value);
        }
      }
      return Object.freeze(items);
    });
    const host = { requestUpdate: () => updates.push(property.read()) };
    const reentrant = new Proxy(['stale'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') property.assign(host, 'items', replacement);
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });

    expect(property.assign(host, 'items', reentrant)).to.equal(false);
    expect(property.read()).to.deep.equal(['newer']);
    expect(updates).to.deep.equal([['newer']]);
    expect(property.assign(host, 'items', replacement)).to.equal(false);

    const revert = new Proxy(['dropped'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') property.assign(host, 'items', replacement);
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    expect(property.assign(host, 'items', revert)).to.equal(false);
    expect(property.read()).to.deep.equal(['newer']);
  });

  it('re-normalizes a previously tracked source after forgetSource()', () => {
    let limit = 1;
    const property = new SnapshotProperty<readonly string[]>([], (input) =>
      Object.freeze(Array.isArray(input) ? input.slice(0, limit).filter((v): v is string => typeof v === 'string') : []),
    );
    const host = { requestUpdate: () => undefined };
    const source = ['a', 'b'];
    expect(property.assign(host, 'items', source)).to.equal(true);
    expect(property.read()).to.deep.equal(['a']);
    limit = 2;
    expect(property.assign(host, 'items', source)).to.equal(false);
    property.forgetSource();
    expect(property.assign(host, 'items', source)).to.equal(true);
    expect(property.read()).to.deep.equal(['a', 'b']);
  });
});

it('an optional snapshot property reads a source again once it has been cleared', () => {
  const updates: unknown[] = [];
  let reads = 0;
  class Holder {
    declare items: readonly string[] | undefined;
    requestUpdate(_name?: PropertyKey, previous?: unknown): void { updates.push(previous); }
  }
  snapshotOptionalProperty<readonly string[]>((value) => {
    reads += 1;
    return Array.isArray(value) ? Object.freeze([...(value as string[])]) : undefined;
  })(Holder.prototype, 'items');
  const holder = new Holder();
  const source = ['a'];
  holder.items = undefined;
  holder.items = source;
  const snapshot = holder.items;
  holder.items = source;
  holder.items = snapshot;
  expect([reads, updates.length]).to.deep.equal([1, 1]);
  const invalid = 'text' as unknown as readonly string[];
  holder.items = invalid;
  expect(holder.items).to.equal(undefined);
  holder.items = invalid;
  expect(reads).to.equal(2);
  holder.items = undefined;
  holder.items = invalid;
  expect(reads).to.equal(3);
});

it('an optional snapshot property keeps a newer value that arrives while the older one is read', () => {
  class Holder {
    declare items: Readonly<Record<string, string>> | undefined;
    requestUpdate(): void { /* Not observed here. */ }
  }
  snapshotOptionalProperty<Readonly<Record<string, string>>>((value) =>
    value ? Object.freeze({ ...(value as Record<string, string>) }) : undefined)(Holder.prototype, 'items');
  const holder = new Holder();
  const newer = { grammar: 'newer' };
  let assigned = false;
  holder.items = new Proxy({ grammar: 'older' }, {
    ownKeys(target) {
      if (!assigned) {
        assigned = true;
        holder.items = newer;
      }
      return Reflect.ownKeys(target);
    },
  });
  expect(holder.items).to.deep.equal({ grammar: 'newer' });
  holder.items = newer;
  expect(holder.items).to.deep.equal({ grammar: 'newer' });
  holder.items = { grammar: 'last' };
  expect(holder.items).to.deep.equal({ grammar: 'last' });
  expect(new Holder().items, 'each host has its own value').to.equal(undefined);
});
