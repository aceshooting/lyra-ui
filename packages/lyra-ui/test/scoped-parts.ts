import { expect, waitUntil } from '@open-wc/testing';
import { createWidgetDocument } from '../src/internal/widget-document.js';
import { ignoreResizeObserverLoopErrors } from './resize-observer-noise.js';
import { fakeDocument, installFakeLoader } from './pdf-viewer-fixtures.js';
import { COMPONENTS } from './component-sample-data.js';
import { DATA_COMPONENTS } from './data-component-sample-data.js';
import { COMPONENT_LOADERS } from '../src/internal/component-loaders.generated.js';
import { scopedDefinitionClosures } from '../src/internal/scoped-definitions.generated.js';
import { setFlagUrlResolver } from '../src/components/media/flag/flag-url-resolver.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../src/internal/localization.js';
import { createScopedRegistry, type LyraScopedElementConstructor, type LyraScopedRegistry } from '../src/utilities/scoped-registry.js';

type Element_ = HTMLElement & { updateComplete: Promise<unknown>; requestUpdate(): void };
interface Sample { attrs?: string; body?: string; props?: Record<string, unknown>; prepare?: (el: Element) => void; act?: (el: Element_) => unknown }

ignoreResizeObserverLoopErrors('many components render, change and leave within a few frames');
registerLyraLocale('ar', LYRA_DEFAULT_STRINGS);
setFlagUrlResolver(async () => 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E');

const loaders = COMPONENT_LOADERS as Readonly<Record<string, () => Promise<CustomElementConstructor>>>;
const rows = ['a', 'b', 'c'].map((id) => ({ id, label: `Row ${id}`, name: `Row ${id}`, text: `Text ${id}` }));
const many = Array.from({ length: 600 }, (_, i) => ({ id: `r${i}`, label: `Row ${i}`, name: `Row ${i}`, text: `Text ${i}`, title: `Row ${i}` }));
const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')}`;
const click = (selector: string) => (el: Element_): void => { el.shadowRoot!.querySelector<HTMLElement>(selector)!.click(); };

/** Leaves the next request unanswered, so that its component keeps showing that it loads. */
function holdNextFetch(el: Element): void {
  const view = el.ownerDocument.defaultView!;
  const send = view.fetch;
  view.fetch = () => { view.fetch = send; return new Promise<Response>(() => {}); };
}

async function openCustomPeriod(el: Element_): Promise<void> {
  Reflect.set(el, 'open', true);
  await el.updateComplete;
  click('[data-granularity="custom"]')(el);
}

/** Parts that a component imports in its class module, or at once in its registration module, instead of on demand. */
const IMPORTED_PARTS: Record<string, readonly string[]> = {
  'lr-context-inspector': ['lr-context-meter', 'lr-copy-button', 'lr-export-button'],
  'lr-entity-dossier': ['lr-empty', 'lr-entity-card', 'lr-neighbor-list', 'lr-tab-group', 'lr-tab', 'lr-tab-panel'],
  'lr-knowledge-base-admin': ['lr-knowledge-base'],
  'lr-phone-input': ['lr-flag'],
  'lr-tool-timeline': ['lr-tool-result-view', 'lr-tool-approval-dialog'],
  'lr-eval-run': ['lr-markdown', 'lr-code-block', 'lr-grounding-summary', 'lr-tool-timeline'],
  'lr-knowledge-graph-explorer': ['lr-path-strip', 'lr-entity-card', 'lr-neighbor-list'],
};

/** Data that makes a component use its parts, where the general samples do not. */
const SAMPLES: Record<string, Sample> = {
  'lr-attachment-trigger': { props: { capabilities: ['files', 'camera'] }, act: click('[part="menu-trigger"]') },
  'lr-condition-builder': { props: { fields: [{ name: 'age', label: 'Age', type: 'number' }, { name: 'day', label: 'Day', type: 'date' }], value: { combinator: 'and', conditions: [{ id: 'x', field: 'age', operator: 'eq', value: 1 }, { id: 'y', field: 'day', operator: 'eq', value: '2026-02-03' }] } } },
  'lr-dashboard-grid': { props: { layout: [{ cellId: 'a', x: 0, y: 0, w: 1, h: 1, label: 'A', widget: createWidgetDocument({ type: 'text', id: 't', children: ['Text'] }) }] } },
  'lr-description-list': { props: { items: [{ id: 'a', label: 'A', value: 'B', icon: 'check' }] } },
  'lr-flow-canvas': { props: { nodes: [], edges: [] } },
  'lr-ingestion-queue': { attrs: 'virtualize-at="1"', props: { items: rows.map((row) => ({ id: row.id, document: { id: row.id, name: row.name }, stage: 'queued' })) } },
  'lr-message-actions': { props: { copyText: 'text', controls: ['copy', 'feedback'] } },
  'lr-period-picker': { attrs: 'value="month:2026-02"', act: openCustomPeriod },
  'lr-prompt-input': { props: { modelCatalog: [{ id: 'p', label: 'P', models: rows }], sources: rows, attachments: rows } },
  'lr-suggestion-chips': { props: { suggestions: [{ suggestionId: 'a', label: 'A', iconName: 'check' }] } },
  'lr-tab-group': { attrs: 'overflow="drawer" mobile-breakpoint="400px" aria-label="Sections" style="display:block;inline-size:300px"', body: '<lr-tab panel="one">One</lr-tab><lr-tab panel="two">Two</lr-tab><lr-tab-panel name="one">First</lr-tab-panel><lr-tab-panel name="two">Second</lr-tab-panel>' },
  'lr-table': { attrs: 'aria-label="Rows"', props: { rows: [], columns: [{ key: 'name', label: 'Name' }] } },
  'lr-chunk-inspector': { attrs: 'virtualize-at="1"', props: { chunks: rows.map((row) => ({ ...row, score: 0.5 })) } },
  'lr-data-grid': { attrs: 'label="Rows" paginate', props: { rowKey: 'id', data: [], columns: [{ field: 'name', label: 'Name' }] } },
  'lr-date-input': { attrs: 'label="Date" value="2026-02-03" open' },
  'lr-date-picker': { attrs: 'mode="range" with-time value="2026-02-03/2026-02-05"' },
  'lr-env-list': { props: { entries: [] } },
  'lr-histogram': { attrs: 'renderer="builtin" label="Chart"', props: { values: [1, 2, 2, 3, 8] } },
  'lr-image-editor': { attrs: 'locale="ar-EG" alt="Photo"', props: { src: picture } },
  'lr-markdown-editor': { attrs: 'label="Text" value="a" mode="preview"' },
  'lr-memory-panel': { props: { shortTerm: rows, longTerm: rows }, act: click('[part="forget-all-button"]') },
  'lr-pagination': { attrs: 'locale="ar-EG" total="90" page-size="10" page="2" format="compact"' },
  'lr-todo-list': { props: { items: [{ id: 'a', text: 'A', iconName: 'check', icon: 'check' }] } },
  'lr-activity-feed': { props: { entries: many.map((row, i) => ({ id: row.id, text: row.text, timestamp: i })), virtualizeAt: 10, expanded: true } },
  'lr-agent-eval-dashboard': { props: { metrics: [{ id: 'm', label: 'M' }], metricId: 'm', runs: rows.map((row) => ({ id: row.id, label: row.label, metrics: { m: 0.5 } })) } },
  'lr-agent-run': {},
  'lr-agent-workspace': {},
  'lr-approval-queue': { attrs: 'open', props: { requests: [{ id: 'a', toolName: 'search', args: {} }], selectedInvocationId: 'a' } },
  'lr-confirm-bar': { attrs: 'tool-name="search"', props: { args: { a: 1 } } },
  'lr-context-inspector': { props: { total: 10, segments: rows.map((row) => ({ id: row.id, label: row.label, value: 2 })) } },
  'lr-document-compare': { props: { view: 'side-by-side', oldVersion: { id: 'a', name: 'a.txt', text: 'a' }, newVersion: { id: 'b', name: 'b.txt', text: 'b' } } },
  'lr-document-preview': { attrs: 'zoomable status="ready" filename="a.svg" mime-type="image/svg+xml"', props: { src: picture } },
  'lr-document-viewer': { attrs: 'open name="a.txt" mime-type="text/plain" src="data:text/plain,a"' },
  'lr-entity-card': {},
  'lr-eval-dataset': { attrs: 'searchable', props: { examples: rows.map((row) => ({ id: row.id, input: row.text, tags: ['x'] })) } },
  'lr-eval-result': { props: { rubricKeys: [{ key: 'a', label: 'A', type: 'text' }], selectedRunId: 'a', baselineRunId: 'b', runs: rows.map((row) => ({ id: row.id, label: row.label, input: 'q', output: row.text })) } },
  'lr-eval-run': { props: { examples: [{ id: 'a', input: { text: '**Hello**' }, output: { text: 'a = 1', format: 'code' }, status: { kind: 'complete' } }] }, act: click('[part="example"] summary, lr-details') },
  'lr-geojson-viewer': { attrs: 'src="/held.geojson"', prepare: holdNextFetch },
  'lr-grounding-summary': {},
  'lr-knowledge-base-admin': {},
  'lr-knowledge-base': { props: { sources: rows } },
  'lr-map': {},
  'lr-notebook-viewer': { props: { notebook: { nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [{ cell_type: 'markdown', id: 'm', source: '# A', metadata: {} }, { cell_type: 'code', id: 'c', source: 'a = 1', metadata: {}, outputs: [], execution_count: 1 }] } } },
  'lr-pdf-viewer': { attrs: 'src="data:application/pdf,x" max-height="300px"', prepare: (el) => installFakeLoader(el as Parameters<typeof installFakeLoader>[0], fakeDocument(2)) },
  'lr-policy-summary': { props: { decisions: [{ id: 'a', category: 'permission', label: 'Search', state: 'deny', explanation: 'No', detail: 'Rule 1' }] } },
  'lr-provenance-panel': {},
  'lr-retrieval-search': { attrs: 'loading', props: { filters: { kind: 'a' } } },
  'lr-spreadsheet-viewer': { props: { workbook: { sheets: [{ name: 'A', rows: [['a', 'b']] }, { name: 'B', rows: [['c']] }] } } },
  'lr-streaming-text': { attrs: 'content-mode="markdown"', props: { content: '**Hello**' } },
  'lr-streaming-text-core': { attrs: 'content-mode="markdown"', props: { content: '**Hello**' } },
  'lr-test-results': { props: { dataSource: { revision: 1, query: async () => ({ revision: 1, items: [], total: 0 }), lookup: async () => [], locate: async () => null } } },
  'lr-tool-approval-dialog': { attrs: 'open tool-name="search"', props: { args: { a: 1 } } },
  'lr-tool-call-block': { attrs: 'expanded name="search" call-id="a" status="complete"', props: { args: { a: 1 }, result: { b: 2 } } },
  'lr-tool-param-form': { props: { schema: { type: 'object', properties: { a: { type: 'string', enum: ['x', 'y'] }, b: { type: 'number' } } } } },
  'lr-tool-result-view': { attrs: 'copyable tool-name="search" status="complete"', props: { result: { a: 1 } } },
  'lr-tool-timeline': { props: { entries: [{ id: 'a', name: 'search', args: { a: 1 }, status: 'pending', needsApproval: true }] } },
  'lr-widget-renderer': { props: { document: createWidgetDocument({ type: 'stat', id: 's', props: { label: 'A', value: '1' } }) } },
  'lr-phone-input': { attrs: 'label="Phone" flags default-country="LU"', props: { countries: [{ code: 'LU', callingCode: '352' }] } },
  'lr-knowledge-graph-explorer': { props: { nodes: rows, edges: [{ source: 'a', target: 'b' }], path: ['a', 'b'], selectedNodeId: 'a' } },
};

const sampleOf = (tag: string): Sample => SAMPLES[tag] ?? COMPONENTS[tag] ?? DATA_COMPONENTS[tag] ?? {};

/** Every component whose registration module lists parts that load on demand, with those parts. The
 *  modules are read as text, because importing them would register everything for the page. */
export async function componentsWithParts(): Promise<[string, readonly string[]][]> {
  const found: [string, readonly string[]][] = [];
  // One request at a time: hundreds at once hold up the test files that run beside this one.
  for (const tag of Object.keys(loaders)) {
    const response = await fetch(new URL(`../src/components/${tag}.ts`, import.meta.url));
    const text = response.ok ? await response.text() : '';
    const listed = text.includes('defineLazyChildren(') ? [...text.matchAll(/import\(["']\.\/(lr-[\w-]+)\./g)].map((match) => match[1]!) : [];
    const parts = [...new Set([...listed, ...(IMPORTED_PARTS[tag] ?? [])])];
    if (parts.length > 0) found.push([tag, parts]);
  }
  return found;
}

async function classes(tags: Iterable<string>): Promise<Record<string, LyraScopedElementConstructor>> {
  return Object.fromEntries(await Promise.all([...tags].map(async (tag) => [tag, await loaders[tag]!()]))) as Record<string, LyraScopedElementConstructor>;
}

export interface ScopedSample { el: Element_; scope: LyraScopedRegistry<any>; first: readonly string[]; errors: string[]; remove(): void }

/** Puts `el` with the data of `sample` into `root`, whose `host` then joins the page. Returns the
 *  undefined parts of its first render, some of which only show that something loads. */
async function show(el: Element_, { attrs = '', body = '', props = {}, prepare, act }: Sample, host: HTMLElement, root: ParentNode): Promise<string[]> {
  const owner = host.ownerDocument;
  const source = owner.createElement('div');
  source.innerHTML = `<i ${attrs}></i>`;
  for (const { name, value } of source.firstElementChild!.attributes) el.setAttribute(name, value);
  root.append(el);
  el.innerHTML = body;
  prepare?.(el);
  Object.assign(el, props);
  owner.body.append(host);
  await el.updateComplete;
  const first = undefinedParts(el);
  await rendered(el);
  await act?.(el);
  if (act) await rendered(el);
  return first;
}

/** Every other tag that `tag` needs in a scope. */
const partsOf = (tag: string): readonly string[] => scopedDefinitionClosures[tag] ?? [];
const definitionsOf = (tag: string): readonly string[] => [tag, ...partsOf(tag)];

/** Mounts the sample of `tag` in a scope that has all it needs except `parts`. */
export async function mountWithoutParts(tag: string, parts: readonly string[], owner: Document = document): Promise<ScopedSample> {
  const sample = sampleOf(tag);
  const needed = new Set(definitionsOf(tag));
  for (const [, child] of (sample.body ?? '').matchAll(/<(lr-[\w-]+)/g)) for (const name of definitionsOf(child!)) needed.add(name);
  for (const part of parts) needed.delete(part);
  needed.add(tag);
  const scope = createScopedRegistry(await classes(needed), { document: owner });
  const errors: string[] = [];
  const report = console.error;
  console.error = (...args: unknown[]) => void errors.push(args.map(String).join(' '));
  const host = owner.createElement('div');
  const el = scope.createElement(tag) as unknown as Element_;
  const first = await show(el, sample, host, scope.attachShadow(host));
  return { el, scope, first, errors, remove: () => { console.error = report; host.remove(); } };
}

/** With nothing but its own class in the scope, the component still renders and names what it lacks. */
export async function expectRendersAlone(tag: string): Promise<void> {
  const { el, errors, remove } = await mountWithoutParts(tag, partsOf(tag));
  try {
    expect(el.shadowRoot!.childElementCount, 'it renders').to.be.greaterThan(0);
    const lacking = [...new Set([...el.shadowRoot!.querySelectorAll(':not(:defined)')].map((child) => child.localName))];
    await waitUntil(() => lacking.every((name) => errors.some((text) => text.includes(`<${tag}> needs <${name}>`))), `reported: ${lacking.join()} in ${errors.join('; ')}`);
  } finally {
    remove();
  }
}

/** The mounted sample of `tag` keeps rendering when the frame that holds it is removed. */
export async function expectSurvivesFrameRemoval(tag: string, mount: (page: Document) => Promise<{ el: Element_; remove(): void }>): Promise<void> {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const { el, remove } = await mount(frame.contentDocument!);
    try {
      frame.remove();
      el.requestUpdate();
      await rendered(el);
      expect(el.shadowRoot!.childElementCount, tag).to.be.greaterThan(0);
    } finally {
      remove();
    }
  } finally {
    frame.remove();
  }
}

/** Mounts the sample of `tag`, an element of this page, in `owner`. */
export async function mountPageElement(tag: string, owner: Document): Promise<{ el: Element_; remove(): void }> {
  const el = document.createElement(tag) as Element_;
  const host = owner.createElement('div');
  await show(el, sampleOf(tag), host, host);
  return { el, remove: () => host.remove() };
}

export async function rendered(el: Element_): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await el.updateComplete;
    await new Promise((resolve) => { setTimeout(resolve); });
  }
}

function* renderedBy(root: Element): Generator<Element> {
  for (const child of [...(root.shadowRoot?.querySelectorAll('*') ?? []), ...root.querySelectorAll('*')]) {
    yield child;
    if (child.shadowRoot) yield* renderedBy(child);
  }
}

/** The library elements that `el` rendered, at any depth, and that have no definition. */
export const undefinedParts = (el: Element): string[] =>
  [...new Set([...renderedBy(el)].filter((child) => child.matches(':not(:defined)')).map((child) => child.localName))].sort();

/** The component shows what it can, names what it lacks, and uses the parts once the scope has them. */
export async function expectWorksWithoutParts(tag: string, parts: readonly string[], owner?: Document): Promise<void> {
  const sample = await mountWithoutParts(tag, parts, owner);
  const { el, scope, errors } = sample;
  try {
    expect(el.shadowRoot!.childElementCount, 'it renders').to.be.greaterThan(0);
    await waitUntil(() => sample.first.length > 0 || undefinedParts(el).length > 0 || /could not be|error|failed/i.test(el.shadowRoot!.textContent!),
      `the sample uses a part, or says that it cannot: ${el.shadowRoot!.textContent!.trim().slice(0, 80)}`, { timeout: 4000 });
    const lacking = undefinedParts(el);
    expect(lacking.filter((name) => !parts.includes(name)), 'only the missing parts are undefined').to.deep.equal([]);
    await waitUntil(() => lacking.every((name) => errors.some((text) => text.includes(` needs <${name}>`))), `reported: ${lacking.join()} in ${errors.join('; ')}`);
    expect(new Set(errors).size, 'each is reported once').to.equal(errors.length);

    for (const [name, Class] of Object.entries(await classes(new Set(parts.flatMap((part) => definitionsOf(part)))))) {
      if (!scope.registry.get(name)) scope.define(name, Class);
    }
    await rendered(el);
    await waitUntil(() => undefinedParts(el).length === 0, 'the added parts work in the rendered component');
    for (const name of lacking) {
      const child = [...renderedBy(el)].find((part) => part.localName === name);
      if (child) expect(child instanceof scope.registry.get(name)!, `${name} is the scope's own`).to.equal(true);
    }
  } finally {
    sample.remove();
  }
}
