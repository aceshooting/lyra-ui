import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { createGraphPresentationSnapshotWork } from '../dist/graph/presentation-work.js';
import { resolveLyra3dStyle } from '../dist/core/style.js';

// Recorded expectations; data only, kept out of the test source.
const { STYLE_ORACLES, PRESENTATION_NATIVE, PRESENTATION_ORACLES } = JSON.parse(
  readFileSync(new URL('./fixtures/graph-presentation-work.json', import.meta.url), 'utf8'),
);
const STATE_ORACLES = {
  empty: {'selected':[],'dimmed':[],'hover':-1,'focus':-1},
  ordered: {'selected':[3,1,8],'dimmed':[8,1],'hover':4,'focus':2},
  duplicateIterable: {'selected':[4,2,1],'dimmed':[3,2],'hover':-1,'focus':4},
  specialNumbers: {'selected':[0,{'number':'NaN'},{'number':'Infinity'},{'number':'-Infinity'}],'dimmed':[{'number':'NaN'},0],'hover':{'number':'-0'},'focus':{'number':'NaN'}},
  outsideRows: {'selected':[-2,0.5,999999999],'dimmed':[{'number':'-Infinity'},40],'hover':{'number':'Infinity'},'focus':-123.5},
  undefinedCollections: {'selected':[],'dimmed':[],'hover':-1,'focus':-1},
  nullCollections: {'selected':[],'dimmed':[],'hover':-1,'focus':-1},
};
const ITERATOR_TRACES = {'normal':['get iterator','call iterator','get next','call next','get done 0','get value 0','call next','get done 1','get value 1','call next','get done 2'],'iterator-get':['get iterator'],'iterator-call':['get iterator','call iterator'],'next-get':['get iterator','call iterator','get next'],'next-call':['get iterator','call iterator','get next','call next'],'done-get':['get iterator','call iterator','get next','call next','get done 0'],'value-get':['get iterator','call iterator','get next','call next','get done 0','get value 0'],'adder-throw':['get iterator','call iterator','get next','call next','get done 0','get value 0','throw adder','get return','call return'],'return-get':['get iterator','call iterator','get next','call next','get done 0','get value 0','throw adder','get return'],'return-call':['get iterator','call iterator','get next','call next','get done 0','get value 0','throw adder','get return','call return']};
const PALETTE_TRACES = {'sparsePalette':[['get','inherited-1'],['get','own-4']],'proxyPalette':[['get','slice'],['get','length'],['get','constructor'],['has','0'],['get','0'],['has','1'],['has','2'],['get','2']]};

function encode(value) {
  if (value === undefined) return { value: 'undefined' };
  if (typeof value === 'number') {
    if (Object.is(value, -0)) return { number: '-0' };
    if (!Number.isFinite(value)) return { number: String(value) };
    return value;
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'symbol') return { symbol: value.description };
  if (Array.isArray(value)) return value.map(encode);
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)]));
  return { type: typeof value };
}
function styleInput(name, trace) {
  switch (name) {
    case 'defaults': return undefined;
    case 'authored': return { background: '#1234', foreground: '#204060', muted: 'rgba(20, 40, 60, 0.3)', accent: '#a0b0c0', focus: '#d0e0f0',
      palette: ['#102030', 'rgba(32, 64, 96, 0.2)'], fontFamily: '  serif  ', fontSize: 18, pointSize: 14, lineWidth: 3,
      devicePixelRatio: 2, reducedMotion: true, forcedColors: true };
    case 'partial': return { foreground: '#abcdef', pointSize: 30, palette: ['#f00'] };
    case 'inheritedFields': return Object.assign(Object.create({ foreground: '#ff0000', palette: ['#00ff00'], pointSize: 90 }), { muted: '#123456' });
    case 'accessorFields': {
      const value = {};
      for (const key of ['foreground', 'palette', 'fontSize']) Object.defineProperty(value, key, { enumerable: true, get() { trace.push(['get', key]); throw new Error('style accessor must not run'); } });
      return value;
    }
    case 'invalidScalars': return { background: {}, foreground: 5, muted: null, accent: ['#fff'], focus: true, palette: false,
      fontFamily: { text: 'serif' }, fontSize: '18', pointSize: null, lineWidth: true, devicePixelRatio: {}, reducedMotion: 1, forcedColors: 'true' };
    case 'clampLow': return { fontSize: -1, pointSize: -1, lineWidth: -1, devicePixelRatio: -1 };
    case 'clampHigh': return { fontSize: 1000, pointSize: 2000, lineWidth: 100, devicePixelRatio: 9 };
    case 'nonFinite': return { fontSize: NaN, pointSize: Infinity, lineWidth: -Infinity, devicePixelRatio: NaN };
    case 'booleans': return { reducedMotion: true, forcedColors: false };
    case 'fontWhitespace': return { fontFamily: ' \t\n ', fontSize: 0, pointSize: -0, lineWidth: -0 };
    case 'colorForms': return { background: 'transparent', foreground: '#AbCd', muted: 'rgba(10%, 20%, 30%, 50%)',
      accent: 'color(srgb 0.1 0.4 1 / 0.25)', focus: 'rgb(12 34 56 / 0.75)', palette: ['#12345678', '#f0a', 'rgba(255, 0, 128, 0.4)'] };
    case 'invalidColors': return { background: 'var(--color)', foreground: 'red', muted: '#xyz', accent: 'rgb(1, 2)', focus: null };
    case 'emptyPalette': return { palette: [] };
    case 'invalidPalette': return { palette: [null, {}, '#no', 5, 'var(--x)'] };
    case 'sparsePalette': {
      const palette = new Array(7), prototype = Object.create(Array.prototype);
      Object.defineProperty(prototype, '1', { configurable: true, get() { trace.push(['get', 'inherited-1']); return '#010203'; } });
      Object.setPrototypeOf(palette, prototype);
      palette[2] = 'bad'; palette[3] = '#040506'; palette[6] = '#070809';
      Object.defineProperty(palette, '4', { configurable: true, get() { trace.push(['get', 'own-4']); return '#0a0b0c'; } });
      return { palette };
    }
    case 'cappedPalette': return { palette: Array.from({ length: 258 }, (_, index) => index < 256 ? index % 2 ? '#f00' : 'bad' : '#0f0') };
    case 'proxyPalette': {
      const palette = ['#010203', '#ff0000', '#040506'];
      return { palette: new Proxy(palette, {
        get(target, key, receiver) { trace.push(['get', String(key)]); return Reflect.get(target, key, receiver); },
        has(target, key) { trace.push(['has', String(key)]); return key === '1' ? false : Reflect.has(target, key); },
      }) };
    }
    default: throw new Error(`Unknown style fixture ${name}`);
  }
}
const emptyState = () => ({ selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 });
function stateInput(name, trace) {
  const state = emptyState();
  switch (name) {
    case 'empty': return state;
    case 'ordered': return { selected: new Set([3, 1, 8]), dimmed: new Set([8, 1]), hover: 4, focus: 2 };
    case 'duplicateIterable': return { selected: [4, 2, 4, 1, 2], dimmed: [3, 3, 2], hover: -1, focus: 4 };
    case 'specialNumbers': return { selected: [-0, 0, NaN, NaN, Infinity, -Infinity], dimmed: [NaN, -0], hover: -0, focus: NaN };
    case 'outsideRows': return { selected: [-2, 0.5, 999999999], dimmed: [-Infinity, 40], hover: Infinity, focus: -123.5 };
    case 'undefinedCollections': return { selected: undefined, dimmed: undefined, hover: -1, focus: -1 };
    case 'nullCollections': return { selected: null, dimmed: null, hover: -1, focus: -1 };
    case 'missingFields': return {};
    case 'inheritedFields': return Object.create({ selected: new Set([7]), dimmed: new Set([8]), hover: 9, focus: 10 });
    case 'accessorFields': {
      for (const [key, value] of Object.entries({ selected: new Set([2]), dimmed: new Set([3]), hover: 4, focus: 5 })) {
        Object.defineProperty(state, key, { enumerable: true, configurable: true, get() { trace.push(['get', key]); return value; } });
      }
      return state;
    }
    case 'nonnumericMembers': return { ...state, selected: ['4', { marker: 'selected-object' }, true], dimmed: [null, undefined] };
    case 'nonnumericScalars': return { ...state, hover: '3', focus: { marker: 'focus-object' } };
    case 'noniterable': return { ...state, selected: 7 };
    default: throw new Error(`Unknown state fixture ${name}`);
  }
}
function iteratorInput(mode, trace) {
  let index = 0;
  const fail = at => { if (mode === at) throw new Error(at); };
  const iterator = {};
  Object.defineProperty(iterator, 'next', { get() {
    trace.push('get next'); fail('next-get');
    return function () {
      assert.equal(this, iterator); trace.push('call next'); fail('next-call');
      const row = index++, result = {};
      Object.defineProperty(result, 'done', { get() { trace.push(`get done ${row}`); fail('done-get'); return row >= 2; } });
      Object.defineProperty(result, 'value', { get() { trace.push(`get value ${row}`); fail('value-get'); return row === 0 ? 9 : 4; } });
      return result;
    };
  } });
  Object.defineProperty(iterator, 'return', { get() {
    trace.push('get return'); fail('return-get');
    return function () { assert.equal(this, iterator); trace.push('call return'); fail('return-call'); return {}; };
  } });
  const source = {};
  Object.defineProperty(source, Symbol.iterator, { get() {
    trace.push('get iterator'); fail('iterator-get');
    return function () { assert.equal(this, source); trace.push('call iterator'); fail('iterator-call'); return iterator; };
  } });
  return source;
}

const invalidState = error => error?.name === 'InvalidStateError';
const aborted = error => error?.name === 'AbortError' || error?.name === 'InvalidStateError';
const paletteVisits = { defaults: 8, authored: 2, partial: 1, inheritedFields: 0, accessorFields: 0, invalidScalars: 0,
  clampLow: 0, clampHigh: 0, nonFinite: 0, booleans: 0, fontWhitespace: 0, colorForms: 3, invalidColors: 0,
  emptyPalette: 0, invalidPalette: 5, sparsePalette: 7, cappedPalette: 256, proxyPalette: 3 };
const stateEntries = { empty: 0, ordered: 5, duplicateIterable: 8, specialNumbers: 8, outsideRows: 5, undefinedCollections: 0, nullCollections: 0 };
function input(presentation, inheritedState = emptyState(), inheritedStyle = resolveLyra3dStyle()) {
  return { presentation, inheritedStyle, inheritedState };
}
function finish(work, budget = 4096) {
  const totals = { operations: 0, visitedPaletteEntries: 0, copiedStateEntries: 0 };
  for (let calls = 0; calls < 1000000; calls++) {
    const step = work.step(budget);
    for (const field of Object.keys(totals)) {
      assert.ok(Number.isSafeInteger(step[field]) && step[field] >= 0, field); totals[field] += step[field];
    }
    assert.ok(step.operations <= budget);
    assert.ok(step.visitedPaletteEntries + step.copiedStateEntries <= step.operations);
    if (step.done) { assert.ok(step.value); return { value: step.value, totals }; }
    assert.ok(step.operations > 0); assert.equal(step.value, undefined);
  }
  assert.fail('Presentation snapshot did not finish');
}
function snapshot(value) {
  return { style: encode(value.style), state: { selected: [...value.state.selected].map(encode), dimmed: [...value.state.dimmed].map(encode),
    hover: encode(value.state.hover), focus: encode(value.state.focus) }, inheritsStyle: value.inheritsStyle, inheritsState: value.inheritsState };
}
function counts(result, palette, entries) {
  assert.deepEqual(result.totals, { operations: 29 + palette + entries, visitedPaletteEntries: palette, copiedStateEntries: entries });
}
function withProperty(object, key, descriptor, action) {
  const previous = Object.getOwnPropertyDescriptor(object, key);
  Object.defineProperty(object, key, descriptor);
  try { return action(); }
  finally { if (previous) Object.defineProperty(object, key, previous); else delete object[key]; }
}

for (const [name, expected] of Object.entries(STYLE_ORACLES)) {
  test(`prospective ${name} style preserves frozen values across budgets`, () => {
    for (const budget of [1, 7, 4096]) {
      const trace = [], raw = styleInput(name, trace), source = input({ style: raw }), work = createGraphPresentationSnapshotWork(source);
      try {
        const result = finish(work, budget); counts(result, paletteVisits[name], 0);
        assert.deepEqual(snapshot(result.value), { style: expected, state: STATE_ORACLES.empty, inheritsStyle: name === 'defaults', inheritsState: true });
        assert.equal(Object.isFrozen(result.value.style), true); assert.equal(Object.isFrozen(result.value.style.palette), true);
        assert.equal([result.value.style.background, result.value.style.foreground, result.value.style.muted, result.value.style.accent,
          result.value.style.focus, ...result.value.style.palette].every(Object.isFrozen), true);
        assert.notEqual(result.value.style.palette, source.inheritedStyle.palette);
        const expectedTrace = (PALETTE_TRACES[name] ?? []).filter(row => !(row[0] === 'get' && ['slice', 'constructor'].includes(row[1])));
        assert.deepEqual(trace, expectedTrace);
        work.dispose(); assert.deepEqual(encode(result.value.style), expected); assert.throws(() => work.step(0), invalidState);
      } finally { work.dispose(); }
    }
  });
}

for (const [name, expected] of Object.entries(STATE_ORACLES)) {
  test(`prospective ${name} state preserves numeric membership and scalar values`, () => {
    for (const budget of [1, 7, 4096]) {
      const trace = [], raw = stateInput(name, trace), work = createGraphPresentationSnapshotWork(input({ state: raw }));
      try {
        const result = finish(work, budget); counts(result, 8, stateEntries[name]);
        assert.deepEqual(snapshot(result.value), { style: STYLE_ORACLES.defaults, state: expected, inheritsStyle: true, inheritsState: false });
        assert.notEqual(result.value.state, raw); assert.notEqual(result.value.state.selected, raw.selected); assert.notEqual(result.value.state.dimmed, raw.dimmed);
        assert.deepEqual(trace, []);
      } finally { work.dispose(); }
    }
  });
}

