import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-document-viewer.js';
import '../calendar-viewer/calendar-viewer-register.js';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';
import { createDocumentRendererRegistry, snapshotLyraDocumentRendererPayload } from './registry.js';

describe('document viewer byte sources', () => {
  const fetch = window.fetch;
  afterEach(() => { window.fetch = fetch; });

  it('snapshots byte-only payloads and keeps the URL required on legacy files', async () => {
    const bytes = new Uint8Array([19]);
    const file = { name: 'data.bin', mimeType: 'application/octet-stream' };
    const snapshot = snapshotLyraDocumentRendererPayload({ kind: 'document', file: { ...file, data: bytes.buffer } });
    bytes[0] = 87;
    expect(snapshot.file.src).to.equal('');
    expect([...new Uint8Array(await (snapshot.file.data as Blob).arrayBuffer())]).to.deep.equal([19]);
    expect(() => snapshotLyraDocumentRendererPayload({ kind: 'document', file } as never)).to.throw(TypeError);
  });

  it('uses the authoritative payload bytes for a preview and the native download, then restores scalar input', async () => {
    const calls: string[] = [];
    window.fetch = async (input) => { calls.push(String(input)); return new Response('remote'); };
    const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline
      src="/scalar" mime-type="text/plain"
      .payload=${{ kind: 'document', file: {
        name: 'record.txt', mimeType: 'text/plain', src: '/unused', data: new Blob(['local']),
      } }}>
    </lr-document-viewer>`);
    const value = () => viewer.shadowRoot?.querySelector('lr-document-preview')?.shadowRoot?.querySelector('pre')?.textContent;
    await waitUntil(() => value() === 'local');
    expect(calls).to.deep.equal([]);
    const download = viewer.shadowRoot!.querySelector<HTMLAnchorElement>('[part="download-link"]')!;
    expect(download.download).to.equal('record.txt');
    const href = download.href;
    expect(await (await fetch(href)).text()).to.equal('local');
    viewer.payload = undefined;
    await waitUntil(() => value() === 'remote');
    expect(calls).to.have.length(1);
    expect(await fetch(href).then(() => true, () => false)).to.equal(false);
  });

  it('dispatches a File with no MIME by its name and respects a supplied display name', async () => {
    const registry = createDocumentRendererRegistry([['application/example', {
      matches: file => file.name.endsWith('.example'),
      render: file => html`<p>${file.name}</p>`,
    }]]);
    const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline .registry=${registry}
      .data=${new File(['hello'], 'notes.example')}></lr-document-viewer>`);
    const caption = () => viewer.shadowRoot?.querySelector('p')?.textContent;
    expect(caption()).to.equal('notes.example');
    viewer.name = 'custom.example';
    await viewer.updateComplete;
    expect(caption()).to.equal('custom.example');
  });

  it('keeps the active byte source stable when only renderer metadata changes', async () => {
    const seen: Blob[] = [];
    const registry = createDocumentRendererRegistry([['application/example', {
      render: file => { seen.push(file.data!); return file.name; },
    }]]);
    const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline
      mime-type="application/example" .registry=${registry} .data=${new ArrayBuffer(4)}></lr-document-viewer>`);
    viewer.name = 'Renamed';
    await viewer.updateComplete;
    expect(seen).to.have.length(2);
    expect(seen[0] === seen[1]).to.equal(true);
  });

  it('opens a byte-only calendar using the installed MIME renderer with network access blocked', async () => {
    let calls = 0;
    window.fetch = async () => { calls++; throw new Error('Unexpected request'); };
    const calendar = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lyra//Calendar//EN', 'BEGIN:VEVENT',
      'UID:meeting', 'DTSTAMP:20240101T000000Z', 'DTSTART:20240102T100000Z',
      'SUMMARY:Morning meeting', 'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline
      name="calendar.ics" .data=${new Blob([calendar], { type: 'text/calendar' })}></lr-document-viewer>`);
    await waitUntil(() => viewer.shadowRoot?.querySelector('lr-calendar-viewer')?.shadowRoot?.textContent?.includes('Morning meeting') === true);
    expect(calls).to.equal(0);
  });
});
