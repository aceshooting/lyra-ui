import { expect, fixture, html } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';
import { admitChart3dData, normalizeChart3dCamera } from '../components/charts/chart-3d/chart-3d-data.js';
import { boundChartSeriesValues, chartSeriesExtent } from '../components/charts/chart/chart-series-bounds.js';
import { dependencySides } from '../components/data/gantt/gantt-layout.js';
import { pivotArrayEntries } from '../components/data/pivot-table/pivot-table-model.js';
import { admitSnapshot, reservedCellPartNames } from '../components/data/table/table-support.js';
import { resolveCatalogAnimation, resolveNamedEasing } from '../components/media/animation/animation-catalog.js';
import { inspectMapImageMetadata } from '../components/media/map/map-image-metadata.js';
import { elevatedLineSamples, writeElevatedLineVertices, type ElevatedSceneLine } from '../components/media/map/map-scene-elevated-lines.js';
import { transientActionLabel } from '../components/overlays/dialog/transient-dialog.js';
import { addCalendarMonths } from '../components/utility/counter/counter-time.js';
import { pickableParent, pickableSibling } from '../components/utility/element-picker/element-picker-tree.js';
import { resolveSpriteSheetHref } from '../components/utility/icon/icon-sprite.js';
import { readPdfFormFields } from '../components/viewers/pdf-viewer/pdf-annotation-runtime.js';
import { waitForTransitionSettle } from './css-motion-time.js';
import { warnDeprecatedUsage } from './dev-warning.development.js';
import { fileRelativePath, isFileValue } from './drop-session-controller.js';
import { discardBody } from './viewer-source-controller.js';

const refuse = (): never => { throw new Error('unreadable'); };
/** An array in name only: every own property, its length included, refuses to be read. */
const unreadableArray = () => new Proxy([1, 2], { getOwnPropertyDescriptor: refuse, get: refuse, ownKeys: refuse });

