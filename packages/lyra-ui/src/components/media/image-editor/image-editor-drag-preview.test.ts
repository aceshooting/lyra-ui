import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { editorBitmapBox } from './image-editor-bitmap-box.js';
import type { LyraImageEditor } from './image-editor.class.js';
import '../../lr-image-editor.js';

function stripedSource(offset = 0): string {
  const source = document.createElement('canvas');
  source.width = 1536;
  source.height = 768;
  const context = source.getContext('2d')!;
  context.fillStyle = 'white';
  context.fillRect(0, 0, source.width, source.height);
  context.fillStyle = 'black';
  for (let x = offset; x < source.width; x += 2) context.fillRect(x, 0, 1, source.height);
  return source.toDataURL();
}

async function setup(edge = 1536, contrast = 12) {
  const panel = await fixture<HTMLElement>(html`<div><canvas style="width:320px;height:240px;object-fit:contain"></canvas>
    <lr-image-editor crop-box></lr-image-editor></div>`);
  const canvas = panel.querySelector('canvas')!;
  const editor = panel.querySelector<LyraImageEditor>('lr-image-editor')!;
  editor.previewCanvas = canvas;
  editor.previewMaxEdge = edge;
  editor.editState = { ...editor.editState, freeCrop: true, cropScale: 50, adjustments: { ...editor.editState.adjustments, contrast } };
  editor.src = stripedSource();
  await waitUntil(() => canvas.width === edge && canvas.tabIndex === 0);
  return { editor, canvas };
}

// Neighboring black and white stripes remain distinct at the source resolution.
function detail(canvas: HTMLCanvasElement): number {
  const pixels = canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2 + 11, 2, 1).data;
  return Math.abs(pixels[4]! - pixels[0]!);
}

function pointer(canvas: HTMLCanvasElement, type: string, fraction: number) {
  const box = editorBitmapBox(canvas);
  canvas.dispatchEvent(new PointerEvent(type, { pointerId: 37, isPrimary: true, button: 0,
    clientX: box.x + box.width * fraction, clientY: box.y + box.height / 2, cancelable: true }));
}

it('reduces only the adjusted photo during a real drag and restores fine detail after release', async () => {
  const { canvas, editor } = await setup();
  const box = editorBitmapBox(canvas);
  const y = Math.round(box.y + box.height / 2);
  const move = (fraction: number) => sendMouse({ type: 'move', position: [Math.round(box.x + fraction * box.width), y] });
  expect(detail(canvas)).to.be.greaterThan(225);
  try {
    await move(.75);
    await sendMouse({ type: 'down' });
    await move(.875);
    await waitUntil(() => editor.editState.cropScale === 62.5);
    await nextFrame();
    expect(detail(canvas)).to.be.lessThan(75);
    expect([canvas.width, canvas.height]).to.deep.equal([1536, 768]);
    expect(editorBitmapBox(canvas)).to.deep.equal(box);
    const crop = editor.editState;
    const image = await createImageBitmap(await editor.exportBlob());
    try { expect([image.width, image.height]).to.deep.equal([960, 384]); }
    finally { image.close(); }
    await sendMouse({ type: 'up' });
    await waitUntil(() => detail(canvas) > 225);
    expect(editor.editState).to.equal(crop);
    expect(editor.previewMaxEdge).to.equal(1536);
  } finally {
    await resetMouse();
  }
});

for (const end of ['pointercancel', 'lostpointercapture']) {
  it(`restores the crop preview after ${end} and keeps keyboard edits sharp`, async () => {
    const { canvas, editor } = await setup();
    pointer(canvas, 'pointerdown', .75);
    pointer(canvas, 'pointermove', .875);
    await waitUntil(() => detail(canvas) < 75);
    const resized = editor.editState;
    pointer(canvas, end, .875);
    await waitUntil(() => detail(canvas) > 225);
    expect(editor.editState).to.equal(resized);
    pointer(canvas, 'pointermove', .7);
    expect(editor.editState).to.equal(resized);
    await focusByKeyboard(canvas);
    await sendKeys({ press: 'ArrowLeft' });
    await waitUntil(() => editor.editState.cropX < resized.cropX);
    await nextFrame();
    expect(detail(canvas)).to.be.greaterThan(225);
  });
}

it('keeps neutral pointer previews sharp and honors a smaller configured edge', async () => {
  const { canvas, editor } = await setup(1536, 0);
  pointer(canvas, 'pointerdown', .75);
  pointer(canvas, 'pointermove', .875);
  await editor.updateComplete;
  await nextFrame();
  expect(detail(canvas)).to.be.greaterThan(225);
  pointer(canvas, 'pointerup', .875);
  editor.previewMaxEdge = 512;
  editor.editState = { ...editor.editState, cropScale: 50, aspect: 0, cropX: 50,
    adjustments: { ...editor.editState.adjustments, vignette: 50 } };
  await waitUntil(() => canvas.width === 512);
  const workingWidths: number[] = [];
  const getPixels = CanvasRenderingContext2D.prototype.getImageData;
  try {
    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      workingWidths.push(args[2]);
      return getPixels.apply(this, args);
    };
    pointer(canvas, 'pointerdown', .75);
    pointer(canvas, 'pointermove', .875);
    await waitUntil(() => workingWidths.length > 0);
    expect([...new Set(workingWidths)]).to.deep.equal([512]);
    expect([canvas.width, canvas.height]).to.deep.equal([512, 256]);
  } finally {
    CanvasRenderingContext2D.prototype.getImageData = getPixels;
    pointer(canvas, 'pointercancel', .875);
  }
});

