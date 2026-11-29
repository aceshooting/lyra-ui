import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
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
