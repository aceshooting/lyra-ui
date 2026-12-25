import { hierarchyKey } from './hierarchy-source-controller.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { deepActiveElementIn } from './active-element.js';
import type { LyraHierarchySource, LyraHierarchyQuery, LyraHierarchyRow } from '../data-sources.js';
import type { LyraTree, LyraTreeNodeData } from '../components/data/tree/tree.class.js';
import type { LyraTraceTree, TraceTreeSource } from '../components/agent-tools/trace-tree/trace-tree.class.js';
import type { LyraJsonViewer, JsonViewerTreeSource } from '../components/utility/json-viewer/json-viewer.class.js';
import type { HierarchySourceController } from './hierarchy-source-controller.js';
import '../components/lr-tree.js';
import '../components/lr-trace-tree.js';
import '../components/lr-json-viewer.js';

type Source = LyraHierarchySource<LyraTreeNodeData, LyraHierarchyQuery>;
const row = (index: number): LyraHierarchyRow<LyraTreeNodeData> => ({ key: `n${index}`, value: { id: `n${index}`, label: `Node ${index}` },
  parentKey: null, level: 1, position: index + 1, setSize: 10, childCount: 0, selected: false, expanded: false });
function provider(): Source {
  return { revision: 1, async project(request) { return { state: 'initial', total: 10,
    rows: { count: 10, keyAt: index => `n${index}`, indexOfKey: (key: string | number) => Number(String(key).slice(1)), itemAt: row },
    ...(request.action.type === 'reveal' ? { focusIndex: Number(request.action.key.slice(1)) } : {}),
  }; } };
}
const ready = (el: LyraTree) => waitUntil(() => Boolean(el.shadowRoot!.querySelector('[data-source-key="n0"]')));

it('revokes stale projections synchronously on replacement, disconnect, and adoption', async () => {
  let release!: () => void;
  let signal: AbortSignal | undefined;
  const old = provider();
  const project = old.project;
  old.project = async request => { signal = request.signal; await new Promise<void>(resolve => { release = resolve; }); return project(request); };
  const el = await fixture<LyraTree>(html`<lr-tree label="Authority" .treeSource=${old}></lr-tree>`);
  await waitUntil(() => Boolean(signal));
  el.treeSource = provider();
  expect(signal!.aborted).to.equal(true);
  release();
  await ready(el);
  const parent = el.parentNode!;
  el.remove();
  parent.appendChild(el);
  await ready(el);
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const target = frame.contentDocument!;
  target.body.appendChild(target.adoptNode(el));
  await el.updateComplete;
  await ready(el);
  expect(el.ownerDocument === target).to.equal(true);
  expect(await el.revealSourceKey('n9')).to.equal(true);
  expect(deepActiveElementIn(target)?.getAttribute('data-source-key')).to.equal('n9');
  el.remove();
});

it('does not steal externally transferred focus after a deferred reveal', async () => {
  const source = provider();
  const project = source.project;
  let release!: () => void;
  source.project = async request => {
    if (request.action.type === 'reveal') await new Promise<void>(resolve => { release = resolve; });
    return project(request);
  };
  const container = await fixture<HTMLDivElement>(html`<div><lr-tree label="Focus" .treeSource=${source}></lr-tree><button>Outside</button></div>`);
  const el = container.querySelector<LyraTree>('lr-tree')!;
  await ready(el);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!);
  const pending = el.revealSourceKey('n9');
  await waitUntil(() => Boolean(release));
  const outside = container.querySelector('button')!;
  await focusByKeyboard(outside);
  release();
  expect(await pending).to.equal(false);
  expect(deepActiveElementIn(document) === outside).to.equal(true);
});

it('rejects invalid row descriptors and missing key lookup without traversing a fallback model', async () => {
  let getters = 0;
  const source = provider();
  const project = source.project;
  source.project = async request => {
    const projection = await project(request);
    return { ...projection, rows: { count: 10, keyAt: index => `n${index}`, indexOfKey: (key: string | number) => Number(String(key).slice(1)),
      itemAt(index) { const value = row(index); Object.defineProperty(value, 'level', { get() { getters++; return 1; } }); return value; },
    } };
  };
  const el = await fixture<LyraTree>(html`<lr-tree label="Validation" .treeSource=${source}></lr-tree>`);
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));
  expect(getters).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part~="source-row"]').length).to.equal(0);
  const missing = provider();
  const normal = missing.project;
  missing.project = async request => { const result = await normal(request); delete (result.rows as { indexOfKey?: unknown }).indexOfKey; return result; };
  el.treeSource = missing;
  await waitUntil(() => el.shadowRoot!.querySelector('[part~="source-error"]')?.textContent?.includes('Unable to load tree data.') === true);
});

