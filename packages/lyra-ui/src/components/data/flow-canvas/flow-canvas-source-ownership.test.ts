import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraGraphSource } from '../../../data-sources.js';
import type { LyraFlowCanvas } from './flow-canvas.class.js';
import { setFlowLazyBridgeLoadersForTest } from './flow-lazy-bridges.js';
import type { FlowNode, FlowEdge, FlowStructureSnapshot } from './flow-types.js';
import '../../lr-flow-canvas.js';

type Source = LyraGraphSource<FlowNode, FlowEdge>;
function provider(first = 0): Source {
  const indices = [first, first + 1];
  const row = (index: number) => ({ key: `node:${index}`, order: index - first,
    value: { kind: 'node' as const, value: { id: String(index), accessibleLabel: `Node ${index}` } } });
  return {
    revision: 1,
    records: { revision: 1,
      query: async request => ({ rows: indices.slice((request.pageNumber - 1) * request.pageSize, request.pageNumber * request.pageSize).map(row),
        total: 2, summary: { nodes: 2, edges: 0 } }),
      lookup: async keys => keys.map(key => row(Number(key.slice(5)))),
      locate: async key => Number(key.slice(5)) - first,
    },
    scene: async () => ({ nodes: indices.map((index, order) => ({ key: `node:${index}`, value: row(index).value.value,
      position: { x: order * 100, y: 0 } })), edges: [], coverage: 'complete', total: { nodes: 2, edges: 0 },
      worldBounds: { x: 0, y: 0, width: 200, height: 100 } }),
  };
}
const ready = (el: LyraFlowCanvas, key = 'node:0') => waitUntil(() => el.sourceTotal === 2 &&
  el.shadowRoot!.querySelector(`[data-source-key="${key}"]`) !== null);

for (const field of ['source revision', 'records', 'records revision'] as const) {
  for (const retirement of ['replacement', 'unset', 'disconnect'] as const) {
    it(`retires source binding after ${field} causes ${retirement} and accepts a later source`, async () => {
      const source = provider(), replacement = provider(7);
      const records = source.records, query = records.query;
      let queries = 0;
      records.query = async request => { queries++; return query(request); };
      const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${source}
        .strings=${{ graphSourceRecordsError: 'Records unavailable', graphSourceSceneError: 'Scene unavailable' }}></lr-flow-canvas>`);
      await ready(el);
      const parent = el.parentNode!;
      const before = queries;
      let retired = false;
      Object.defineProperty(field === 'records revision' ? records : source, field === 'records' ? 'records' : 'revision', {
        configurable: true,
        get() {
          if (!retired) {
            retired = true;
            if (retirement === 'replacement') el.graphSource = replacement;
            else if (retirement === 'unset') el.graphSource = undefined;
            else el.remove();
          }
          return field === 'records' ? records : 1;
        },
      });
      el.graphSource = source;
      await el.updateComplete;
      expect(retired).to.equal(true);
      expect(queries, 'no query starts against the retired binding').to.equal(before);
      if (retirement !== 'replacement') el.graphSource = replacement;
      if (retirement === 'disconnect') parent.appendChild(el);
      await ready(el, 'node:7');
      expect(el.shadowRoot!.querySelectorAll('[data-source-key="node:0"]').length).to.equal(0);
      expect(el.shadowRoot!.textContent).not.to.include('Records unavailable');
      expect(el.shadowRoot!.textContent).not.to.include('Scene unavailable');
      expect(await el.revealSourceKey('node:8')).to.equal(true);
      el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:8"]')!.click();
      expect(el.selectedNodeIds).to.deep.equal(['8']);
    });
  }
}

for (const failingRead of [1, 2]) {
  it(`rejects an activation when the source revision throws on authority read ${failingRead}`, async () => {
    const source = provider();
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${source}></lr-flow-canvas>`);
    await ready(el);
    let reads = 0, armed = true, activations = 0;
    Object.defineProperty(source, 'revision', { configurable: true, get() {
      if (armed && ++reads === failingRead) { armed = false; throw new Error('Revision unavailable'); }
      return 1;
    } });
    el.addEventListener('lr-node-activate', () => { activations++; });
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:0"]')!;
    button.click();
    expect(reads).to.equal(failingRead);
    expect(activations).to.equal(0);
    expect(el.selectedNodeIds).to.deep.equal([]);
    button.click();
    expect(activations).to.equal(1);
    expect(el.selectedNodeIds).to.deep.equal(['0']);
  });
}

