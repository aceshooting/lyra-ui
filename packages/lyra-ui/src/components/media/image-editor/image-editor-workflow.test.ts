import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraImageEditor } from './image-editor.class.js';
import '../../lr-image-editor.js';

function photograph(width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgb(35 85 145)';
  context.fillRect(0, 0, width, height);
  context.fillStyle = 'rgb(135 90 45)';
  context.fillRect(width / 2, 0, width / 2, height);
  return canvas.toDataURL();
}

async function decodeCenter(blob: Blob) {
  const image = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    context.drawImage(image, Math.floor(image.width * 0.75), Math.floor(image.height / 2), 1, 1, 0, 0, 1, 1);
    return { size: [image.width, image.height], rgba: [...context.getImageData(0, 0, 1, 1).data] };
  } finally {
    image.close();
  }
}

for (const comparison of ['buttons', 'split'] as const) {
  it(`switches from free crop to ${comparison} comparison without changing the crop or its export`, async () => {
    const external = comparison === 'split';
    const panel = await fixture<HTMLElement>(html`<div>
      ${external ? html`<canvas role="img" aria-label="Edited photo"></canvas>` : ''}
      <lr-image-editor comparison=${comparison} export-src=${photograph(1200, 800)}></lr-image-editor>
    </div>`);
    const editor = panel.querySelector('lr-image-editor')!;
    const root = editor.shadowRoot!;
    if (external) editor.previewCanvas = panel.querySelector('canvas')!;
    editor.editState = { ...editor.editState, cropScale: 50 };
    const loaded = oneEvent(editor, 'lr-load');
    editor.src = photograph(120, 80);
    await loaded;
    const canvas = (external ? panel : root).querySelector('canvas')!;
    const aspect = root.querySelector<HTMLSelectElement>('[name="aspect"]')!;
    const selectAspect = async (value: string) => {
      aspect.value = value;
      aspect.dispatchEvent(new Event('change'));
      await editor.updateComplete;
    };
    const enterFree = async () => {
      await selectAspect('free');
      await waitUntil(() => canvas.tabIndex === 0);
    };
    await enterFree();
    await selectAspect('1');
    await waitUntil(() => canvas.tabIndex !== 0);
    await enterFree();
    await focusByKeyboard(canvas);
    const originalAspect = editor.editState.aspect;
    await sendKeys({ press: 'Shift+ArrowDown' });
    const crop = editor.editState;
    expect(crop.freeCrop).to.equal(true);
    expect(crop.aspect).to.be.lessThan(originalAspect);
    const originalExport = await decodeCenter(await editor.exportBlob());
    expect(originalExport.size[0]).to.be.lessThan(1200);
    expect(originalExport.size[1]).to.be.lessThan(800);
    let changes = 0;
    editor.addEventListener('lr-change', () => { changes++; });

    editor.cropBox = false;
    await editor.updateComplete;
    const open: boolean = editor.cropBox;
    expect(open).to.equal(false);
    const split = root.querySelector('[part="comparison-slider"]');
    const before = [...root.querySelectorAll('button')].find(button => button.textContent === 'Before');
    expect(Boolean(external ? split : before)).to.equal(true);
    expect(canvas.tabIndex).to.equal(-1);
    expect(editor.editState === crop).to.equal(true);
    expect(await decodeCenter(await editor.exportBlob())).to.deep.equal(originalExport);

    editor.cropBox = true;
    await editor.updateComplete;
    expect(canvas.tabIndex).to.equal(0);
    expect(editor.editState === crop).to.equal(true);
    expect(changes).to.equal(0);
    await selectAspect('1');
    expect(canvas.tabIndex).to.equal(0);

    editor.cropBox = false;
    editor.reset();
    await selectAspect('free');
    expect(editor.cropBox).to.equal(true);
    editor.cropBox = false;
    await editor.updateComplete;
    expect(editor.cropBox).to.equal(false);
    editor.cropBox = undefined;
    await editor.updateComplete;
    expect(editor.cropBox).to.equal(true);
    expect(canvas.tabIndex).to.equal(0);
  });
}

