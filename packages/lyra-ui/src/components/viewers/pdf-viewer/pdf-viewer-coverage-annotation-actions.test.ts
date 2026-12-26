import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { GlobalWorkerOptions } from 'pdfjs-dist';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';

function pageRoot(viewer: LyraPdfViewer): ShadowRoot | undefined | null {
  return viewer.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot;
}

async function mount(): Promise<LyraPdfViewer> {
  const src = new URL('./fixtures/sample.pdf', import.meta.url).href;
  const viewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate .src=${src}></lr-pdf-viewer>`);
  await waitUntil(() => pageRoot(viewer)?.querySelector('[part="page-canvas"]'), 'render the real PDF page', { timeout: 5000 });
  await waitUntil(() => viewer.shadowRoot!.querySelector('[part="annotation-toolbar"]'), 'render the annotation toolbar');
  return viewer;
}

async function drawingSurface(viewer: LyraPdfViewer): Promise<HTMLElement> {
  const selector = '[part="annotation-surface"]';
  await waitUntil(() => pageRoot(viewer)?.querySelector(selector), 'mount the annotation drawing surface');
  return pageRoot(viewer)!.querySelector<HTMLElement>(selector)!;
}

describe('lr-pdf-viewer annotation actions', () => {
  let worker: string;
  beforeEach(() => {
    worker = GlobalWorkerOptions.workerSrc;
    GlobalWorkerOptions.workerSrc = new URL('../../../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
  });
  afterEach(() => { GlobalWorkerOptions.workerSrc = worker; });

  it('keeps a native mouse press on the drawing surface from starting a selection or drag', async () => {
    const viewer = await mount();
    viewer.annotationTool = 'ink';
    const surface = await drawingSurface(viewer);
    const press = new MouseEvent('mousedown', { bubbles: true, composed: true, cancelable: true, button: 0 });
    surface.dispatchEvent(press);
    const drag = new Event('dragstart', { bubbles: true, composed: true, cancelable: true });
    surface.dispatchEvent(drag);
    expect([press.defaultPrevented, drag.defaultPrevented]).to.deep.equal([true, true]);
  });

  it('places a default-sized signature from the keyboard with the signature tool', async () => {
    const viewer = await mount();
    viewer.annotationTool = 'signature';
    const surface = await drawingSurface(viewer);
    await focusByKeyboard(surface);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => customElements.get('lr-signature-pad') && viewer.shadowRoot!.querySelector('lr-signature-pad'), 'open the signature dialog', { timeout: 5000 });
    const pad = viewer.shadowRoot!.querySelector('lr-signature-pad') as HTMLElement & { strokes: unknown };
    pad.strokes = [[[0.1, 0.5], [0.9, 0.5]]];
    pad.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    await viewer.updateComplete;
    const place = viewer.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="place-signature"]')!;
    await waitUntil(() => place.getAttribute('aria-disabled') === 'false', 'enable placing the drawn signature');
    const created = oneEvent(viewer, 'lr-annotation-create-request');
    place.click();
    const { annotation } = (await created).detail;
    const [left, bottom, right, top] = annotation.rect!;
    expect([annotation.kind, annotation.page, annotation.field]).to.deep.equal(['signature', 1, undefined]);
    expect([Math.round(right - left), Math.round(top - bottom)]).to.deep.equal([180, 60]);
    await waitUntil(() => pageRoot(viewer)?.querySelector('[part~="annotation-signature"]'), 'paint the placed signature');
  });
});