for (const inconsistent of ['world bounds', 'node total', 'edge total'] as const) {
  it(`clears an inconsistent viewport scene (${inconsistent}) and recovers through retry`, async () => {
    const source = provider(), scene = source.scene;
    let invalid = false;
    source.scene = async request => {
      const result = await scene(request);
      if (!invalid) return result;
      if (inconsistent === 'world bounds') return { ...result, worldBounds: { x: 0, y: 0, width: 300, height: 100 } };
      return { ...result, coverage: 'neighborhood', total: {
        nodes: inconsistent === 'node total' ? 3 : 2,
        edges: inconsistent === 'edge total' ? 1 : 0,
      } };
    };
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${source}
      .strings=${{ graphSourceSceneError: 'Scene unavailable', retry: 'Retry scene' }}></lr-flow-canvas>`);
    await ready(el);
    let snapshot: FlowStructureSnapshot | undefined;
    const unregister = el.registerCompanion(value => { snapshot = value; });
    try {
      await waitUntil(() => snapshot?.nodes.length === 2);
      invalid = true;
      el.setViewport({ x: 20, y: 30, zoom: 1 });
      await waitUntil(() => el.shadowRoot!.textContent?.includes('Scene unavailable') === true && snapshot?.nodes.length === 0);
      expect(el.shadowRoot!.querySelectorAll('[part~="node"]').length).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part="source-coverage"]').length).to.equal(0);
      expect(el.sourceTotal).to.equal(2);
      el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:1"]')!.click();
      expect(el.selectedNodeIds).to.deep.equal(['1']);
      invalid = false;
      const retry = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="source-status"] button')]
        .find(button => button.textContent === 'Retry scene')!;
      retry.click();
      await waitUntil(() => snapshot?.nodes.length === 2 && el.sourceTotal === 2);
      await el.updateComplete;
      expect(el.shadowRoot!.textContent).not.to.include('Scene unavailable');
      expect(el.shadowRoot!.querySelectorAll('[part="source-coverage"]').length).to.equal(1);
    } finally { unregister(); }
  });
}

for (const channel of ['records', 'scene', 'overview'] as const) {
  for (const retirement of ['replacement', 'unset', 'disconnect'] as const) {
    it(`keeps the newest binding when a canceled ${channel} request causes ${retirement}`, async () => {
      const source = provider(), replacement = provider(7);
      const query = source.records.query, scene = source.scene;
      let finish: (() => void) | undefined, retired = false;
      let el: LyraFlowCanvas;
      const holdFirst = <T>(request: { signal: AbortSignal }, value: T): Promise<T> => {
        if (finish) return Promise.resolve(value);
        return new Promise(resolve => {
          finish = () => resolve(value);
          request.signal.addEventListener('abort', () => {
            retired = true;
            if (retirement === 'replacement') el.graphSource = replacement;
            else if (retirement === 'unset') el.graphSource = undefined;
            else el.remove();
          }, { once: true });
        });
      };
      if (channel === 'records') source.records.query = async request => holdFirst(request, await query(request));
      else if (channel === 'scene') source.scene = async request => holdFirst(request, await scene(request));
      else source.overview = request => holdFirst(request, { bounds: { x: 0, y: 0, width: 200, height: 100 },
        bins: [{ bounds: { x: 0, y: 0, width: 200, height: 100 }, count: 2 }] });
      el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${source}
        .strings=${{ graphSourceRecordsError: 'Records unavailable', graphSourceSceneError: 'Scene unavailable' }}></lr-flow-canvas>`);
      await waitUntil(() => finish !== undefined);
      const parent = el.parentNode!;
      try {
        Object.defineProperty(source, 'revision', { value: 2 });
        Object.defineProperty(source.records, 'revision', { value: 2 });
        el.sourcePageSize = 3;
        expect(retired).to.equal(true);
        finish!();
        if (retirement !== 'replacement') el.graphSource = replacement;
        if (retirement === 'disconnect') parent.appendChild(el);
        await ready(el, 'node:7');
        expect(el.shadowRoot!.querySelectorAll('[data-source-key="node:0"]').length).to.equal(0);
        expect(el.shadowRoot!.textContent).not.to.include('Records unavailable');
        expect(el.shadowRoot!.textContent).not.to.include('Scene unavailable');
        expect(await el.revealSourceKey('node:8')).to.equal(true);
        el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:8"]')!.click();
        expect(el.selectedNodeIds).to.deep.equal(['8']);
      } finally { finish?.(); }
    });
  }
}

