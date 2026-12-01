import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraImageEditor, LyraImageEditorAnnotation } from './image-editor.class.js';
import { editorBitmapBox } from './image-editor-bitmap-box.js';
import '../../lr-image-editor.js';

/** 400×200: the left half red, the right half green. */
function halves(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 200;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(200, 0, 0)';
  ctx.fillRect(0, 0, 200, 200);
  ctx.fillStyle = 'rgb(0, 200, 0)';
  ctx.fillRect(200, 0, 200, 200);
  return canvas.toDataURL();
}

async function editor(template = html`<lr-image-editor tools="pen rect arrow redact" .src=${halves()}></lr-image-editor>`) {
  const el = await fixture<LyraImageEditor>(template);
  const root = el.shadowRoot!;
  await waitUntil(() => !!root.querySelector('canvas'));
  await nextFrame();
  return { el, root };
}

async function blobPixels(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  return { width: bitmap.width, height: bitmap.height, at: (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data] };
}

function previewPixel(root: ShadowRoot, x: number, y: number): number[] {
  return [...root.querySelector('canvas')!.getContext('2d')!.getImageData(x, y, 1, 1).data];
}

function pointer(canvas: HTMLCanvasElement, type: string, fx: number, fy: number): void {
  const box = editorBitmapBox(canvas);
  canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerId: 7, isPrimary: true, button: 0,
    buttons: type === 'pointerup' ? 0 : 1, clientX: box.x + box.width * fx, clientY: box.y + box.height * fy }));
}

