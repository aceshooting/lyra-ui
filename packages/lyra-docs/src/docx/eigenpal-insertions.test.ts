import assert from 'node:assert/strict';
import test from 'node:test';
import { createDocxInsertions } from './eigenpal-insertions.js';

type Position = { paragraphId: string; offset: number };
type Host = Parameters<typeof createDocxInsertions>[0];
type Scope = { kind: 'body' } | { kind: 'headerFooter'; rId: string };

/** A document of plain paragraphs whose paste, like the engine's, inserts at the selection and leaves the caret behind it. */
function model(...lines: string[]) {
  const text = new Map(lines.map((line, index) => [`p${index}`, line]));
  /** Like the engine's, an element stays the same object until its text changes. */
  let elements: { id: string; kind: string; text: string; children: never[] }[] = [];
  let anchor: Position = { paragraphId: 'p0', offset: lines[0]!.length }, head = anchor, revision = 0, next = lines.length;
  let scope: Scope = { kind: 'body' }, cells: object | null = null;
  const state = { undos: 0, quiet: true, alive: true, readable: true, silent: 0, pasted: [] as (string | null)[], cellSelections: [] as object[],
    prepare: async () => {}, before: (_html: string | null) => true as boolean };
  const changed = () => { revision++; insertions.documentChanged(); };
  const replace = (value: string) => {
    const [from, to] = head.offset < anchor.offset ? [head, anchor] : [anchor, head];
    const [first, ...rest] = value.split('\n'), before = text.get(from.paragraphId)!.slice(0, from.offset), tail = text.get(to.paragraphId)!.slice(to.offset);
    const entries = [...text], start = entries.findIndex(([id]) => id === from.paragraphId), end = entries.findIndex(([id]) => id === to.paragraphId);
    const added: [string, string][] = [[from.paragraphId, before + first!], ...rest.map((line): [string, string] => [`p${next++}`, line])];
    const last = added.at(-1)!;
    head = anchor = { paragraphId: last[0], offset: last[1].length };
    last[1] += tail;
    entries.splice(start, end - start + 1, ...added);
    text.clear();
    for (const [id, line] of entries) text.set(id, line);
    cells = null;
    changed();
  };
  const select = (from: Position, to = from) => { anchor = from; head = to; cells = null; };
  const surface = {
    session: { packageRevision: () => revision, part: () => {
      elements = [...text].map(([id, line]) => elements.find(element => element.id === id && element.text === line) ?? { id, kind: 'paragraph', text: line, children: [] });
      return { root: { id: 'body', kind: 'body', children: elements } };
    } },
    flushPendingInput() {},
    undo() { state.undos++; },
    activeScope: () => scope,
    setActiveScope(value: Scope) { scope = value; return true; },
    state: () => ({ selection: { anchor, head }, cellSelection: cells }),
    setSelection: (value: { anchor: Position; head: Position }) => { select(value.anchor, value.head); },
    setCellSelection(value: object) { cells = value; state.cellSelections.push(value); },
    pasteRich(plain: string, html: string | null) {
      if (!state.before(html)) return false;
      state.pasted.push(html);
      replace(html ?? plain);
      return true;
    },
  };
  const insertions = createDocxInsertions({
    surface: () => state.alive ? surface : null,
    quiet: () => state.quiet,
    prepare: () => state.prepare(),
    paragraphText: (_part: unknown, id: string) => state.readable ? text.get(id) ?? null : null,
    silently(action: () => void) { state.silent++; action(); },
  } as unknown as Host);
  return { state, insertions, select, replace, text: () => [...text.values()].join('|'), caret: () => [anchor.paragraphId, anchor.offset, head.offset],
    remove: (id: string) => { text.delete(id); changed(); }, leave: (value: Scope) => { scope = value; }, scope: () => scope.kind,
    selectCells: (value: object) => { cells = value; },
    settled: async () => { while (insertions.pending()) await insertions.pending(); } };
}
/** Content whose check ends when the test says so. */
const checked = () => {
  let resolve!: (html: string | null) => void, reject!: (reason: Error) => void;
  const promise = new Promise<string | null>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};

test('pieces are inserted in the order in which they were put in, whichever is checked first', async () => {
  const m = model('A'), first = checked(), second = checked();
  m.insertions.add('', first.promise);
  m.insertions.add('', second.promise);
  m.insertions.add('3', Promise.resolve(null));
  second.resolve('2');
  await Promise.resolve();
  assert.equal(m.text(), 'A');
  first.resolve('1\nx');
  await m.settled();
  assert.equal(m.text(), 'A1|x23');
  assert.equal(m.insertions.pending(), null);
  assert.equal(m.insertions.takeLost(), false);
});