describe('unreadable caller data', () => {
  it('reads nothing from arrays whose length cannot be read', () => {
    expect(chartSeriesExtent(unreadableArray())).to.deep.equal({ count: 0, domain: 0 });
    expect(chartSeriesExtent([{ data: [1, 2, 3] }, { data: unreadableArray() }])).to.deep.equal({ count: 2, domain: 3 });
    expect(boundChartSeriesValues([{ data: unreadableArray() }], 1, { retain: 'newest' })?.length ?? 1).to.equal(1);
    expect(pivotArrayEntries(unreadableArray(), 10)).to.deep.equal([]);
    expect(readPdfFormFields(unreadableArray(), 1).fields).to.deep.equal([]);
  });

  it('keeps the rows read before a source that also fails to close', () => {
    let index = 0;
    const source = { [Symbol.iterator]: () => ({ next: () => ({ done: false, value: (index += 1) }), return: refuse }) };
    const admitted = admitSnapshot(source as unknown as Iterable<number>, 3);
    expect(admitted).to.deep.equal({ rows: [1, 2, 3], stoppedAtLimit: true, more: true });
    expect(reservedCellPartNames('')).to.deep.equal([]);
    expect(reservedCellPartNames('mine table')).to.deep.equal(['table']);
  });

  it('falls back to the default 3D camera and names an unusable data set', () => {
    const hostile = Object.defineProperty({}, 'yaw', { get: refuse });
    expect(normalizeChart3dCamera(hostile)).to.deep.equal(normalizeChart3dCamera(undefined));
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    for (const value of [revoked.proxy, null, 7]) expect(admitChart3dData(value).ok).to.equal(false);
  });

  it('reports map image bytes it cannot inspect as malformed', () => {
    const bytes = Object.defineProperty(new Uint8Array(16), Symbol.toStringTag, { get: refuse });
    expect(inspectMapImageMetadata(bytes, 'image/png')).to.deep.equal({ ok: false, issue: 'malformed' });
  });

  it('gives a file without a usable path an empty one and trusts no realm without a File', () => {
    expect(fileRelativePath({ webkitRelativePath: 4 } as unknown as File)).to.equal('');
    const file = new File(['a'], 'a.txt');
    for (const realm of [{}, { File: Object.assign(function Fake() {}, { prototype: null }) }]) {
      expect(isFileValue(file, realm)).to.equal(true);
      expect(isFileValue({ name: 'a.txt', size: 1, type: '', slice: () => null }, realm)).to.equal(false);
    }
  });

  it('ignores a response body another reader already owns', () => {
    expect(() => discardBody({ bodyUsed: false, body: { cancel: refuse } } as unknown as Response)).to.not.throw();
    expect(() => discardBody(undefined)).to.not.throw();
  });

  it('renders no sprite reference against an unusable base URL', () => {
    expect(resolveSpriteSheetHref('icons.svg#star', 'not a url')).to.equal(null);
    expect(resolveSpriteSheetHref('icons.svg#star', location.href)).to.match(/icons\.svg#star$/);
  });

  it('passes unknown animation and easing names through', () => {
    expect(resolveCatalogAnimation('notAnAnimation')).to.equal(undefined);
    expect(resolveNamedEasing('steps(4)')).to.equal('steps(4)');
    expect(resolveNamedEasing(5 as unknown as string)).to.equal(5);
  });

  it('has no date to show for an unusable start or month count', () => {
    for (const [date, months] of [[new Date(Number.NaN), 1], [new Date(2026, 0, 31), Number.POSITIVE_INFINITY]] as const) {
      expect(Number.isNaN(addCalendarMonths(date, months).getTime())).to.equal(true);
    }
    expect(addCalendarMonths(new Date(2026, 0, 31), 1).getDate()).to.equal(28);
  });
});

it('joins the bar edges each dependency type names', () => {
  expect((['finish-to-start', 'start-to-start', 'finish-to-finish', 'start-to-finish'] as const).map(dependencySides))
    .to.deep.equal([['end', 'start'], ['start', 'start'], ['end', 'end'], ['start', 'end']]);
});

it('labels a dialog action in a document without a body', () => {
  const xml = document.implementation.createDocument(null, 'root');
  expect(transientActionLabel('cancel', undefined, xml)).to.equal('Cancel');
  expect(transientActionLabel('cancel', 'Back', xml)).to.equal('Back');
});

it('names the element or the module in a deprecation notice', async () => {
  const calls = await captureConsoleWarnings(() => {
    warnDeprecatedUsage(document.createElement('lr-untrusted-demo'), 'attribute', 'old', 'new');
    warnDeprecatedUsage('@aceshooting/lyra-ui/demo.js', 'function' as Parameters<typeof warnDeprecatedUsage>[1], 'old()', 'new()');
  });
  expect(calls.map(([message]) => String(message))).to.satisfy(([first, second]: string[]) =>
    first!.includes('<lr-untrusted-demo>') && second!.includes('@aceshooting/lyra-ui/demo.js'));
});

it('waits for the surface’s own finite animation before settling', async () => {
  const host = await fixture<HTMLDivElement>(html`<div>
    <style>@keyframes untrusted-fade { to { opacity: 0.5; } }</style>
    <p style="animation: untrusted-fade 60s; transition: opacity 60s">Closing</p></div>`);
  const surface = host.querySelector('p')!;
  const wait = waitForTransitionSettle(surface, host, { includeAnimation: true });
  expect(wait.pending).to.equal(true);
  let settled = false;
  void wait.finished.then(() => { settled = true; });
  surface.dispatchEvent(new Event('animationend'));
  await Promise.resolve();
  expect(settled, 'still animating').to.equal(false);
  surface.style.animation = 'none';
  surface.dispatchEvent(new Event('animationend'));
  await wait.finished;
  expect(settled).to.equal(true);
});

it('finds no pickable parent or sibling outside the page content', async () => {
  const page = await fixture<HTMLDivElement>(html`<div><b>One</b><i>Two</i><s style="display: none">Hidden</s></div>`);
  const [one, two, hidden] = [...page.children] as [Element, Element, Element];
  const none = () => false;
  expect(pickableParent(one, none) === page).to.equal(true);
  expect(pickableParent(one, () => true) === null).to.equal(true);
  expect(pickableSibling(one, 1, none) === two).to.equal(true);
  expect(pickableSibling(hidden, -1, none) === null).to.equal(true);
  const detached = document.createElement('div').appendChild(document.createElement('b'));
  expect(pickableParent(detached, none) === null).to.equal(true);
  expect(pickableSibling(detached, 1, none) === null).to.equal(true);
});

it('omits elevated segments too long to subdivide at an extreme zoom and reuses a larger buffer', () => {
  const line = { id: 'route', coordinates: [[-170, 0, 10], [170, 0, 10], [170.0001, 0, 10]], terrain: [0, 0, 0], rgba: [1, 1, 1, 1], width: 2 } as unknown as ElevatedSceneLine;
  expect([...elevatedLineSamples(line, 2).segments].length).to.be.greaterThan(2);
  const extreme = elevatedLineSamples(line, 22);
  // Only the short second segment is left: one start per drawn piece, none for the omitted one.
  expect(extreme.longitude[extreme.segments[0]!]).to.equal(170);
  expect([...elevatedLineSamples(line, 2000).segments]).to.deep.equal([]);
  expect(writeElevatedLineVertices(line, extreme, [], undefined, new Float32Array(64))).to.have.length(0);
});