describe('<lr-image-editor> markup', () => {
  it('leaves an editor without tools unchanged', async () => {
    const plain = await editor(html`<lr-image-editor .src=${halves()}></lr-image-editor>`);
    const tooled = await editor();
    expect(plain.el.tools).to.deep.equal([]);
    expect(plain.el.annotations).to.deep.equal([]);
    expect(plain.root.querySelector('.markup, .markup-scope') === null).to.equal(true);
    expect(plain.root.querySelector('canvas')!.hasAttribute('tabindex')).to.equal(false);
    expect(plain.root.querySelector('[part="controls"]')!.firstElementChild!.className).to.equal('actions');
    expect(plain.el.undo()).to.equal(false);
    const a = await blobPixels(await plain.el.exportBlob());
    const b = await blobPixels(await tooled.el.exportBlob());
    expect([a.at(100, 100), a.at(300, 100)]).to.deep.equal([b.at(100, 100), b.at(300, 100)]);
  });

  it('parses the tools attribute and names each tool with a description', async () => {
    const { el, root } = await editor(html`<lr-image-editor tools="redact bogus pen redact" .src=${halves()}
      .strings=${{ imageEditorToolRedact: 'Caviarder' }}></lr-image-editor>`);
    expect(el.tools).to.deep.equal(['redact', 'pen']);
    const toolbar = root.querySelector('[role="toolbar"]')!;
    expect(toolbar.getAttribute('aria-label')).to.equal('Markup tools');
    const buttons = [...toolbar.querySelectorAll('button')];
    expect(buttons.map(button => button.textContent!.trim())).to.deep.equal(['Caviarder', 'Pen', 'Undo', 'Redo']);
    const description = root.getElementById(buttons[0]!.getAttribute('aria-describedby')!)!;
    expect(description.textContent).to.contain('opaque box');
    expect(buttons.map(button => button.getAttribute('aria-pressed'))).to.deep.equal(['false', 'false', null, null]);
    buttons[0]!.click();
    await el.updateComplete;
    expect(buttons[0]!.getAttribute('aria-pressed')).to.equal('true');
    expect(root.querySelector('canvas')!.getAttribute('aria-description')).to.contain('Press Enter to start a shape');
    await expect(el).to.be.accessible();
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`roves tool focus in ${dir} and skips disabled history buttons`, async () => {
      const { root } = await editor(html`<lr-image-editor dir=${dir} tools="pen rect arrow redact" .src=${halves()}></lr-image-editor>`);
      const buttons = [...root.querySelectorAll<HTMLButtonElement>('.markup > button')];
      expect(buttons.map(button => button.tabIndex)).to.deep.equal([0, -1, -1, -1, -1, -1]);
      await focusByKeyboard(buttons[0]!);
      await sendKeys({ press: dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft' });
      expect((root.activeElement as HTMLElement | null)?.dataset['tool']).to.equal('redact');
      await sendKeys({ press: dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight' });
      expect((root.activeElement as HTMLElement | null)?.dataset['tool']).to.equal('pen');
      await sendKeys({ press: 'End' });
      expect((root.activeElement as HTMLElement | null)?.dataset['tool']).to.equal('redact');
    });
  }

  it('draws a redaction with the keyboard and undoes and redoes it', async () => {
    const { el, root } = await editor();
    root.querySelector<HTMLButtonElement>('[data-tool="redact"]')!.click();
    await el.updateComplete;
    const canvas = root.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await sendKeys({ press: 'Enter' });
    for (const key of ['Shift+ArrowRight', 'Shift+ArrowDown']) await sendKeys({ press: key });
    const changed = oneEvent(el, 'lr-annotation-change');
    await sendKeys({ press: 'Enter' });
    const { detail } = await changed;
    expect(detail.annotations.length).to.equal(1);
    const [[x0, y0], [x1, y1]] = detail.annotations[0]!.points as [[number, number], [number, number]];
    expect(detail.annotations[0]!.tool).to.equal('redact');
    expect([x0, y0, x1, y1].map(value => Math.round(value))).to.deep.equal([200, 100, 240, 120]);
    expect(Object.isFrozen(detail.annotations)).to.equal(true);
    expect(el.annotations === detail.annotations).to.equal(true);

    const undone = oneEvent(el, 'lr-annotation-change');
    await sendKeys({ press: 'Control+z' });
    expect((await undone).detail.annotations.length).to.equal(0);
    const redo = root.querySelector<HTMLButtonElement>('[data-history="redo"]')!;
    await el.updateComplete;
    expect(redo.disabled).to.equal(false);
    redo.click();
    await el.updateComplete;
    expect(el.annotations.length).to.equal(1);
    expect(redo.disabled).to.equal(true);
  });

  it('escape abandons a keyboard shape without committing', async () => {
    const { el, root } = await editor();
    root.querySelector<HTMLButtonElement>('[data-tool="rect"]')!.click();
    await el.updateComplete;
    await focusByKeyboard(root.querySelector('canvas')!);
    let events = 0;
    el.addEventListener('lr-annotation-change', () => events++);
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Shift+ArrowRight' });
    await sendKeys({ press: 'Escape' });
    await sendKeys({ press: 'Enter' });
    expect(events).to.equal(0);
    expect(el.annotations.length).to.equal(0);
  });

  it('draws pen strokes with a pointer and discards them on pointercancel', async () => {
    const { el, root } = await editor();
    root.querySelector<HTMLButtonElement>('[data-tool="pen"]')!.click();
    await el.updateComplete;
    const canvas = root.querySelector('canvas')!;
    let events = 0;
    el.addEventListener('lr-annotation-change', () => events++);
    pointer(canvas, 'pointerdown', 0.25, 0.5);
    pointer(canvas, 'pointermove', 0.5, 0.5);
    pointer(canvas, 'pointercancel', 0.5, 0.5);
    await el.updateComplete;
    expect(events).to.equal(0);

    pointer(canvas, 'pointerdown', 0.25, 0.5);
    pointer(canvas, 'pointermove', 0.5, 0.5);
    pointer(canvas, 'pointermove', 0.75, 0.25);
    pointer(canvas, 'pointerup', 0.75, 0.25);
    expect(events).to.equal(1);
    const [annotation] = el.annotations;
    expect(annotation!.tool).to.equal('pen');
    expect(annotation!.points.map(([x, y]) => [Math.round(x), Math.round(y)])).to.deep.equal([[100, 100], [200, 100], [300, 50]]);
  });

  it('keeps markup in source-image space across rotation and burns redactions into the export', async () => {
    const { el } = await editor(html`<lr-image-editor style="--lr-image-editor-redact-color: rgb(0 0 255 / 0.3)"
      .src=${halves()}></lr-image-editor>`);
    let events = 0;
    el.addEventListener('lr-annotation-change', () => events++);
    const annotations: LyraImageEditorAnnotation[] = [{ tool: 'redact', points: [[0, 0], [200, 200]] }];
    el.annotations = annotations;
    expect(events).to.equal(0);
    const flat = await blobPixels(await el.exportBlob());
    for (let x = 0; x < 200; x += 9) for (let y = 0; y < 200; y += 9) expect(flat.at(x, y)).to.deep.equal([0, 0, 255, 255]);
    expect(flat.at(300, 100)).to.deep.equal([0, 200, 0, 255]);

    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.actions button')[2]!.click();
    await el.updateComplete;
    expect(el.editState.turns).to.equal(1);
    const turned = await blobPixels(await el.exportBlob());
    expect([turned.width, turned.height]).to.deep.equal([200, 400]);
    expect(turned.at(100, 100)).to.deep.equal([0, 0, 255, 255]);
    expect(turned.at(100, 300)).to.deep.equal([0, 200, 0, 255]);
  });

  it('validates assigned annotations and clears them with a new source', async () => {
    const { el } = await editor();
    el.annotations = [
      { tool: 'arrow', points: [[1, 2], [3, 4], [5, 6]] },
      { tool: 'laser', points: [[1, 2], [3, 4]] },
      { tool: 'rect', points: [[1, Number.NaN], [3, 4]] },
    ] as unknown as LyraImageEditorAnnotation[];
    expect(JSON.parse(JSON.stringify(el.annotations))).to.deep.equal([{ tool: 'arrow', points: [[1, 2], [5, 6]] }]);
    expect(el.undo()).to.equal(false);
    await el.updateComplete;
    el.src = `${halves()}#next`;
    await el.updateComplete;
    expect(el.annotations.length).to.equal(0);
  });

  it('strokes the preview in the system highlight under forced colors while exports keep the token', async () => {
    const { el, root } = await editor(html`<lr-image-editor style="--lr-image-editor-markup-color: rgb(255, 0, 255)"
      .src=${halves()}></lr-image-editor>`);
    el.annotations = [{ tool: 'rect', points: [[100, 50], [300, 150]] }];
    await el.updateComplete;
    await nextFrame();
    expect(previewPixel(root, 100, 100)).to.deep.equal([255, 0, 255, 255]);
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      el.annotations = [{ tool: 'rect', points: [[100, 50], [300, 150]] }];
      await el.updateComplete;
      await nextFrame();
      expect(previewPixel(root, 100, 100)).to.not.deep.equal([255, 0, 255, 255]);
      expect((await blobPixels(await el.exportBlob())).at(100, 100)).to.deep.equal([255, 0, 255, 255]);
    } finally {
      await setForcedColors('none');
    }
  });

  it('disables drawing tools while the crop box is shown', async () => {
    const { el, root } = await editor();
    el.cropBox = true;
    await el.updateComplete;
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.markup > button')];
    expect(buttons.map(button => button.disabled)).to.deep.equal([true, true, true, true, true, true]);
    expect(buttons.filter(button => button.tabIndex === 0).length).to.equal(1);
  });
});
