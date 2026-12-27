import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraImageEditor, LyraImageEditorEditState } from '../../src/components/lr-image-editor.js';

async function preloadedPhoto(width: number, height: number): Promise<string> {
  const sample = document.createElement('canvas');
  sample.width = width;
  sample.height = height;
  const url = sample.toDataURL();
  const preload = new Image();
  preload.src = url;
  await preload.decode();
  return url;
}

it('edits and exports a preloaded image after hydration', async () => {
  const url = await preloadedPhoto(5, 3);
  const editor = await ssrFixture<LyraImageEditor>(html`<lr-image-editor src=${url} alt="Photo"></lr-image-editor>`);
  await waitUntil(() => editor.shadowRoot!.querySelector('canvas')?.width === 5);
  expect((await editor.exportBlob()).type).to.equal('image/png');
});

it('restores the supplied edit when the server-rendered image becomes a split preview', async () => {
  const url = await preloadedPhoto(8, 4);
  const edit: LyraImageEditorEditState = {
    adjustments: {
      exposure: 18, contrast: 0, highlights: 0, shadows: 0, saturation: 0, vibrance: 0, warmth: 0, tint: 0, vignette: 0,
    },
    aspect: 0, freeCrop: false, cropScale: 100, cropX: 50, cropY: 50,
    straighten: 0, turns: 1, flipX: false, flipY: false,
  };
  const template = html`<lr-image-editor src=${url} alt="Photo" comparison="split" preview-max-edge="4"
    .editState=${edit}></lr-image-editor>`;
  const served = (await ssrStaticDocument(template)).querySelector('lr-image-editor')!.shadowRoot!;
  expect(served.querySelector('img')!.getAttribute('src')).to.equal(url);
  expect(served.querySelectorAll('canvas').length).to.equal(0);
  expect(served.querySelectorAll('select').length).to.equal(0);

  const editor = await ssrFixture<LyraImageEditor>(template);
  const root = editor.shadowRoot!;
  await waitUntil(() => root.querySelector('canvas')?.height === 4, 'the restored quarter-turn must paint a bounded portrait preview');
  expect(root.querySelector('canvas')!.width).to.equal(2);
  expect(root.querySelector<HTMLInputElement>('[part="comparison-slider"]')?.value).to.equal('50');
  expect(root.querySelector<HTMLInputElement>('input[name="exposure"]')?.valueAsNumber).to.equal(18);
  for (const [name, selected] of [['preset', 'custom'], ['aspect', '0']] as const) {
    const select = root.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
    expect(Array.from(select.selectedOptions, option => option.value)).to.deep.equal([selected]);
    expect(select.querySelectorAll('option[selected]').length).to.equal(0);
  }
  expect(editor.editState).to.deep.equal(edit);
  const image = await createImageBitmap(await editor.exportBlob());
  try {
    expect([image.width, image.height]).to.deep.equal([4, 8]);
  } finally {
    image.close();
  }
});
