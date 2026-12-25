import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { deferred } from '../../../../test/pdf-viewer-fixtures.js';
import { ATTACHMENT_EML, QUOTED_TEXT_EML, response, untilRendered } from '../../../../test/email-viewer-fixtures.js';
import '../../lr-email-viewer.js';
import type { LyraEmailViewer } from '../../lr-email-viewer.js';

const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const encoded = (text: string): Uint8Array => {
  const out = new Uint8Array(text.length * 2);
  for (let index = 0; index < text.length; index += 1) new DataView(out.buffer).setUint16(index * 2, text.charCodeAt(index), true);
  return out;
};

/** A minimal Outlook message: header, FAT, directory and one 4096-byte stream per property. */
function outlookMessage(properties: Readonly<Record<string, string>>): ArrayBuffer {
  const names = Object.keys(properties);
  const [sector, streamSectors, directorySectors] = [512, 8, Math.ceil((names.length + 1) / 4)];
  const total = 1 + directorySectors + names.length * streamSectors;
  const bytes = new Uint8Array((total + 1) * sector);
  const view = new DataView(bytes.buffer);
  bytes.set(SIGNATURE);
  for (const [offset, value] of [[24, 0x3e], [26, 3], [28, 0xfffe], [30, 9], [32, 6]] as const) view.setUint16(offset, value, true);
  for (const [offset, value] of [[44, 1], [48, 1], [56, 4096], [60, 0xfffffffe], [68, 0xfffffffe]] as const) view.setUint32(offset, value, true);
  for (let index = 0; index < 109; index += 1) view.setUint32(76 + index * 4, index === 0 ? 0 : 0xffffffff, true);
  const fat = (index: number, next: number): void => { view.setUint32(sector + index * 4, next, true); };
  for (let index = 0; index < sector / 4; index += 1) fat(index, 0xffffffff);
  fat(0, 0xfffffffd);
  const chain = (first: number, count: number): void => {
    for (let index = 0; index < count; index += 1) fat(first + index, index === count - 1 ? 0xfffffffe : first + index + 1);
  };
  chain(1, directorySectors);
  const entry = (index: number, name: string, type: number, links: readonly [right: number, child: number], start: number, size: number): void => {
    const base = 2 * sector + index * 128;
    const text = encoded(name + '\0');
    bytes.set(text, base);
    view.setUint16(base + 64, text.length, true);
    bytes[base + 66] = type;
    bytes[base + 67] = 1;
    view.setUint32(base + 68, 0xffffffff, true);
    view.setUint32(base + 72, links[0], true);
    view.setUint32(base + 76, links[1], true);
    view.setUint32(base + 116, start, true);
    view.setUint32(base + 120, size, true);
  };
  entry(0, 'Root Entry', 5, [0xffffffff, 1], 0xfffffffe, 0);
  names.forEach((name, index) => {
    const first = 1 + directorySectors + index * streamSectors;
    chain(first, streamSectors);
    entry(index + 1, `__substg1.0_${name}001F`, 2, [index + 1 < names.length ? index + 2 : 0xffffffff, 0xffffffff], first, 4096);
    // Padded with spaces, which every reader trims from a subject or address list.
    bytes.set(encoded(properties[name]!.padEnd(2048)), (first + 1) * sector);
  });
  return bytes.buffer;
}
const message = outlookMessage({ '0037': 'Archived plan', '0E04': 'Ada <ada@example.test>', '0E03': 'Grace <grace@example.test>', '1000': 'See the plan.' });
const binary = (body: ArrayBuffer | Promise<ArrayBuffer>): Response =>
  ({ ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.resolve(body) }) as Response;
const part = (el: LyraEmailViewer, name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);