it('preserves a reentrant replacement started by a provider callback', async () => {
  let el!: LyraTree;
  const next = provider();
  const old = provider();
  const project = old.project;
  old.project = async request => { el.treeSource = next; return project(request); };
  el = await fixture<LyraTree>(html`<lr-tree label="Reentrant"></lr-tree>`);
  el.treeSource = old;
  await ready(el);
  expect(el.treeSource === next).to.equal(true);
  expect(await el.revealSourceKey('n9')).to.equal(true);
});

it('rejects oversized opaque state instead of retaining unbounded projection metadata', async () => {
  const source = provider();
  const project = source.project;
  source.project = async request => ({ ...await project(request), state: 'x'.repeat(65_537) });
  const el = await fixture<LyraTree>(html`<lr-tree label="Bounded state" .treeSource=${source}></lr-tree>`);
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));
  expect(el.shadowRoot!.querySelectorAll('[part~="source-row"]').length).to.equal(0);
});

it('repairs an owned focused key removed by a source replacement without a global scan', async () => {
  const el = await fixture<LyraTree>(html`<lr-tree label="Shrinking source" .treeSource=${provider()}></lr-tree>`);
  await ready(el);
  expect(await el.revealSourceKey('n9')).to.equal(true);
  const next = provider();
  const project = next.project;
  next.project = async request => { const result = await project(request); return { ...result, total: 2, rows: { ...result.rows, count: 2 } }; };
  el.treeSource = next;
  await waitUntil(() => deepActiveElementIn(document)?.getAttribute('data-source-key') === 'n0');
  expect(el.shadowRoot!.querySelectorAll('[data-source-key="n9"]').length).to.equal(0);
});


it('rejects an oversized identity before trimming its contents', () => {
  const trim = String.prototype.trim;
  let oversizedTrims = 0;
  String.prototype.trim = function (this: string): string {
    if (this.length > 65_536) oversizedTrims++;
    return trim.call(this);
  };
  try { expect(() => hierarchyKey(' '.repeat(1_000_000))).to.throw(); }
  finally { String.prototype.trim = trim; }
  expect(oversizedTrims).to.equal(0);
});

it('rejects a source row that names itself as its logical parent', async () => {
  const source = provider();
  source.project = async () => ({ state: 'self-parent', total: 1, rows: {
    count: 1, keyAt: () => 'n0', indexOfKey: (key: string) => key === 'n0' ? 0 : -1,
    itemAt: () => ({ ...row(0), parentKey: 'n0', setSize: 1 }),
  } });
  const el = await fixture<LyraTree>(html`<lr-tree label="Validation" .treeSource=${source}></lr-tree>`);
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));
  expect(el.shadowRoot!.querySelectorAll('[part~="source-row"]').length).to.equal(0);
});

for (const retirement of ['replacement', 'disconnect', 'new reveal'] as const) {
  it(`cancels hierarchy navigation after ${retirement} during virtual scrolling and accepts a fresh reveal`, async () => {
    const el = await fixture<LyraTree>(html`<lr-tree label="Navigation" .treeSource=${provider()}></lr-tree>`);
    await ready(el);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!);
    const parent = el.parentNode!;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const scroll = list.scrollToIndex;
    const rows: number[] = [];
    const selections: unknown[] = [];
    el.addEventListener('lr-source-selection-change', event => selections.push(event.detail));
    let retired = false;
    let latest: Promise<boolean> | undefined;
    list.scrollToIndex = function (...args: Parameters<typeof scroll>) {
      rows.push(args[0]);
      scroll.apply(this, args);
      if (args[0] !== 9 || retired) return;
      retired = true;
      if (retirement === 'replacement') el.treeSource = provider();
      else if (retirement === 'disconnect') el.remove();
      else latest = el.revealSourceKey('n0');
    };
    try {
      expect(await el.revealSourceKey('n9')).to.equal(false);
      expect(retired).to.equal(true);
      expect(rows.filter(index => index === 9).length).to.equal(1);
      expect(selections).to.deep.equal([]);
      if (latest) expect(await latest).to.equal(true);
    } finally { list.scrollToIndex = scroll; }
    if (retirement === 'disconnect') parent.appendChild(el);
    await ready(el);
    expect(await el.revealSourceKey('n1')).to.equal(true);
    expect(deepActiveElementIn(document)?.getAttribute('data-source-key')).to.equal('n1');
    expect(selections).to.deep.equal([]);
  });
}

