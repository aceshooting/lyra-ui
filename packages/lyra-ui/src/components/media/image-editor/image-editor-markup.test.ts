import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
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
  bitmap.close();
  return { width: canvas.width, height: canvas.height, at: (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data] };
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

  for (const key of ['Enter', 'Escape']) {
    it(`leaves a keyboard shape active when a legacy IME owns ${key}`, async () => {
      const { el, root } = await editor();
      root.querySelector<HTMLButtonElement>('[data-tool="rect"]')!.click();
      await el.updateComplete;
      const canvas = root.querySelector('canvas')!;
      await focusByKeyboard(canvas);
      await sendKeys({ press: 'Enter' });
      await sendKeys({ press: 'Shift+ArrowRight' });
      await sendKeys({ press: 'Shift+ArrowDown' });

      const composing = new KeyboardEvent('keydown', { key, keyCode: 229, bubbles: true, cancelable: true });
      expect(composing.isComposing).to.equal(false);
      expect(composing.keyCode).to.equal(229);
      canvas.dispatchEvent(composing);
      expect(composing.defaultPrevented).to.equal(false);
      expect(el.annotations.length).to.equal(0);

      await sendKeys({ press: 'Enter' });
      expect(el.annotations.map(({ tool }) => tool)).to.deep.equal(['rect']);
    });
  }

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

  it('clears undo history when a reset image is removed', async () => {
    const { el } = await editor();
    el.annotations = [{ tool: 'rect', points: [[10, 10], [50, 50]] }];
    await el.updateComplete;
    el.reset();
    expect(el.annotations.length).to.equal(0);
    el.src = '';
    await el.updateComplete;
    expect(el.undo()).to.equal(false);
    expect(el.annotations.length).to.equal(0);
  });

  it('clears redo history when replacing an image after undoing its only stroke', async () => {
    const { el, root } = await editor();
    root.querySelector<HTMLButtonElement>('[data-tool="pen"]')!.click();
    await el.updateComplete;
    const canvas = root.querySelector('canvas')!;
    pointer(canvas, 'pointerdown', 0.25, 0.5);
    pointer(canvas, 'pointerup', 0.75, 0.5);
    expect(el.undo()).to.equal(true);
    expect(el.annotations.length).to.equal(0);
    el.src = `${halves()}#replacement`;
    await el.updateComplete;
    expect(el.redo()).to.equal(false);
    expect(el.annotations.length).to.equal(0);
  });

  it('keeps annotations supplied with the replacement image as its new baseline', async () => {
    const { el } = await editor();
    el.annotations = [{ tool: 'rect', points: [[10, 10], [50, 50]] }];
    await el.updateComplete;
    el.reset();
    const replacement: LyraImageEditorAnnotation[] = [{ tool: 'arrow', points: [[20, 20], [60, 60]] }];
    el.src = `${halves()}#replacement`;
    el.annotations = replacement;
    await el.updateComplete;
    expect(el.annotations).to.deep.equal(replacement);
    expect(el.undo()).to.equal(false);
    expect(el.redo()).to.equal(false);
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

  it('previews a pointer shape, discards it on tool switch, and exports only the committed arrow and pen', async () => {
    const { el, root } = await editor(html`<lr-image-editor .tools=${['rect', 'arrow', 'pen']}
      style="--lr-image-editor-markup-color: rgb(255, 0, 255)" .src=${halves()}></lr-image-editor>`);
    const canvas = root.querySelector('canvas')!;
    const tool = (id: string) => root.querySelector<HTMLButtonElement>(`[data-tool="${id}"]`)!;
    tool('rect').click();
    await waitUntil(() => canvas.getAttribute('aria-description')?.includes('Press Enter'));
    pointer(canvas, 'pointerdown', 0.125, 0.25);
    pointer(canvas, 'pointermove', 0.375, 0.5);
    await waitUntil(() => previewPixel(root, 100, 50)[2] === 255);
    expect((await blobPixels(await el.exportBlob())).at(100, 50)).to.deep.equal([200, 0, 0, 255]);

    canvas.style.setProperty('cursor', 'wait', 'important');
    tool('arrow').click();
    await el.updateComplete;
    await waitUntil(() => previewPixel(root, 100, 50)[2] === 0);
    pointer(canvas, 'pointerup', 0.375, 0.5);
    expect(el.annotations).to.deep.equal([]);

    pointer(canvas, 'pointerdown', 0.125, 0.5);
    pointer(canvas, 'pointermove', 0.375, 0.5);
    pointer(canvas, 'pointerup', 0.375, 0.5);
    expect(el.annotations.map(({ tool }) => tool)).to.deep.equal(['arrow']);
    tool('pen').click();
    await el.updateComplete;
    await nextFrame();
    pointer(canvas, 'pointerdown', 0.625, 0.25);
    pointer(canvas, 'pointermove', 0.75, 0.25);
    pointer(canvas, 'pointerup', 0.875, 0.25);
    expect(el.annotations.map(({ tool }) => tool)).to.deep.equal(['arrow', 'pen']);
    const pixels = await blobPixels(await el.exportBlob());
    expect(pixels.at(100, 100)).to.deep.equal([255, 0, 255, 255]);
    expect(pixels.at(300, 50)).to.deep.equal([255, 0, 255, 255]);
    expect(pixels.at(100, 50)).to.deep.equal([200, 0, 0, 255]);

    tool('pen').click();
    await el.updateComplete;
    expect(canvas.hasAttribute('tabindex')).to.equal(false);
    expect(canvas.hasAttribute('aria-description')).to.equal(false);
    expect(canvas.style.getPropertyValue('cursor')).to.equal('wait');
    expect(canvas.style.getPropertyPriority('cursor')).to.equal('important');
  });

  it('restores a caller preview when markup ends and exports a click-only pen dot', async () => {
    const { el, root } = await editor(html`<lr-image-editor tools="pen" .src=${halves()}
      style="--lr-image-editor-markup-color: rgb(255, 0, 255)"></lr-image-editor>`);
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Edited photo');
    canvas.setAttribute('aria-description', 'Preview description');
    canvas.tabIndex = -1;
    canvas.style.setProperty('cursor', 'wait', 'important');
    canvas.style.setProperty('touch-action', 'pan-y');
    el.before(canvas);
    try {
      el.previewCanvas = canvas;
      const pen = root.querySelector<HTMLButtonElement>('[data-tool="pen"]')!;
      pen.click();
      await waitUntil(() => canvas.getAttribute('aria-description')?.includes('Press Enter'));
      expect(canvas.tabIndex).to.equal(0);
      expect(canvas.getAttribute('aria-description')).to.include('Preview description');
      expect(canvas.style.getPropertyValue('touch-action')).to.equal('none');

      pointer(canvas, 'pointerdown', 100.5 / 400, 100.5 / 200);
      pointer(canvas, 'pointerup', 100.5 / 400, 100.5 / 200);
      expect(el.annotations[0]?.points.length).to.equal(1);
      const pixels = await blobPixels(await el.exportBlob());
      expect(pixels.at(100, 100)[2]).to.be.greaterThan(100);
      expect(pixels.at(110, 110)).to.deep.equal([200, 0, 0, 255]);

      pen.click();
      await waitUntil(() => canvas.getAttribute('aria-description') === 'Preview description');
      expect(canvas.tabIndex).to.equal(-1);
      expect(canvas.style.getPropertyValue('touch-action')).to.equal('pan-y');
      expect(canvas.style.getPropertyValue('cursor')).to.equal('wait');
      expect(canvas.style.getPropertyPriority('cursor')).to.equal('important');
    } finally {
      canvas.remove();
    }
  });

  it('straightens an opaque redaction with the bitmap and restores it through toolbar history', async () => {
    const { el, root } = await editor(html`<lr-image-editor tools="redact"
      style="--lr-image-editor-redact-color: rgb(0 0 255 / 0.2)" .src=${halves()}></lr-image-editor>`);
    el.annotations = [
      { tool: 'redact', points: [[160, 70], [240, 130]] },
      { tool: 'arrow', points: [[150, 100], [250, 100]] },
    ];
    el.editState = { ...el.editState, straighten: 8 };
    await el.updateComplete;
    const pixels = await blobPixels(await el.exportBlob());
    const x = Math.floor(pixels.width / 2);
    const y = Math.floor(pixels.height / 2);
    expect(pixels.at(x - 15, y)).to.deep.equal([0, 0, 255, 255]);
    expect(pixels.at(x + 15, y)).to.deep.equal([0, 0, 255, 255]);
    expect(pixels.at(x + 80, y)).to.deep.equal([0, 200, 0, 255]);

    const events: number[] = [];
    el.addEventListener('lr-annotation-change', event => events.push(event.detail.annotations.length));
    el.reset();
    await el.updateComplete;
    const undo = root.querySelector<HTMLButtonElement>('[data-history="undo"]')!;
    const redo = root.querySelector<HTMLButtonElement>('[data-history="redo"]')!;
    await focusByKeyboard(undo);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(undo.disabled).to.equal(true);
    expect(root.activeElement?.getAttribute('data-tool')).to.equal('redact');
    await sendKeys({ press: 'Control+y' });
    await el.updateComplete;
    expect(events).to.deep.equal([0, 2, 0]);
    expect(redo.disabled).to.equal(true);
    expect((await blobPixels(await el.exportBlob())).at(185, 100)).to.deep.equal([200, 0, 0, 255]);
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

it('drops released annotation arrays at each level and preserves valid markup', async () => {
  const editor = await fixture<LyraImageEditor>(html`<lr-image-editor></lr-image-editor>`);
  const model = Proxy.revocable<never[]>([], {});
  const released = model.proxy;
  const valid: LyraImageEditorAnnotation = { tool: 'pen', points: [[2, 3]] };
  editor.annotations = [valid];
  model.revoke();
  editor.annotations = released;
  expect(editor.annotations.length).to.equal(0);
  Reflect.set(editor, 'annotations', [
    { tool: 'rect', points: released },
    { tool: 'arrow', points: [[0, 0], released] },
    valid,
  ]);
  expect(editor.annotations).to.deep.equal([valid]);
  expect(Object.isFrozen(editor.annotations[0]!.points)).to.equal(true);
});

it('joins the tool and keyboard sentences through the localized sentencePair template', async () => {
  const { root } = await editor(html`<lr-image-editor tools="pen" .src=${halves()} .strings=${{
    sentencePair: '{second} / {first}', imageEditorToolPenDescription: 'Pen.', imageEditorMarkupKeyboard: 'Keys.',
  }}></lr-image-editor>`);
  const canvas = root.querySelector('canvas')!;
  root.querySelector<HTMLButtonElement>('[data-tool="pen"]')!.click();
  await waitUntil(() => canvas.hasAttribute('aria-description'));
  expect(canvas.getAttribute('aria-description')).to.equal('Keys. / Pen.');
});

it('announces annotation counts with effectiveLocale digits and preserved pluralCount', async () => {
  const arFmt = new Intl.NumberFormat('ar-EG');
  const { el } = await editor(html`
    <lr-image-editor
      lang="ar-EG"
      tools="pen rect"
      .src=${halves()}
      .strings=${{
        ...LYRA_DEFAULT_STRINGS,
        imageEditorAnnotationCount: {
          one: 'one:{count}',
          two: 'two:{count}',
          few: 'few:{count}',
          many: 'many:{count}',
          other: 'other:{count}',
        },
      }}
    ></lr-image-editor>
  `);
  el.annotations = [
    { tool: 'pen', points: [[10, 10], [20, 20]] },
    { tool: 'rect', points: [[30, 30], [50, 50]] },
  ];
  await el.updateComplete;
  // Reset records a history entry, then undo restores the 2 annotations via setAnnotations().
  el.reset();
  await el.updateComplete;
  expect(el.undo()).to.equal(true);
  await el.updateComplete;
  expect(sinkTexts().at(-1)).to.equal(`two:${arFmt.format(2)}`);
});


const blueRedact = '--lr-image-editor-redact-color: rgb(0 0 255)';
const blue = [0, 0, 255, 255];

/** Starts a redaction from the centre to (240, 120) with the keyboard and leaves it unfinished. */
async function openRedaction(template = html`<lr-image-editor tools="redact" style=${blueRedact} .src=${halves()}></lr-image-editor>`) {
  const { el, root } = await editor(template);
  root.querySelector<HTMLButtonElement>('[data-tool="redact"]')!.click();
  await el.updateComplete;
  await focusByKeyboard(root.querySelector('canvas')!);
  for (const press of ['Enter', 'Shift+ArrowRight', 'Shift+ArrowDown']) await sendKeys({ press });
  await waitUntil(() => previewPixel(root, 210, 110)[2] === 255, 'the open shape is painted');
  return { el, root };
}

it('keeps every redaction of a long document through save and restore', async () => {
  const { el } = await editor(html`<lr-image-editor style=${blueRedact} .src=${halves()}></lr-image-editor>`);
  const document: LyraImageEditorAnnotation[] = Array.from({ length: 1000 }, () => ({ tool: 'pen', points: [[1, 1]] }));
  document.push({ tool: 'redact', points: [[100, 50], [200, 150]] });
  el.annotations = document;
  el.annotations = JSON.parse(JSON.stringify(el.annotations));
  expect(el.annotations.length).to.equal(1001);
  expect((await blobPixels(await el.exportBlob())).at(150, 100)).to.deep.equal(blue);

  const kept = el.annotations;
  expect(() => { el.annotations = new Array(100_001); }).to.throw(RangeError);
  expect(el.annotations === kept).to.equal(true);
});

it('keeps the last allowed redaction restorable and refuses more drawings before preview or commit', async () => {
  const notice = 'Limite de dessin atteinte.';
  const { el, root } = await editor(html`<lr-image-editor tools="redact" style=${blueRedact} .src=${halves()}
    .strings=${{ signaturePadDrawingLimit: notice }}></lr-image-editor>`);
  root.querySelector<HTMLButtonElement>('[data-tool="redact"]')!.click();
  await el.updateComplete;
  const canvas = root.querySelector('canvas')!;
  await focusByKeyboard(canvas);
  const press = (key: string) => canvas.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: true, cancelable: true }));
  const events: number[] = [];
  el.addEventListener('lr-annotation-change', event => events.push(event.detail.annotations.length));
  el.annotations = new Array<LyraImageEditorAnnotation>(99_999).fill({ tool: 'pen', points: [[1, 1]] });
  for (const key of ['Enter', 'ArrowRight', 'ArrowDown', 'Enter']) press(key);
  const full = el.annotations;
  expect(full.length).to.equal(100_000);

  // Both attempts happen before a repaint can update the canvas listeners.
  press('Enter');
  expect(press('Escape'), 'no keyboard draft to cancel').to.equal(true);
  pointer(canvas, 'pointerdown', 0.1, 0.1);
  pointer(canvas, 'pointermove', 0.4, 0.4);
  await el.updateComplete;
  await nextFrame();
  expect(sinkTexts().slice(-2)).to.deep.equal([notice, notice]);
  expect(root.querySelector<HTMLElement>('[part="controls"]')!.innerText).to.contain(notice);
  expect(canvas.getAttribute('aria-description')).to.equal(notice);
  expect(previewPixel(root, 210, 110)).to.deep.equal(blue);
  expect(previewPixel(root, 100, 50)).to.deep.equal([200, 0, 0, 255]);
  pointer(canvas, 'pointerup', 0.4, 0.4);
  expect(el.annotations === full).to.equal(true);
  expect(events).to.deep.equal([100_000]);

  // Redo can fill the last slot between pointerdown and pointerup.
  expect(el.undo()).to.equal(true);
  pointer(canvas, 'pointerdown', 0.1, 0.1);
  expect(el.redo()).to.equal(true);
  pointer(canvas, 'pointerup', 0.4, 0.4);
  expect(el.annotations === full).to.equal(true);
  expect(sinkTexts().at(-1)).to.equal(notice);
  el.reset();
  expect(el.annotations.length).to.equal(0);
  expect(el.undo()).to.equal(true);
  el.annotations = JSON.parse(JSON.stringify(el.annotations));
  expect(el.annotations.length).to.equal(100_000);
  expect((await blobPixels(await el.exportBlob())).at(210, 110)).to.deep.equal(blue);
});

it('drops an unfinished redaction when a same-size image replaces the source with the tool still active', async () => {
  const { el, root } = await openRedaction();
  const loaded = oneEvent(el, 'lr-load');
  el.src = `${halves()}#replacement`;
  await loaded;
  expect(root.querySelector('[data-tool="redact"]')?.getAttribute('aria-pressed')).to.equal('true');
  expect(el.annotations.length).to.equal(0);
  expect(previewPixel(root, 210, 110)).to.deep.equal([0, 200, 0, 255]);
  expect((await blobPixels(await el.exportBlob())).at(210, 110)).to.deep.equal(previewPixel(root, 210, 110));
});

const interruptions: [string, (el: LyraImageEditor) => void][] = [
  ['its tool is removed', el => { el.tools = []; }],
  ['the crop box was shown', el => { el.cropBox = true; }],
  ['the split comparison was shown', el => { el.comparison = 'split'; }],
];
for (const [name, interrupt] of interruptions) {
  it(`drops an unfinished redaction from the preview when ${name}`, async () => {
    const { el, root } = await openRedaction();
    interrupt(el);
    await el.updateComplete;
    el.cropBox = false;
    el.comparison = 'buttons';
    await el.updateComplete;
    await waitUntil(() => previewPixel(root, 210, 110)[2] === 0, 'the preview shows the image again');
    expect(el.annotations.length).to.equal(0);
    expect((await blobPixels(await el.exportBlob())).at(210, 110)).to.deep.equal(previewPixel(root, 210, 110));
  });
}

it('drops an unfinished redaction when the preview moves to another canvas', async () => {
  const { el } = await openRedaction();
  const canvas = document.createElement('canvas');
  el.previewCanvas = canvas;
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  expect([...canvas.getContext('2d')!.getImageData(210, 110, 1, 1).data]).to.deep.equal([0, 200, 0, 255]);
});

it('exports a redaction the keyboard left unfinished when Export is pressed', async () => {
  const { el, root } = await openRedaction();
  const exported = oneEvent(el, 'lr-export');
  [...root.querySelectorAll<HTMLButtonElement>('.actions button')].at(-1)!.click();
  const { detail } = await exported;
  expect((await blobPixels(detail.blob)).at(210, 110)).to.deep.equal(blue);
  expect(el.annotations.map(({ tool }) => tool)).to.deep.equal(['redact']);
});

it('names a decorative preview while the crop box makes it focusable', async () => {
  const { el, root } = await editor(html`<lr-image-editor alt="" crop-box .src=${halves()}></lr-image-editor>`);
  const canvas = root.querySelector('canvas')!;
  expect([canvas.tabIndex, canvas.getAttribute('role'), canvas.getAttribute('aria-label')]).to.deep.equal([0, 'img', 'Image editor']);
  el.cropBox = false;
  await el.updateComplete;
  expect([canvas.tabIndex, canvas.getAttribute('role'), canvas.hasAttribute('aria-label')]).to.deep.equal([-1, 'presentation', false]);
});

it('draws markup over the adjusted picture without computing its pixels again', async () => {
  const { el, root } = await editor();
  el.editState = { ...el.editState, adjustments: { ...el.editState.adjustments, contrast: 40 } };
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  const canvas = root.querySelector('canvas')!;
  const before = previewPixel(root, 20, 180);
  const read = CanvasRenderingContext2D.prototype.getImageData;
  let passes = 0;
  CanvasRenderingContext2D.prototype.getImageData = function (...args) { if (args[2] > 1) passes += 1; return read.apply(this, args); };
  try {
    root.querySelector<HTMLButtonElement>('[data-tool="pen"]')!.click();
    await el.updateComplete;
    pointer(canvas, 'pointerdown', .2, .2);
    for (const place of [.3, .4, .5, .6]) {
      pointer(canvas, 'pointermove', place, .3);
      await nextFrame();
      await nextFrame();
    }
    pointer(canvas, 'pointerup', .6, .3);
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
  } finally {
    CanvasRenderingContext2D.prototype.getImageData = read;
  }
  expect(passes).to.be.at.most(1);
  expect(el.annotations.length).to.equal(1);
  expect(previewPixel(root, 20, 180)).to.deep.equal(before);
});
