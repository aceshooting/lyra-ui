import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraSheet } from '../../lr-sheet.js';
import '../../lr-sheet.js';

const meta: Meta = {
  title: 'Overlays/Sheet',
  component: 'lr-sheet',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const BottomDetents: Story = {
  render: (_args, context) => html`
    <div>
      <button
        type="button"
        @click=${(event: Event) => {
          const sheet = (event.currentTarget as HTMLElement).nextElementSibling as LyraSheet;
          void sheet.show(0);
        }}
      >
        Open bottom sheet
      </button>
      <lr-sheet
        .open=${context.viewMode !== 'docs'}
        label="Route details"
        detents="0.35,0.65,0.92"
        active-detent="0"
      >
        <button
          slot="header-actions"
          type="button"
          @click=${(event: Event) => {
            const sheet = (event.currentTarget as HTMLElement).closest('lr-sheet') as LyraSheet;
            sheet.snapTo(2);
          }}
        >
          Expand
        </button>
        <p>Drag the handle or use ArrowUp, ArrowDown, Home, End, or Space to move between 35%, 65%, and 92% detents.</p>
        <div slot="footer">
          <button
            type="button"
            @click=${(event: Event) => {
              const sheet = (event.currentTarget as HTMLElement).closest('lr-sheet') as LyraSheet;
              void sheet.hide();
            }}
          >
            Done
          </button>
        </div>
      </lr-sheet>
    </div>
  `,
};

export const NonModalInteractiveBackground: Story = {
  render: (_args, context) => html`
    <div style="min-block-size: 24rem; padding: 1rem;">
      <p>Background dashboard content remains interactive while the non-modal sheet is open.</p>
      <button type="button" @click=${(event: Event) => {
        const button = event.currentTarget as HTMLButtonElement;
        const count = Number(button.dataset.clicks ?? '0') + 1;
        button.dataset.clicks = String(count);
        button.textContent = `Background clicks: ${count}`;
      }}>Background clicks: 0</button>
      <lr-sheet
        .open=${context.viewMode !== 'docs'}
        modal="false"
        label="Inspector"
        detents="0.3,0.6,0.85"
      >
        <p>Inspect selected features while continuing to pan or click controls behind this sheet.</p>
      </lr-sheet>
    </div>
  `,
};

export const EdgePlacements: Story = {
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
      ${(['bottom', 'top', 'start', 'end'] as const).map(
        (placement) => html`
          <button
            type="button"
            @click=${(event: Event) => {
              const container = (event.currentTarget as HTMLElement).parentElement!;
              const sheet = container.querySelector<LyraSheet>(`lr-sheet[placement='${placement}']`);
              void sheet?.show();
            }}
          >
            Open ${placement}
          </button>
        `,
      )}
      <lr-sheet placement="bottom" label="Bottom sheet" detents="0.4,0.8">
        <p>Anchored to the bottom viewport edge.</p>
      </lr-sheet>
      <lr-sheet placement="top" label="Top sheet" detents="0.35,0.75">
        <p>Anchored to the top viewport edge.</p>
      </lr-sheet>
      <lr-sheet placement="start" label="Start sheet" detents="0.3,0.6">
        <p>Anchored to the logical inline-start edge (flips under RTL).</p>
      </lr-sheet>
      <lr-sheet placement="end" label="End sheet" detents="0.3,0.6">
        <p>Anchored to the logical inline-end edge (flips under RTL).</p>
      </lr-sheet>
    </div>
  `,
};

export const WithoutHandle: Story = {
  render: (_args, context) => html`
    <lr-sheet .open=${context.viewMode !== 'docs'} without-handle label="Share" detents="0.4">
      <p>A sheet with one size needs no detent handle. Escape, the backdrop and the close button still dismiss it.</p>
    </lr-sheet>
  `,
};

export const NonDismissibleWithoutHeader: Story = {
  render: (_args, context) => html`
    <lr-sheet
      .open=${context.viewMode !== 'docs'}
      without-header
      dismissible="false"
      aria-label="Persistent media queue"
      detents="0.25,0.6,0.9"
    >
      <p>Custom chrome sheet: drag between detents freely; dismissal is controlled programmatically.</p>
    </lr-sheet>
  `,
};
