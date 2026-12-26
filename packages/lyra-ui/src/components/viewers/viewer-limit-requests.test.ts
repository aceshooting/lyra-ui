import { expect, fixture, waitUntil } from '@open-wc/testing';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-contact-viewer.js';
import '../lr-calendar-viewer.js';

interface LimitViewer extends HTMLElement { src: string; [limit: string]: unknown }

const CSV = 'Name,Count\nAda,2\nGrace,3\n';
const SPREADSHEET = '<table><tr><td>Name</td><td>Count</td></tr><tr><td>Ada</td><td>2</td></tr><tr><td>Grace</td><td>3</td></tr></table>';
const CONTACTS = ['Ada', 'Grace'].map(name => `BEGIN:VCARD\r\nVERSION:3.0\r\nFN:${name}\r\nEND:VCARD\r\n`).join('');
const EVENTS = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${['a', 'b'].map(uid =>
  `BEGIN:VEVENT\r\nUID:${uid}\r\nSUMMARY:${uid}\r\nDTSTART:20260102T100000Z\r\nEND:VEVENT\r\n`).join('')}END:VCALENDAR\r\n`;

/** Counts requests while `run` executes, answering each with `body`. */
async function countRequests(body: string, run: (requests: () => number) => Promise<void>): Promise<void> {
  const original = window.fetch;
  let requests = 0;
  window.fetch = async () => { requests++; return new Response(body); };
  try { await run(() => requests); } finally { window.fetch = original; }
}

function settled(viewer: LimitViewer, event: 'lr-load' | 'lr-render-error'): Promise<Event> {
  return new Promise(resolve => viewer.addEventListener(event, resolve, { once: true }));
}

for (const [kind, limit, low, body] of [
  ['csv', 'maxRows', 1, CSV],
  ['dataset', 'maxColumns', 1, CSV],
  ['spreadsheet', 'maxRows', 1, SPREADSHEET],
  ['calendar', 'maxEvents', 1, EVENTS],
] as const) {
  it(`applies a new ${limit} to the loaded ${kind} source without another request`, async () => {
    await countRequests(body, async (requests) => {
      const viewer = await fixture<LimitViewer>(`<lr-${kind}-viewer></lr-${kind}-viewer>`);
      const initial = viewer[limit];
      let loaded = settled(viewer, 'lr-load');
      viewer.src = '/limit-source';
      await loaded;
      const failed = settled(viewer, 'lr-render-error');
      viewer[limit] = low;
      await failed;
      expect(viewer.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
      loaded = settled(viewer, 'lr-load');
      viewer[limit] = initial;
      await loaded;
      expect(requests()).to.equal(1);
      loaded = settled(viewer, 'lr-load');
      viewer.src = '/limit-source?2';
      await loaded;
      expect(requests(), 'a new source').to.equal(2);
    });
  });
}

it('applies a new maxContacts to the loaded contacts without another request', async () => {
  await countRequests(CONTACTS, async (requests) => {
    const viewer = await fixture<LimitViewer>('<lr-contact-viewer></lr-contact-viewer>');
    viewer.src = '/contacts';
    await settled(viewer, 'lr-load');
    const refused = settled(viewer, 'lr-render-error');
    viewer['maxContacts'] = 1;
    await refused;
    expect(viewer.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
    expect(requests()).to.equal(1);
  });
});

it('requests a source again when it was too large to read before', async () => {
  await countRequests(CSV, async (requests) => {
    const viewer = await fixture<LimitViewer>('<lr-csv-viewer max-bytes="4"></lr-csv-viewer>');
    const failed = settled(viewer, 'lr-render-error');
    viewer.src = '/large';
    await failed;
    viewer['maxBytes'] = 4096;
    await settled(viewer, 'lr-load');
    expect(requests()).to.equal(2);
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="header-row"]') !== null);
  });
});

it('requests a source again after the viewer was disconnected', async () => {
  await countRequests(CSV, async (requests) => {
    const viewer = await fixture<LimitViewer>('<lr-csv-viewer src="/moved"></lr-csv-viewer>');
    if (requests() === 0) await settled(viewer, 'lr-load');
    const parent = viewer.parentElement!;
    viewer.remove();
    await Promise.resolve();
    const loaded = settled(viewer, 'lr-load');
    parent.append(viewer);
    await loaded;
    expect(requests()).to.equal(2);
  });
});