for (const stage of ['initial page', 'locate', 'destination page'] as const) {
  for (const retirement of ['replacement', 'unset', 'disconnect', 'new reveal'] as const) {
    it(`abandons a reveal interrupted by ${retirement} during ${stage} and reveals the current record`, async () => {
      const source = provider(), replacement = provider(7);
      const query = source.records.query, locate = source.records.locate;
      let armed = false, finish: (() => void) | undefined;
      const hold = <T>(at: typeof stage, result: T): Promise<T> => {
        if (!armed || at !== stage) return Promise.resolve(result);
        armed = false;
        return new Promise(resolve => { finish = () => resolve(result); });
      };
      source.records.query = async request => hold(request.pageNumber === 1 ? 'initial page' : 'destination page', await query(request));
      source.records.locate = async (key, request, context) => hold('locate', await locate(key, request, context));
      const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${source} .sourcePageSize=${1}></lr-flow-canvas>`);
      await ready(el);
      const parent = el.parentNode!;
      armed = true;
      const obsolete = el.revealSourceKey('node:1');
      await waitUntil(() => finish !== undefined, 'the requested provider stage is pending');
      let latest: Promise<boolean> | undefined;
      if (retirement === 'replacement') el.graphSource = replacement;
      else if (retirement === 'unset') el.graphSource = undefined;
      else if (retirement === 'disconnect') el.remove();
      else latest = el.revealSourceKey('node:0');
      finish!();
      expect(await obsolete).to.equal(false);
      if (latest) {
        expect(await latest).to.equal(true);
        expect(el.shadowRoot!.activeElement?.getAttribute('data-source-key')).to.equal('node:0');
        expect(el.sourcePageNumber).to.equal(1);
      } else {
        if (retirement !== 'replacement') el.graphSource = replacement;
        if (retirement === 'disconnect') parent.appendChild(el);
        await ready(el, 'node:7');
        expect(await el.revealSourceKey('node:8')).to.equal(true);
        expect(el.shadowRoot!.activeElement?.getAttribute('data-source-key')).to.equal('node:8');
        el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:8"]')!.click();
        expect(el.selectedNodeIds).to.deep.equal(['8']);
      }
      expect(el.shadowRoot!.querySelectorAll('[data-source-key="node:1"]').length).to.equal(0);
    });
  }
}

it('returns false when the located record disappears from its page and recovers on a later reveal', async () => {
  const source = provider(), query = source.records.query;
  let missing = true;
  source.records.query = async request => {
    const result = await query(request);
    return request.pageNumber === 2 && missing ? { ...result, rows: [] } : result;
  };
  const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${source} .sourcePageSize=${1}></lr-flow-canvas>`);
  await ready(el);
  expect(await el.revealSourceKey('node:1')).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[data-source-key="node:1"]').length).to.equal(0);
  expect(el.selectedNodeIds).to.deep.equal([]);
  missing = false;
  expect(await el.revealSourceKey('node:1')).to.equal(true);
  expect(el.shadowRoot!.activeElement?.getAttribute('data-source-key')).to.equal('node:1');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:1"]')!.click();
  expect(el.selectedNodeIds).to.deep.equal(['1']);
});

it('lets a newer reveal from a focus listener own the final focused record', async () => {
  const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${provider()} .sourcePageSize=${1}></lr-flow-canvas>`);
  await ready(el);
  let latest: Promise<boolean> | undefined;
  el.addEventListener('focusin', () => { latest = el.revealSourceKey('node:1'); }, { once: true });
  expect(await el.revealSourceKey('node:0')).to.equal(false);
  expect(latest !== undefined).to.equal(true);
  expect(await latest).to.equal(true);
  expect(el.shadowRoot!.activeElement?.getAttribute('data-source-key')).to.equal('node:1');
  expect(el.sourcePageNumber).to.equal(2);
});

for (const retirement of ['replacement', 'unset', 'disconnect', 'new reveal'] as const) {
  it(`keeps current focus when keyboard paging is interrupted by ${retirement}`, async () => {
    const source = provider(), replacement = provider(7), query = source.records.query;
    let finish: (() => void) | undefined, pendingSignal: AbortSignal | undefined;
    source.records.query = async request => {
      const result = await query(request);
      if (request.pageNumber !== 2) return result;
      pendingSignal = request.signal;
      return new Promise(resolve => { finish = () => resolve(result); });
    };
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${source} .sourcePageSize=${1}></lr-flow-canvas>`);
    await ready(el);
    const parent = el.parentNode!;
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:0"]')!);
    await sendKeys({ press: 'End' });
    await waitUntil(() => finish !== undefined, 'keyboard navigation has requested the destination page');
    expect(el.sourcePageNumber).to.equal(2);
    try {
      let latest: Promise<boolean> | undefined;
      if (retirement === 'replacement') el.graphSource = replacement;
      else if (retirement === 'unset') el.graphSource = undefined;
      else if (retirement === 'disconnect') el.remove();
      else latest = el.revealSourceKey('node:0');
      expect(pendingSignal!.aborted).to.equal(true);
      finish!();
      if (latest) expect(await latest).to.equal(true);
      else {
        if (retirement !== 'replacement') el.graphSource = replacement;
        if (retirement === 'disconnect') parent.appendChild(el);
        await ready(el, 'node:7');
        expect(await el.revealSourceKey('node:8')).to.equal(true);
      }
      await nextFrame();
      expect(el.shadowRoot!.activeElement?.getAttribute('data-source-key')).to.equal(latest ? 'node:0' : 'node:8');
      expect(el.sourcePageNumber).to.equal(latest ? 1 : 2);
      expect(el.selectedNodeIds).to.deep.equal([]);
      expect(el.shadowRoot!.querySelectorAll('[data-source-key="node:1"]').length).to.equal(0);
    } finally { finish?.(); }
  });
}