test('presentation descriptors select inherited and explicit style/state independently', () => {
  const inheritedStyle = resolveLyra3dStyle(styleInput('authored', [])), inheritedState = stateInput('ordered', []);
  for (const presentation of [undefined, {}, { style: undefined, state: undefined }, Object.create({ style: {}, state: emptyState() })]) {
    const work = createGraphPresentationSnapshotWork(input(presentation, inheritedState, inheritedStyle));
    try {
      const result = finish(work, 1); counts(result, 2, 5);
      assert.deepEqual(snapshot(result.value), { style: STYLE_ORACLES.authored, state: STATE_ORACLES.ordered, inheritsStyle: true, inheritsState: true });
    } finally { work.dispose(); }
  }
  for (const presentation of [{ style: {} }, { state: emptyState() }]) {
    const work = createGraphPresentationSnapshotWork(input(presentation, inheritedState, inheritedStyle));
    try {
      const result = finish(work, 7), styleOnly = 'style' in presentation;
      counts(result, styleOnly ? 0 : 2, styleOnly ? 5 : 0);
      assert.deepEqual(snapshot(result.value), { style: styleOnly ? STYLE_ORACLES.defaults : STYLE_ORACLES.authored,
        state: styleOnly ? STATE_ORACLES.ordered : STATE_ORACLES.empty, inheritsStyle: !styleOnly, inheritsState: styleOnly });
    } finally { work.dispose(); }
  }
});

test('prospective descriptor admission rejects accessors without invoking them and ignores unrelated keys', () => {
  let reads = 0;
  for (const key of ['style', 'state']) {
    const presentation = Object.defineProperty({}, key, { get() { reads++; return {}; } });
    const work = createGraphPresentationSnapshotWork(input(presentation));
    try { assert.throws(() => finish(work, 1), { name: 'TypeError' }); } finally { work.dispose(); }
  }
  for (const key of ['selected', 'dimmed', 'hover', 'focus']) {
    const state = Object.defineProperty(emptyState(), key, { get() { reads++; return 0; } });
    const work = createGraphPresentationSnapshotWork(input({ state }));
    try { assert.throws(() => finish(work, 1), { name: 'TypeError' }); } finally { work.dispose(); }
  }
  for (const presentation of [null, 0, false, 'value']) {
    const work = createGraphPresentationSnapshotWork(input(presentation));
    try { assert.throws(() => finish(work, 1), { name: 'TypeError' }); } finally { work.dispose(); }
  }
  const presentation = new Proxy({ state: emptyState() }, { ownKeys() { assert.fail('presentation keys must not be enumerated'); },
    get() { assert.fail('presentation values must come from own descriptors'); },
    getOwnPropertyDescriptor(target, key) { assert.ok(key === 'style' || key === 'state'); return Reflect.getOwnPropertyDescriptor(target, key); } });
  const work = createGraphPresentationSnapshotWork(input(presentation));
  try { finish(work, 1); assert.equal(reads, 0); } finally { work.dispose(); }
});

test('prospective state rejects nonnumeric members and hover/focus without coercion', () => {
  const invalid = [undefined, null, '3', true, {}, [], Symbol('row'), 3n, () => 3];
  for (const value of invalid) for (const key of ['hover', 'focus', 'selected', 'dimmed']) {
    const state = { ...emptyState(), [key]: key === 'hover' || key === 'focus' ? value : [value] };
    const work = createGraphPresentationSnapshotWork(input({ state }));
    try { assert.throws(() => finish(work, 1), { name: 'TypeError' }); assert.throws(() => work.step(1), invalidState); }
    finally { work.dispose(); }
  }
  for (const state of [null, 1, false, {}, Object.create({ selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 })]) {
    const work = createGraphPresentationSnapshotWork(input({ state }));
    try { assert.throws(() => finish(work, 1), { name: 'TypeError' }); } finally { work.dispose(); }
  }
});

test('undefined explicit state inherits while null and undefined collections copy as empty', () => {
  for (const value of [null, undefined]) {
    const work = createGraphPresentationSnapshotWork(input({ state: { selected: value, dimmed: value, hover: -0, focus: Infinity } }));
    try {
      const result = finish(work, 1); counts(result, 8, 0);
      assert.deepEqual([...result.value.state.selected], []); assert.deepEqual([...result.value.state.dimmed], []);
      assert.equal(Object.is(result.value.state.hover, -0), true); assert.equal(result.value.state.focus, Infinity);
    } finally { work.dispose(); }
  }
});

for (const mode of ['normal', 'iterator-get', 'iterator-call', 'next-get', 'next-call', 'done-get', 'value-get']) {
  test(`snapshot iteration retains native ${mode} acquisition and abrupt-completion behavior`, () => {
    for (const budget of [1, 7, 4096]) {
      const trace = [], selected = iteratorInput(mode, trace), work = createGraphPresentationSnapshotWork(input({ state: { ...emptyState(), selected } }));
      try {
        if (mode === 'normal') {
          const result = finish(work, budget); counts(result, 8, 2); assert.deepEqual([...result.value.state.selected], [9, 4]);
        } else assert.throws(() => finish(work, budget), error => error.message === mode);
        assert.deepEqual(trace, ITERATOR_TRACES[mode]); work.dispose(); assert.deepEqual(trace, ITERATOR_TRACES[mode]);
      } finally { work.dispose(); }
    }
  });
}

for (const mode of ['adder-throw', 'return-get', 'return-call']) {
  test(`snapshot iterator closing retains original adder failure with ${mode}`, () => {
    const trace = [], selected = iteratorInput(mode, trace), source = input({ state: { ...emptyState(), selected } });
    const work = createGraphPresentationSnapshotWork(source), descriptor = Object.getOwnPropertyDescriptor(Set.prototype, 'add'), add = Set.prototype.add;
    withProperty(Set.prototype, 'add', { ...descriptor, value(value) {
      if (value === 9) { trace.push('throw adder'); throw new Error('adder-throw'); } return add.call(this, value);
    } }, () => {
      try { assert.throws(() => finish(work, 1), error => error.message === 'adder-throw'); assert.deepEqual(trace, ITERATOR_TRACES[mode]); }
      finally { work.dispose(); }
    });
    assert.deepEqual(trace, ITERATOR_TRACES[mode]); assert.throws(() => work.step(1), invalidState);
  });
}

function tracked(values, events, label, boundary = () => {}) {
  let index = 0;
  const hit = name => { const event = `${label}:${name}`; events.push(event); boundary(event); };
  const iterator = {
    get next() { hit('next-get'); return function () {
      assert.equal(this, iterator); hit('next-call'); const row = index++;
      return { get done() { hit(`done-${row}`); return row === values.length; }, get value() { hit(`value-${row}`); return values[row]; } };
    }; },
    get return() { hit('return-get'); return function () { assert.equal(this, iterator); hit('return-call'); return {}; }; },
  };
  const source = { get [Symbol.iterator]() { hit('iterator-get'); return function () { assert.equal(this, source); hit('iterator-call'); return iterator; }; },
    get size() { return assert.fail('iteration must not read a collection size'); } };
  return source;
}
function watchedSource(events, boundary) {
  return input({ style: { palette: ['#123456', '#abcdef', 'bad'] }, state: {
    selected: tracked([2, 2, 4], events, 'selected', boundary), dimmed: tracked([4, 5], events, 'dimmed', boundary), hover: 1, focus: -1,
  } });
}

