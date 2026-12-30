import { fixture, expect, html } from '@open-wc/testing';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import '../../lr-table.js';
import type { LyraTable } from '../../lr-table.js';
import { installTableTestHooks, sinkTexts } from '../../../../test/table.js';
import '../../../translations/tr/data.js';
import '../../../translations/tr/shared.js';
installTableTestHooks();
expectLocaleFallback('de-DE', ['fieldRequired']);

interface FilterRow {
  id: string;
  name: string;
  data?: unknown;
  toJSON?: () => unknown;
}

async function table(rows: FilterRow[]): Promise<LyraTable<FilterRow>> {
  const el = await fixture<LyraTable<FilterRow>>(html`<lr-table filterable></lr-table>`);
  el.columns = [{ key: 'name', label: 'Name', cell: row => row.name }];
  el.rowKey = row => row.id;
  el.rows = rows;
  await el.updateComplete;
  return el;
}

it('gives shared nested containers independent reference histories after successful and throwing rows', async () => {
  const shared = { text: 'needle', number: 17n };
  const cycle: Record<string, unknown> = { text: 'cyclic' };
  cycle['self'] = cycle;
  const hostile = { id: 'bad', name: 'Bad', data: shared, get failure(): never { throw new Error('unavailable'); } };
  const el = await table([hostile, { id: 'a', name: 'A', data: shared }, { id: 'b', name: 'B', data: shared },
    { id: 'cycle', name: 'Cycle', data: cycle }, { id: 'repeat', name: 'Repeat', data: { first: shared, again: shared } }]);
  el.query = 'needle';
  await el.updateComplete;
  expect(el.viewRows.map(row => row.id)).to.deep.equal(['a', 'b', 'repeat']);
  el.query = '[circular]';
  await el.updateComplete;
  expect(el.viewRows.map(row => row.id)).to.deep.equal(['cycle', 'repeat']);
  el.query = '17';
  await el.updateComplete;
  expect(el.pageRows.map(row => row.id)).to.deep.equal(['a', 'b', 'repeat']);
});

it('reads mutable records and stateful toJSON once per row for each changed query', async () => {
  let current = 'alpha', calls = 0;
  const mutable = { id: 'mutable', name: 'alpha' };
  const stateful = { id: 'stateful', name: 'Stateful', toJSON: () => { calls++; return { text: current }; } };
  const el = await table([mutable, stateful]);
  el.query = 'alpha';
  await el.updateComplete;
  expect(el.viewRows.map(row => row.id)).to.deep.equal(['mutable', 'stateful']);
  expect(calls).to.equal(1);
  mutable.name = 'beta'; current = 'beta';
  el.query = 'beta';
  await el.updateComplete;
  expect(el.pageRows.map(row => row.id)).to.deep.equal(['mutable', 'stateful']);
  expect(calls).to.equal(2);
  el.caption = 'Updated caption';
  await el.updateComplete;
  expect(calls).to.equal(2);
});

it('keeps reentrant default-filter reads isolated without retaining a previous row history', async () => {
  let el: LyraTable<FilterRow> | undefined, reading = false, reads = 0;
  const shared = { text: 'needle' };
  const first = { id: 'a', name: 'A', get data(): unknown {
    reads++;
    if (el && !reading) {
      reading = true;
      try { expect(el.viewRows.map(row => row.id)).to.deep.equal(['a', 'b']); }
      finally { reading = false; }
    }
    return shared;
  } };
  el = await table([first, { id: 'b', name: 'B', data: shared }]);
  el.query = 'needle';
  expect(el.viewRows.map(row => row.id)).to.deep.equal(['a', 'b']);
  expect(reads).to.equal(2);
  await el.updateComplete;
  expect(reads).to.equal(2);
});