for (const unavailable of ['missing', 'disabled'] as const) {
  it(`does not focus a ${unavailable} keyboard destination and can navigate after recovery`, async () => {
    const source = provider(), query = source.records.query;
    let invalid = true;
    let attemptedUnavailablePage = false;
    source.records.query = async request => {
      const result = await query(request);
      if (request.pageNumber !== 2 || !invalid) return result;
      attemptedUnavailablePage = true;
      return { ...result, rows: unavailable === 'missing' ? [] : result.rows.map(row => ({ ...row,
        value: { kind: 'node' as const, value: { ...row.value.value, disabled: true } },
      })) };
    };
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${source} .sourcePageSize=${1}
      .strings=${{ graphSourceRecordsError: 'Records unavailable' }}></lr-flow-canvas>`);
    await ready(el);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:0"]')!);
    await sendKeys({ press: 'End' });
    await waitUntil(() => attemptedUnavailablePage && el.sourcePageNumber === (unavailable === 'missing' ? 2 : 1) &&
      el.shadowRoot!.querySelector('[part="source-navigator"]')?.getAttribute('aria-busy') === 'false');
    await nextFrame();
    expect(el.shadowRoot!.activeElement?.getAttribute('data-source-key') === 'node:1').to.equal(false);
    expect(el.selectedNodeIds).to.deep.equal([]);
    if (unavailable === 'missing') expect(el.shadowRoot!.textContent).to.include('Records unavailable');
    else expect(el.shadowRoot!.activeElement?.getAttribute('data-source-key')).to.equal('node:0');
    invalid = false;
    expect(await el.revealSourceKey('node:0')).to.equal(true);
    await sendKeys({ press: 'End' });
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-source-key') === 'node:1');
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:1"]')!.disabled).to.equal(false);
    expect(el.shadowRoot!.textContent).not.to.include('Records unavailable');
  });
}

it('ignores keyboard events from a retired records navigator', async () => {
  const source = provider(), replacement = provider(7), query = source.records.query;
  let queries = 0;
  source.records.query = async request => { queries++; return query(request); };
  const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${source} .sourcePageSize=${1}></lr-flow-canvas>`);
  await ready(el);
  const obsolete = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:0"]')!;
  const before = queries;
  el.graphSource = replacement;
  const event = new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true });
  obsolete.dispatchEvent(event);
  expect(event.defaultPrevented).to.equal(false);
  expect(queries).to.equal(before);
  await ready(el, 'node:7');
  expect(el.sourcePageNumber).to.equal(1);
  expect(el.selectedNodeIds).to.deep.equal([]);
});

