import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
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

/** A compact side panel with application crop ratios and a draggable before/after divider. */
export const PhotoPanel: StoryObj = {
  render: () => {
    let editor: LyraImageEditor | undefined;
    return html`<label><input type="checkbox" @change=${(event: Event) => {
      if (editor) editor.cropBox = (event.currentTarget as HTMLInputElement).checked;
    }}> Show crop handles</label>
    <button type="button" @click=${() => editor?.reset()}>Reset edits</button>
    <lr-image-editor ${ref(node => { editor = node as LyraImageEditor | undefined; })}
      src=${source} alt="Mountain river" density="compact" comparison="split"
      preview-max-edge="1800" without-builtin-presets
      .cropRatios=${['original', 'free', [4, 5], [3, 2], [1, 1]]}
      .presets=${[{ name: 'Silver', adjustments: { saturation: -100, contrast: 10 } }]}
      @lr-export=${downloadEdit}></lr-image-editor>`;
  },
};