for (const retirement of ['replacement', 'disconnect'] as const) {
  it(`does not finish obsolete hierarchy navigation after focus causes ${retirement}`, async () => {
    const el = await fixture<LyraTree>(html`<lr-tree label="Focus ownership" .treeSource=${provider()}></lr-tree>`);
    await ready(el);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!);
    const parent = el.parentNode!;
    let retired = false;
    const retire = (event: Event): void => {
      if (retired || !event.composedPath().some(node => node instanceof HTMLElement && node.getAttribute('data-source-key') === 'n9')) return;
      retired = true;
      if (retirement === 'replacement') el.treeSource = provider();
      else el.remove();
    };
    el.shadowRoot!.addEventListener('focusin', retire);
    try {
      const revealed = await el.revealSourceKey('n9');
      expect(retired).to.equal(true);
      expect(revealed).to.equal(false);
    } finally { el.shadowRoot!.removeEventListener('focusin', retire); }
    if (retirement === 'disconnect') parent.appendChild(el);
    await ready(el);
    expect(await el.revealSourceKey('n1')).to.equal(true);
    expect(deepActiveElementIn(document)?.getAttribute('data-source-key')).to.equal('n1');
  });
}

it('refuses to focus a disabled reveal target and accepts it after a provider replacement enables it', async () => {
  const disabled = provider();
  const project = disabled.project;
  disabled.project = async request => {
    const result = await project(request);
    return { ...result, rows: { ...result.rows, itemAt: (index: number) => ({ ...row(index), disabled: index === 9 }) } };
  };
  const el = await fixture<LyraTree>(html`<lr-tree label="Disabled reveal" .treeSource=${disabled}></lr-tree>`);
  await ready(el);
  const root = el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!;
  await focusByKeyboard(root);
  let selections = 0;
  el.addEventListener('lr-source-selection-change', () => { selections++; });
  expect(await el.revealSourceKey('n9')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[data-source-key="n9"]')?.getAttribute('aria-disabled')).to.equal('true');
  expect(deepActiveElementIn(document) === root).to.equal(true);
  expect(selections).to.equal(0);
  el.treeSource = provider();
  await ready(el);
  expect(await el.revealSourceKey('n9')).to.equal(true);
  expect(deepActiveElementIn(document)?.getAttribute('data-source-key')).to.equal('n9');
  expect(el.shadowRoot!.querySelector('[data-source-key="n9"]')?.getAttribute('aria-disabled')).to.equal('false');
  expect(selections).to.equal(0);
});

it('leaves composing and modified keys to the browser', async () => {
  const el = await fixture<LyraTree>(html`<lr-tree label="Keys" .treeSource=${provider()}></lr-tree>`);
  await ready(el);
  const rowElement = el.shadowRoot!.querySelector<HTMLElement>('[data-source-key="n0"]')!;
  for (const init of [{ isComposing: true }, { ctrlKey: true }]) {
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true, ...init });
    rowElement.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
  }
  const plain = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true });
  rowElement.dispatchEvent(plain);
  expect(plain.defaultPrevented).to.equal(true);
});