it('bounds arrow navigation to the first and last source records and leaves unrelated keys alone', async () => {
  const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${provider()} .sourcePageSize=${1}></lr-flow-canvas>`);
  await ready(el);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:0"]')!);
  for (const [key, expected] of [['ArrowUp', 'node:0'], ['ArrowDown', 'node:1'], ['ArrowDown', 'node:1'], ['ArrowUp', 'node:0']] as const) {
    await sendKeys({ press: key });
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-source-key') === expected);
  }
  const event = new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true });
  el.shadowRoot!.activeElement!.dispatchEvent(event);
  expect(event.defaultPrevented).to.equal(false);
  expect(el.sourcePageNumber).to.equal(1);
  expect(el.selectedNodeIds).to.deep.equal([]);
});

it('preserves newer focus when a keyboard record request completes', async () => {
  const source = provider(), query = source.records.query;
  let finish: (() => void) | undefined;
  source.records.query = async (request) => {
    if (request.pageNumber === 2) await new Promise<void>((resolve) => { finish = resolve; });
    return query(request);
  };
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-flow-canvas .graphSource=${source} .sourcePageSize=${1}></lr-flow-canvas>
      <button type="button">Outside</button>
    </div>
  `);
  const el = wrapper.querySelector<LyraFlowCanvas>('lr-flow-canvas')!;
  const outside = wrapper.querySelector('button')!;
  try {
    await ready(el);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:0"]')!);
    await sendKeys({ press: 'End' });
    await waitUntil(() => Boolean(finish));
    await focusByKeyboard(outside);
    finish!();
    await ready(el, 'node:1');
    expect(document.activeElement === outside).to.equal(true);
  } finally {
    finish?.();
  }
});

it('restores the focused record when later pages contain only disabled records', async () => {
  const source = provider();
  const query = source.records.query;
  const visited: number[] = [];
  source.records.query = async (request) => {
    visited.push(request.pageNumber);
    const response = await query(request);
    return {
      ...response,
      rows: response.rows.map((row) => row.value.kind === 'node' && row.key !== 'node:0'
        ? { ...row, value: { ...row.value, value: { ...row.value.value, disabled: true } } }
        : row),
    };
  };
  const el = await fixture<LyraFlowCanvas>(html`
    <lr-flow-canvas .graphSource=${source} .sourcePageSize=${1}></lr-flow-canvas>
  `);
  const root = el.shadowRoot!;
  const record = () => root.querySelector<HTMLButtonElement>('[data-source-key="node:0"]');
  await waitUntil(() => record() !== null);
  const original = record()!;
  await focusByKeyboard(original);
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => visited.includes(2) && visited.at(-1) === 1 && record() !== null && root.activeElement === record());
  expect(visited.at(-1)).to.equal(1);
  expect(el.sourcePageNumber).to.equal(1);
  expect(el.selectedNodeIds).to.deep.equal([]);
});

