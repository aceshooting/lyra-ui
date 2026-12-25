import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-pptx-viewer.js';
import { pptExample } from '../../../../test/fixtures/legacy-office-examples.js';

const meta: Meta = {
  title: 'PptxViewer',
  component: 'lr-pptx-viewer',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'Best-effort, client-side PPTX rendering with a persistent notice about unsupported advanced PowerPoint features. Embedded package media remains available; presentation-linked external media is blocked in slides and thumbnails.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const fixtureUrl = new URL('./fixtures/table-stale-frame.pptx', import.meta.url).href;

export const RealFixture: Story = {
  name: 'Real PPTX fixture',
  render: () => html`<lr-pptx-viewer
    style="display:block; min-height:24rem; --lr-viewer-pager-button-hover-bg: var(--lr-color-warning-quiet);"
    src=${fixtureUrl}
    name="Table fixture"
    page="1"
    @lr-page-viewer-state-change=${(event: CustomEvent) => console.info('PPTX page state', event.detail)}
    @lr-viewer-diagnostic=${(event: CustomEvent) => console.warn('PPTX diagnostic', event.detail)}
  ></lr-pptx-viewer>`,
};

export const MissingSource: Story = {
  name: 'No source',
  render: () => html`<lr-pptx-viewer></lr-pptx-viewer>`,
};

export const UnsafeSource: Story = {
  name: 'Unsafe source',
  render: () => html`<lr-pptx-viewer .src=${'javascript:alert(1)'}></lr-pptx-viewer>`,
};

export const RightToLeft: Story = {
  render: () => html`<div dir="rtl">
    <lr-pptx-viewer
      style="display:block; min-height:24rem;"
      src=${fixtureUrl}
      name="Table fixture"
    ></lr-pptx-viewer>
  </div>`,
};

// The nav row (previous-button, slide-count text, next-button) is `justify-content: space-between`
// with no flex-wrap fallback and had no narrow-allocation coverage.
export const Narrow320: Story = {
  render: () => html`<div style="max-inline-size:320px"><lr-pptx-viewer style="display:block; min-height:24rem;" src=${fixtureUrl} name="Table fixture"></lr-pptx-viewer></div>`,
};

export const LocalFile: Story = {
  name: 'Local file (data)',
  render: () => html`<div><label>Choose a presentation
    <input type="file" accept=".pptx" @change=${(event: Event) => {
      const input = event.currentTarget as HTMLInputElement;
      const viewer = input.closest('div')!.querySelector('lr-pptx-viewer')!;
      viewer.data = input.files?.[0] ?? null;
    }}>
  </label>
  <p>Click a document link to inspect its destination. <output></output></p>
  <lr-pptx-viewer style="display:block; min-height:24rem;" links="event"
    @lr-link-activate=${(event: CustomEvent<{ href: string }>) => {
      const viewer = event.currentTarget as HTMLElement;
      viewer.closest('div')!.querySelector('output')!.value = event.detail.href;
    }}></lr-pptx-viewer></div>`,
};

export const ZoomAndFit: Story = {
  name: 'Zoom and fit',
  render: () => html`<div>
    <label>Zoom
      <input type="range" min="0.25" max="4" step="0.25" value="1" @input=${(event: Event) => {
        const input = event.currentTarget as HTMLInputElement;
        input.closest('div')!.querySelector('lr-pptx-viewer')!.zoom = Number(input.value);
      }}>
    </label>
    <label><input type="checkbox" @change=${(event: Event) => {
      const input = event.currentTarget as HTMLInputElement;
      input.closest('div')!.querySelector('lr-pptx-viewer')!.fit = input.checked ? 'none' : 'width';
    }}> Intrinsic slide size</label>
    <lr-pptx-viewer style="display:block;" max-height="24rem" src=${fixtureUrl} name="Table fixture"></lr-pptx-viewer>
  </div>`,
};

export const SpeakerNotes: Story = {
  name: 'Speaker notes',
  render: () => html`<lr-pptx-viewer
    style="display:block; --lr-pptx-viewer-notes-max-height: 8rem;"
    max-height="24rem"
    show-notes
    src=${fixtureUrl}
    name="Table fixture"
  ></lr-pptx-viewer>`,
};

export const PresenterFullscreen: Story = {
  name: 'Presenter fullscreen',
  render: () => html`<div>
    <button type="button" @click=${(event: Event) => {
      const viewer = (event.currentTarget as HTMLElement).closest('div')!.querySelector('lr-pptx-viewer')!;
      if (viewer.canRequestFullscreen()) void viewer.requestFullscreen().catch(() => undefined);
    }}>Present</button>
    <lr-pptx-viewer
      style="display:block;"
      max-height="24rem"
      src=${fixtureUrl}
      name="Table fixture"
      @lr-fullscreen-change=${(event: CustomEvent<{ fullscreen: boolean }>) => console.info('PPTX fullscreen', event.detail.fullscreen)}
    ></lr-pptx-viewer>
  </div>`,
};

export const BinaryPresentation: Story = {
  name: 'PowerPoint 97 to 2003 file',
  parameters: { docs: { description: { story: 'A `.ppt` file opens in a built-in reader that needs no peer. The second slide holds an EMF picture.' } } },
  render: () => html`<lr-pptx-viewer style="display:block; min-height:24rem;" .data=${pptExample()} name="status.ppt"></lr-pptx-viewer>`,
};