it('keeps focus on the row while a focused source toggle waits for its projection', async () => {
  let release!: () => void;
  const source = provider();
  source.project = async request => {
    if (request.action.type === 'toggle') await new Promise<void>(resolve => { release = resolve; });
    return { state: 'branch', total: 1, rows: {
      count: 1, keyAt: () => 'n0', indexOfKey: () => 0,
      itemAt: () => ({ ...row(0), childCount: 1, setSize: 1 }),
    } };
  };
  const el = await fixture<LyraTree>(html`<lr-tree label="Branches" .treeSource=${source}></lr-tree>`);
  await ready(el);
  const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-toggle"]')!;
  await focusByKeyboard(toggle);
  toggle.click();
  try {
    await waitUntil(() => toggle.disabled && deepActiveElementIn(document)?.getAttribute('data-source-key') === 'n0');
  } finally {
    release();
  }
});

it('navigates to the last enabled row when animation frames are suspended in a background document', async () => {
  const source = provider();
  const project = source.project;
  source.project = async request => {
    const result = await project(request);
    return { ...result, rows: { ...result.rows, itemAt: (index: number) => ({ ...row(index), disabled: index === 9 }) } };
  };
  const el = await fixture<LyraTree>(html`<lr-tree label="Background navigation" .treeSource=${source}></lr-tree>`);
  await ready(el);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[data-source-key="n0"]')!);
  const ownHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
  Object.defineProperty(document, 'hidden', { value: true, configurable: true });
  try {
    await sendKeys({ press: 'End' });
    await waitUntil(() => deepActiveElementIn(document)?.getAttribute('data-source-key') === 'n8');
    expect(el.shadowRoot!.querySelector('[data-source-key="n8"]')?.getAttribute('tabindex')).to.equal('0');
  } finally {
    if (ownHidden) Object.defineProperty(document, 'hidden', ownHidden);
    else Reflect.deleteProperty(document, 'hidden');
  }
});

it('preserves external focus when reveal or navigate runs with focus: false, while updating active row state', async () => {
  const container = await fixture<HTMLDivElement>(html`<div><input id="outside" /><lr-tree label="Silent reveal" .treeSource=${provider()}></lr-tree></div>`);
  const outside = container.querySelector<HTMLInputElement>('#outside')!;
  const el = container.querySelector<LyraTree>('lr-tree')!;
  await ready(el);
  await focusByKeyboard(outside);
  expect(deepActiveElementIn(document)?.id).to.equal('outside');

  const control = (el as unknown as { hierarchy: HierarchySourceController<LyraTreeNodeData> }).hierarchy;
  expect(await control.reveal('n9', { focus: false })).to.equal(true);
  expect(deepActiveElementIn(document)?.id).to.equal('outside');
  expect(control.activeIndex).to.equal(9);
  expect(control.activeKey).to.equal('n9');
  expect(el.shadowRoot!.querySelector('[data-source-key="n9"]')?.getAttribute('tabindex')).to.equal('0');

  expect(await control.navigate(2, 0, outside, { focus: false })).to.equal(true);
  expect(deepActiveElementIn(document)?.id).to.equal('outside');
  expect(control.activeIndex).to.equal(2);
  expect(control.activeKey).to.equal('n2');
  expect(el.shadowRoot!.querySelector('[data-source-key="n2"]')?.getAttribute('tabindex')).to.equal('0');

  // Explicit revealSourceKey() still moves focus by default.
  expect(await el.revealSourceKey('n7')).to.equal(true);
  expect(deepActiveElementIn(document)?.getAttribute('data-source-key')).to.equal('n7');

  // When focus is already inside the host shadow root, focus: false follows the revealed row.
  expect(await control.reveal('n4', { focus: false })).to.equal(true);
  expect(deepActiveElementIn(document)?.getAttribute('data-source-key')).to.equal('n4');
});