it('reveals a painted external preview and exports its edit from the configured original', async () => {
  const preview = photograph(120, 80);
  const original = photograph(1800, 1200);
  const override = photograph(600, 400);
  const panel = await fixture<HTMLElement>(html`<div>
    <canvas hidden role="img" aria-label="Edited photo"></canvas>
    <lr-image-editor export-src=${original} density="compact" .builtinPresets=${['vivid']}
      .presets=${[{ name: 'Silver', adjustments: { saturation: -100 } }]}></lr-image-editor>
  </div>`);
  const editor = panel.querySelector<LyraImageEditor>('lr-image-editor')!;
  const canvas = panel.querySelector('canvas')!;
  const root = editor.shadowRoot!;
  expect(canvas.hidden).to.equal(true);
  const revealed = oneEvent(editor, 'lr-load');
  editor.addEventListener('lr-load', () => { canvas.hidden = false; }, { once: true });
  editor.previewCanvas = canvas;
  editor.src = preview;
  await revealed;
  expect(canvas.hidden).to.equal(false);
  expect([canvas.width, canvas.height]).to.deep.equal([120, 80]);
  expect([...canvas.getContext('2d')!.getImageData(90, 40, 1, 1).data]).to.deep.equal([135, 90, 45, 255]);

  const presets = root.querySelector<HTMLSelectElement>('[name="preset"]')!;
  expect([...presets.options].map(option => option.value)).to.deep.equal(['original', 'vivid', 'app:Silver', 'custom']);
  presets.value = 'app:Silver';
  presets.dispatchEvent(new Event('change'));
  const edit = editor.editState;
  expect(Object.isFrozen(edit)).to.equal(true);
  expect(Object.isFrozen(edit.adjustments)).to.equal(true);
  expect(edit.adjustments.saturation).to.equal(-100);
  await waitUntil(() => {
    const [red, green, blue] = canvas.getContext('2d')!.getImageData(90, 40, 1, 1).data;
    return red === green && green === blue;
  });
  const previewPixel = [...canvas.getContext('2d')!.getImageData(90, 40, 1, 1).data];

  const exported = oneEvent(editor, 'lr-export');
  [...root.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Export image')!.click();
  const event = (await exported) as CustomEvent<{ blob: Blob }>;
  expect(await decodeCenter(event.detail.blob)).to.deep.equal({ size: [1800, 1200], rgba: previewPixel });
  expect(await decodeCenter(await editor.exportBlob())).to.deep.equal({ size: [1800, 1200], rgba: previewPixel });
  expect(await decodeCenter(await editor.exportBlob('image/png', undefined, override))).to.deep.equal({
    size: [600, 400], rgba: previewPixel,
  });
  expect(editor.editState === edit).to.equal(true);
  expect(editor.src).to.equal(preview);
  expect([canvas.width, canvas.height]).to.deep.equal([120, 80]);
});

it('compares edits against neutral or a normalized saved snapshot across restore and reset', async () => {
  const editor = await fixture<LyraImageEditor>(html`<lr-image-editor></lr-image-editor>`);
  const original = editor.editState;
  expect(editor.hasEdits()).to.equal(false);
  editor.editState = { ...original, turns: 1, adjustments: { ...original.adjustments, warmth: 10 } };
  const saved = editor.editState;
  expect(editor.hasEdits()).to.equal(true);
  expect(editor.hasEdits({ ...saved, adjustments: { ...saved.adjustments }, turns: 5 })).to.equal(false);
  let changes = 0;
  editor.addEventListener('lr-change', () => { changes++; });
  editor.comparison = 'split';
  editor.previewMaxEdge = 400;
  editor.cropBox = true;
  await editor.updateComplete;
  expect(editor.hasEdits(saved)).to.equal(false);
  expect(editor.editState === saved).to.equal(true);
  expect(changes).to.equal(0);
  editor.editState = { ...saved, adjustments: { ...saved.adjustments, warmth: 11 } };
  expect(editor.hasEdits(saved)).to.equal(true);
  editor.editState = saved;
  expect(editor.hasEdits(saved)).to.equal(false);
  editor.reset();
  expect(editor.hasEdits()).to.equal(false);
  expect(editor.hasEdits(saved)).to.equal(true);
  expect(changes).to.equal(1);
});

it('counts non-empty annotations in hasEdits(), clears cropBox override on reset(), and retries with reload()', async () => {
  const editor = await fixture<LyraImageEditor>(html`<lr-image-editor></lr-image-editor>`);
  const neutral = editor.editState;
  expect(editor.hasEdits()).to.equal(false);
  editor.annotations = [{ tool: 'rect', points: [[10, 10], [40, 40]] }];
  expect(editor.hasEdits()).to.equal(true);
  expect(editor.hasEdits(neutral)).to.equal(true);

  editor.cropBox = true;
  await editor.updateComplete;
  expect(editor.cropBox).to.equal(true);

  editor.reset();
  await editor.updateComplete;
  expect(editor.cropBox).to.equal(false);
  expect(editor.annotations.length).to.equal(0);
  expect(editor.hasEdits()).to.equal(false);

  const firstError = oneEvent(editor, 'lr-error');
  editor.src = 'javascript:alert(1)';
  await firstError;

  const secondError = oneEvent(editor, 'lr-error');
  editor.reload();
  await secondError;

  const loaded = oneEvent(editor, 'lr-load');
  editor.src = photograph(120, 80);
  await loaded;
  const reloaded = oneEvent(editor, 'lr-load');
  editor.reload();
  await reloaded;
  expect(editor.src.startsWith('data:image/png')).to.equal(true);
});

it('keeps Highlight fill on pressed toggle buttons under forced colors', async function () {
  if (!(await enterForcedColors())) this.skip();
  try {
    const editor = await fixture<LyraImageEditor>(html`<lr-image-editor></lr-image-editor>`);
    const loaded = oneEvent(editor, 'lr-load');
    editor.src = photograph(120, 80);
    await loaded;
    await editor.updateComplete;
    const after = [...editor.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')]
      .find(button => button.getAttribute('aria-pressed') === 'true')!;
    const restingBg = getComputedStyle(after).backgroundColor;
    const restingColor = getComputedStyle(after).color;
    await hoverUntilMatched(after, 'pressed toggle button hovered');
    await sendMouse({ type: 'down' });
    await waitUntil(() => after.matches(':active'), 'pressed toggle button becomes active');
    expect(getComputedStyle(after).backgroundColor).to.equal(restingBg);
    expect(getComputedStyle(after).color).to.equal(restingColor);
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