for (const [name, act, expected, caret] of [
  ['typing at the same place', m => { m.replace('typed'); }, 'one <> two typed|three', ['p0', 16, 16]],
  ['typing earlier in the paragraph', m => { m.select({ paragraphId: 'p0', offset: 0 }); m.replace('0 '); }, '0 one <> two |three', ['p0', 2, 2]],
  ['a caret in another paragraph', m => { m.select({ paragraphId: 'p1', offset: 2 }); }, 'one <> two |three', ['p1', 2, 2]],
  ['a caret earlier in the paragraph', m => { m.select({ paragraphId: 'p0', offset: 1 }); }, 'one <> two |three', ['p0', 1, 1]],
  ['the loss of its paragraph', m => { m.select({ paragraphId: 'p1', offset: 5 }); m.remove('p0'); }, 'three<> two ', ['p1', 12, 12]],
  ['an edit of text that cannot be read', m => { m.state.readable = false; m.select({ paragraphId: 'p1', offset: 0 }); m.replace('x'); }, null, null],
] satisfies [string, (m: ReturnType<typeof model>) => void, string | null, unknown][]) {
  test(`content keeps its place after ${name}`, async () => {
    const m = model('one ', 'three'), content = checked();
    m.insertions.add('', content.promise);
    act(m);
    content.resolve('<> two ');
    await m.settled();
    if (expected === null) assert.match(m.text(), /<> two /u);
    else assert.deepEqual([m.text(), m.caret()], [expected, caret]);
  });
}

test('selected text is replaced only while it is the text that was selected', async () => {
  for (const [type, expected] of [[null, 'a-new-d'], ['X', 'a-new-Xd']] as const) for (const backwards of [false, true]) {
    const m = model('abcd'), content = checked(), from = { paragraphId: 'p0', offset: 1 }, to = { paragraphId: 'p0', offset: 3 };
    if (backwards) m.select(to, from); else m.select(from, to);
    m.insertions.add('', content.promise);
    if (type) m.replace(type);
    else { m.select({ paragraphId: 'p0', offset: 0 }); m.replace(''); }
    content.resolve('-new-');
    await m.settled();
    assert.equal(m.text(), expected);
  }
  // Two pastes over one selection: the second one follows the first.
  const m = model('abcd'), content = checked();
  m.select({ paragraphId: 'p0', offset: 1 }, { paragraphId: 'p0', offset: 3 });
  m.insertions.add('', content.promise);
  m.insertions.add('2', Promise.resolve(null));
  content.resolve('1');
  await m.settled();
  assert.equal(m.text(), 'a12d');
});

test('a selection across paragraphs is given up when one of them changes', async () => {
  const m = model('ab', 'cd'), content = checked();
  m.select({ paragraphId: 'p0', offset: 1 }, { paragraphId: 'p1', offset: 1 });
  m.insertions.add('', content.promise);
  m.select({ paragraphId: 'p1', offset: 2 });
  m.replace('!');
  content.resolve('-');
  await m.settled();
  assert.equal(m.text(), 'a-b|cd!');
});

test('a selection across paragraphs is replaced only while everything in it is unchanged', async () => {
  const at = (paragraph: number, offset: number): Position => ({ paragraphId: `p${paragraph}`, offset });
  for (const [name, typed, expected] of [['between its ends', at(1, 1), 'aXb|cKEEPd|ef|gh'], ['after it', at(3, 1), 'aXf|gKEEPh']] as const) for (const backwards of [false, true]) {
    const m = model('ab', 'cd', 'ef', 'gh'), content = checked();
    // The model replaces from the first position to the second, so only the unchanged forward selection is replaced here.
    if (backwards && name === 'after it') continue;
    if (backwards) m.select(at(2, 1), at(0, 1)); else m.select(at(0, 1), at(2, 1));
    m.insertions.add('', content.promise);
    m.select(typed);
    m.replace('KEEP');
    content.resolve('X');
    await m.settled();
    assert.equal(m.text(), expected, `${name}, ${backwards}`);
  }
});

