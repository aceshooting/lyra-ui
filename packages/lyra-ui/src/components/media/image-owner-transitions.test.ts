import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { sendMouse, resetMouse } from '../../../test/wtr-mouse.js';
import '../lr-image-editor.js';
import type { LyraImageEditor } from '../lr-image-editor.js';
import '../lr-image-viewer.js';
import '../lr-lightbox.js';
import '../lr-zoomable-frame.js';
import type { LyraZoomableFrame } from '../lr-zoomable-frame.js';
import type { LyraImageViewer } from '../lr-image-viewer.js';
import type { LyraLightbox } from '../lr-lightbox.js';

const imageUrl = (width: number, height: number) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="navy"/></svg>`,
);

it('restores image controls and rotates the replacement after an offline document transfer', async () => {
  const viewer = await fixture<LyraImageViewer>(html`<lr-image-viewer></lr-image-viewer>`);
  const root = viewer.shadowRoot!;
  const rotate = () => root.querySelector<HTMLButtonElement>('[part="rotate-button"]')!;
  const sizes: number[][] = [];
  viewer.addEventListener('lr-load', event => sizes.push([event.detail.naturalWidth, event.detail.naturalHeight]));
  viewer.src = imageUrl(60, 30);
  await waitUntil(() => sizes.length === 1 && !rotate().disabled);
  const parent = viewer.parentElement!;
  const parked = document.implementation.createHTMLDocument();
  parked.body.append(viewer);
  try {
    viewer.src = 'data:image/png;base64,AAAA';
    parent.append(viewer);
    await waitUntil(() => root.querySelector('[part="error"]') !== null);
    expect(rotate().disabled).to.equal(true);
    viewer.src = imageUrl(16, 48);
    await waitUntil(() => sizes.length === 2 && !rotate().disabled);
    await focusByKeyboard(rotate());
    await sendKeys({ press: 'Enter' });
    await viewer.updateComplete;
    expect(root.querySelector('[part="rotation-frame"]')?.getAttribute('data-rotation')).to.equal('90');
    expect(sizes).to.deep.equal([[60, 30], [16, 48]]);
  } finally { parent.append(viewer); }
});

it('returns lightbox focus to the opener in its new document when the gallery changes documents', async () => {
  const host = await fixture<HTMLElement>(html`<div><button>Open gallery</button><lr-lightbox></lr-lightbox></div>`);
  const box = host.querySelector<LyraLightbox>('lr-lightbox')!;
  box.images = [{ src: imageUrl(20, 10), alt: 'Landscape' }];
  const first = host.querySelector('button')!;
  await focusByKeyboard(first);
  box.open = true;
  const close = () => box.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
  await waitUntil(() => !!close() && box.shadowRoot!.activeElement === close());
  box.open = false;
  await waitUntil(() => document.activeElement === first);
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Gallery destination"></iframe>`);
  const next = frame.contentDocument!;
  const opener = next.createElement('button');
  opener.textContent = 'Open transferred gallery';
  next.body.append(opener, box);
  try {
    await focusByKeyboard(opener);
    box.open = true;
    await waitUntil(() => !!close() && box.shadowRoot!.activeElement === close() && next.activeElement === box);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !box.open && next.activeElement === opener);
    expect(document.activeElement === frame).to.equal(true);
  } finally { host.append(box); }
});

it('applies the destination theme and releases opaque frame focus when a preview changes documents', async () => {
  const box = await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame with-theme-sync sandbox=""
    srcdoc="<button>Preview content</button>"></lr-zoomable-frame>`);
  const original = box.parentElement!;
  const destination = await fixture<HTMLIFrameElement>(html`<iframe title="Preview destination"></iframe>`);
  const next = destination.contentDocument!;
  next.documentElement.setAttribute('data-lr-theme', 'dark');
  const outside = next.createElement('button');
  outside.textContent = 'Close preview';
  next.body.append(outside);
  try {
    await waitUntil(() => box.contentWindow !== null && box.contentDocument === null);
    box.focus();
    await waitUntil(() => box.hasAttribute('data-frame-focused'));
    next.body.append(box);
    box.sandbox = 'allow-same-origin';
    await box.updateComplete;
    await waitUntil(() => box.contentDocument?.querySelector('button')?.textContent === 'Preview content'
      && box.contentDocument?.documentElement.getAttribute('data-lr-theme') === 'dark');
    await focusByKeyboard(outside);
    await waitUntil(() => !box.hasAttribute('data-frame-focused') && next.activeElement === outside);
    next.documentElement.setAttribute('data-lr-theme', 'light');
    await waitUntil(() => box.contentDocument?.documentElement.getAttribute('data-lr-theme') === 'light');
    box.focus();
    await waitUntil(() => box.hasAttribute('data-frame-focused') && next.activeElement === box);
  } finally { original.append(box); }
});

it('abandons a captured markup stroke during document transfer and accepts a fresh stroke on return', async () => {
  const bitmap = document.createElement('canvas');
  bitmap.width = 160;
  bitmap.height = 80;
  const editor = await fixture<LyraImageEditor>(html`<lr-image-editor tools="rect" .src=${bitmap.toDataURL()}></lr-image-editor>`);
  const root = editor.shadowRoot!;
  const parent = editor.parentElement!;
  const parked = document.implementation.createHTMLDocument();
  await waitUntil(() => !!root.querySelector('canvas'));
  root.querySelector<HTMLButtonElement>('[data-tool="rect"]')!.click();
  await editor.updateComplete;
  let changes = 0;
  editor.addEventListener('lr-annotation-change', () => changes++);
  const position = (canvas: HTMLCanvasElement, fraction: number): [number, number] => {
    const rect = canvas.getBoundingClientRect();
    return [Math.round(rect.left + rect.width * fraction), Math.round(rect.top + rect.height * fraction)];
  };
  const drag = async (canvas: HTMLCanvasElement) => {
    canvas.scrollIntoView({ block: 'center' });
    let pressed: number | undefined;
    canvas.addEventListener('pointerdown', event => { pressed = event.pointerId; }, { once: true });
    await sendMouse({ type: 'move', position: position(canvas, 0.3) });
    await sendMouse({ type: 'down' });
    await waitUntil(() => pressed !== undefined && canvas.hasPointerCapture(pressed));
    await sendMouse({ type: 'move', position: position(canvas, 0.65) });
  };
  try {
    await drag(root.querySelector('canvas')!);
    parked.body.append(editor);
    parent.append(editor);
    await editor.updateComplete;
    await sendMouse({ type: 'up' });
    expect(editor.annotations.length).to.equal(0);
    expect(changes).to.equal(0);
    await drag(root.querySelector('canvas')!);
    await sendMouse({ type: 'up' });
    await waitUntil(() => changes === 1);
    expect(editor.annotations.map(shape => shape.tool)).to.deep.equal(['rect']);
  } finally { await resetMouse(); }
});