describe('Email viewer Outlook messages', () => {
  const nativeFetch = window.fetch;
  afterEach(() => { window.fetch = nativeFetch; });
  const serve = (answers: Readonly<Record<string, () => Response>>): void => {
    window.fetch = (input => Promise.resolve(answers[String(input instanceof Request ? input.url : input).split('/').at(-1)!]!())) as typeof window.fetch;
  };

  for (const file of ['plan.msg', 'plan?id=1']) {
    it(`lists direct and copied recipients of a message at ${file}`, async () => {
      serve({ [file]: () => binary(message) });
      const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src=${'https://example.test/' + file}></lr-email-viewer>`);
      await waitUntil(() => part(el, 'to')?.textContent, 'headers shown', { timeout: 5000 });
      expect(part(el, 'subject')!.textContent!.replaceAll(/[\u2066-\u2069]/g, '').trim()).to.equal('Archived plan');
      expect(part(el, 'to')!.textContent).to.include('Ada').and.to.include('Grace');
    });
  }

  it('shows a message that is too short to be an Outlook file as text', async () => {
    serve({ short: () => binary(new TextEncoder().encode('Hi').buffer) });
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="https://example.test/short"></lr-email-viewer>`);
    const failed: unknown[] = [];
    el.addEventListener('lr-render-error', event => { failed.push(event); });
    await waitUntil(() => part(el, 'headers'), 'headers shown', { timeout: 5000 });
    expect(failed.length).to.equal(0);
  });

  it('keeps the newer message when an older Outlook download finishes after it', async () => {
    const late = deferred<ArrayBuffer>();
    let requested = false;
    serve({ 'late.msg': () => { requested = true; return binary(late.promise); }, note: () => response(ATTACHMENT_EML) });
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="https://example.test/late.msg"></lr-email-viewer>`);
    await waitUntil(() => requested);
    el.src = 'https://example.test/note';
    await untilRendered(el, '[part~="attachment-button"]');
    late.resolve(message);
    await late.promise;
    await el.updateComplete;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(part(el, 'subject')!.textContent).to.include('Report attached');
  });

  it('drops an Outlook message replaced while its sanitizer was loading', async () => {
    let el: LyraEmailViewer | undefined;
    const headers = { get: (): null => { if (el) el.src = 'https://example.test/note'; return null; } } as unknown as Headers;
    serve({ 'old.msg': () => ({ ...binary(message), headers }) as Response, note: () => response(ATTACHMENT_EML) });
    el = await fixture<LyraEmailViewer>(html`<lr-email-viewer></lr-email-viewer>`);
    const subjects: string[] = [];
    el.addEventListener('lr-load', () => { subjects.push(part(el!, 'subject')?.textContent ?? ''); });
    el.src = 'https://example.test/old.msg';
    await untilRendered(el, '[part~="attachment-button"]');
    expect(part(el, 'subject')!.textContent).to.include('Report attached');
    expect(subjects.some(text => text.includes('Archived plan'))).to.equal(false);
  });

  it('opens an attachment with its type and exact content', async () => {
    serve({ note: () => response(ATTACHMENT_EML) });
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="https://example.test/note"></lr-email-viewer>`);
    await untilRendered(el, '[part~="attachment-button"]');
    const button = part(el, 'attachment-button')!;
    expect(button.getAttribute('aria-label')).to.include('notes.txt').and.to.match(/16/);
    const opened = oneEvent(el, 'lr-attachment-open');
    button.click();
    const { attachment } = (await opened).detail;
    expect([attachment.filename, attachment.mimeType, await attachment.content!.text()]).to.deep.equal(['notes.txt', 'text/plain', 'hello attachment']);
  });

  it('finds nothing for a search that a newer one replaced while the quoted text opened', async () => {
    serve({ thread: () => response(QUOTED_TEXT_EML) });
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes src="https://example.test/thread"></lr-email-viewer>`);
    await waitUntil(() => part(el, 'subject'), 'message shown', { timeout: 5000 });
    const older = el.search('report');
    const newer = el.search('noon');
    expect(await older).to.equal(0);
    expect(await newer).to.equal(1);
  });
});
