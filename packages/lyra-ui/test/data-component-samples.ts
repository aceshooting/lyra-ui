import { nextFrame } from '@open-wc/testing';
import { expectDevWarning } from './expected-dev-warnings.js';
import '../src/all.js';
import '../src/components/lr-chart.js';
import '../src/components/lr-scatter-chart.js';
import '../src/components/lr-histogram.js';
import '../src/components/lr-histogram-core.js';
import '../src/components/lr-box-plot.js';

// The optional qrcode peer is not served to the browser here, so its one-time warning is expected.
expectDevWarning('lyra-qr-code-peer-unavailable');

export type SampleComponent = HTMLElement & { updateComplete: Promise<unknown>; requestUpdate(): void };

const rows = ['a', 'b', 'c'].map((id, i) => ({ id, key: id, label: `Row ${id}`, name: `Row ${id}`, title: `Row ${id}`, text: `Text ${id}`, value: i + 2 }));
const labels = rows.map(row => row.label);
const series = [{ label: 'One', data: [1, 4, 2] }, { label: 'Two', data: [3, 1, 5] }];
const points = [{ label: 'One', data: [{ x: 1, y: 2, r: 3 }, { x: 2, y: 5, r: 4 }, { x: 4, y: 1, r: 5 }] }];
const events = rows.map((row, i) => ({ id: row.id, title: row.title, date: `2026-03-0${i + 2}T09:00`, end: `2026-03-0${i + 2}T10:00` }));
const pixel = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="40" height="30"%3E%3Crect width="40" height="30" fill="red"/%3E%3C/svg%3E';
const buttons = '<button type="button">One</button><button type="button">Two</button>';
const chips = '<lr-chip value="a" selected>A</lr-chip><lr-chip value="b" with-remove>B</lr-chip><lr-chip value="c">C</lr-chip>';

