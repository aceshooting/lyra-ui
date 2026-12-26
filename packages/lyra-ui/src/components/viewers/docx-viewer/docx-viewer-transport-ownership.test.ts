import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type JSZipType from 'jszip';
import {
  deferred,
  describeViewerByteTransportOwnership,
} from '../../../../test/contracts/viewer-transport-ownership.js';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import '../../lr-docx-viewer.js';
import { MINIMAL_DOCX_BASE64 } from './fixtures/minimal-docx-fixture.js';

async function bytes(fresh: boolean): Promise<ArrayBuffer> {
  const module = await import('jszip') as unknown as { default: typeof JSZipType };
  const zip = await module.default.loadAsync(
    Uint8Array.from(atob(MINIMAL_DOCX_BASE64), character => character.charCodeAt(0)).buffer,
  );
  // A stored package metadata part distinguishes old and current bytes without corrupting the ZIP.
  zip.file('docProps/transport.txt', fresh ? 'CURRENT_TRANSPORT' : 'RETIRED_TRANSPORT');
  return zip.generateAsync({ type: 'arraybuffer', compression: 'STORE' });
}

function currentBytes(buffer: ArrayBuffer): boolean {
  return new TextDecoder().decode(buffer).includes('CURRENT_TRANSPORT');
}

type Conversion = { value: string; messages: [] };

function installConverter(
  element: LyraDocxViewer,
  convert: (input: { arrayBuffer: ArrayBuffer }) => Promise<Conversion> = async ({ arrayBuffer }) => ({
    value: currentBytes(arrayBuffer) ? '<p>Current document</p>' : '<p>Retired document</p>',
    messages: [],
  }),
): void {
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
    mammoth: { convertToHtml: convert },
    DOMPurify: { sanitize: (value: string) => value },
  });
}

async function loaded(element: LyraDocxViewer): Promise<void> {
  await waitUntil(
    () => element.shadowRoot?.querySelector('[part="content"]')?.textContent?.includes('Current document') === true,
    'the current converted document is shown',
  );
}

function assertCurrent(element: LyraDocxViewer): void {
  const content = element.shadowRoot?.querySelector('[part="content"]')?.textContent ?? '';
  expect(content).to.include('Current document');
  expect(content).not.to.include('Retired document');
}

describeViewerByteTransportOwnership<LyraDocxViewer>({
  tag: 'lr-docx-viewer',
  includeQueuedBeforeReplace: true,
  async mount() {
    const element = await fixture<LyraDocxViewer>(html`<lr-docx-viewer
      .strings=${{ documentPreviewFailedToLoad: 'Document transport unavailable' }}></lr-docx-viewer>`);
    installConverter(element);
    const errors: unknown[] = [];
    element.addEventListener('lr-render-error', event => { errors.push(event.detail.error); });
    return { element, errors };
  },
  bytes,
  loaded,
  assertCurrent,
  extraTests(mount) {
    it('preserves a pending Mammoth conversion across a same-task move without another fetch or conversion', async () => {
      const pending = deferred<Conversion>();
      const fresh = await bytes(true);
      let fetches = 0;
      let conversions = 0;
      window.fetch = async () => { fetches++; return new Response(fresh.slice(0)); };
      const { element, errors } = await mount();
      installConverter(element, () => { conversions++; return pending.promise; });
      try {
        element.src = 'https://example.test/converting.docx';
        await waitUntil(() => conversions === 1, 'Mammoth owns the pending conversion');
        const parent = element.parentNode!;
        element.remove();
        parent.appendChild(element);
        await twoFrames();
        expect(fetches).to.equal(1);
        expect(conversions).to.equal(1);
        pending.resolve({ value: '<p>Current document</p>', messages: [] });
        await loaded(element);
        expect(fetches).to.equal(1);
        expect(conversions).to.equal(1);
        expect(errors).to.deep.equal([]);
        assertCurrent(element);
      } finally {
        element.remove();
        pending.resolve({ value: '<p>Retired document</p>', messages: [] });
        await twoFrames();
      }
    });
  },
});