it('preserves external focus when trace-tree activeSpanId and json-viewer search reveal rows', async () => {
  const traceSource: TraceTreeSource = {
    revision: 1,
    async project(request) {
      const index = request.action.type === 'reveal' ? Number(request.action.key.slice(4)) : undefined;
      return {
        state: 'trace',
        total: 10,
        summary: { startMs: 0, endMs: 100 },
        rows: {
          count: 10,
          keyAt: (i) => `span${i}`,
          indexOfKey: (key: string | number) => Number(String(key).slice(4)),
          itemAt: (i) => ({
            key: `span${i}`,
            value: { id: `span${i}`, name: `Span ${i}`, kind: 'tool', status: 'success', startMs: i * 10, endMs: i * 10 + 5 },
            parentKey: null,
            level: 1,
            position: i + 1,
            setSize: 10,
            childCount: 0,
            expanded: false,
            selected: false,
          }),
        },
        ...(index !== undefined ? { focusIndex: index } : {}),
      };
    },
  };
  const jsonSource: JsonViewerTreeSource = {
    revision: 1,
    async project(request) {
      const index = request.action.type === 'reveal' ? Number(request.action.key.slice(1)) : undefined;
      return {
        state: 'json',
        total: 10,
        rows: {
          count: 10,
          keyAt: (i) => `k${i}`,
          indexOfKey: (key: string | number) => Number(String(key).slice(1)),
          itemAt: (i) => ({
            key: `k${i}`,
            value: { name: `field${i}`, path: `k${i}`, kind: 'scalar', value: `value ${i}` },
            parentKey: null,
            level: 1,
            position: i + 1,
            setSize: 10,
            childCount: 0,
            expanded: false,
            selected: false,
          }),
        },
        ...(index !== undefined ? { focusIndex: index } : {}),
      };
    },
    async search() {
      return { hits: [{ key: 'k8' }, { key: 'k9' }], total: 2, exhaustive: true };
    },
  };
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <input id="search-box" />
    <lr-trace-tree .treeSource=${traceSource}></lr-trace-tree>
    <lr-json-viewer .treeSource=${jsonSource}></lr-json-viewer>
  </div>`);
  const input = wrapper.querySelector<HTMLInputElement>('#search-box')!;
  const trace = wrapper.querySelector<LyraTraceTree>('lr-trace-tree')!;
  const json = wrapper.querySelector<LyraJsonViewer>('lr-json-viewer')!;
  await waitUntil(() => Boolean(trace.shadowRoot!.querySelector('[data-source-key="span0"]')));
  await waitUntil(() => Boolean(json.shadowRoot!.querySelector('[data-source-key="k0"]')));

  await focusByKeyboard(input);
  trace.activeSpanId = 'span9';
  await waitUntil(() => trace.shadowRoot!.querySelector('[data-source-key="span9"]')?.getAttribute('tabindex') === '0');
  expect(deepActiveElementIn(document)?.id).to.equal('search-box');

  expect(await json.runSearch('value')).to.equal(2);
  expect(await json.searchNext()).to.equal(true);
  expect(json.shadowRoot!.querySelector('[data-source-key="k8"]')?.getAttribute('tabindex')).to.equal('0');
  expect(deepActiveElementIn(document)?.id).to.equal('search-box');
});

it('refuses an invalid reveal key and jumps to the last row on End', async () => {
  const el = await fixture<LyraTree>(html`<lr-tree label="Edges" .treeSource=${provider()}></lr-tree>`);
  await ready(el);
  expect(await el.revealSourceKey('')).to.equal(false);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[data-source-key="n0"]')!);
  await sendKeys({ press: 'End' });
  await waitUntil(() => deepActiveElementIn(document)?.getAttribute('data-source-key') === 'n9');
});

it('answers false for a key that names no row', async () => {
  const el = await fixture<LyraTree>(html`<lr-tree label="Keys" .treeSource=${provider()}></lr-tree>`);
  await ready(el);
  for (const key of ['', 7 as never]) expect(await el.revealSourceKey(key)).to.equal(false);
});

it('leaves focus alone when a tree is removed right after a branch opens', async () => {
  const source = provider();
  const project = source.project;
  source.project = async request => {
    const page = await project(request);
    return { ...page, rows: { ...page.rows, itemAt: index => ({ ...row(index), childCount: 1, expanded: request.action.type === 'toggle' }) } };
  };
  const el = await fixture<LyraTree>(html`<lr-tree label="Branches" .treeSource=${source}></lr-tree>`);
  await ready(el);
  const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="source-toggle"]')!;
  toggle.focus();
  const observer = new MutationObserver(() => { el.remove(); });
  observer.observe(el.shadowRoot!, { subtree: true, childList: true, attributes: true });
  toggle.click();
  await waitUntil(() => !el.isConnected);
  observer.disconnect();
  await el.updateComplete;
  expect(document.activeElement === document.body).to.equal(true);
});