/** Markup and data of one chart, data, media or overlay component; `props` are assigned before it is connected. */
export const DATA_COMPONENTS: Record<string, { attrs?: string; body?: string; props?: Record<string, unknown>; prepare?: (el: Element) => void }> = {
  'lr-chart': { attrs: 'label="Chart"', props: { labels, datasets: series } },
  'lr-lite-chart': { attrs: 'label="Chart" type="line" zoomable', props: { labels, datasets: series } },
  'lr-scatter-chart': { attrs: 'label="Chart"', props: { datasets: points } },
  'lr-histogram': { attrs: 'label="Chart"', props: { values: [1, 2, 2, 3, 8] } },
  'lr-histogram-core': { attrs: 'label="Chart"', props: { values: [1, 2, 2, 3, 8] } },
  'lr-box-plot': { attrs: 'label="Chart"', props: { labels: ['A'], datasets: [{ label: 'One', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }] } },
  'lr-chart-3d': { attrs: 'label="Points" engine="none"', props: { data: { ids: ['a', 'b'], x: new Float32Array([1, 2]), y: new Float32Array([1, 2]), z: new Float32Array([1, 2]) } } },
  'lr-bar-list': { attrs: 'label="Bars" selectable', props: { items: rows } },
  'lr-calendar': { attrs: 'aria-label="Calendar" view-date="2026-03-02"', props: { events } },
  'lr-category-bar': { props: { values: [2, 3, 5], marker: 4 } },
  'lr-chord': { attrs: 'label="Chord"', props: { entities: rows, matrix: [[0, 1, 2], [2, 0, 1], [1, 3, 0]] } },
  'lr-condition-builder': { props: {
    fields: [{ name: 'name', label: 'Name', type: 'text' }],
    value: { combinator: 'and', conditions: [{ field: 'name', operator: 'eq', value: 'a' }, { field: 'name', operator: 'eq', value: 'b' }] },
  } },
  'lr-context-meter': { attrs: 'label="Context" total="20" interactive', props: { segments: rows } },
  'lr-data-grid': { attrs: 'label="Rows" selectable reorderable style="block-size:200px"', props: {
    rowKey: 'id', data: rows, columns: [{ field: 'name', label: 'Name', sortable: true, resizable: true, editable: true }, { field: 'value', label: 'Value', sortable: true, resizable: true }],
  } },
  'lr-data-view': { props: { columns: [{ id: 'name', label: 'Name' }, { id: 'value', label: 'Value', type: 'number' }], rows } },
  'lr-description-list': { props: { items: rows } },
  'lr-document-library': { attrs: 'label="Documents"', props: { documents: rows.map(row => ({ ...row, tags: [row.id] })) } },
  'lr-env-list': { attrs: 'label="Variables"', props: { entries: rows.map(row => ({ name: row.id, value: row.text, secret: true })) } },
  'lr-file-tree': { attrs: 'label="Files"', props: { nodes: [{ path: 'src', kind: 'directory', children: [{ path: 'src/a.ts' }] }, { path: 'b.ts' }] } },
  'lr-flame-graph': { attrs: 'label="Profile"', props: { data: { id: 'root', name: 'root', value: 9, children: rows } } },
  'lr-flow-canvas': { attrs: 'aria-label="Flow" connectable nodes-draggable style="block-size:300px"', props: {
    nodes: rows.map((row, i) => ({ id: row.id, accessibleLabel: row.label, position: { x: i * 220, y: 20 }, inputs: [{ id: 'in' }], outputs: [{ id: 'out' }] })),
    edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }],
  } },
  'lr-flow-controls': {},
  'lr-flow-minimap': {},
  'lr-flow-node': { attrs: 'heading="Node"', props: { inputs: [{ id: 'in' }], outputs: [{ id: 'out' }] } },
  'lr-funnel': { attrs: 'label="Funnel"', props: { stages: rows } },
  'lr-gantt': { attrs: 'aria-label="Plan" editable style="block-size:300px"', props: {
    tasks: rows.map((row, i) => ({ id: row.id, title: row.title, start: `2026-03-0${i + 1}`, end: `2026-03-0${i + 4}` })), dependencies: [{ from: 'a', to: 'b' }],
  } },
  'lr-gauge': { attrs: 'label="Load" value="40" shape="ring"' },
  'lr-graph-query-builder': { props: { nodeTypeOptions: [{ value: 'person' }], relationshipTypeOptions: [{ value: 'knows' }] } },
  'lr-heatmap': { attrs: 'label="Heat" axis-selection="both"', props: { data: { kind: 'matrix', rowLabels: ['A', 'B'], colLabels: ['X', 'Y'], values: [[1, 2], [3, 4]] } } },
  'lr-kanban': { attrs: 'label="Board"', props: { columns: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: rows.map(row => ({ ...row, column: 'todo' })) } },
  'lr-log-viewer': { attrs: 'label="Log" style="block-size:200px"', props: { entries: rows.map(row => ({ id: row.id, message: row.text, level: 'info' })) } },
  'lr-pagination': { attrs: 'total="90" page-size="10" page="2" with-edges with-summary' },
  'lr-pivot-table': { attrs: 'label="Totals"', props: {
    data: rows, fields: [{ id: 'name' }, { id: 'value', type: 'number' }], rows: ['name'], measures: [{ id: 'sum', aggregation: 'sum', field: 'value' }],
  } },
  'lr-radial-bar': { attrs: 'label="Goals"', props: { segments: rows } },
  'lr-sankey': { attrs: 'label="Flow"', props: { nodes: rows, links: [{ id: 'ab', source: 'a', target: 'b', value: 2 }, { id: 'bc', source: 'b', target: 'c', value: 1 }] } },
  'lr-scheduler': { attrs: 'aria-label="Week" view-date="2026-03-02" editable', props: { events } },
  'lr-sequence-strip': { attrs: 'label="Steps" with-legend', props: { categories: [{ id: 'ok', color: 'green' }], items: rows.map(row => ({ id: row.id, categoryId: 'ok' })) } },
  'lr-sparkline': { attrs: 'aria-label="Trend"', props: { values: [1, 4, 2, 5] } },
  'lr-stat': { attrs: 'label="Sales" value="12"', props: { rows: rows.map(row => ({ label: row.label, value: row.id })) } },
  'lr-table': { attrs: 'aria-label="Rows" selection-mode="multiple"', props: {
    rows, rowKey: (row: { id: string }) => row.id, columns: [{ key: 'name', label: 'Name', sortable: true, resizable: true, editable: true, cell: (row: { name: string }) => row.name }],
  } },
  'lr-tile-map': { attrs: 'label="States"', props: { regions: [{ code: 'CA', value: 3 }, { code: 'NY', value: 2 }] } },
  'lr-time-strip': { attrs: 'label="Day" min="0" max="100"', props: {
    kinds: [{ kind: 'busy', label: 'Busy', color: 'red' }], segments: [{ start: 0, end: 30, kind: 'busy' }, { start: 40, end: 60, kind: 'busy' }],
  } },
  'lr-timeline': { attrs: 'aria-label="History" scale="time" collision="cluster" orientation="horizontal"', body: '<lr-timeline-item>A</lr-timeline-item><lr-timeline-item>B</lr-timeline-item>',
    prepare: el => [...el.children].forEach((item, i) => { Reflect.set(item, 'timestamp', `2026-03-0${i + 1}`); }) },
  'lr-todo-list': { props: { items: rows.map(row => ({ text: row.text, action: row.id })) } },
  'lr-tree': { attrs: 'label="Tree" reorderable pointer-reorderable selection="multiple"', props: { data: [{ id: 'a', label: 'A', expanded: true, children: [{ id: 'a1', label: 'A1' }] }, { id: 'b', label: 'B' }] } },
  'lr-treemap': { attrs: 'label="Sizes"', props: { nodes: rows } },
  'lr-waterfall-chart': { attrs: 'label="Change" with-data-table', props: { steps: rows } },
  'lr-word-cloud': { attrs: 'aria-label="Words" with-legend', props: { words: rows.map(row => ({ text: row.text, weight: row.value })) } },
  'lr-animated-image': { attrs: `src='${pixel}' alt="Moving"` },
  'lr-animation': { attrs: 'name="fade-in" play', body: '<div>Moving</div>' },
  'lr-attachment-chip': { attrs: 'name="a.txt"', props: { bytes: 20 } },
  'lr-attachment-trigger': { props: { capabilities: ['files', 'camera'] } },
  'lr-audio-waveform': { attrs: 'label="Voice"', props: { peaks: [0.2, 0.8, 0.4] } },
  'lr-av-player': { attrs: 'kind="audio" name="Talk"', props: { peaks: [0.2, 0.8], cues: rows.map((row, i) => ({ cueId: row.id, start: i, end: i + 1, text: row.text })) } },
  'lr-avatar': { attrs: 'label="Ann" initials="A"' },
  'lr-avatar-group': { attrs: 'max="1"', body: '<lr-avatar label="Ann"></lr-avatar><lr-avatar label="Bo"></lr-avatar>' },
  'lr-barcode': { attrs: 'value="12345"' },
  'lr-drop-zone': { body: '<p>Drop here</p>' },
  'lr-file-icon': { attrs: 'name="a.pdf"' },
  'lr-file-input': { attrs: 'label="File" multiple', props: { files: [new File(['a'], 'a.txt', { type: 'text/plain' })] } },
  'lr-flag': { attrs: `src='${pixel}' label="Flag"` },
  'lr-image-comparer': { attrs: 'aria-label="Compare"', body: `<img slot="before" alt="Before" src='${pixel}'><img slot="after" alt="After" src='${pixel}'>` },
  'lr-image-editor': { attrs: `src='${pixel}' alt="Photo"` },
  'lr-image-viewer': { attrs: `src='${pixel}' alt="Photo"` },
  'lr-lightbox': { attrs: 'open', props: { images: [{ src: pixel, alt: 'One' }, { src: pixel, alt: 'Two' }] } },
  'lr-media-card': { attrs: `kind="image" src='${pixel}' alt="Photo" filename="photo.svg"` },
  'lr-pan-zoom': { attrs: 'aria-label="Plan"', body: '<div style="inline-size:900px;block-size:600px">Plan</div>' },
  'lr-qr-code': { attrs: 'value="text" label="Code"' },
  'lr-sequence-playback': { attrs: 'item-count="5" with-value with-rate aria-label="Steps"' },
  'lr-video': { attrs: 'title="Film" controls="full"' },
  'lr-video-playlist': { attrs: 'aria-label="Films"', body: '<lr-video title="One"></lr-video><lr-video title="Two"></lr-video>' },
  'lr-zoomable-frame': { attrs: 'aria-label="Page" srcdoc="<p>Page</p>"' },
  'lr-action-bar': { attrs: 'open label="Actions"', body: buttons },
  'lr-alert': { attrs: 'open closable duration="60000" countdown="inline-end"', body: 'Saved' },
  'lr-badge': { body: 'New' },
  'lr-tag': { attrs: 'with-remove value="a"', body: 'Tag' },
  'lr-callout': { attrs: 'open closable', body: 'Note' },
  'lr-chip': { attrs: 'value="a" with-remove', body: 'Chip' },
  'lr-chip-group': { attrs: 'aria-label="Filters" selection="multiple" max-visible="2"', body: chips },
  'lr-context-menu': { attrs: 'label="Actions"', body: '<p slot="trigger">Area</p><lr-menu-item value="a">A</lr-menu-item><lr-menu-item value="b">B</lr-menu-item>' },
  'lr-dialog': { attrs: 'open heading="Dialog"', body: buttons },
  'lr-drawer': { attrs: 'open heading="Drawer"', body: buttons },
  'lr-dropdown': { attrs: 'open', body: '<button slot="trigger">Open</button><lr-dropdown-item value="a">A</lr-dropdown-item><lr-dropdown-item value="b">B</lr-dropdown-item>' },
  'lr-popover': { attrs: 'open aria-label="Info"', body: `<button slot="trigger">Open</button>${buttons}` },
  'lr-tooltip': { attrs: 'open content="Tip"', body: '<button slot="trigger">Open</button>' },
  'lr-popup': { attrs: 'active arrow', body: '<button slot="anchor">Anchor</button><p>Popup</p>' },
  'lr-help': { attrs: 'label="Help"', body: 'Text' },
  'lr-empty': { attrs: 'heading="Nothing"', body: 'Text' },
  'lr-kbd': { attrs: 'keys="Mod+K"' },
  'lr-notification-list': { attrs: 'label="Notifications"', props: { items: rows.map(row => ({ id: row.id, title: row.title, createdAt: '2026-03-01', read: false, href: '#a' })) } },
  'lr-progress-bar': { attrs: 'label="Upload" value="40"' },
  'lr-progress-ring': { attrs: 'label="Upload" value="40"' },
  'lr-rating': { attrs: 'label="Score" value="2" clearable' },
  'lr-sheet': { attrs: 'open label="Sheet" show-handle dismissible', body: buttons, props: { detents: [0.4, 0.8] } },
  'lr-skeleton': { attrs: 'label="Loading"' },
  'lr-spinner': { body: 'Loading' },
  'lr-toast-item': { attrs: 'duration="60000" with-icon', body: 'Saved' },
};

/** A new, unconnected component with its sample markup and data. */
export function createDataSample(tag: string): SampleComponent {
  const { attrs = '', body = '', props = {}, prepare } = DATA_COMPONENTS[tag]!;
  const host = document.createElement('div');
  host.innerHTML = `<${tag} ${attrs}>${body}</${tag}>`;
  prepare?.(host.firstElementChild!);
  return Object.assign(host.firstElementChild as SampleComponent, props);
}

/** Gives a used component its sample data back, and opens it again when a use has closed it. */
export function restoreDataSample(el: SampleComponent, tag: string): void {
  const { attrs = '', props = {} } = DATA_COMPONENTS[tag]!;
  Object.assign(el, props);
  if (/^open\b/.test(attrs)) Reflect.set(el, 'open', true);
  el.requestUpdate();
}

/** Waits for the component's pending renders and returns the number of its parts. */
export async function settledParts(el: SampleComponent): Promise<number> {
  await el.updateComplete;
  await nextFrame();
  await el.updateComplete;
  return el.shadowRoot!.querySelectorAll('[part]').length;
}