test('an edit during a refused paste moves the places of both the retry and later pastes', async () => {
  for (const later of [false, true]) {
    const m = model('ab', 'cd', 'ef', 'gh');
    if (later) {
      m.select({ paragraphId: 'p3', offset: 2 });
      m.insertions.add('Y', Promise.resolve(null));
    }
    m.select({ paragraphId: 'p0', offset: 1 }, { paragraphId: 'p2', offset: 1 });
    m.insertions.add('X', Promise.resolve(null));
    m.state.before = () => {
      m.state.before = () => true;
      m.select({ paragraphId: 'p1', offset: 1 });
      m.replace('KEEP');
      return false;
    };
    await m.settled();
    assert.deepEqual([m.text(), m.caret()], [later ? 'aXb|cKEEPd|ef|ghY' : 'aXb|cKEEPd|ef|gh', ['p1', 5, 5]]);
  }
});

test('a later paste preserves edits and selections made as the first paste lands', async () => {
  for (const [range, expected] of [['caret', 'ab|XYKEEP|ef|gh'], ['single', 'ab|YK!EEP|ef|ghX'], ['multiple', 'aYb|K!EEP|ef|ghX']] as const) {
    const edit = range !== 'caret';
    const m = model('ab', 'KEEP', 'ef', 'gh');
    m.select(edit ? { paragraphId: 'p3', offset: 2 } : { paragraphId: 'p1', offset: 0 });
    m.insertions.add('X', Promise.resolve(null));
    if (range === 'multiple') m.select({ paragraphId: 'p0', offset: 1 }, { paragraphId: 'p2', offset: 1 });
    if (range === 'single') m.select({ paragraphId: 'p1', offset: 0 }, { paragraphId: 'p1', offset: 4 });
    m.insertions.add('Y', Promise.resolve(null));
    m.state.before = () => {
      m.state.before = () => true;
      queueMicrotask(() => {
        m.select({ paragraphId: 'p1', offset: 1 }, { paragraphId: 'p1', offset: edit ? 1 : 5 });
        if (edit) m.replace('!');
      });
      return true;
    };
    await m.settled();
    assert.equal(m.text(), expected, range);
  }
});

test('content whose place is gone replaces nothing that is selected now', async () => {
  const cells = { cellIds: ['p1'] };
  for (const [name, act] of [
    ['forwards', m => { m.select({ paragraphId: 'p1', offset: 0 }, { paragraphId: 'p1', offset: 4 }); }],
    ['backwards', m => { m.select({ paragraphId: 'p1', offset: 4 }, { paragraphId: 'p1', offset: 0 }); }],
    ['cells', m => { m.select({ paragraphId: 'p1', offset: 0 }); m.selectCells(cells); }],
  ] satisfies [string, (m: ReturnType<typeof model>) => void][]) {
    const m = model('doomed', 'KEEP'), content = checked();
    m.insertions.add('', content.promise);
    m.remove('p0');
    act(m);
    content.resolve('X');
    await m.settled();
    assert.deepEqual([m.text(), m.caret(), m.state.cellSelections],
      ['XKEEP', { forwards: ['p1', 1, 5], backwards: ['p1', 5, 1], cells: ['p1', 1, 1] }[name], name === 'cells' ? [cells] : []], name);
  }
});

test('plain text after a refused rich paste leaves the new selection intact', async () => {
  for (const removed of [true, false]) {
    const m = model('doomed', 'KEEP');
    m.insertions.add('X', Promise.resolve('<b>X</b>'));
    if (removed) m.remove('p0');
    m.select({ paragraphId: 'p1', offset: 0 });
    m.state.before = html => {
      if (!html) return true;
      m.select({ paragraphId: 'p1', offset: 0 }, { paragraphId: 'p1', offset: 4 });
      return false;
    };
    await m.settled();
    assert.deepEqual([m.text(), m.caret(), m.state.pasted],
      [removed ? 'XKEEP' : 'doomedX|KEEP', removed ? ['p1', 1, 5] : ['p1', 0, 4], [null]]);
  }
});

test('an edit among equal characters moves the place by where it was made', async () => {
  for (const [from, to, typed, expected] of [
    [0, 0, 'a', 'aaXa'], [2, 2, 'a', 'aXaa'], [1, 1, 'a', 'aXaa'], [0, 1, '', 'Xa'], [1, 2, '', 'aX'], [0, 0, 'aa', 'aaaXa'],
  ] as const) {
    const m = model('aa'), content = checked();
    m.select({ paragraphId: 'p0', offset: 1 });
    m.insertions.add('', content.promise);
    m.select({ paragraphId: 'p0', offset: from }, { paragraphId: 'p0', offset: to });
    m.replace(typed);
    content.resolve('X');
    await m.settled();
    assert.equal(m.text(), expected, `${from}-${to} ${typed}`);
  }
});