it('lets only the current records retry recover a failed graph source', async () => {
  const failing = provider();
  const replacement = provider(7);
  const retryText = 'Retry records';
  let rejectReplacement = false;
  let newRequests = 0;
  failing.records.query = async () => { throw new Error('Temporary request failure'); };
  const query = replacement.records.query;
  replacement.records.query = async (request) => {
    newRequests++;
    if (rejectReplacement) throw new Error('Replacement temporarily unavailable');
    return query(request);
  };
  const canvas = await fixture<LyraFlowCanvas>(html`
    <lr-flow-canvas .graphSource=${failing}
      .strings=${{ graphSourceRecordsError: 'Records unavailable', retry: retryText }}></lr-flow-canvas>
  `);
  const retry = () => [...canvas.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="source-status"] button')]
    .find((button) => button.textContent === retryText);
  await waitUntil(() => Boolean(retry()), 'show the failing source retry');
  const stale = retry()!;
  canvas.graphSource = replacement;
  await ready(canvas, 'node:7');
  expect(retry() === undefined).to.equal(true);
  rejectReplacement = true;
  canvas.sourcePageNumber = 2;
  await waitUntil(() => Boolean(retry()), 'show a distinct retry for the replacement source');

  const current = retry()!;
  expect(stale.isConnected).to.equal(false);
  const requestsAtFailure = newRequests;
  rejectReplacement = false;
  stale.click();
  await canvas.updateComplete;
  await nextFrame();
  expect(newRequests, 'an obsolete retry cannot recover the current provider').to.equal(requestsAtFailure);

  await focusByKeyboard(current);
  await sendKeys({ press: 'Enter' });
  await ready(canvas, 'node:7');
  expect(newRequests).to.be.greaterThan(requestsAtFailure);
  expect(canvas.shadowRoot!.textContent).not.to.include('Records unavailable');
});

it('paints the source record option list with the themed surface', async () => {
  const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas data-lr-theme-scope style="--lr-color-surface: rgb(10, 20, 30); --lr-color-text: rgb(240, 241, 242)" .graphSource=${provider()}></lr-flow-canvas>`);
  await ready(el);
  const option = el.shadowRoot!.querySelector('[part="source-navigator"] select option')!;
  expect([getComputedStyle(option).backgroundColor, getComputedStyle(option).color]).to.deep.equal(['rgb(10, 20, 30)', 'rgb(240, 241, 242)']);
});

for (const action of ['page', 'size', 'none'] as const) {
  it(`a reveal that waits for the source code yields to a later paging assignment (${action})`, async () => {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    setFlowLazyBridgeLoadersForTest({ source: async () => { await held; return import('./flow-source-controller.js'); } });
    try {
      // `fixture()` would wait for the held code.
      const parent = await fixture<HTMLElement>(html`<div></div>`);
      const el = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
      el.sourcePageSize = 1;
      el.graphSource = provider();
      parent.append(el);
      await nextFrame();
      const revealed = el.revealSourceKey(action === 'none' ? 'node:1' : 'node:0');
      if (action === 'page') el.sourcePageNumber = 2;
      else if (action === 'size') el.sourcePageSize = 2;
      release();
      expect(await revealed).to.equal(action === 'none');
      await ready(el, action === 'size' ? 'node:0' : 'node:1');
      await nextFrame();
      expect(el.sourcePageNumber).to.equal(action === 'size' ? 1 : 2);
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['sourceKey']).to.equal(action === 'none' ? 'node:1' : undefined);
    } finally {
      setFlowLazyBridgeLoadersForTest();
    }
  });
}
