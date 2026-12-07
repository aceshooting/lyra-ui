import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraDocumentPreview } from '../../lr-document-preview.js';
import '../../lr-document-preview.js';

describe('lr-document-preview local data', () => {
  const fetch = window.fetch;
  afterEach(() => { window.fetch = fetch; });

  it('prefers local JSON and resumes the current URL after data clears', async () => {
    let calls = 0;
    window.fetch = async () => { calls++; return new Response('remote'); };
    const element = await fixture<LyraDocumentPreview>(html`<lr-document-preview
      src="/document" .data=${new Blob(['{"local":true}'], { type: 'application/json' })}></lr-document-preview>`);
    const content = () => element.shadowRoot!.querySelector('pre')?.textContent;
    await waitUntil(() => content() === '{"local":true}');
    element.src = '/replacement';
    element.mimeType = 'text/plain';
    await element.updateComplete;
    expect(calls).to.equal(0);
    element.data = null;
    await waitUntil(() => content() === 'remote');
    expect(calls).to.equal(1);
  });

  it('revokes the local download URL on detach and creates a fresh URL on reconnect', async () => {
    const element = await fixture<LyraDocumentPreview>(html`<lr-document-preview
      .data=${new Uint8Array([0, 1, 2]).buffer} filename="sample.bin"></lr-document-preview>`);
    const link = () => element.shadowRoot!.querySelector<HTMLAnchorElement>('[part="download-link"]');
    await waitUntil(() => !!link());
    const href = link()!.href;
    expect((await fetch(href)).headers.get('Content-Type')).to.equal('application/octet-stream');
    const parent = element.parentNode!;
    element.remove();
    await Promise.resolve();
    expect(await fetch(href).then(() => true, () => false)).to.equal(false);
    parent.appendChild(element);
    await waitUntil(() => !!link() && link()!.href !== href);
    expect([...new Uint8Array(await (await fetch(link()!.href)).arrayBuffer())]).to.deep.equal([0, 1, 2]);
  });
  it('uses the owner window for a foreign File and reads its native image type and name', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const view = frame.contentWindow as Window & typeof globalThis;
    const canvas = view.document.createElement('canvas');
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!)));
    const file = new view.File([blob], 'figure.png', { type: 'image/png' });
    const element = await fixture<LyraDocumentPreview>(html`<lr-document-preview .data=${file}></lr-document-preview>`);
    await waitUntil(() => (element.shadowRoot!.querySelector('img')?.naturalWidth ?? 0) > 0);
    const image = element.shadowRoot!.querySelector('img')!;
    expect(image.alt).to.equal('figure.png');
    expect(element.shadowRoot!.querySelector('[part="filename"]')?.textContent).to.equal('figure.png');
    const href = image.src;
    element.mimeType = 'application/octet-stream';
    await element.updateComplete;
    expect(await fetch(href).then(() => true, () => false)).to.equal(false);
    expect(element.shadowRoot!.querySelector<HTMLAnchorElement>('[download]')?.download).to.equal('figure.png');
  });

  it('serves local SVG as a binary download and removes the link when the host owns downloads', async () => {
    const element = await fixture<LyraDocumentPreview>(html`<lr-document-preview
      .data=${new Blob(['<svg/>'], { type: 'image/svg+xml' })}></lr-document-preview>`);
    const href = element.shadowRoot!.querySelector<HTMLAnchorElement>('[download]')!.href;
    expect((await fetch(href)).headers.get('Content-Type')).to.equal('application/octet-stream');
    element.suppressDownload = true;
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[download]') === null).to.equal(true);
    expect(await fetch(href).then(() => true, () => false)).to.equal(false);
  });

  it('rejects oversized local input before showing a preview or download', async () => {
    const block = new Blob([new Uint8Array(1024 * 1024)]);
    const element = await fixture<LyraDocumentPreview>(html`<lr-document-preview></lr-document-preview>`);
    let errors = 0;
    element.addEventListener('lr-render-error', () => errors++);
    element.data = new Blob(Array<Blob>(26).fill(block));
    await waitUntil(() => errors === 1);
    expect(element.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    expect(element.shadowRoot!.querySelector('[download]') === null).to.equal(true);
    element.data = new Blob([], { type: 'text/plain' });
    await waitUntil(() => element.shadowRoot!.querySelector('pre')?.textContent === '');
  });

  it('aborts a remote read superseded by local bytes and ignores its late completion', async () => {
    let finish!: (response: Response) => void;
    let signal: AbortSignal | null | undefined;
    window.fetch = (_input, init) => {
      signal = init?.signal;
      return new Promise<Response>((resolve) => { finish = resolve; });
    };
    const element = await fixture<LyraDocumentPreview>(html`<lr-document-preview
      mime-type="text/plain" src="/pending"></lr-document-preview>`);
    await waitUntil(() => !!signal);
    element.data = new TextEncoder().encode('current').buffer;
    const text = () => element.shadowRoot!.querySelector('pre')?.textContent;
    await waitUntil(() => text() === 'current');
    expect(signal?.aborted).to.equal(true);
    finish(new Response('obsolete'));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(text()).to.equal('current');
  });

});