test('snapshot construction is inert and closed/running checks precede budget validation', () => {
  let reads = 0, guards = 0;
  const source = new Proxy({}, { get() { reads++; assert.fail('construction read input'); } });
  const inert = createGraphPresentationSnapshotWork(source, () => { guards++; return true; });
  assert.equal(reads, 0); assert.equal(guards, 0); inert.dispose(); inert.dispose(); assert.throws(() => inert.step(0), invalidState);
  const work = createGraphPresentationSnapshotWork(input());
  try {
    for (const budget of [0, -1, 0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => work.step(budget), { name: 'RangeError' });
    finish(work, 1); assert.throws(() => work.step(0), invalidState);
  } finally { work.dispose(); }
});

test('every partial snapshot cursor can close idempotently without another input advance', () => {
  const control = createGraphPresentationSnapshotWork(watchedSource([], () => {})); let total;
  try { total = finish(control, 1).totals.operations; } finally { control.dispose(); }
  for (let stop = 0; stop < total; stop++) {
    const events = [], work = createGraphPresentationSnapshotWork(watchedSource(events, () => {}));
    for (let step = 0; step < stop; step++) assert.equal(work.step(1).done, false);
    const before = events.length; work.dispose(); work.dispose(); assert.throws(() => work.step(1), invalidState);
    assert.equal(events.slice(before).every(event => event.includes('return-')), true);
    for (const label of ['selected', 'dimmed']) assert.ok(events.filter(event => event === `${label}:return-call`).length <= 1);
  }
});

test('every stale guard including final transfer closes only its own snapshot', () => {
  let total = 0; const control = createGraphPresentationSnapshotWork(watchedSource([], () => {}), () => { total++; return true; });
  try { finish(control, 1); } finally { control.dispose(); }
  for (let stop = 1; stop <= total; stop++) {
    let calls = 0; const events = [], work = createGraphPresentationSnapshotWork(watchedSource(events, () => {}), () => ++calls !== stop);
    assert.throws(() => finish(work, 1), { name: 'AbortError' }); assert.equal(calls, stop);
    for (const label of ['selected', 'dimmed']) assert.ok(events.filter(event => event === `${label}:return-call`).length <= 1);
    work.dispose(); assert.throws(() => work.step(1), invalidState);
  }
});

test('each iterator getter/call boundary fences disposal, replacement and nested stepping', () => {
  const baselineEvents = [], control = createGraphPresentationSnapshotWork(watchedSource(baselineEvents, () => {}));
  try { finish(control, 1); } finally { control.dispose(); }
  for (let stop = 1; stop <= baselineEvents.length; stop++) for (const mode of ['dispose', 'stale', 'reenter']) {
    const events = []; let calls = 0, current = true, work, triggered = false;
    const source = watchedSource(events, () => {
      if (++calls !== stop) return;
      triggered = true;
      if (mode === 'dispose') work.dispose();
      else if (mode === 'stale') current = false;
      else assert.throws(() => work.step(0), invalidState);
    });
    work = createGraphPresentationSnapshotWork(source, () => current);
    try {
      if (mode === 'reenter') counts(finish(work, 1), 3, 5);
      else assert.throws(() => finish(work, 1), mode === 'stale' ? { name: 'AbortError' } : aborted);
      assert.equal(triggered, true);
      if (mode !== 'reenter') assert.equal(events.slice(stop).every(event => event.includes('return-')), true);
      for (const label of ['selected', 'dimmed']) assert.ok(events.filter(event => event === `${label}:return-call`).length <= 1);
    } finally { work.dispose(); }
  }
});

test('guard failures survive throwing iterator cleanup and cleanup reentry remains closed', () => {
  const original = new Error('guard failed'), cleanup = new Error('cleanup failed'); let fail = false, work, returns = 0;
  const selected = { [Symbol.iterator]() { return { next() { return { done: false, value: 1 }; },
    return() { returns++; assert.throws(() => work.step(0), invalidState); work.dispose(); throw cleanup; } }; } };
  work = createGraphPresentationSnapshotWork(input({ state: { ...emptyState(), selected } }), () => { if (fail) throw original; return true; });
  try {
    let copied = false;
    for (let calls = 0; calls < 100; calls++) { const step = work.step(1); if (step.copiedStateEntries) { copied = true; break; } }
    assert.equal(copied, true); fail = true; assert.throws(() => work.step(1), error => error === original); assert.equal(returns, 1);
    work.dispose(); assert.equal(returns, 1); assert.throws(() => work.step(1), invalidState);
  } finally { work.dispose(); }
});

test('explicit disposal and false guards close each known-open collection exactly once', () => {
  for (const label of ['selected', 'dimmed']) for (const mode of ['dispose', 'stale']) {
    const events = []; let current = true, copied = 0;
    const work = createGraphPresentationSnapshotWork(watchedSource(events, () => {}), () => current);
    try {
      const threshold = label === 'selected' ? 1 : 4;
      while (copied < threshold) { const step = work.step(1); assert.equal(step.done, false); copied += step.copiedStateEntries; }
      if (mode === 'dispose') work.dispose();
      else { current = false; assert.throws(() => work.step(1), { name: 'AbortError' }); }
      assert.equal(events.filter(event => event === `${label}:return-get`).length, 1);
      assert.equal(events.filter(event => event === `${label}:return-call`).length, 1);
      const other = label === 'selected' ? 'dimmed' : 'selected';
      assert.equal(events.filter(event => event === `${other}:return-call`).length, 0);
      work.dispose(); assert.equal(events.filter(event => event === `${label}:return-call`).length, 1);
      assert.throws(() => work.step(1), invalidState);
    } finally { work.dispose(); }
  }
});

test('every guard refuses nested stepping and cannot transfer after disposing then returning true', () => {
  let total = 0; const control = createGraphPresentationSnapshotWork(watchedSource([], () => {}), () => { total++; return true; });
  try { finish(control, 1); } finally { control.dispose(); }
  for (let stop = 1; stop <= total; stop++) for (const mode of ['dispose', 'reenter']) {
    let calls = 0, work;
    work = createGraphPresentationSnapshotWork(watchedSource([], () => {}), () => {
      if (++calls === stop) {
        if (mode === 'dispose') work.dispose(); else assert.throws(() => work.step(0), invalidState);
      }
      return true;
    });
    try {
      if (mode === 'dispose') { assert.throws(() => finish(work, 1), aborted); assert.equal(calls, stop); }
      else { counts(finish(work, 1), 3, 5); assert.equal(calls, total); }
      assert.throws(() => work.step(1), invalidState);
    } finally { work.dispose(); }
  }
});

test('iterator acquisition and advance failures retain the original exception without iterator closing', () => {
  for (const boundary of ['iterator-get', 'iterator-call', 'next-get', 'next-call', 'done-0', 'value-0']) {
    const events = [], original = new Error('iterator boundary failed');
    const selected = tracked([1], events, 'selected', event => { if (event === `selected:${boundary}`) throw original; });
    const work = createGraphPresentationSnapshotWork(input({ state: { ...emptyState(), selected } }));
    try {
      assert.throws(() => finish(work, 1), error => error === original);
      assert.equal(events.some(event => event.includes('return-')), false);
      work.dispose(); assert.equal(events.some(event => event.includes('return-')), false);
    } finally { work.dispose(); }
  }
});

test('malformed collections reject and numeric validation closes a yielded iterator despite cleanup failure', () => {
  const malformed = [7, true, {}, { [Symbol.iterator]: 3 }, { [Symbol.iterator]() { return 3; } },
    { [Symbol.iterator]() { return { next: 3 }; } }, { [Symbol.iterator]() { return { next() { return 3; } }; } }];
  for (const value of malformed) for (const key of ['selected', 'dimmed']) {
    const work = createGraphPresentationSnapshotWork(input({ state: { ...emptyState(), [key]: value } }));
    try { assert.throws(() => finish(work, 1), { name: 'TypeError' }); } finally { work.dispose(); }
  }
  for (const key of ['selected', 'dimmed']) {
    let returned = 0;
    const collection = { [Symbol.iterator]() { return { next() { return { done: false, value: {} }; },
      return() { returned++; throw new Error('iterator cleanup failed'); } }; } };
    const work = createGraphPresentationSnapshotWork(input({ state: { ...emptyState(), [key]: collection } }));
    try {
      assert.throws(() => finish(work, 1), { name: 'TypeError' }); assert.equal(returned, 1);
      work.dispose(); assert.equal(returned, 1); assert.throws(() => work.step(1), invalidState);
    } finally { work.dispose(); }
  }
});

test('owned snapshot remains usable after source mutation, revocation and work disposal', () => {
  const palette = ['#123456'], selected = [3, 1], dimmed = [3], state = { selected, dimmed, hover: -0, focus: 3 };
  const proxies = [Proxy.revocable(palette, {}), Proxy.revocable(selected, {}), Proxy.revocable(dimmed, {})];
  const stateProxy = Proxy.revocable({ ...state, selected: proxies[1].proxy, dimmed: proxies[2].proxy }, {});
  const presentation = Proxy.revocable({ style: { palette: proxies[0].proxy }, state: stateProxy.proxy }, {});
  const work = createGraphPresentationSnapshotWork(input(presentation.proxy));
  const result = finish(work, 7), before = snapshot(result.value);
  palette[0] = '#ffffff'; selected.push(99); dimmed.length = 0; state.hover = 22;
  for (const proxy of [...proxies, stateProxy, presentation]) proxy.revoke();
  work.dispose(); assert.deepEqual(snapshot(result.value), before); assert.throws(() => work.step(1), invalidState);
});

test('snapshot creation never eagerly constructs a Set from caller contents or calls palette bulk methods', () => {
  const palette = new Proxy(['#123456', '#abcdef'], { get(target, key, receiver) {
    assert.ok(key === 'length' || typeof key === 'string' && /^\d+$/.test(key)); return Reflect.get(target, key, receiver);
  }, ownKeys() { assert.fail('palette enumeration is not a row operation'); } });
  const source = input({ style: { palette }, state: { selected: [1, 2, 1], dimmed: [2], hover: -1, focus: 1 } });
  const work = createGraphPresentationSnapshotWork(source), OriginalSet = Set, descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Set');
  const GuardedSet = new Proxy(OriginalSet, { construct(target, args, newTarget) {
    assert.ok(args.length === 0 || args[0] === undefined || args[0] === null, 'Set contents must be copied by the cursor');
    return Reflect.construct(target, args, newTarget);
  } });
  withProperty(globalThis, 'Set', { ...descriptor, value: GuardedSet }, () => {
    try { counts(finish(work, 1), 2, 4); } finally { work.dispose(); }
  });
});

test('palette descriptor and content traps fence cancellation before another input read', () => {
  for (const boundary of ['descriptor', 'length', 'has', 'get']) for (const mode of ['dispose', 'stale', 'reenter']) {
    let current = true, work, triggered = false, readsAfter = 0;
    const hit = kind => {
      if (triggered && mode !== 'reenter') readsAfter++;
      if (kind !== boundary || triggered) return;
      triggered = true;
      if (mode === 'dispose') work.dispose(); else if (mode === 'stale') current = false; else assert.throws(() => work.step(0), invalidState);
    };
    const palette = new Proxy(['#123456', '#abcdef'], {
      get(target, key, receiver) { hit(key === 'length' ? 'length' : 'get'); return Reflect.get(target, key, receiver); },
      has(target, key) { hit('has'); return Reflect.has(target, key); },
    });
    const style = new Proxy({ palette }, { getOwnPropertyDescriptor(target, key) { hit('descriptor'); return Reflect.getOwnPropertyDescriptor(target, key); } });
    work = createGraphPresentationSnapshotWork(input({ style }), () => current);
    try {
      if (mode === 'reenter') counts(finish(work, 1), 2, 0);
      else assert.throws(() => finish(work, 1), mode === 'stale' ? { name: 'AbortError' } : aborted);
      assert.equal(triggered, true); assert.equal(readsAfter, 0);
    } finally { work.dispose(); }
  }
});

test('an object palette length converts once through ToPrimitive(number) with explicit hint and fallback order', () => {
  const colors = ['#010203', '#040506', '#070809'];
  const run = length => {
    const palette = new Proxy([...colors], { get(target, key, receiver) { return key === 'length' ? length : Reflect.get(target, key, receiver); } });
    const work = createGraphPresentationSnapshotWork(input({ style: { palette } }));
    try { const result = finish(work, 1); return { visited: result.totals.visitedPaletteEntries, palette: result.value.style.palette.length }; }
    finally { work.dispose(); }
  };
  const calls = [];
  assert.deepEqual(run({ [Symbol.toPrimitive](hint) { calls.push(['toPrimitive', hint, this === undefined]); return '2'; },
    valueOf() { calls.push(['valueOf']); return 3; } }), { visited: 2, palette: 2 });
  assert.deepEqual(calls, [['toPrimitive', 'number', false]]); calls.length = 0;
  // A null exotic falls back to ordinary conversion: valueOf first, then toString when valueOf yields an object.
  assert.deepEqual(run({ [Symbol.toPrimitive]: null, valueOf() { calls.push('valueOf'); return {}; }, toString() { calls.push('toString'); return '1.9'; } }),
    { visited: 1, palette: 1 });
  assert.deepEqual(calls, ['valueOf', 'toString']); calls.length = 0;
  assert.deepEqual(run({ valueOf: 7, toString() { calls.push('toString'); return 3; } }), { visited: 3, palette: 3 });
  assert.deepEqual(calls, ['toString']);
  // A nonpositive converted length visits no entries; the empty palette then resolves to the defaults.
  assert.equal(run({ valueOf() { return -4; } }).visited, 0);
  for (const length of [{ [Symbol.toPrimitive]: 5 }, { [Symbol.toPrimitive]() { return {}; } }, { valueOf() { return {}; }, toString() { return {}; } },
    Object.create(null), { valueOf() { return Symbol('length'); } }]) {
    const palette = new Proxy([...colors], { get(target, key, receiver) { return key === 'length' ? length : Reflect.get(target, key, receiver); } });
    const work = createGraphPresentationSnapshotWork(input({ style: { palette } }));
    try { assert.throws(() => finish(work, 1), { name: 'TypeError' }); assert.throws(() => work.step(1), invalidState); }
    finally { work.dispose(); }
  }
});

test('a palette length conversion hook observes cancellation fences before and after it runs', () => {
  for (const hook of ['toPrimitive', 'valueOf']) for (const mode of ['dispose', 'stale']) {
    let current = true, work, ran = 0;
    const effect = () => { ran++; if (mode === 'dispose') work.dispose(); else current = false; return 2; };
    const length = hook === 'toPrimitive' ? { [Symbol.toPrimitive]: effect } : { valueOf: effect };
    const palette = new Proxy(['#010203', '#040506'], { get(target, key, receiver) { return key === 'length' ? length : Reflect.get(target, key, receiver); } });
    work = createGraphPresentationSnapshotWork(input({ style: { palette } }), () => current);
    try { assert.throws(() => finish(work, 1), mode === 'stale' ? { name: 'AbortError' } : aborted); assert.equal(ran, 1); }
    finally { work.dispose(); }
  }
});

const number = fc.oneof(fc.integer({ min: -100, max: 500 }), fc.constantFrom(-0, NaN, Infinity, -Infinity));
const rgba = fc.tuple(fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }));
const cssHex = channels => `#${channels.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
const rgbValue = channels => ({ r: channels[0] / 255, g: channels[1] / 255, b: channels[2] / 255, a: channels[3] / 255 });
const clamp = (value, fallback, min, max) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
function uniqueNumbers(values) {
  const result = [];
  for (const value of values) if (!result.some(previous => previous === value || Number.isNaN(previous) && Number.isNaN(value))) result.push(value === 0 ? 0 : value);
  return result;
}
test('generated styles and numeric state follow independent math, order and exact operation counts', () => {
  fc.assert(fc.property(fc.record({ foreground: rgba, palette: fc.array(fc.option(rgba, { nil: null }), { maxLength: 12 }),
    fontSize: number, pointSize: number, lineWidth: number, devicePixelRatio: number, forcedColors: fc.boolean(), reducedMotion: fc.boolean(),
    selected: fc.array(number, { maxLength: 15 }), dimmed: fc.array(number, { maxLength: 15 }), hover: number, focus: number }), value => {
    const rawStyle = { foreground: cssHex(value.foreground), palette: value.palette.map(color => color ? cssHex(color) : 'bad'),
      fontFamily: '  generated serif  ', fontSize: value.fontSize, pointSize: value.pointSize, lineWidth: value.lineWidth,
      devicePixelRatio: value.devicePixelRatio, forcedColors: value.forcedColors, reducedMotion: value.reducedMotion };
    const rawState = { selected: value.selected, dimmed: value.dimmed, hover: value.hover, focus: value.focus };
    const palette = value.palette.filter(Boolean).map(rgbValue);
    const expected = { style: { ...STYLE_ORACLES.defaults, foreground: rgbValue(value.foreground), palette: palette.length ? palette : STYLE_ORACLES.defaults.palette,
      fontFamily: 'generated serif', fontSize: clamp(value.fontSize, 12, 1, 256), pointSize: clamp(value.pointSize, 6, 0, 1024),
      lineWidth: clamp(value.lineWidth, 1, 0, 64), devicePixelRatio: clamp(value.devicePixelRatio, 1, 0.25, 4),
      forcedColors: value.forcedColors, reducedMotion: value.reducedMotion },
      state: { selected: uniqueNumbers(value.selected).map(encode), dimmed: uniqueNumbers(value.dimmed).map(encode), hover: encode(value.hover), focus: encode(value.focus) },
      inheritsStyle: false, inheritsState: false };
    for (const budget of [1, 7, 4096]) {
      const work = createGraphPresentationSnapshotWork(input({ style: rawStyle, state: rawState }));
      try {
        const result = finish(work, budget); counts(result, value.palette.length, value.selected.length + value.dimmed.length);
        assert.deepEqual(snapshot(result.value), expected);
      } finally { work.dispose(); }
    }
  }), { seed: 20261029, numRuns: 200 });
});


import { createHash } from 'node:crypto';
import { BufferAttribute, BufferGeometry, Material, Texture, InstancedMesh, Object3D, Group } from 'three';
import { createGraphDataPreparationWork } from '../dist/graph/data-preparation.js';
import { DEFAULT_ORBIT_CAMERA } from '../dist/core/orbit.js';
import { commitGraphPresentationSwap, prepareGraphPresentationSwap, createGraphPresentationSlots } from '../dist/graph/presentation-roots.js';
import { createGraphPresentationWork, readGraphPresentationCandidate, prepareGraphPresentationRetirement } from '../dist/graph/presentation-work.js';

function presentationTriangle(color, shifted = false) {
  return { positions: new Float32Array(shifted ? [-0.25, -0.5, 0.25, 0.75, -0.5, 0.25, 0.25, 0.5, 0.25]
    : [-0.5, -0.5, 0, 0.5, -0.5, 0, 0, 0.5, 0]), normals: new Float32Array([0, 0, 1]), ...(color ? { color } : {}) };
}
function presentationConfiguration(name) {
  const opaque = name === 'spatialOpaqueCss' || name === 'customOpaqueWorld';
  const spatial = name.startsWith('spatial') || name.startsWith('custom');
  const custom = name.startsWith('custom'), world = name === 'spatialWorldCurved' || name === 'customOpaqueWorld';
  let raw = {
    nodeCount: 3, positions: new Float32Array([-0, 2, -3, 80, -5, 6, 7, 8, -9]),
    pinned: new Uint8Array([1, 0, 1]),
    source: new Uint32Array([0, 1, 2]), target: new Uint32Array(spatial ? [0, 2, 2] : [1, 2, 2]),
    sizes: new Float32Array([12, 0, 16]), categories: new Uint16Array([0, 1, 2]), directed: new Uint8Array([1, 0, 1]),
    particlesPerEdge: 2, particleSpeed: 0.25, labels: ['<b>left</b>', 'right', 'loop'], edgeLabels: ['link', 'diagonal', 'self'],
    nodeLabels: 'always', withEdgeLabels: true,
    ...(spatial ? { spatialAppearance: { sizeUnits: world ? 'world' : 'css', dimmedOpacity: opaque ? 1 : 0.4,
      nodeShapes: new Uint8Array([0, 1, 2]), expandable: new Uint8Array([1, 0, 0]), dangling: new Uint8Array([0, 0, 1]),
      edgeCurvatures: new Float32Array([0.9, 0.3, 0.7]), edgeWidths: new Float32Array([2, 1.5, 3]),
      edgeColors: new Float32Array([0.2, 0.4, 0.6, opaque ? 1 : 0.8, 0.3, 0.7, 0.9, 1, 0.1, 0.3, 0.5, 0]),
      edgeDashes: [[3, 1, 0], [4, 4], [99]],
      ...(custom ? { nodeMeshes: [presentationTriangle([0.2, 0.4, 0.6, opaque ? 1 : 0.5]), null, presentationTriangle([0.7, 0.3, 0.1, 0], true)] } : {}),
    } } : {}),
  };
  if (name === 'ordinaryEmpty' || name === 'spatialEmpty') raw = { nodeCount: 0, source: new Uint32Array(), target: new Uint32Array(),
    positions: new Float32Array(), ...(spatial ? { spatialAppearance: {} } : {}) };
  if (name === 'ordinaryNoDecor') {
    delete raw.labels; delete raw.edgeLabels; delete raw.directed;
    raw.nodeLabels = 'none'; raw.withEdgeLabels = false; raw.particlesPerEdge = 0;
  }
  return { name, raw, width: 640, height: 480, fittedDistance: 500, revision: 7,
    nullContext: name === 'ordinaryNullContext', canvasWidth: name === 'ordinaryNullContext' ? 19 : 300,
    canvasHeight: name === 'ordinaryNullContext' ? 23 : 150,
    rawStyle: { foreground: '#8080ff', accent: opaque ? '#ff8000' : 'rgba(255, 128, 0, 0.5)',
      palette: opaque ? ['#8040c0', '#204060', '#ffffff'] : ['rgba(128, 64, 192, 0.8)', '#204060', '#ffffff'],
      muted: '#204060', fontSize: 20, fontFamily: 'Example Sans, monospace', pointSize: 8, lineWidth: 2, devicePixelRatio: 1.5 },
    orbit: { ...DEFAULT_ORBIT_CAMERA, yaw: 0.3, pitch: -0.2, target: { ...DEFAULT_ORBIT_CAMERA.target } },
    state: raw.nodeCount ? { selected: new Set([0, 3]), dimmed: new Set([0, 2]), hover: 4, focus: 1 }
      : { selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 } };
}
function presentationCanvas(options) {
  let width = options.canvasWidth, height = options.canvasHeight, acquired = false;
  const trace = [], painted = [], values = {};
  const reset = () => Object.assign(values, { font: '10px sans-serif', textBaseline: 'alphabetic', textAlign: 'start', fillStyle: '#000000', shadowColor: 'rgba(0, 0, 0, 0)', shadowBlur: 0, globalAlpha: 1 });
  reset();
  const context = {
    setTransform(...args) { trace.push(['setTransform', ...args]); },
    clearRect(...args) { trace.push(['clearRect', ...args]); painted.length = 0; },
    fillText(...args) { const entry = { args, ...values }; trace.push(['fillText', entry]); painted.push(entry); },
  };
  for (const key of ['font', 'textBaseline', 'textAlign', 'fillStyle', 'shadowColor', 'shadowBlur', 'globalAlpha']) Object.defineProperty(context, key, {
    get() { return values[key]; }, set(value) { values[key] = value; trace.push([key, value]); },
  });
  const canvas = {
    get width() { return width; }, set width(value) { width = value; trace.push(['width', value]); reset(); painted.length = 0; },
    get height() { return height; }, set height(value) { height = value; trace.push(['height', value]); reset(); painted.length = 0; },
    getContext(kind) { trace.push(['getContext', kind]); return options.nullContext ? null : context; },
  };
  return { canvas, create() { acquired = true; trace.push(['createCanvas']); return canvas; },
    snapshot() { return { acquired, width, height, contextPresent: acquired && !options.nullContext,
      contextState: acquired && !options.nullContext ? { ...values } : null, trace: structuredClone(trace), painted: structuredClone(painted) }; } };
}

function drainPresentationChild(work) {
  try {
    for (let calls = 0; calls < 100000; calls++) { const step = work.step(4096); if (step.done) return step.value; }
    assert.fail('Child preparation did not finish');
  } finally { work.dispose(); }
}
function preparePresentationFixture(name = 'ordinary', firstOwner = true) {
  const options = presentationConfiguration(name), prepared = drainPresentationChild(createGraphDataPreparationWork(options.raw));
  const presentation = drainPresentationChild(createGraphPresentationSnapshotWork({ presentation: { style: options.rawStyle, state: options.state },
    inheritedStyle: resolveLyra3dStyle(), inheritedState: emptyState() }));
  const canvases = [];
  const createCanvas = () => { const canvas = presentationCanvas(options); canvases.push(canvas); return canvas.create(); };
  return { options, canvases, createCanvas, input: { prepared, presentation, width: options.width, height: options.height,
    orbit: options.orbit, fittedDistance: options.fittedDistance, revision: options.revision, firstOwner, dependencies: {} } };
}
function tinyPresentationFixture(spatial = false) {
  const fixture = preparePresentationFixture(spatial ? 'spatialEmpty' : 'ordinaryEmpty');
  fixture.input.prepared = drainPresentationChild(createGraphDataPreparationWork({ nodeCount: 1, positions: new Float32Array([2, -3, 4]),
    source: new Uint32Array(), target: new Uint32Array(), ...(spatial ? { spatialAppearance: { nodeMeshes: [presentationTriangle()] } } : {}) }));
  return fixture;
}
const PRESENTATION_COUNTERS = ['operations', 'allocatedBytes', 'childOperations', 'coordinatorOperations', 'inventoryEntries', 'rootLinks',
  'registeredCpuBackings', 'registeredCpuBytes', 'registeredGpuAttributes', 'registeredGpuAttributeBytes', 'registeredTextures',
  'registeredGpuTextureBytes', 'registeredCanvases', 'registeredCanvasEstimateBytes'];
function finishPresentation(work, budget = 4096) {
  const totals = Object.fromEntries(PRESENTATION_COUNTERS.map(key => [key, 0]));
  for (let calls = 0; calls < 1000000; calls++) {
    const step = work.step(budget);
    for (const key of PRESENTATION_COUNTERS) { assert.ok(Number.isSafeInteger(step[key]) && step[key] >= 0, key); totals[key] += step[key]; }
    assert.ok(step.operations <= budget);
    assert.equal(step.operations, step.childOperations + step.coordinatorOperations + step.inventoryEntries + step.rootLinks);
    if (step.done) { assert.ok(step.value); return { candidate: step.value, record: readGraphPresentationCandidate(step.value), totals }; }
    assert.ok(step.operations > 0); assert.equal(step.value, undefined);
  }
  assert.fail('Presentation preparation did not finish');
}
function retirePresentation(candidate) {
  const record = readGraphPresentationCandidate(candidate);
  for (const pending of record.pendingRetirements) pending.dispose();
  prepareGraphPresentationRetirement(candidate).dispose();
}
function presentationDigest(array) { return createHash('sha256').update(Buffer.from(array.buffer, array.byteOffset, array.byteLength)).digest('hex'); }
const presentationSphere = value => value == null ? null : { center: value.center.toArray(), radius: value.radius };
function presentationAttribute(value) {
  if (!value) return null;
  return { arrayType: value.array.constructor.name, byteOffset: value.array.byteOffset, byteLength: value.array.byteLength,
    itemSize: value.itemSize, count: value.count, normalized: value.normalized, usage: value.usage, version: value.version,
    updateRanges: value.updateRanges.map(range => ({ ...range })), defaultUploadCallback: value.onUploadCallback === BufferAttribute.prototype.onUploadCallback,
    sha256: presentationDigest(value.array) };
}
function presentationMesh(mesh) {
  const material = mesh.material, geometry = mesh.geometry;
  const uniform = value => value?.isTexture ? { texture: true } : value && typeof value.toArray === 'function' ? value.toArray()
    : value === undefined ? { value: 'undefined' } : value;
  return JSON.parse(JSON.stringify({ type: mesh.type, renderOrder: mesh.renderOrder, visible: mesh.visible, frustumCulled: mesh.frustumCulled,
    count: mesh.isInstancedMesh ? mesh.count : null, boundingSphere: presentationSphere(mesh.boundingSphere),
    geometry: { type: geometry.type, instanceCount: geometry.instanceCount, boundingSphere: presentationSphere(geometry.boundingSphere),
      index: presentationAttribute(geometry.index), attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([key, value]) => [key, presentationAttribute(value)])) },
    instanceMatrix: presentationAttribute(mesh.instanceMatrix), instanceColor: presentationAttribute(mesh.instanceColor),
    material: { type: material.type, transparent: material.transparent, depthWrite: material.depthWrite, depthTest: material.depthTest,
      toneMapped: material.toneMapped, fog: material.fog, blending: material.blending, side: material.side, forceSinglePass: material.forceSinglePass,
      visible: material.visible, version: material.version, vertexColors: material.vertexColors, color: material.color?.toArray() ?? null,
      uniformsNeedUpdate: material.uniformsNeedUpdate, uniforms: Object.fromEntries(Object.entries(material.uniforms ?? {}).map(([key, value]) => [key, uniform(value.value)])) } }));
}
function presentationOwnerMeshes(owner) {
  const r = owner.resources;
  if (r.nodes) return { nodes: r.nodes, nodePick: r.nodePick, edges: r.edges, edgePick: r.edgePick };
  if (r.arrows) return { arrows: r.arrows, arrowPick: r.arrowPick, particles: r.particles, ...(r.labelMesh ? { labels: r.labelMesh } : {}) };
  return { mesh: r.mesh, ...(r.pick ? { pick: r.pick } : {}), ...(r.customPick ? { customPick: r.customPick } : {}) };
}
function assertPresentationOwner(owner, oracle) {
  assert.deepEqual(owner.ownedBuffers.map(buffer => buffer.byteLength), oracle.ownedBytes);
  assert.deepEqual(owner.borrowedBuffers.map(buffer => buffer.byteLength), oracle.borrowedBytes);
  const meshes = presentationOwnerMeshes(owner); assert.deepEqual(Object.keys(meshes), Object.keys(oracle.meshes));
  for (const [key, mesh] of Object.entries(meshes)) assert.deepEqual(presentationMesh(mesh), PRESENTATION_NATIVE[oracle.meshes[key]]);
  if (oracle.storage) assert.deepEqual(owner.storage, oracle.storage);
  if (oracle.kind === 'composite') {
    const allocation = owner.batch.allocations(); assert.deepEqual(allocation.customStorage, oracle.customStorage ?? undefined);
    assert.equal(allocation.sortKeyBytes, oracle.sortKeyBytes);
  }
}
function presentationOwners(record) {
  return [...(record.shared ? [record.shared.nodes, record.shared.edges] : []),
    ...[record.primary, record.fitted].filter(Boolean).flatMap(view => [view.ordinary ?? view.composite, view.decorations])];
}
function nativePresentationMeshes(record) {
  return [...(record.shared ? [record.shared.nodes.resources.pick, record.shared.edges.resources.pick] : []),
    ...[record.primary, record.fitted].filter(Boolean).flatMap(view => ['world', 'pick', 'overlay'].flatMap(key => view.roots[key].children))];
}
function presentationInventory(record, input) {
  const cpuBackings = new Set(), gpuAttributes = new Set(), textures = new Set(), canvases = new Set();
  const data = record.prepared.data, start = record.prepared.start.data;
  const add = value => { if (value) cpuBackings.add(ArrayBuffer.isView(value) ? value.buffer : value); };
  for (const key of ['source', 'target', 'positions', 'pinned', 'sizes', 'categories', 'directed']) add(data[key]);
  for (const key of ['source', 'target', 'positions', 'pinned']) add(start[key]);
  if (data.spatialAppearance) {
    for (const key of ['nodeShapes', 'nodeColors', 'expandable', 'edgeColors', 'edgeWidths', 'edgeCurvatures', 'dangling']) add(data.spatialAppearance[key]);
    for (const body of data.spatialAppearance.nodeMeshes ?? []) if (body) { add(body.positions); add(body.normals); }
  }
  for (const buffer of input?.retainedHostBuffers ?? []) add(buffer);
  for (const owner of presentationOwners(record)) for (const buffer of [...owner.ownedBuffers, ...owner.borrowedBuffers]) add(buffer);
  for (const mesh of nativePresentationMeshes(record)) {
    const attributes = [...Object.values(mesh.geometry.attributes), mesh.geometry.index,
      ...(mesh.isInstancedMesh ? [mesh.instanceMatrix, mesh.instanceColor] : [])].filter(Boolean);
    for (const attribute of attributes) { gpuAttributes.add(attribute); add(attribute.array); }
  }
  if (record.shared) textures.add(record.shared.edges.resources.texture);
  for (const view of [record.primary, record.fitted].filter(Boolean)) {
    if (view.decorations.resources.labelTexture) textures.add(view.decorations.resources.labelTexture);
    if (view.decorations.resources.canvas) canvases.add(view.decorations.resources.canvas);
  }
  for (const texture of textures) if (ArrayBuffer.isView(texture.image.data)) add(texture.image.data);
  return { cpuBackings, gpuAttributes, textures, canvases,
    cpuBytes: [...cpuBackings].reduce((sum, buffer) => sum + buffer.byteLength, 0),
    gpuAttributeBytes: [...gpuAttributes].reduce((sum, attribute) => sum + attribute.array.byteLength, 0),
    gpuTextureBytes: [...textures].reduce((sum, texture) => sum + (ArrayBuffer.isView(texture.image.data) ? texture.image.data.byteLength : 4 * texture.image.width * texture.image.height), 0),
    canvasBackingEstimateBytes: [...canvases].reduce((sum, canvas) => sum + 4 * canvas.width * canvas.height, 0) };
}
function assertPresentationStorage(record, input, oracle) {
  const expected = presentationInventory(record, input), storage = record.storage;
  for (const key of Object.keys(expected)) assert.deepEqual(storage[key], expected[key], key);
  if (oracle) {
    for (const key of ['cpuBytes', 'gpuAttributeBytes', 'gpuTextureBytes', 'canvasBackingEstimateBytes']) assert.equal(storage[key], oracle[key]);
    for (const [field, count] of [['cpuBackings', 'cpuBackingCount'], ['gpuAttributes', 'gpuAttributeCount'], ['textures', 'gpuTextureCount'], ['canvases', 'canvasCount']]) assert.equal(storage[field].size, oracle[count]);
  }
}
function emptyPresentationStorage() {
  const custom = () => ({ cpuBytes: 0, gpuBytes: 0, accountedBytes: 0 });
  return { cpuBackings: new Set(), gpuAttributes: new Set(), textures: new Set(), canvases: new Set(), cpuBytes: 0, gpuAttributeBytes: 0,
    gpuTextureBytes: 0, canvasBackingEstimateBytes: 0, customPreflight: custom(), customActual: custom(), hostReservationBytes: 0,
    semantic: { selectedRows: 0, dimmedRows: 0, labelRows: 0, labelTextUnits: 0, dashRows: 0, dashValues: 0, customRows: 0 },
    admissionPeakCustomBytes: 0, peak: { cpuBytes: 0, gpuAttributeBytes: 0, gpuTextureBytes: 0, canvasBackingEstimateBytes: 0, customAccountedBytes: 0, hostReservationBytes: 0 } };
}
function assertPresentationCounters(result, oracle, dual) {
  const index = Number(dual), m = dual ? 2 : 1, s = Number(Boolean(result.record.shared));
  const children = [oracle.factsCounters, ...Object.values(oracle.shared).map(owner => owner.counters),
    ...oracle.views.slice(0, m).flatMap(view => [view.body.counters, view.decorations.counters])];
  const sum = key => children.reduce((total, item) => total + (item[key] ?? 0), 0);
  assert.equal(result.totals.childOperations, sum('operations')); assert.equal(result.totals.allocatedBytes, sum('allocatedBytes'));
  assert.equal(result.totals.coordinatorOperations, 11 + 7 * m + 28 * s);
  assert.equal(result.totals.inventoryEntries, oracle.inventoryEntries[index]); assert.equal(result.totals.rootLinks, oracle.rootLinks[index]);
  assert.equal(result.totals.operations, oracle.operations[index]);
  const storage = result.record.storage;
  for (const [counter, field] of [['registeredCpuBytes', 'cpuBytes'], ['registeredGpuAttributeBytes', 'gpuAttributeBytes'], ['registeredGpuTextureBytes', 'gpuTextureBytes'], ['registeredCanvasEstimateBytes', 'canvasBackingEstimateBytes']]) assert.equal(result.totals[counter], storage[field]);
  for (const [counter, field] of [['registeredCpuBackings', 'cpuBackings'], ['registeredGpuAttributes', 'gpuAttributes'], ['registeredTextures', 'textures'], ['registeredCanvases', 'canvases']]) assert.equal(result.totals[counter], storage[field].size);
}
function presentationMethod(prototype, key, wrap, action) {
  const previous = Object.getOwnPropertyDescriptor(prototype, key), original = prototype[key];
  Object.defineProperty(prototype, key, { configurable: true, writable: true, value: wrap(original) });
  try { return action(); } finally { if (previous) Object.defineProperty(prototype, key, previous); else delete prototype[key]; }
}
function observePresentationNatives(action, onRelease) {
  const acquired = new Set(), released = new Map();
  const capture = original => function (...args) { acquired.add(this); return Reflect.apply(original, this, args); };
  const release = original => function (...args) { released.set(this, (released.get(this) ?? 0) + 1); const value = Reflect.apply(original, this, args); onRelease?.(this); return value; };
  const hooks = [[Material.prototype, 'setValues', capture], [InstancedMesh.prototype, 'updateMorphTargets', capture],
    [BufferGeometry.prototype, 'dispose', release], [Material.prototype, 'dispose', release],
    [Texture.prototype, 'dispose', release], [InstancedMesh.prototype, 'dispose', release]];
  const observed = { acquired, released, assertReleased() {
    for (const resource of acquired) assert.equal(released.get(resource), 1);
    for (const count of released.values()) assert.equal(count, 1);
  } };
  const install = index => index === hooks.length ? action(observed)
    : presentationMethod(...hooks[index], () => install(index + 1));
  const textureUpdate = Object.getOwnPropertyDescriptor(Texture.prototype, 'needsUpdate');
  assert.equal(Object.getOwnPropertyDescriptor(BufferGeometry.prototype, 'type'), undefined);
  return withProperty(BufferGeometry.prototype, 'type', { configurable: true, set(value) {
    Object.defineProperty(this, 'type', { value, writable: true, enumerable: true, configurable: true }); acquired.add(this);
  } }, () => withProperty(Texture.prototype, 'needsUpdate', { ...textureUpdate, set(value) {
    acquired.add(this); textureUpdate.set.call(this, value);
  } }, () => install(0)));
}

for (const [name, oracle] of Object.entries(PRESENTATION_ORACLES)) for (const dual of [true, false]) {
  test(`detached ${name} ${dual ? 'dual views' : 'replacement'} preserves captured native output and exact accounting`, () => {
    for (const budget of [1, 7, 4096]) {
      const fixture = preparePresentationFixture(name, dual), work = createGraphPresentationWork(fixture.input, fixture.createCanvas);
      let result;
      try {
        result = finishPresentation(work, budget); const record = result.record;
        assert.equal(record.prepared, fixture.input.prepared); assert.equal(record.presentation, fixture.input.presentation); assert.equal(record.dependencies, fixture.input.dependencies);
        assert.deepEqual(JSON.parse(JSON.stringify(record.facts)), oracle.facts); assert.equal(record.selectedView, record.primary); assert.equal(Boolean(record.fitted), dual);
        assert.equal(record.slots.current, record.primary.roots); for (const root of Object.values(record.roots)) assert.equal(root.parent, null);
        const names = new Map();
        if (record.shared) for (const key of ['nodes', 'edges']) {
          assertPresentationOwner(record.shared[key], oracle.shared[key]);
          for (const [meshName, mesh] of Object.entries(presentationOwnerMeshes(record.shared[key]))) names.set(mesh, `shared.${key}.${meshName}`);
        }
        for (const [index, view] of [record.primary, record.fitted].filter(Boolean).entries()) {
          const expected = oracle.views[index]; assert.equal(view.name, expected.label);
          assert.deepEqual(view.orbit, expected.view.orbit); assert.equal(view.fittedDistance, expected.view.fittedDistance); assert.equal(view.revision, expected.view.revision);
          assertPresentationOwner(view.ordinary ?? view.composite, expected.body); assertPresentationOwner(view.decorations, expected.decorations);
          for (const [kind, owner] of [['body', view.ordinary ?? view.composite], ['decorations', view.decorations]]) {
            for (const [meshName, mesh] of Object.entries(presentationOwnerMeshes(owner))) names.set(mesh, `${view.name}.${kind}.${meshName}`);
          }
          for (const key of ['world', 'pick', 'overlay']) assert.deepEqual(view.roots[key].children.map(mesh => ({ name: names.get(mesh), renderOrder: mesh.renderOrder })), expected.roots[key]);
          const canvas = fixture.canvases[index]; assert.deepEqual(canvas ? canvas.snapshot() : presentationCanvas(fixture.options).snapshot(), expected.canvas);
        }
        assertPresentationStorage(record, fixture.input, dual ? oracle.inventory : undefined); assertPresentationCounters(result, oracle, dual);
        const actualTextures = [...record.storage.textures];
        for (const expected of oracle.textures.filter(texture => texture.dataBuffer !== null && texture.payload)) {
          const texture = actualTextures.find(value => ArrayBuffer.isView(value.image.data)); assert.ok(texture);
          const payload = expected.payload; assert.equal(presentationDigest(texture.image.data), payload.sha256 ?? createHash('sha256').update(Buffer.from(payload.hex, 'hex')).digest('hex'));
        }
        work.dispose(); assert.equal(readGraphPresentationCandidate(result.candidate), record); assert.throws(() => work.step(0), invalidState);
      } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
    }
  });
}

test('candidate CPU inventory retains distinct data/start backings and deduplicates topology aliases', () => {
  const fixture = preparePresentationFixture(), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work, 1); const { data, start } = result.record.prepared;
    assert.equal(start.data.source, data.source); assert.equal(start.data.target, data.target);
    assert.notEqual(start.data.positions.buffer, data.positions.buffer); assert.notEqual(start.data.pinned.buffer, data.pinned.buffer);
    assert.deepEqual([...data.pinned], [1, 0, 1]); assert.deepEqual([...start.data.pinned], [1, 0, 1]);
    for (const array of [data.positions, data.pinned, start.data.positions, start.data.pinned]) assert.equal(result.record.storage.cpuBackings.has(array.buffer), true);
    assert.equal(Object.is(data.positions[0], -0), true); assert.equal(Object.is(start.data.positions[0], -0), true);
    assertPresentationStorage(result.record, fixture.input);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('custom pick attributes reserve separate uploads while sharing their staging CPU tails', () => {
  const fixture = preparePresentationFixture('customCss'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work, 7); const record = result.record;
    for (const view of [record.primary, record.fitted]) {
      const { mesh, customPick } = view.composite.resources;
      for (let index = 0; index < 5; index++) {
        const visual = mesh.geometry.getAttribute(`payload${index}`), pick = customPick.geometry.getAttribute(`payload${index}`);
        assert.notEqual(visual, pick); assert.notEqual(visual.array.buffer, pick.array.buffer);
        assert.ok(view.composite.ownedBuffers.includes(pick.array.buffer)); assert.ok(record.storage.gpuAttributes.has(pick));
      }
      assert.equal(customPick.geometry.index, mesh.geometry.index);
      for (const key of ['position', 'normal', 'uv']) assert.equal(customPick.geometry.getAttribute(key), mesh.geometry.getAttribute(key));
    }
    assertPresentationStorage(record, fixture.input, PRESENTATION_ORACLES.customCss.inventory);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('context-null label canvases are counted without inventing textures or overlay attributes', () => {
  const fixture = preparePresentationFixture('ordinaryNullContext'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work, 1); const record = result.record;
    assert.equal(record.storage.canvases.size, 2); assert.equal(record.storage.canvasBackingEstimateBytes, 3496);
    assert.equal(record.storage.textures.size, 0); assert.equal(record.storage.gpuTextureBytes, 0);
    for (const view of [record.primary, record.fitted]) { assert.equal(view.roots.overlay.children.length, 0); assert.equal(view.decorations.resources.labelTexture, undefined); }
    assertPresentationStorage(record, fixture.input);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('unattached zero-count decorations retain CPU ownership without GPU geometry reservations', () => {
  const fixture = preparePresentationFixture('ordinaryEmpty'), work = createGraphPresentationWork(fixture.input); let result;
  try {
    result = finishPresentation(work, 7); const record = result.record;
    for (const view of [record.primary, record.fitted]) {
      assert.equal(view.roots.world.children.length, 2); assert.equal(view.roots.pick.children.length, 2);
      for (const mesh of Object.values(presentationOwnerMeshes(view.decorations))) {
        assert.equal(mesh.count, 0); assert.equal(mesh.parent, null);
        for (const attribute of Object.values(mesh.geometry.attributes)) { assert.ok(record.storage.cpuBackings.has(attribute.array.buffer)); assert.equal(record.storage.gpuAttributes.has(attribute), false); }
      }
    }
    assert.equal(record.storage.gpuAttributeBytes, 7840); assertPresentationStorage(record, fixture.input);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('peak CPU uses a current-plus-candidate identity union and drops prior identities after preparation', () => {
  const fixture = preparePresentationFixture('ordinaryNoDecor'), previous = emptyPresentationStorage(), exclusive = new ArrayBuffer(31);
  previous.cpuBackings.add(fixture.input.prepared.data.positions.buffer); previous.cpuBackings.add(exclusive);
  previous.cpuBytes = fixture.input.prepared.data.positions.byteLength + 31; previous.gpuAttributeBytes = 37; previous.gpuTextureBytes = 41;
  previous.canvasBackingEstimateBytes = 43; fixture.input.previousStorage = previous;
  const work = createGraphPresentationWork(fixture.input); let result;
  try {
    result = finishPresentation(work, 1); const storage = result.record.storage;
    assert.equal(storage.peak.cpuBytes, storage.cpuBytes + 31); assert.equal(storage.peak.gpuAttributeBytes, storage.gpuAttributeBytes + 37);
    assert.equal(storage.peak.gpuTextureBytes, 41); assert.equal(storage.peak.canvasBackingEstimateBytes, 43);
    assert.equal(storage.cpuBackings.has(exclusive), false); assert.notEqual(storage.cpuBackings, previous.cpuBackings);
    previous.cpuBackings.clear(); assert.equal(storage.peak.cpuBytes, storage.cpuBytes + 31); assertPresentationStorage(result.record, fixture.input);
    assert.equal(result.totals.inventoryEntries, PRESENTATION_ORACLES.ordinaryNoDecor.inventoryEntries[1] + 2);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('host backing identities and semantic row counts remain distinct from custom policy reservations', () => {
  const fixture = preparePresentationFixture('customCss'), host = new ArrayBuffer(53);
  fixture.input.retainedHostBuffers = [host, fixture.input.prepared.data.positions.buffer, host];
  const work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work, 7); const storage = result.record.storage;
    assert.equal(storage.cpuBytes, PRESENTATION_ORACLES.customCss.inventory.cpuBytes + 53);
    assert.equal(storage.hostReservationBytes, 48 * 2 + 32 * 2 + 16 * 3);
    const data = fixture.input.prepared.data;
    assert.deepEqual(storage.semantic, { selectedRows: 2, dimmedRows: 2, labelRows: 6,
      labelTextUnits: [...data.labels, ...data.edgeLabels].reduce((sum, label) => sum + label.length, 0), dashRows: 3, dashValues: 6, customRows: 2 });
    assert.equal(result.totals.inventoryEntries, PRESENTATION_ORACLES.customCss.inventoryEntries[1] + 3); assertPresentationStorage(result.record, fixture.input);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('completed ownership survives input container revocation and work disposal', () => {
  const fixture = preparePresentationFixture('ordinaryNoDecor'), proxy = Proxy.revocable(fixture.input, {});
  const work = createGraphPresentationWork(proxy.proxy); let result;
  try {
    result = finishPresentation(work, 1); proxy.revoke(); work.dispose();
    assert.equal(result.record.prepared, fixture.input.prepared); assert.equal(result.record.presentation, fixture.input.presentation);
    assert.deepEqual(presentationMesh(result.record.primary.ordinary.resources.nodes), PRESENTATION_NATIVE[PRESENTATION_ORACLES.ordinaryNoDecor.views[0].body.meshes.nodes]);
    assertPresentationStorage(result.record, fixture.input);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('dual views have disjoint native owners and retain shared spatial children only once', () => {
  const fixture = preparePresentationFixture('customCss'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work); const record = result.record;
    assert.notEqual(record.primary.composite.resources, record.fitted.composite.resources);
    assert.notEqual(record.primary.decorations.resources, record.fitted.decorations.resources);
    for (const a of record.primary.composite.ownedBuffers) for (const b of record.fitted.composite.ownedBuffers) assert.notEqual(a, b);
    const shared = record.shared;
    assert.deepEqual(record.roots.pick.children.slice(0, 2), [shared.nodes.resources.pick, shared.edges.resources.pick]);
    for (const view of [record.primary, record.fitted]) {
      assert.equal(view.composite.resources.material.uniforms.dashAtlas, shared.edges.resources.material.uniforms.dashAtlas);
      assert.equal(view.composite.resources.material.uniforms.worldSizes, shared.nodes.resources.material.uniforms.worldSizes);
      assert.equal(view.composite.resources.customPick.parent, view.roots.pick);
    }
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('completed composites expose consumed shared changes and inert unchanged first updates', () => {
  const fixture = preparePresentationFixture('customCss'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work, 1); const record = result.record;
    for (const owner of [record.shared.nodes, record.shared.edges]) { assert.equal(owner.batch.revision, 1); assert.deepEqual(owner.batch.takeChanges(), { full: false, rows: [] }); }
    const before = [record.primary, record.fitted].map(view => presentationMesh(view.composite.resources.mesh));
    for (const view of [record.primary, record.fitted]) view.composite.batch.update({ width: fixture.input.width, height: fixture.input.height, orbit: view.orbit, invalidate() { assert.fail('unchanged initial view invalidated'); } });
    assert.deepEqual([record.primary, record.fitted].map(view => presentationMesh(view.composite.resources.mesh)), before);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('shared pick records preserve twenty vector components and four native material flag targets', () => {
  const fixture = preparePresentationFixture('spatialWorldCurved'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work); const { record } = result, nodes = record.shared.nodes.resources, edges = record.shared.edges.resources;
    const expectedTargets = [[nodes.material.uniforms.viewportSize.value, ['x', 'y']], [nodes.pickMaterial.uniforms.viewportSize.value, ['x', 'y']],
      [nodes.material.uniforms.lyraView.value, ['x', 'y', 'z', 'w']], [edges.material.uniforms.viewWindow.value, ['x', 'y', 'z', 'w']],
      [edges.pickMaterial.uniforms.viewWindow.value, ['x', 'y', 'z', 'w']], [edges.material.uniforms.lyraView.value, ['x', 'y', 'z', 'w']]];
    assert.equal(record.pickWrites.length, 24);
    const expected = expectedTargets.flatMap(([target, keys]) => keys.map(key => ({ target, key })));
    expected.push(...[nodes.material, nodes.pickMaterial, edges.material, edges.pickMaterial].map(target => ({ target, key: 'uniformsNeedUpdate' })));
    for (const item of expected) {
      const writes = record.pickWrites.filter(write => write.target === item.target && write.key === item.key); assert.equal(writes.length, 1);
      const write = writes[0], descriptor = Object.getOwnPropertyDescriptor(write.target, write.key); assert.equal(descriptor.writable, true);
      if (write.key === 'uniformsNeedUpdate') { assert.equal(write.primary, true); assert.equal(write.fitted, true); }
      else for (const mode of ['primary', 'fitted']) {
        const view = record[mode], window = item.target === edges.material.uniforms.viewWindow.value || item.target === edges.pickMaterial.uniforms.viewWindow.value;
        const lyra = item.target === nodes.material.uniforms.lyraView.value || item.target === edges.material.uniforms.lyraView.value;
        const values = window ? [0, 0, fixture.input.width, fixture.input.height] : lyra
          ? [Math.max(1, fixture.input.width), Math.max(1, fixture.input.height), Math.max(0.01, view.orbit.distance * 0.001), Math.max(Math.max(0.01, view.orbit.distance * 0.001) * 10, view.orbit.distance * 4 + 10000)]
          : [Math.max(1, fixture.input.width), Math.max(1, fixture.input.height)];
        assert.equal(write[mode], values[['x', 'y', 'z', 'w'].indexOf(write.key)]);
      }
    }
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('a repeated canvas identity is rejected before a second view can resize or paint it', () => {
  const fixture = preparePresentationFixture(), canvas = presentationCanvas(fixture.options); let calls = 0, before;
  const work = createGraphPresentationWork(fixture.input, () => { calls++; if (calls === 2) before = canvas.snapshot(); return canvas.create(); });
  try {
    assert.throws(() => finishPresentation(work, 1), { name: 'TypeError' }); assert.equal(calls, 2);
    const after = canvas.snapshot().trace.slice(before.trace.length);
    assert.equal(after.filter(row => row[0] === 'getContext' || row[0] === 'fillText' || row[0] === 'setTransform').length, 0);
    assert.equal(after.filter(row => row[0] === 'width').length, 1); assert.equal(after.filter(row => row[0] === 'height').length, 1);
  } finally { work.dispose(); }
});

test('a current-owner canvas is refused before context acquisition, mutation or disposal', () => {
  const fixture = preparePresentationFixture(), previous = emptyPresentationStorage(), canvas = presentationCanvas(fixture.options);
  previous.canvases.add(canvas.canvas); previous.canvasBackingEstimateBytes = 4 * fixture.options.canvasWidth * fixture.options.canvasHeight;
  fixture.input.previousStorage = previous; const before = canvas.snapshot();
  const work = createGraphPresentationWork(fixture.input, () => canvas.canvas);
  try { assert.throws(() => finishPresentation(work, 1), { name: 'TypeError' }); assert.deepEqual(canvas.snapshot(), before); }
  finally { work.dispose(); }
});

test('detached primary linking leaves outer roots fresh and the fitted swap single-use', () => {
  const fixture = preparePresentationFixture('ordinaryNoDecor'), work = createGraphPresentationWork(fixture.input); let result;
  try {
    result = finishPresentation(work); const record = result.record, parents = { world: new Group(), pick: new Group(), overlay: new Group() };
    const slots = createGraphPresentationSlots(parents), outer = prepareGraphPresentationSwap(slots, record.roots);
    assert.equal(commitGraphPresentationSwap(outer), null); assert.equal(commitGraphPresentationSwap(record.fittedSwap), record.primary.roots);
    record.selectedView = record.fitted; assert.throws(() => commitGraphPresentationSwap(record.fittedSwap), invalidState);
    for (const root of Object.values(record.roots)) root.removeFromParent();
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('prepared ordinary and static decoration caches avoid another initialization on unchanged attachment', () => {
  const fixture = preparePresentationFixture();
  fixture.input.presentation = drainPresentationChild(createGraphPresentationSnapshotWork({ presentation: {
    style: { ...fixture.options.rawStyle, reducedMotion: true }, state: fixture.options.state },
    inheritedStyle: resolveLyra3dStyle(), inheritedState: emptyState() }));
  const work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work); const record = result.record;
    for (const view of [record.primary, record.fitted]) {
      const before = Object.values(presentationOwnerMeshes(view.ordinary)).map(presentationMesh), decorationBefore = Object.values(presentationOwnerMeshes(view.decorations)).map(presentationMesh);
      const presentation = { width: fixture.input.width, height: fixture.input.height, orbit: view.orbit, style: record.presentation.style };
      view.ordinary.batch.updateTransforms(presentation, record.prepared.data.positions, view.revision);
      assert.deepEqual(Object.values(presentationOwnerMeshes(view.ordinary)).map(presentationMesh), before);
      const positions = record.prepared.data.positions;
      view.decorations.batch.update(presentation, { positionOf: row => ({ x: positions[row * 3], y: positions[row * 3 + 1], z: positions[row * 3 + 2] }),
        state: record.presentation.state, fittedDistance: view.fittedDistance, revision: view.revision, time: 0 });
      assert.deepEqual(Object.values(presentationOwnerMeshes(view.decorations)).map(presentationMesh), decorationBefore);
    }
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('presentation construction is inert and closed/running state precedes invalid budgets', () => {
  let callbacks = 0;
  const work = createGraphPresentationWork(new Proxy({}, { get() { assert.fail('factory read input'); } }), () => { callbacks++; }, () => { callbacks++; return true; });
  assert.equal(callbacks, 0); work.dispose(); work.dispose(); assert.throws(() => work.step(0), invalidState);
  const fixture = tinyPresentationFixture(), active = createGraphPresentationWork(fixture.input); let result;
  try {
    for (const budget of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => active.step(budget), { name: 'RangeError' });
    result = finishPresentation(active, 1); assert.throws(() => active.step(0), invalidState);
  } finally { if (result) retirePresentation(result.candidate); active.dispose(); }
});

for (const spatial of [false, true]) test(`every partial ${spatial ? 'spatial' : 'ordinary'} coordinator cursor retires acquired native owners`, () => {
  const controlFixture = tinyPresentationFixture(spatial), control = createGraphPresentationWork(controlFixture.input);
  const complete = finishPresentation(control, 1), total = complete.totals.operations; retirePresentation(complete.candidate); control.dispose();
  for (let stop = 0; stop < total; stop++) {
    const fixture = tinyPresentationFixture(spatial);
    observePresentationNatives(observed => {
      const work = createGraphPresentationWork(fixture.input);
      try {
        for (let step = 0; step < stop; step++) assert.equal(work.step(1).done, false);
        work.dispose(); work.dispose(); observed.assertReleased(); assert.throws(() => work.step(0), invalidState);
      } finally { work.dispose(); }
    });
  }
});

for (const spatial of [false, true]) test(`every ${spatial ? 'spatial' : 'ordinary'} coordinator guard fences cancellation and nested stepping`, () => {
  let total = 0; const fixture = tinyPresentationFixture(spatial), control = createGraphPresentationWork(fixture.input, undefined, () => { total++; return true; });
  const complete = finishPresentation(control, 1); retirePresentation(complete.candidate); control.dispose();
  for (let stop = 1; stop <= total; stop++) for (const mode of ['stale', 'dispose', 'reenter']) {
    let calls = 0, work; const fresh = tinyPresentationFixture(spatial);
    observePresentationNatives(observed => {
      work = createGraphPresentationWork(fresh.input, undefined, () => {
        if (++calls === stop) {
          if (mode === 'stale') return false;
          if (mode === 'dispose') work.dispose(); else assert.throws(() => work.step(0), invalidState);
        }
        return true;
      });
      let result;
      try {
        if (mode === 'reenter') { result = finishPresentation(work, 1); assert.equal(calls, total); retirePresentation(result.candidate); result = undefined; }
        else { assert.throws(() => finishPresentation(work, 1), aborted); assert.equal(calls, stop); }
        observed.assertReleased(); assert.throws(() => work.step(0), invalidState);
      } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
    });
  }
});

test('originating guard failures including falsey values survive throwing native cleanup', () => {
  for (const original of [undefined, null, false, 0, '', new Error('guard stopped')]) {
    const fixture = tinyPresentationFixture(true); let fail = false, caught = false;
    observePresentationNatives(observed => {
      const work = createGraphPresentationWork(fixture.input, undefined, () => { if (fail) throw original; return true; });
      try {
        for (let calls = 0; calls < 1000 && observed.acquired.size < 4; calls++) work.step(1);
        assert.ok(observed.acquired.size >= 4); fail = true;
        try { work.step(1); } catch (error) { caught = true; assert.equal(error, original); }
        assert.equal(caught, true); observed.assertReleased();
      } finally { work.dispose(); }
    }, () => { if (fail) throw new Error('cleanup failed'); });
  }
});

test('native construction callback cancellation adopts returned owners before disposal', () => {
  const controlFixture = tinyPresentationFixture(); let count = 0;
  presentationMethod(Material.prototype, 'setValues', original => function (...args) { count++; return Reflect.apply(original, this, args); }, () => {
    const work = createGraphPresentationWork(controlFixture.input), result = finishPresentation(work); retirePresentation(result.candidate); work.dispose();
  });
  for (let stop = 1; stop <= count; stop++) {
    const fixture = tinyPresentationFixture(); let calls = 0, work;
    observePresentationNatives(observed => presentationMethod(Material.prototype, 'setValues', original => function (...args) {
      const value = Reflect.apply(original, this, args); if (++calls === stop) work.dispose(); return value;
    }, () => {
      work = createGraphPresentationWork(fixture.input);
      try { assert.throws(() => finishPresentation(work, 1), aborted); assert.equal(calls, stop); observed.assertReleased(); }
      finally { work.dispose(); }
    }));
  }
});

test('a native backing allocation failure retires all previously completed child owners', () => {
  const fixture = tinyPresentationFixture(true), Original = Float32Array, descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Float32Array');
  let calls = 0, failed = false;
  const originalError = new Error('allocation failed'), work = createGraphPresentationWork(fixture.input);
  observePresentationNatives(observed => withProperty(globalThis, 'Float32Array', { ...descriptor, value: new Proxy(Original, {
    construct(target, args, newTarget) { if (++calls === 14) { failed = true; throw originalError; } return Reflect.construct(target, args, newTarget); },
  }) }, () => {
    try { assert.throws(() => finishPresentation(work, 1), error => error === originalError); assert.equal(failed, true); observed.assertReleased(); }
    finally { work.dispose(); }
  }));
});

test('canvas factory cancellation disposes its returned canvas and all completed views', () => {
  const fixture = preparePresentationFixture(), canvases = []; let work;
  observePresentationNatives(observed => {
    work = createGraphPresentationWork(fixture.input, () => {
      const canvas = presentationCanvas(fixture.options); canvases.push(canvas); if (canvases.length === 2) work.dispose(); return canvas.create();
    });
    try {
      assert.throws(() => finishPresentation(work, 1), aborted); assert.equal(canvases.length, 2); observed.assertReleased();
      for (const canvas of canvases) { assert.equal(canvas.canvas.width, 1); assert.equal(canvas.canvas.height, 1); }
    } finally { work.dispose(); }
  });
});

test('canvas context failures retain their original error and retire an already prepared view', () => {
  const fixture = preparePresentationFixture(), original = new Error('context failed'), canvases = []; let work;
  observePresentationNatives(observed => {
    work = createGraphPresentationWork(fixture.input, () => {
      const canvas = presentationCanvas(fixture.options); canvases.push(canvas);
      if (canvases.length === 2) Object.defineProperty(canvas.canvas, 'getContext', { get() { throw original; } });
      return canvas.create();
    });
    try {
      assert.throws(() => finishPresentation(work, 1), error => error === original); assert.equal(canvases.length, 2); observed.assertReleased();
      for (const canvas of canvases) { assert.equal(canvas.canvas.width, 1); assert.equal(canvas.canvas.height, 1); }
    } finally { work.dispose(); }
  });
});

test('every detached root-add callback can cancel without publishing or leaking a native owner', () => {
  let total = 0; const controlFixture = tinyPresentationFixture(true);
  presentationMethod(Object3D.prototype, 'add', original => function (...args) { total++; return Reflect.apply(original, this, args); }, () => {
    const work = createGraphPresentationWork(controlFixture.input), result = finishPresentation(work); retirePresentation(result.candidate); work.dispose();
  });
  for (let stop = 1; stop <= total; stop++) {
    const fixture = tinyPresentationFixture(true); let calls = 0, work, fired = false;
    observePresentationNatives(observed => presentationMethod(Object3D.prototype, 'add', original => function (...args) {
      const value = Reflect.apply(original, this, args); if (++calls === stop) { fired = true; work.dispose(); } return value;
    }, () => {
      work = createGraphPresentationWork(fixture.input);
      try { assert.throws(() => finishPresentation(work, 1), aborted); assert.equal(fired, true); observed.assertReleased(); }
      finally { work.dispose(); }
    }));
  }
});

test('the final transfer guard cannot publish after disposing while returning true', () => {
  const fixture = tinyPresentationFixture(true); let total = 0;
  const control = createGraphPresentationWork(fixture.input, undefined, () => { total++; return true; }), complete = finishPresentation(control, 1);
  retirePresentation(complete.candidate); control.dispose();
  const fresh = tinyPresentationFixture(true); let calls = 0, work;
  observePresentationNatives(observed => {
    work = createGraphPresentationWork(fresh.input, undefined, () => { if (++calls === total) work.dispose(); return true; });
    try { assert.throws(() => finishPresentation(work, 1), aborted); assert.equal(calls, total); observed.assertReleased(); }
    finally { work.dispose(); }
  });
});

function independentPresentationFit(positions, width, height) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < positions.length; index++) { const axis = index % 3; lo[axis] = Math.min(lo[axis], positions[index]); hi[axis] = Math.max(hi[axis], positions[index]); }
  if (!positions.length) return { yaw: 0, pitch: 0, distance: 500, target: { x: 0, y: 0, z: 0 } };
  const radius = Math.max(1, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
  const w = Math.max(1, width), h = Math.max(1, height), padding = Math.min(24, Math.min(w, h) * 0.45);
  const angle = Math.atan(Math.tan(Math.PI / 8) * Math.min((w - 2 * padding) / h, (h - 2 * padding) / h));
  return { yaw: 0, pitch: 0, distance: radius / Math.sin(angle), target: { x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2 } };
}

test('generated ordinary fitted cameras follow independent bounds and default-padding math', () => {
  fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: -100, max: 100 }), fc.integer({ min: -100, max: 100 }), fc.integer({ min: -100, max: 100 })), { maxLength: 5 }),
    fc.integer({ min: 1, max: 1000 }), fc.integer({ min: 1, max: 1000 }), (points, width, height) => {
      const fixture = tinyPresentationFixture(); fixture.input.width = width; fixture.input.height = height;
      fixture.input.prepared = drainPresentationChild(createGraphDataPreparationWork({ nodeCount: points.length, positions: new Float32Array(points.flat()), source: new Uint32Array(), target: new Uint32Array() }));
      const work = createGraphPresentationWork(fixture.input); let result;
      try {
        result = finishPresentation(work, 7); const expected = independentPresentationFit(fixture.input.prepared.data.positions, width, height);
        assert.deepEqual(result.record.fitted.orbit, expected); assert.equal(result.record.fitted.fittedDistance, expected.distance);
        assert.deepEqual(result.record.primary.orbit, fixture.input.orbit);
      } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
    }), { seed: 20261030, numRuns: 200 });
});

test('generated custom reservations independently preserve shared allowances across one or two views', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 4 }), fc.boolean(), fc.boolean(), (rows, dual, opaque) => {
    const fixture = tinyPresentationFixture(true); fixture.input.firstOwner = dual;
    fixture.input.prepared = drainPresentationChild(createGraphDataPreparationWork({ nodeCount: rows, positions: new Float32Array(rows * 3),
      source: new Uint32Array(), target: new Uint32Array(), spatialAppearance: { sizeUnits: 'world', dimmedOpacity: 1,
        nodeMeshes: Array.from({ length: rows }, () => presentationTriangle([0.2, 0.4, 0.6, opaque ? 1 : 0.5])) } }));
    const work = createGraphPresentationWork(fixture.input); let result;
    try {
      result = finishPresentation(work, 7); const m = dual ? 2 : 1, cpu = (96 + 200 * m) * rows + 32 * rows + (16 + 5 * m) * rows + 8 * m * rows + 4 * m;
      assert.deepEqual(result.record.storage.customPreflight, { cpuBytes: cpu, gpuBytes: 160 * m * rows, accountedBytes: cpu + 160 * m * rows });
      const views = [result.record.primary, result.record.fitted].filter(Boolean), records = views.map(view => view.composite.batch.allocations().customStorage);
      const shared = 2 * (48 * rows + 16 * rows) + 16 * rows, actual = shared + records.reduce((sum, record) => sum + record.cpuBytes - shared, 0);
      assert.equal(result.record.storage.customActual.cpuBytes, actual); assert.ok(actual <= cpu); assertPresentationStorage(result.record, fixture.input);
    } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
  }), { seed: 20261031, numRuns: 200 });
});

test('generated ordinary inventory and counters are budget invariant with duplicate host aliases', () => {
  fc.assert(fc.property(fc.integer({ min: 0, max: 5 }), fc.boolean(), (rows, dual) => {
    let expected;
    for (const budget of [1, 7, 4096]) {
      const fixture = tinyPresentationFixture(); fixture.input.firstOwner = dual;
      fixture.input.prepared = drainPresentationChild(createGraphDataPreparationWork({ nodeCount: rows, positions: new Float32Array(rows * 3), source: new Uint32Array(), target: new Uint32Array() }));
      fixture.input.retainedHostBuffers = [fixture.input.prepared.data.positions.buffer, fixture.input.prepared.data.positions.buffer];
      const work = createGraphPresentationWork(fixture.input); let result;
      try {
        result = finishPresentation(work, budget); assertPresentationStorage(result.record, fixture.input);
        if (expected) assert.deepEqual(result.totals, expected); else expected = result.totals;
        assert.equal(result.totals.coordinatorOperations, 11 + 7 * (dual ? 2 : 1));
      } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
    }
  }), { seed: 20261101, numRuns: 200 });
});

test('generated prospective numeric membership and style remain the authoritative candidate snapshot', () => {
  fc.assert(fc.property(fc.array(number, { maxLength: 6 }), fc.array(number, { maxLength: 6 }), number, number, (selected, dimmed, hover, focus) => {
    const fixture = tinyPresentationFixture();
    fixture.input.presentation = drainPresentationChild(createGraphPresentationSnapshotWork({ presentation: { state: { selected, dimmed, hover, focus }, style: { pointSize: 19 } },
      inheritedStyle: resolveLyra3dStyle(), inheritedState: emptyState() }));
    const work = createGraphPresentationWork(fixture.input); let result;
    try {
      result = finishPresentation(work, 7); assert.equal(result.record.presentation, fixture.input.presentation);
      assert.deepEqual([...result.record.presentation.state.selected], uniqueNumbers(selected)); assert.deepEqual([...result.record.presentation.state.dimmed], uniqueNumbers(dimmed));
      assert.equal(Object.is(result.record.presentation.state.hover, hover), true); assert.equal(Object.is(result.record.presentation.state.focus, focus), true);
      assert.equal(result.record.presentation.style.pointSize, 19);
    } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
  }), { seed: 20261102, numRuns: 200 });
});

test('detached spatial root ordering matches staged route order with shared picks outside variant slots', () => {
  const fixture = preparePresentationFixture('spatialOpaqueCss'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work); const record = result.record, names = new Map([[record.shared.nodes.resources.pick, 'nodePick'], [record.shared.edges.resources.pick, 'edgePick']]);
    const capturedNormal = [{ name: 'edgePick', renderOrder: 0 }, { name: 'nodePick', renderOrder: 1 }];
    const capturedStaged = [{ name: 'nodePick', renderOrder: 1 }, { name: 'edgePick', renderOrder: 0 }];
    const actual = record.roots.pick.children.filter(child => names.has(child)).map(child => ({ name: names.get(child), renderOrder: child.renderOrder }));
    assert.deepEqual(actual, capturedStaged); assert.notDeepEqual(actual, capturedNormal);
    assert.equal(record.slots.pick.parent, record.roots.pick); assert.equal(record.primary.roots.pick.parent, record.slots.pick);
    assert.equal(record.fitted.roots.pick.parent, null);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('empty first owners still prepare two alternatives while replacements retain only primary', () => {
  for (const firstOwner of [true, false]) for (const name of ['ordinaryEmpty', 'spatialEmpty']) {
    const fixture = preparePresentationFixture(name, firstOwner), work = createGraphPresentationWork(fixture.input); let result;
    try {
      result = finishPresentation(work, 1); assert.equal(Boolean(result.record.fitted), firstOwner); assert.equal(Boolean(result.record.fittedSwap), firstOwner);
      if (firstOwner) assert.deepEqual(result.record.fitted.orbit, DEFAULT_ORBIT_CAMERA);
      assert.equal(result.record.selectedView, result.record.primary);
    } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
  }
});

const reservationMiB = 1024 * 1024;
const reservationBudgetError = error => error instanceof RangeError && error.reason === 'budget';

function reservationPolicy(nodes, customRows, faces, ordinaryPrimitives, views) {
  if (customRows === 0) return { cpuBytes: 0, gpuBytes: 0, accountedBytes: 0 };
  const cpuBytes = (96 + 200 * views) * faces + 32 * customRows
    + (16 + 5 * views) * nodes + 8 * views * ordinaryPrimitives + 4 * views;
  const gpuBytes = 160 * views * faces;
  return { cpuBytes, gpuBytes, accountedBytes: cpuBytes + gpuBytes };
}

function reservationMesh(faces) {
  const positions = new Float32Array(faces * 9), normals = new Float32Array(faces * 3);
  for (let face = 0; face < faces; face++) {
    positions.set([-0.5, -0.5, 0, 0.5, -0.5, 0, 0, 0.5, 0], face * 9);
    normals[face * 3 + 2] = 1;
  }
  return { positions, normals, color: [1, 1, 1, 1] };
}

function reservationFixture({ nodes, customRows = 0, faces = 0, ordinaryPrimitives = nodes,
  firstOwner = true, allNullMeshes = false }) {
  // Each self-loop contributes exactly 16 primitives. Remaining edges are ordinary
  // non-loop straight edges contributing one. This keeps admitted logical edges below
  // 1,000,000 without changing the independently specified expanded primitive count.
  const primitives = ordinaryPrimitives - nodes, loops = Math.floor(primitives / 16), straight = primitives % 16;
  assert.ok(Number.isSafeInteger(primitives) && primitives >= 0);
  assert.ok(nodes >= 2 || straight === 0);
  const source = new Uint32Array(loops + straight), target = new Uint32Array(loops + straight);
  for (let edge = loops; edge < target.length; edge++) target[edge] = 1;
  const spatialAppearance = { sizeUnits: 'world', dimmedOpacity: 1 };
  if (customRows || allNullMeshes) {
    const nodeMeshes = new Array(nodes).fill(null);
    let remaining = faces;
    for (let row = 0; row < customRows; row++) {
      const count = Math.min(64, remaining - (customRows - row - 1));
      assert.ok(count >= 1 && count <= 64);
      nodeMeshes[row] = reservationMesh(count); remaining -= count;
    }
    assert.equal(remaining, 0); spatialAppearance.nodeMeshes = nodeMeshes;
  }
  const raw = { nodeCount: nodes, source, target, positions: new Float32Array(nodes * 3),
    pinned: new Uint8Array(nodes), spatialAppearance, nodeLabels: 'none', withEdgeLabels: false, particlesPerEdge: 0 };
  const prepared = drainPresentationChild(createGraphDataPreparationWork(raw));
  const presentation = drainPresentationChild(createGraphPresentationSnapshotWork({
    inheritedStyle: resolveLyra3dStyle(), inheritedState: emptyState(),
    presentation: { style: { palette: ['#ffffff'], foreground: '#ffffff', muted: '#000000', accent: '#ffffff', focus: '#ffffff' },
      state: emptyState() },
  }));
  const { input: template } = preparePresentationFixture('ordinaryEmpty', firstOwner);
  return { ...template, prepared, presentation, firstOwner, previousStorage: undefined };
}

function reservationBeforeSceneAllocation(input, expectedError) {
  const sentinel = new Error('first scene position allocation'), OriginalFloat32Array = Float32Array;
  let allocations = 0;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Float32Array');
  const GuardedFloat32Array = new Proxy(OriginalFloat32Array, { construct(target, args, newTarget) {
    const argument = args[0];
    const count = typeof argument === 'number' ? argument
      : ArrayBuffer.isView(argument) || Array.isArray(argument) ? argument.length
        : argument instanceof ArrayBuffer ? argument.byteLength / 4 : 0;
    if (count > 0) {
      allocations++;
      assert.equal(count, input.prepared.data.nodeCount * 3, 'first scene allocation is the shared node position backing');
      throw sentinel;
    }
    return Reflect.construct(target, args, newTarget);
  } });
  withProperty(globalThis, 'Float32Array', { ...descriptor, value: GuardedFloat32Array }, () => {
    let work;
    try {
      assert.throws(() => {
        work = createGraphPresentationWork(input);
        drainPresentationChild(work);
      }, expectedError ?? (error => error === sentinel));
      assert.ok(work, 'factory remains inert until the first step');
      assert.equal(allocations, expectedError ? 0 : 1);
      assert.throws(() => work.step(1), { name: 'InvalidStateError' });
    } finally { work?.dispose(); }
  });
}

function reservationSyntheticPrevious(accountedBytes) {
  const previous = emptyPresentationStorage();
  // Deliberately synthetic accounting input: this is not a claim that a qualified
  // current graph can attain 96 MiB under the individual generation ceilings.
  const policy = { cpuBytes: accountedBytes, gpuBytes: 0, accountedBytes };
  return { ...previous, customPreflight: { ...policy }, customActual: { ...policy },
    admissionPeakCustomBytes: accountedBytes, peak: { ...previous.peak, customAccountedBytes: accountedBytes } };
}

test('zero custom rows retain zero reservation for single and dual owners including admitted all-null meshes', () => {
  for (const firstOwner of [false, true]) for (const allNullMeshes of [false, true]) {
    const input = reservationFixture({ nodes: 3, firstOwner, allNullMeshes });
    const work = createGraphPresentationWork(input); let candidate;
    try {
      candidate = drainPresentationChild(work);
      const record = readGraphPresentationCandidate(candidate), zero = { cpuBytes: 0, gpuBytes: 0, accountedBytes: 0 };
      assert.deepEqual(record.storage.customPreflight, zero); assert.deepEqual(record.storage.customActual, zero);
      assert.equal(record.storage.hostReservationBytes, 0);
    } finally { work.dispose(); if (candidate) prepareGraphPresentationRetirement(candidate).dispose(); }
  }
});

test('dual custom CPU reservation accepts exactly 32 MiB and rejects one additional straight primitive before allocation', () => {
  const exact = reservationPolicy(100004, 1, 1, 1934612, 2);
  assert.deepEqual(exact, { cpuBytes: 33554432, gpuBytes: 320, accountedBytes: 33554752 });
  reservationBeforeSceneAllocation(reservationFixture({ nodes: 100004, customRows: 1, faces: 1, ordinaryPrimitives: 1934612 }));
  assert.equal(reservationPolicy(100004, 1, 1, 1934613, 2).cpuBytes, exact.cpuBytes + 16);
  reservationBeforeSceneAllocation(reservationFixture({ nodes: 100004, customRows: 1, faces: 1, ordinaryPrimitives: 1934613 }), reservationBudgetError);
});

test('single custom CPU reservation accepts exactly 32 MiB and rejects one additional straight primitive before allocation', () => {
  const exact = reservationPolicy(199996, 1024, 65536, 1240386, 1);
  assert.deepEqual(exact, { cpuBytes: 33554432, gpuBytes: 10485760, accountedBytes: 44040192 });
  reservationBeforeSceneAllocation(reservationFixture({ nodes: 199996, customRows: 1024, faces: 65536,
    ordinaryPrimitives: 1240386, firstOwner: false }));
  assert.equal(reservationPolicy(199996, 1024, 65536, 1240387, 1).cpuBytes, exact.cpuBytes + 8);
  reservationBeforeSceneAllocation(reservationFixture({ nodes: 199996, customRows: 1024, faces: 65536,
    ordinaryPrimitives: 1240387, firstOwner: false }), reservationBudgetError);
});

test('dual custom GPU reservation respects the adjacent representable values around 16 MiB', () => {
  const below = reservationPolicy(820, 820, 52428, 820, 2), above = reservationPolicy(820, 820, 52429, 820, 2);
  assert.deepEqual(below, { cpuBytes: 26064976, gpuBytes: 16776960, accountedBytes: 42841936 });
  assert.deepEqual(above, { cpuBytes: 26065472, gpuBytes: 16777280, accountedBytes: 42842752 });
  assert.equal(16 * reservationMiB - below.gpuBytes, 256); assert.equal(above.gpuBytes - 16 * reservationMiB, 64);
  reservationBeforeSceneAllocation(reservationFixture({ nodes: 820, customRows: 820, faces: 52428 }));
  reservationBeforeSceneAllocation(reservationFixture({ nodes: 820, customRows: 820, faces: 52429 }), reservationBudgetError);
});

test('conservative custom preflight rejects before allocation even when opaque world-sized actual output would fit', () => {
  const input = reservationFixture({ nodes: 100004, customRows: 1, faces: 1, ordinaryPrimitives: 1934613 });
  // This fixture has opaque paint and world-sized loops: no sort keys, CSS-loop
  // offsets or changed custom-pick scratch are needed by the actual output.
  const actualCpu = (96 + 180 * 2) * 1 + 32 * 1 + (16 + 5 * 2) * 100004 + 4 * 2;
  assert.equal(actualCpu, 2600600); assert.ok(actualCpu < 32 * reservationMiB);
  assert.equal(reservationPolicy(100004, 1, 1, 1934613, 2).cpuBytes, 33554448);
  reservationBeforeSceneAllocation(input, reservationBudgetError);
});

test('synthetic current-plus-candidate accounting enforces 96 MiB and rejects unsafe scalar arithmetic', () => {
  const policy = reservationPolicy(2, 1, 1, 2, 2); assert.equal(policy.accountedBytes, 940);
  const previousAtBoundary = 96 * reservationMiB - policy.accountedBytes;
  const exact = reservationFixture({ nodes: 2, customRows: 1, faces: 1 });
  exact.previousStorage = reservationSyntheticPrevious(previousAtBoundary);
  reservationBeforeSceneAllocation(exact);
  const over = reservationFixture({ nodes: 2, customRows: 1, faces: 1 });
  over.previousStorage = reservationSyntheticPrevious(previousAtBoundary + 1);
  reservationBeforeSceneAllocation(over, reservationBudgetError);
  for (const value of [-1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const invalid = reservationFixture({ nodes: 2, customRows: 1, faces: 1 });
    invalid.previousStorage = reservationSyntheticPrevious(value);
    reservationBeforeSceneAllocation(invalid, error => error instanceof RangeError);
  }
  const sumOverflow = reservationFixture({ nodes: 2, customRows: 1, faces: 1 });
  sumOverflow.previousStorage = reservationSyntheticPrevious(Number.MAX_SAFE_INTEGER);
  reservationBeforeSceneAllocation(sumOverflow, reservationBudgetError);
});

test('malformed previous storage amounts reject before any native construction', () => {
  const paths = [['cpuBytes'], ['gpuAttributeBytes'], ['gpuTextureBytes'], ['canvasBackingEstimateBytes'], ['customActual', 'cpuBytes'],
    ['customActual', 'gpuBytes'], ['customActual', 'accountedBytes'], ['hostReservationBytes']];
  for (const path of paths) for (const value of [-1, 0.5, NaN, Number.MAX_SAFE_INTEGER + 2, '1']) {
    const fixture = tinyPresentationFixture(), previous = emptyPresentationStorage();
    if (path.length === 1) previous[path[0]] = value; else previous[path[0]][path[1]] = value;
    fixture.input.previousStorage = previous;
    observePresentationNatives(observed => {
      const work = createGraphPresentationWork(fixture.input);
      try {
        assert.throws(() => finishPresentation(work, 1), { name: 'RangeError', message: 'Invalid previous graph presentation storage' });
        assert.equal(observed.acquired.size, 0); assert.throws(() => work.step(1), invalidState);
      } finally { work.dispose(); }
    });
  }
});

for (const spatial of [false, true]) test(`a ${spatial ? 'spatial' : 'ordinary'} slot constructor failure detaches the wrappers it already linked`, () => {
  for (const failAt of [1, 2, 3]) {
    const fixture = tinyPresentationFixture(spatial), original = new Error(`slot link ${failAt} failed`), linked = [];
    let calls = 0;
    observePresentationNatives(observed => presentationMethod(Object3D.prototype, 'add', add => function (...objects) {
      if (new Error().stack.includes('createGraphPresentationSlots')) {
        if (++calls === failAt) throw original;
        linked.push(...objects);
      }
      return Reflect.apply(add, this, objects);
    }, () => {
      const work = createGraphPresentationWork(fixture.input);
      try {
        assert.throws(() => finishPresentation(work, 1), error => error === original);
        assert.equal(calls, failAt); assert.equal(linked.length, failAt - 1);
        for (const wrapper of linked) { assert.ok(wrapper instanceof Group); assert.equal(wrapper.parent, null); }
        observed.assertReleased(); assert.throws(() => work.step(1), invalidState);
      } finally { work.dispose(); }
    }));
  }
});

test('a view that lost its body owner is refused before retirement touches any native owner', () => {
  const fixture = tinyPresentationFixture(), work = createGraphPresentationWork(fixture.input); let result;
  try {
    result = finishPresentation(work); const { record } = result, primary = record.primary;
    observePresentationNatives(observed => {
      record.primary = { ...primary, ordinary: undefined, composite: undefined }; record.selectedView = record.primary;
      try { assert.throws(() => prepareGraphPresentationRetirement(result.candidate), invalidState); }
      finally { record.primary = primary; record.selectedView = primary; }
      assert.equal(observed.released.size, 0);
    });
    assert.equal(readGraphPresentationCandidate(result.candidate), record);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('malformed presentation scalars and dependencies reject before any native construction', () => {
  const cases = [['width', -1], ['width', NaN], ['height', -0.5], ['height', Infinity], ['fittedDistance', 0], ['fittedDistance', NaN],
    ['revision', -1], ['revision', 0.5], ['revision', Number.MAX_SAFE_INTEGER + 1], ['firstOwner', 1], ['dependencies', null], ['dependencies', 'scope']];
  for (const [key, value] of cases) {
    const fixture = tinyPresentationFixture(); fixture.input[key] = value;
    observePresentationNatives(observed => {
      const work = createGraphPresentationWork(fixture.input);
      try {
        assert.throws(() => finishPresentation(work, 1), { name: 'RangeError', message: 'Invalid graph presentation inputs' }, `${key}: ${String(value)}`);
        assert.equal(observed.acquired.size, 0); assert.throws(() => work.step(1), invalidState);
      } finally { work.dispose(); }
    });
  }
  const control = tinyPresentationFixture(); Object.assign(control.input, { width: 0, height: 0, revision: 0, firstOwner: false });
  const work = createGraphPresentationWork(control.input); let result;
  try { result = finishPresentation(work); assert.equal(result.record.fitted, undefined); }
  finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('labelled presentation preparation refuses to start label work without a canvas factory', () => {
  const fixture = preparePresentationFixture('ordinaryNullContext'), work = createGraphPresentationWork(fixture.input);
  try {
    assert.throws(() => finishPresentation(work), { name: 'TypeError', message: 'A canvas factory is required for graph labels' });
    assert.equal(fixture.canvases.length, 0);
    assert.throws(() => work.step(4096));
  } finally { work.dispose(); }
});