test('content returns to the story and the cells it was put in, and the reader stays elsewhere', async () => {
  const m = model('ab'), content = checked(), cells = { cellIds: ['c1'] };
  m.selectCells(cells);
  m.insertions.add('', content.promise);
  m.leave({ kind: 'headerFooter', rId: 'r1' });
  m.select({ paragraphId: 'p0', offset: 0 });
  content.resolve('x');
  await m.settled();
  assert.deepEqual([m.text(), m.scope(), m.state.cellSelections, m.state.silent], ['abx', 'headerFooter', [cells], 1]);
});

test('content waits while something else writes, and until its code has loaded', async () => {
  const m = model('A');
  m.state.quiet = false;
  m.insertions.add('b', Promise.resolve(null));
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(m.text(), 'A');
  m.state.quiet = true;
  await m.settled();
  assert.equal(m.text(), 'Ab');
});

test('content whose code or check fails goes in as text, or counts as lost once', async () => {
  const m = model('A');
  m.state.prepare = async () => { throw new Error('chunk'); };
  m.insertions.add('text', Promise.resolve('<b>'));
  await m.settled();
  assert.deepEqual([m.text(), m.insertions.takeLost()], ['Atext', false]);
  m.insertions.add('', Promise.resolve('<b>'));
  m.insertions.add('', Promise.reject(new Error('check')));
  await m.settled();
  assert.deepEqual([m.text(), m.insertions.takeLost(), m.insertions.takeLost()], ['Atext', true, false]);
  m.insertions.add('', Promise.resolve(null));
  await m.settled();
  assert.equal(m.insertions.takeLost(), false, 'nothing was left to insert');
});

test('a refused piece goes in as text, and one that a listener overtakes is tried again', async () => {
  const m = model('A');
  m.state.before = html => html === null;
  m.insertions.add('plain', Promise.resolve('<b>'));
  await m.settled();
  assert.deepEqual([m.text(), m.state.pasted], ['Aplain', [null]]);

  let edits = 0;
  m.state.before = () => { if (edits++) return true; m.replace('+'); return false; };
  m.insertions.add('', Promise.resolve('<b>'));
  await m.settled();
  assert.match(m.text(), /<b>/u);
  m.state.before = () => { m.replace('.'); return false; };
  m.insertions.add('', Promise.resolve('<i>'));
  await m.settled();
  assert.equal(m.insertions.takeLost(), true);

  m.state.before = () => false;
  const before = m.text();
  m.select({ paragraphId: 'p0', offset: 0 });
  m.insertions.add('', Promise.resolve('<i>'));
  m.select({ paragraphId: 'p0', offset: 1 });
  await m.settled();
  assert.deepEqual([m.text(), m.caret(), m.insertions.takeLost()], [before, ['p0', 1, 1], false], 'the engine refuses content there');
  m.state.before = () => { throw new Error('engine'); };
  m.insertions.add('x', Promise.resolve(null));
  await m.settled();
  assert.equal(m.insertions.takeLost(), true);
});

test('a refused paste never spends undo, and newer typing keeps its own history keys', async () => {
  const m = model('Earlier');
  assert.equal(m.insertions.queueHistory(false), false);
  m.state.before = () => false;
  m.insertions.add('text', Promise.resolve(null));
  assert.equal(m.insertions.queueHistory(true), false);
  assert.equal(m.insertions.queueHistory(false), true);
  await m.settled();
  assert.deepEqual([m.text(), m.state.undos], ['Earlier', 0]);

  m.insertions.add('', Promise.reject(new Error('unavailable')));
  assert.equal(m.insertions.queueHistory(false), true);
  await m.settled();
  assert.deepEqual([m.text(), m.state.undos, m.insertions.takeLost()], ['Earlier', 0, true]);

  m.state.before = () => true;
  m.insertions.add('paste', Promise.resolve(null));
  m.replace('typed');
  assert.equal(m.insertions.queueHistory(false), false);
  await m.settled();
  assert.deepEqual([m.text(), m.state.undos], ['Earlierpastetyped', 0]);
});

test('a lost document takes nothing more', async () => {
  const m = model('A'), content = checked();
  m.insertions.add('', content.promise);
  m.state.alive = false;
  m.insertions.add('ignored', Promise.resolve(null));
  m.insertions.documentChanged();
  content.resolve('x');
  await m.settled();
  assert.equal(m.text(), 'A');
  m.state.alive = true;
  m.state.before = () => { m.state.alive = false; return true; };
  m.insertions.add('y', Promise.resolve(null));
  await m.settled();
  assert.deepEqual([m.text(), m.insertions.takeLost()], ['Ay', false]);
});
