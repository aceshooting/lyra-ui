import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { buildZip } from '../../../test/archive-viewer-fixtures.js';
import { BUFFER, useLibrary } from '../../../test/docx-viewer-fixtures.js';
import '../lr-archive-viewer.js';
import '../lr-calendar-viewer.js';
import '../lr-contact-viewer.js';
import '../lr-document-preview.js';
import '../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../lr-docx-viewer.js';
import '../lr-email-viewer.js';

const LONG = 'W'.repeat(200);
const TABLE = `<table><tr>${'<td style="min-width:90px">cell</td>'.repeat(8)}</tr></table>`;
const lines = (...text: string[]) => new TextEncoder().encode([...text, ''].join('\r\n')).buffer as ArrayBuffer;

type Viewer = HTMLElement & { src: string; updateComplete: Promise<unknown> };

/** Each viewer with content wider than the row, and the part that shows the content has rendered. */
const cases: readonly [tag: string, ready: string, body: () => Promise<ArrayBuffer>, type?: string][] = [
  ['lr-docx-viewer', '[part="content"] table', async () => BUFFER],
  ['lr-archive-viewer', 'lr-virtual-list', () => buildZip({ [`${LONG}.txt`]: 'x' })],
  ['lr-calendar-viewer', '[part="event"]', async () => lines('BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//test//EN',
    'BEGIN:VEVENT', 'UID:1', 'DTSTAMP:20260701T090000Z', 'DTSTART:20260714T140000Z', `SUMMARY:${LONG}`, `LOCATION:${LONG}`,
    `DESCRIPTION:${LONG}`, 'END:VEVENT', 'END:VCALENDAR')],
  ['lr-contact-viewer', '[part="contact"]', async () => lines('BEGIN:VCARD', 'VERSION:4.0', `FN:${LONG}`, `ORG:${LONG}`,
    `TEL;TYPE=work:${'1'.repeat(200)}`, `EMAIL;TYPE=work:${LONG}@example.test`, `ADR;TYPE=work:;;${LONG};Town;;1;`, 'END:VCARD')],
  ['lr-email-viewer', '[part="body-html"] table', async () => lines('From: Ada <ada@example.test>', `Subject: ${LONG}`,
    'Content-Type: text/html; charset=utf-8', '', `${TABLE}<table width="900"><tr><td>wide</td></tr></table><pre>${LONG}</pre>`)],
  ['lr-document-preview', 'pre.text', async () => lines(LONG), 'text/plain'],
];

for (const [tag, ready, body, type] of cases) {
  for (const layout of ['display:flex', 'display:grid;grid-template-columns:1fr']) {
    it(`${tag} keeps wide content inside a narrow row with ${layout}`, async function () {
      // The first use of a viewer loads its parser.
      this.timeout(20_000);
      const bytes = await body();
      const original = window.fetch;
      window.fetch = () => Promise.resolve(new Response(bytes.slice(0), { headers: type ? { 'content-type': type } : {} }));
      try {
        const row = await fixture<HTMLElement>(html`<div style="inline-size:200px"></div>`);
        row.style.cssText += layout;
        const el = document.createElement(tag) as Viewer;
        if (type) el.setAttribute('mime-type', type);
        if (tag === 'lr-docx-viewer') {
          useLibrary(el as unknown as LyraDocxViewer, {
            mammoth: { convertToHtml: () => Promise.resolve({ value: TABLE, messages: [] }) },
            DOMPurify: { sanitize: (value: string) => value },
          });
        }
        row.append(el);
        el.src = 'https://example.test/file';
        await waitUntil(() => el.shadowRoot!.querySelector(ready) !== null, 'the content never rendered', { timeout: 15_000 });
        await el.updateComplete;
        expect(el.getBoundingClientRect().width).to.be.at.most(200.5);
        expect(row.scrollWidth).to.equal(row.clientWidth);
      } finally {
        window.fetch = original;
      }
    });
  }
}