it('keeps custom callback text, ordering and locale-sensitive default matching unchanged', async () => {
  const el = await table([{ id: 'a', name: 'I' }, { id: 'b', name: 'İ' }]);
  el.lang = 'tr'; el.query = 'ı';
  await el.updateComplete;
  expect(el.viewRows.map(row => row.id)).to.deep.equal(['a']);
  const calls: string[] = [];
  el.filter = (row, text) => { calls.push(`${row.id}:${text}`); return row.id === 'b'; };
  el.query = '  MiXeD  ';
  await el.updateComplete;
  expect(calls).to.deep.equal(['a:MiXeD', 'b:MiXeD']);
  expect(el.pageRows.map(row => row.id)).to.deep.equal(['b']);
});

describe('search text reuse by row mutability', () => {
  /** A row whose hidden `data` text is counted whenever the default filter reads it. */
  function counted(base: FilterRow, counter: { reads: number }): FilterRow {
    return new Proxy(base, {
      get(target, key, receiver) {
        if (key === 'data') counter.reads += 1;
        return Reflect.get(target, key, receiver);
      },
    });
  }
  class Entry implements FilterRow {
    constructor(readonly id: string, readonly name: string, readonly data: string) {}
  }

  it('serializes a frozen plain record once and again for every query on a mutable one', async () => {
    const frozen = { reads: 0 }, mutable = { reads: 0 };
    const el = await table([
      counted(Object.freeze({ id: 'f', name: 'Frozen', data: 'needle frozen' }), frozen),
      counted({ id: 'm', name: 'Mutable', data: 'needle mutable' }, mutable),
    ]);
    el.query = 'needle';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['f', 'm']);
    const firstFrozen = frozen.reads, firstMutable = mutable.reads;
    expect([firstFrozen, firstMutable].every(count => count > 0)).to.equal(true);
    el.query = 'frozen';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['f']);
    expect(frozen.reads, 'a frozen record keeps its serialized text').to.equal(firstFrozen);
    expect(mutable.reads, 'a mutable record is read again').to.be.greaterThan(firstMutable);
  });

  it('does not trust a frozen instance of a class, a record with toJSON or a record that cannot be inspected', async () => {
    const instance = { reads: 0 }, serialized = { reads: 0 }, opaque = { reads: 0 };
    const hidden = new Proxy(Object.freeze({ id: 'o', name: 'Opaque', data: 'needle opaque' }), {
      isExtensible() { throw new Error('unreadable'); },
      get(target, key, receiver) {
        if (key === 'data') opaque.reads += 1;
        return Reflect.get(target, key, receiver);
      },
    });
    const el = await table([
      counted(Object.freeze(new Entry('c', 'Instance', 'needle instance')), instance),
      counted(Object.freeze({ id: 't', name: 'Serialized', data: 'needle serialized', toJSON() { return { text: 'needle serialized' }; } }), serialized),
      hidden,
    ]);
    el.query = 'needle';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['c', 't', 'o']);
    const before = { instance: instance.reads, opaque: opaque.reads };
    el.query = 'instance';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['c']);
    expect(instance.reads, 'a frozen class instance is read again').to.be.greaterThan(before.instance);
    expect(opaque.reads, 'a record that cannot be inspected is read again').to.be.greaterThan(before.opaque);
  });

  it('matches JSON escapes in keys and values the same way for mutable and frozen records', async () => {
    const row = { id: 'a', name: 'first\nsecond', 'one\ttwo': 1 };
    const el = await table([row, Object.freeze({ ...row, id: 'b' })]);
    for (const query of ['nsecond', 'ttwo']) {
      el.query = query;
      await el.updateComplete;
      expect(el.viewRows.map(item => item.id), query).to.deep.equal(['a', 'b']);
    }
    el.query = 'first\nsecond';
    await el.updateComplete;
    expect(el.viewRows).to.have.length(0);
  });

  it('matches plain-record numbers, booleans, null, BigInt, escaped strings and JSON punctuation queries', async () => {
    const el = await table([
      { id: 'n1', name: 'Quote "yes"', data: 42 },
      { id: 'n2', name: 'Flagged', data: true },
      { id: 'n3', name: 'Empty', data: null },
      { id: 'n4', name: 'Huge', data: 9876543210123456789n },
    ]);
    el.query = '42';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['n1']);
    el.query = 'true';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['n2']);
    el.query = 'null';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['n3']);
    el.query = '9876543210123456789';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['n4']);
    el.query = '"name":"flagged"';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['n2']);
    el.query = 'quote \\"yes\\"';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['n1']);
  });

  it('reuses cached search text for frozen scalar rows across array replacements and handles cyclic nested values', async () => {
    const frozenRows = [
      Object.freeze({ id: 'f1', name: 'Frozen Alpha', score: 100 }),
      Object.freeze({ id: 'f2', name: 'Frozen Beta', score: 200 }),
    ];
    const el = await table(frozenRows);
    el.query = 'alpha';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['f1']);

    el.rows = [...frozenRows];
    el.query = 'beta';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['f2']);

    const cyclic: Record<string, unknown> = { id: 'c1', name: 'Nested Cycle', extra: { tag: 'deep-hit', big: 123n } };
    cyclic['self'] = cyclic;
    el.rows = [cyclic as unknown as FilterRow];
    el.query = 'deep-hit';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['c1']);
    el.query = '123';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['c1']);
    el.query = 'extra';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['c1']);

    // Non-plain circular row (array with self and repeated sub-object) falls back cleanly.
    const repeated = { note: 'shared-ref' };
    const cyclicArray: unknown[] = ['array-hit', repeated, repeated];
    cyclicArray.push(cyclicArray);
    el.rowKey = undefined;
    el.rows = [cyclicArray as unknown as FilterRow];
    el.query = 'array-hit';
    await el.updateComplete;
    expect(el.viewRows.length).to.equal(1);
    el.query = 'circular';
    await el.updateComplete;
    expect(el.viewRows.length).to.equal(1);
  });

  it('matches accented non-ASCII text, ligatures, and homogeneous numeric/string sorts cleanly', async () => {
    const el = await table([
      { id: '1', name: 'Café Latte', data: 30 },
      { id: '2', name: 'ﬁ', data: 10 },
      { id: '3', name: 'Espresso', data: 20 },
    ]);
    el.columns = [
      { key: 'name', label: 'Name', sortable: true, cell: row => row.name, sortValue: row => row.name },
      { key: 'data', label: 'Score', sortable: true, cell: row => row.data, sortValue: row => row.data as number },
    ];
    await el.updateComplete;

    el.query = 'cafe';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['1']);

    el.query = 'fi';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['2']);

    el.query = '';
    el.sortKey = 'data';
    el.sortDir = 'asc';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['2', '3', '1']);

    el.sortKey = 'name';
    el.sortDir = 'desc';
    await el.updateComplete;
    expect(el.viewRows.length).to.equal(3);
  });

  it('reads nested values as JSON does after a mutable-row match', async () => {
    const nested = {
      child: { deep: [1, { tag: 'ok' }, new Date(0)] },
    };
    const cyclic: Record<string, unknown> = { list: [] as unknown[] };
    (cyclic['list'] as unknown[]).push(cyclic);
    const throwingNested = {
      items: [
        {
          get broken(): never {
            throw new Error('unreadable');
          },
        },
      ],
    };
    // A toJSON() replaces the fields around it, so only its own result counts.
    const readable = { toJSON: () => 'ok', get broken(): never { throw new Error('unreadable'); } };
    const unreadable = { toJSON(): never { throw new Error('unreadable'); } };
    // JSON passes the name of the member, also for an array item and a direct field.
    const keyed = (expected: string) => ({ toJSON(key: string): string { if (key !== expected) throw new Error(key); return 'ok'; } });
    const keyedData = { child: keyed('child'), list: [keyed('0')] };
    const el = await table([
      { id: 'hit', name: 'needle', data: nested },
      { id: 'cyc', name: 'needle', data: cyclic },
      { id: 'bad', name: 'needle', data: throwingNested },
      { id: 'own', name: 'needle', data: { list: [readable] } },
      { id: 'own-first', data: { list: [readable] }, name: 'needle' },
      { id: 'keyed', name: 'needle', data: keyedData },
      { id: 'keyed-first', data: keyedData, name: 'needle' },
      { id: 'field', name: 'needle', data: keyed('data') },
      { id: 'field-first', data: keyed('data'), name: 'needle' },
      { id: 'throws', name: 'needle', data: unreadable },
      { id: 'throws-first', data: unreadable, name: 'needle' },
    ]);
    el.query = 'needle';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['hit', 'cyc', 'own', 'own-first', 'keyed', 'keyed-first', 'field', 'field-first']);
    // Its text is searched, never the name around it.
    el.query = '"data":"ok"';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['field', 'field-first']);
  });

  it('matches the name of a field only when JSON writes the field', async () => {
    const el = await table([
      { id: 'left-out', name: 'A', data: { toJSON: () => undefined } },
      { id: 'written', name: 'B', data: { toJSON: () => 1 } },
    ]);
    el.query = 'data';
    await el.updateComplete;
    expect(el.viewRows.map(row => row.id)).to.deep.equal(['written']);
  });

  it('evicts cold cellStyle verdicts in LRU order without flushing hot entries past the cache cap', async () => {
    const hotRows: FilterRow[] = [{ id: 'hot', name: 'Hot', data: 0 }];
    const coldRows: FilterRow[] = Array.from({ length: 1050 }, (_, index) => ({
      id: `cold-${index}`,
      name: `Cold ${index}`,
      data: index + 1,
    }));
    const el = await fixture<LyraTable<FilterRow>>(html`<lr-table page-size="500"></lr-table>`);
    el.rowKey = row => row.id;
    el.columns = [
      {
        key: 'name',
        label: 'Name',
        cell: row => row.name,
        cellStyle: row => ({ letterSpacing: `${String(row.data)}px` }),
      },
    ];
    el.rows = hotRows;
    await el.updateComplete;

    const originalSupports = CSS.supports;
    let hotSupportsChecks = 0;
    CSS.supports = ((...args: [string, string?]) => {
      if (args[0] === 'letter-spacing' && args[1] === '0px') hotSupportsChecks += 1;
      return (originalSupports as (...values: [string, string?]) => boolean).apply(CSS, args);
    }) as typeof CSS.supports;
    try {
      // Fill well past the 1,000-entry verdict cap with distinct declarations while keeping the hot entry touched.
      for (let offset = 0; offset < coldRows.length; offset += 250) {
        el.rows = [hotRows[0]!, ...coldRows.slice(offset, offset + 250)];
        await el.updateComplete;
      }
      el.rows = hotRows;
      await el.updateComplete;
    } finally {
      CSS.supports = originalSupports;
    }
    expect(hotSupportsChecks, 'recently used cellStyle verdicts are checked once and survive cap eviction').to.be.at.most(1);
  });

  it('announces filtered match counts with grouped effectiveLocale digits and preserved pluralCount', async () => {
    const deFmt = new Intl.NumberFormat('de-DE');
    const el = await fixture<LyraTable<FilterRow>>(html`
      <lr-table
        lang="de-DE"
        filterable
        .strings=${{
          ...LYRA_DEFAULT_STRINGS,
          viewerSearchMatchCount: { one: 'one:{count}', other: 'other:{count}' },
        }}
      ></lr-table>
    `);
    el.columns = [{ key: 'name', label: 'Name', cell: (row) => row.name }];
    el.rowKey = (row) => row.id;
    el.rows = Array.from({ length: 1_050 }, (_, index) => ({
      id: `r-${index}`,
      name: index === 0 ? 'needle-unique' : `needle-${index}`,
    }));
    await el.updateComplete;

    el.query = 'needle';
    await el.updateComplete;
    expect(sinkTexts().at(-1)).to.equal(`other:${deFmt.format(1_050)}`);

    el.query = 'needle-unique';
    await el.updateComplete;
    expect(sinkTexts().at(-1)).to.equal(`one:${deFmt.format(1)}`);
  });
});
