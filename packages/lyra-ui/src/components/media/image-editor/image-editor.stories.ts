import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import { until } from 'lit/directives/until.js';
import type { LyraImageEditor } from './image-editor.class.js';
import '../../lr-image-editor.js';

const meta: Meta = {
  title: 'Media & Files/Image Editor',
  component: 'lr-image-editor',
  tags: ['autodocs'],
};

export default meta;

function downloadEdit(event: CustomEvent<{ blob: Blob }>): void {
  const url = URL.createObjectURL(event.detail.blob);
  const link = document.createElement('a');
  link.download = 'mountain-river.png';
  link.href = url;
  try {
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

const source = new URL('../../../../../../.storybook/story-image.svg', import.meta.url).href;

export const Default: StoryObj = {
  render: () => html`<lr-image-editor src=${source} alt="Mountain river"
    @lr-export=${downloadEdit}></lr-image-editor>`,
};

export const SeparatePreview: StoryObj = {
  render: () => html`<figure><canvas role="img" aria-label="Edited mountain river"></canvas></figure>
    <lr-image-editor src=${source} .presets=${[{ name: 'Warm light', adjustments: { warmth: 25, shadows: 12 } }]}
      ${ref(editor => {
        if (editor) (editor as LyraImageEditor).previewCanvas = editor.previousElementSibling?.querySelector('canvas') ?? undefined;
      })}
      @lr-export=${downloadEdit}></lr-image-editor>`,
};

/** Drag or resize the crop on the color-adjusted photo, then release to see the full preview detail. */
export const PhotoPanel: StoryObj = {
  render: () => html`${until(createPhotoCopies().then(({ original }) => {
    let editor: LyraImageEditor | undefined;
    let resetButton: HTMLButtonElement | undefined;
    let cropToggle: HTMLInputElement | undefined;
    return html`<label><input type="checkbox" checked ${ref(node => { cropToggle = node as HTMLInputElement | undefined; })} @change=${(event: Event) => {
      if (editor) editor.cropBox = (event.currentTarget as HTMLInputElement).checked;
    }}> Show crop handles</label>
    <button type="button" ${ref(node => { resetButton = node as HTMLButtonElement | undefined; })}
      @click=${() => editor?.reset()}>Reset edits</button>
    <lr-image-editor ${ref(node => {
      editor = node as LyraImageEditor | undefined;
      if (editor) {
        const initial = editor.editState;
        editor.editState = { ...initial, cropScale: 70, adjustments: { ...initial.adjustments, warmth: 25, contrast: 15 } };
      }
    })}
      src=${original} alt="Mountain river" size="s" comparison="split" crop-box
      @lr-change=${() => {
        if (resetButton && editor) resetButton.disabled = !editor.hasEdits();
        if (cropToggle && editor) cropToggle.checked = editor.cropBox;
      }}
      preview-max-edge="1800" without-builtin-presets
      .cropRatios=${['original', 'free', [4, 5], [3, 2], [1, 1]]}
      .presets=${[{ name: 'Silver', adjustments: { saturation: -100, contrast: 10 } }]}
      @lr-export=${downloadEdit}></lr-image-editor>`;
  }, () => html`<p>Could not load the preview image.</p>`), html`<p>Loading preview image…</p>`)}`,
};

async function createPhotoCopies(): Promise<{ preview: string; original: string }> {
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image canvas is unavailable');
  const renderCopy = (width: number, height: number): string => {
    canvas.width = width;
    canvas.height = height;
    context.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL();
  };
  return { preview: renderCopy(360, 240), original: renderCopy(1800, 1200) };
}

/** Reveal a caller-owned stage after the first draw and export from the higher-resolution original. */
export const ExternalPreviewAndFullResolutionExport: StoryObj = {
  render: () => html`${until(createPhotoCopies().then(({ preview, original }) => {
    let stage: HTMLCanvasElement | undefined;
    return html`<canvas ${ref(node => { stage = node as HTMLCanvasElement | undefined; })}
      hidden role="img" aria-label="Edited mountain river"></canvas>
      <lr-image-editor src=${preview} export-src=${original} comparison="split" size="s"
        .builtinPresets=${['vivid']}
        .presets=${[{ name: 'Silver', adjustments: { saturation: -100, contrast: 10 } }]}
        ${ref(node => { if (node) (node as LyraImageEditor).previewCanvas = stage; })}
        @lr-load=${() => { if (stage) stage.hidden = false; }}
        @lr-error=${() => { if (stage) stage.hidden = true; }}
        @lr-export=${downloadEdit}></lr-image-editor>`;
  }, () => html`<p>Could not load the preview image.</p>`), html`<p>Loading preview image…</p>`)}`,
};

/** Mark up a screenshot with a pen, rectangles and arrows, and redact private details. Redactions
 *  are burned into the exported pixels. Undo and redo cover the markup. */
export const MarkupAndRedaction: StoryObj = {
  render: () => html`<lr-image-editor src=${source} alt="Mountain river" tools="pen rect arrow redact"
    style="--lr-image-editor-markup-color: var(--lr-color-brand)"
    .annotations=${[{ tool: 'rect', points: [[300, 200], [800, 500]] }, { tool: 'arrow', points: [[150, 700], [350, 520]] }]}
    @lr-annotation-change=${(event: CustomEvent<{ annotations: unknown }>) => {
      (event.currentTarget as HTMLElement).dataset['saved'] = JSON.stringify(event.detail.annotations);
    }}
    @lr-export=${downloadEdit}></lr-image-editor>`,
};

export const NarrowEditor: StoryObj = {
  render: () => html`
    <div style="max-inline-size: 20rem">
      <lr-image-editor src=${source} alt="Mountain river" tools="pen rect arrow redact"
        crop-box @lr-export=${downloadEdit}></lr-image-editor>
    </div>
  `,
};