for (const interruption of ['mode', 'canvas', 'source', 'disconnect'] as const) {
  it(`releases drag state when the ${interruption} interrupts an adjusted gesture`, async () => {
    const { canvas, editor } = await setup();
    pointer(canvas, 'pointerdown', .75);
    pointer(canvas, 'pointermove', .875);
    await waitUntil(() => detail(canvas) < 75);
    // The letterboxed image and handles follow the new allocation while capture is active.
    canvas.style.width = '400px';
    await waitUntil(() => editorBitmapBox(canvas).width === 400);
    pointer(canvas, 'pointermove', .8125);
    await waitUntil(() => editor.editState.cropScale === 56.25);
    let active = canvas;
    if (interruption === 'mode') {
      editor.cropBox = false;
      await waitUntil(() => canvas.tabIndex < 0 && detail(canvas) > 225);
      editor.cropBox = true;
    } else if (interruption === 'canvas') {
      active = await fixture<HTMLCanvasElement>(html`<canvas></canvas>`);
      editor.previewCanvas = active;
    } else if (interruption === 'source') {
      editor.src = stripedSource(1);
    } else {
      const parent = editor.parentNode!;
      editor.remove();
      parent.append(editor);
    }
    await waitUntil(() => active.width === 1536 && detail(active) > 225);
    const recovered = editor.editState;
    pointer(canvas, 'pointermove', .75);
    expect(editor.editState).to.equal(recovered);
    expect(editor.previewCanvas === active).to.equal(true);
  });
}

it('zeroes the reduced drag surface when the drag ends', async () => {
  const { canvas } = await setup();
  pointer(canvas, 'pointerdown', .75);
  pointer(canvas, 'pointermove', .875);
  await waitUntil(() => detail(canvas) < 75);
  const surfaces: HTMLCanvasElement[] = [];
  const drawImage = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
    if (args[0] instanceof HTMLCanvasElement && this.canvas === canvas) surfaces.push(args[0]);
    return (drawImage as (...rest: unknown[]) => void).apply(this, args);
  };
  try {
    pointer(canvas, 'pointermove', .9);
    await waitUntil(() => surfaces.length > 0, 'drag repaint draws through the reduced surface');
  } finally {
    CanvasRenderingContext2D.prototype.drawImage = drawImage;
  }
  const surface = surfaces[0]!;
  expect(surface.width).to.be.greaterThan(0);
  pointer(canvas, 'pointerup', .9);
  expect([surface.width, surface.height]).to.deep.equal([0, 0]);
});

it('computes the adjusted pixels once while a crop handle moves, and frees them', async () => {
  const { canvas, editor } = await setup(512);
  const read = CanvasRenderingContext2D.prototype.getImageData;
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  let passes = 0;
  const kept = new Set<HTMLCanvasElement>();
  const drag = async (places: number[]): Promise<void> => {
    pointer(canvas, 'pointerdown', places[0]!);
    for (const place of places.slice(1)) {
      pointer(canvas, 'pointermove', place);
      await editor.updateComplete;
      await nextFrame();
      await nextFrame();
    }
    pointer(canvas, 'pointerup', places.at(-1)!);
    await nextFrame();
    await nextFrame();
  };
  const sizes = (): number[] => [...kept].map(({ width }) => width);
  try {
    // Reading one pixel only resolves a colour.
    CanvasRenderingContext2D.prototype.getImageData = function (...args) { if (args[2] > 1) passes += 1; return read.apply(this, args); };
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      if (args[0] instanceof HTMLCanvasElement) kept.add(args[0]);
      return (draw as (...rest: unknown[]) => void).apply(this, args);
    };
    await drag([.75, .8, .85, .875]);
    expect(passes, 'moves').to.equal(1);
    expect(sizes()).to.deep.equal([512]);
    editor.editState = { ...editor.editState, adjustments: { ...editor.editState.adjustments, contrast: 30 } };
    await waitUntil(() => passes > 1);
    expect(sizes(), 'after a new adjustment').to.deep.equal([0]);
    await drag([.875, .85, .8]);
    expect(passes, 'moves after a new adjustment').to.equal(3);
    expect(sizes()).to.deep.equal([0, 512]);
    editor.src = '';
    await editor.updateComplete;
    expect(sizes(), 'without a source').to.deep.equal([0, 0]);
  } finally {
    CanvasRenderingContext2D.prototype.getImageData = read;
    CanvasRenderingContext2D.prototype.drawImage = draw;
  }
});
