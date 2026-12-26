import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { twoFrames } from '../../../../test/frames.js';
import { clearIcalCache, loadIcal } from './calendar-loader.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import '../../lr-calendar-viewer.js';
import '../../lr-svg-viewer.js';
import '../../lr-html-viewer.js';
import '../../lr-csv-viewer.js';
import '../../lr-dataset-viewer.js';
import '../../lr-spreadsheet-viewer.js';
import '../../lr-email-viewer.js';
import '../../lr-geojson-viewer.js';

type RemoteViewer = HTMLElement & { src: string; updateComplete: Promise<boolean> };

const tabular = [
  ['CSV', html`<lr-csv-viewer></lr-csv-viewer>`],
  ['dataset', html`<lr-dataset-viewer></lr-dataset-viewer>`],
  ['spreadsheet', html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`],
] as const;

const markup = [
  ['HTML', html`<lr-html-viewer></lr-html-viewer>`],
  ['SVG', html`<lr-svg-viewer></lr-svg-viewer>`],
] as const;

/** These viewers open more than one format, and only an announced one is known to need its parser before the body arrives. */
const announced: Readonly<Record<string, string>> = { dataset: '/retired.csv', email: '/retired.eml', SVG: '/retired.svg' };

for (const [name, template] of [
  ...tabular,
  ['calendar', html`<lr-calendar-viewer></lr-calendar-viewer>`],
  ['email', html`<lr-email-viewer></lr-email-viewer>`],
  ...markup,
] as const) {
  it(`releases the unread ${name} body when detached while acquiring its parser`, async () => {
    const viewer = await fixture<RemoteViewer>(template);
    const originalFetch = window.fetch;
    const parent = viewer.parentNode!;
    let cancelled = false;
    let reads = 0;
    let errors = 0;
    const response = new Response(new ReadableStream({
      pull(controller) { ++reads; controller.close(); },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 }));
    Object.defineProperty(response, 'ok', { get() { queueMicrotask(() => viewer.remove()); return true; } });
    window.fetch = async () => response;
    viewer.addEventListener('lr-render-error', () => ++errors);
    try {
      viewer.src = announced[name] ?? '/retired';
      await waitUntil(() => cancelled);
      expect([reads, errors]).to.deep.equal([0, 0]);
      const documents: Record<string, string> = {
        spreadsheet: '<table><tr><td>Name</td><td>Role</td></tr><tr><td>Ada</td><td>Engineer</td></tr></table>',
        calendar: 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR',
        email: 'Subject: Restored\r\n\r\nCurrent message',
        HTML: '<p>Current document</p>',
        SVG: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      };
      window.fetch = async () => new Response(documents[name] ?? 'Name,Role\nAda,Engineer');
      const loaded = oneEvent(viewer, 'lr-load');
      viewer.src = '/current';
      parent.appendChild(viewer);
      await loaded;
      expect(errors).to.equal(0);
    } finally { window.fetch = originalFetch; }
  });
}

for (const [name, template] of [tabular[1], ['email', html`<lr-email-viewer></lr-email-viewer>`], markup[1]] as const) {
  it(`aborts the ${name} request of an unannounced format when detached while reading its body`, async () => {
    const viewer = await fixture<RemoteViewer>(template);
    const originalFetch = window.fetch;
    let signal: AbortSignal | null | undefined;
    let pending = false;
    let errors = 0;
    window.fetch = async (_input, init) => {
      signal = init?.signal;
      return new Response(new ReadableStream({
        // Like the body of a real response, the stream fails once its request is aborted.
        start(controller) { signal?.addEventListener('abort', () => controller.error(signal?.reason), { once: true }); },
        pull() { pending = true; return new Promise<void>(() => undefined); },
      }, { highWaterMark: 0 }));
    };
    viewer.addEventListener('lr-render-error', () => ++errors);
    try {
      viewer.src = '/unannounced';
      await waitUntil(() => pending);
      expect(signal?.aborted).to.equal(false);
      viewer.remove();
      await waitUntil(() => signal?.aborted === true);
      await twoFrames();
      expect(errors).to.equal(0);
    } finally { window.fetch = originalFetch; }
  });
}

for (const [name, template] of [...tabular, ['GeoJSON', html`<lr-geojson-viewer></lr-geojson-viewer>`]] as const) {
  it(`suppresses an obsolete ${name} error when its URL changes before rendering`, async () => {
    const viewer = await fixture<RemoteViewer>(template);
    const originalFetch = window.fetch;
    let rejectRequest!: (reason: Error) => void;
    let errors = 0;
    window.fetch = () => new Promise((_resolve, reject) => { rejectRequest = reject; });
    viewer.addEventListener('lr-render-error', () => ++errors);
    try {
      viewer.src = '/obsolete';
      await waitUntil(() => Boolean(rejectRequest));
      rejectRequest(new Error('Retired request'));
      viewer.src = '';
      await viewer.updateComplete;
      await twoFrames();
      expect(errors).to.equal(0);
      expect(viewer.shadowRoot!.querySelectorAll('[part~="error"]').length).to.equal(0);
      const failed = oneEvent(viewer, 'lr-render-error');
      window.fetch = async () => { throw new Error('Current request'); };
      viewer.src = '/current';
      await failed;
      expect(errors).to.equal(1);
    } finally { window.fetch = originalFetch; }
  });
}

it('releases the calendar response and relocalizes its missing-parser error', async () => {
  const calendar = (await loadIcal())!;
  const originalComponent = Object.getOwnPropertyDescriptor(calendar, 'Component')!;
  const originalFetch = window.fetch;
  const response = new Response('BEGIN:VCALENDAR');
  const viewer = await fixture<RemoteViewer & { strings: Record<string, string> }>(html`<lr-calendar-viewer></lr-calendar-viewer>`);
  window.fetch = async () => response;
  expectDevWarning('lyra-calendar-viewer-ical-unavailable');
  try {
    Object.defineProperty(calendar, 'Component', { ...originalComponent, value: undefined });
    clearIcalCache();
    const failed = oneEvent(viewer, 'lr-render-error');
    viewer.src = '/calendar.ics';
    await failed;
    await waitUntil(() => response.bodyUsed);
    viewer.strings = { calendarViewerMissingParser: 'Calendrier indisponible' };
    await viewer.updateComplete;
    expect(viewer.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('Calendrier indisponible');
  } finally {
    Object.defineProperty(calendar, 'Component', originalComponent);
    clearIcalCache();
    window.fetch = originalFetch;
  }
});

for (const [name, template] of markup) {
  it(`releases and relocalizes a ${name} document when the sanitizer is unavailable`, async () => {
    const viewer = await fixture<RemoteViewer & { strings: Record<string, string> }>(template);
    const originalFetch = window.fetch;
    const response = new Response('document');
    window.fetch = async () => response;
    expectDevWarning('lyra-dompurify-unavailable');
    __setDompurifyImporterForTesting(async () => null);
    try {
      const failed = oneEvent(viewer, 'lr-render-error');
      viewer.src = '/document';
      await failed;
      await waitUntil(() => response.bodyUsed);
      viewer.strings = { documentViewerMissingSanitizer: 'Document indisponible' };
      await viewer.updateComplete;
      expect(viewer.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('Document indisponible');
    } finally { window.fetch = originalFetch; __setDompurifyImporterForTesting(undefined); }
  });
}
