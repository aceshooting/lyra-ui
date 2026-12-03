import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-split-panel.js';

const meta: Meta = {
  title: 'Layout/Split panel',
  component: 'lr-split-panel',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'An accessible two-pane layout with percent/pixel positioning, optional primary-pane preservation, constraints, snapping, keyboard resizing, and horizontal or vertical orientation. The divider keeps its ARIA range numeric while reporting the current percentage through the effective locale. String snap points reflect to the `snap` attribute; callback snap functions are property-only.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

export const EndEdgeRequest: Story = {
  parameters: { docs: { description: { story: 'Resize from primary=end. The request percentage and pixel position both measure the end pane and agree with the accepted property values.' } } },
  render: () => html`<section><lr-split-panel primary="end" position="30" style="block-size:12rem"
    @lr-reposition-request=${(event: CustomEvent<{ position: number; positionInPixels: number }>) => {
      const output = (event.currentTarget as HTMLElement).parentElement!.querySelector('output')!;
      output.textContent = `${event.detail.position.toFixed(1)}% / ${event.detail.positionInPixels.toFixed(1)}px from end`;
    }}><div slot="start">Start</div><div slot="end">End</div></lr-split-panel><output></output></section>`,
};

const paneStyle = 'padding: var(--lr-space-l); block-size: 100%; box-sizing: border-box;';

function capReposition(event: Event): void {
  const request = event as CustomEvent<{ position: number }>;
  if (request.detail.position > 65) request.preventDefault();
}

export const Default: Story = {
  render: () => html`
    <lr-split-panel
      aria-label="Resize editor panes"
      lang="ar-EG"
      .strings=${{ resizeValuePercent: 'النسبة {value} بالمئة' }}
      style="block-size: 16rem; border: var(--lr-border-width-thin) solid var(--lr-color-border)"
    >
      <section slot="start" style=${`${paneStyle} background: var(--lr-color-surface-raised);`}>
        <strong>Source</strong>
        <p>Drag the divider or focus it and use Left/Right.</p>
      </section>
      <section slot="end" style=${paneStyle}>
        <strong>Preview</strong>
        <p>The default position is 50%.</p>
      </section>
    </lr-split-panel>
  `,
};

export const CancelableReposition: Story = {
  name: 'Cancelable reposition',
  parameters: {
    docs: {
      description: {
        story:
          'The shared `lr-resize-request` event proposes a snapped and constrained position on each pointer or keyboard step. This example vetoes positions above 65%. The mirrored `lr-reposition-request` and `lr-reposition` events remain available.',
      },
    },
  },
  render: () => html`
    <lr-split-panel
      aria-label="Resize capped panes"
      style="block-size: 16rem; border: var(--lr-border-width-thin) solid var(--lr-color-border)"
      @lr-resize-request=${capReposition}
    >
      <section slot="start" style=${`${paneStyle} background: var(--lr-color-surface-raised);`}>
        This pane can grow to 65%.
      </section>
      <section slot="end" style=${paneStyle}>
        Further drag or ArrowRight proposals are vetoed.
      </section>
    </lr-split-panel>
  `,
};

export const Vertical: Story = {
  render: () => html`
    <lr-split-panel
      orientation="vertical"
      position="35"
      aria-label="Resize stacked panes"
      style="block-size: 24rem; border: var(--lr-border-width-thin) solid var(--lr-color-border)"
    >
      <section slot="start" style=${`${paneStyle} background: var(--lr-color-surface-raised);`}>
        Timeline
      </section>
      <section slot="end" style=${paneStyle}>Details</section>
    </lr-split-panel>
  `,
};

export const FixedPrimaryWithConstraints: Story = {
  name: 'Fixed primary + constraints',
  render: () => html`
    <lr-split-panel
      primary="start"
      position-in-pixels="240"
      aria-label="Resize navigation"
      style="block-size: 16rem; --min: 10rem; --max: 22rem; border: var(--lr-border-width-thin) solid var(--lr-color-border)"
    >
      <nav
        slot="start"
        aria-label="Project"
        style=${`${paneStyle} background: var(--lr-color-surface-raised);`}
      >
        The start pane remains 240px wide when the story canvas resizes.
      </nav>
      <main slot="end" style=${paneStyle}>Flexible workspace</main>
    </lr-split-panel>
  `,
};

export const SnappingAndCustomDivider: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'String snapping parses one cached numeric projection per `snap` value: at most the first 16,384 UTF-16 code units and 256 finite valid pixel, percentage, or `repeat()` tokens participate.',
      },
    },
  },
  render: () => html`
    <lr-split-panel
      snap="25% 50% 75%"
      snap-threshold="16"
      aria-label="Resize snapping panes"
      style="block-size: 16rem; border: var(--lr-border-width-thin) solid var(--lr-color-border)"
    >
      <section slot="start" style=${`${paneStyle} background: var(--lr-color-surface-raised);`}>
        Snaps at 25%, 50%, and 75%
      </section>
      <span slot="divider" aria-hidden="true">⋮</span>
      <section slot="end" style=${paneStyle}>Custom divider content</section>
    </lr-split-panel>
  `,
};

export const RightToLeft: Story = {
  render: () => html`
    <lr-split-panel
      dir="rtl"
      position="35"
      aria-label="تغيير حجم الجزأين"
      style="block-size: 16rem; border: var(--lr-border-width-thin) solid var(--lr-color-border)"
    >
      <section slot="start" style=${`${paneStyle} background: var(--lr-color-surface-raised);`}>
        البداية المنطقية
      </section>
      <section slot="end" style=${paneStyle}>النهاية المنطقية</section>
    </lr-split-panel>
  `,
};

export const NarrowLongPanes: Story = {
  name: 'Narrow long panes (320px, LTR and RTL)',
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m)">
      <lr-split-panel
        aria-label="Resize narrow panes"
        style="inline-size: 320px; max-inline-size: 100%; block-size: 200px; border: var(--lr-border-width-thin) solid var(--lr-color-border)"
      >
        <section
          slot="start"
          style=${`${paneStyle} background: var(--lr-color-surface-raised);`}
        >
          <strong>Start pane</strong>
          <p style="margin: var(--lr-space-s) 0 0">
            <code>unbrokenpanecontentmustwrapinsideanarrowallocatedsplitpanelwithoutcreatingahorizontalscrollbar</code>
          </p>
        </section>
        <section slot="end" style=${paneStyle}>
          <strong>End pane</strong>
          <p style="margin: var(--lr-space-s) 0 0">
            <code>unbrokenpanecontentmustwrapinsideanarrowallocatedsplitpanelwithoutcreatingahorizontalscrollbar</code>
          </p>
        </section>
      </lr-split-panel>

      <lr-split-panel
        dir="rtl"
        aria-label="تغيير حجم الجزأين الضيقين"
        style="inline-size: 320px; max-inline-size: 100%; block-size: 200px; border: var(--lr-border-width-thin) solid var(--lr-color-border)"
      >
        <section
          slot="start"
          style=${`${paneStyle} background: var(--lr-color-surface-raised);`}
        >
          <strong>البداية المنطقية</strong>
          <p style="margin: var(--lr-space-s) 0 0">
            <code>unbrokenpanecontentmustwrapinsideanarrowallocatedsplitpanelwithoutcreatingahorizontalscrollbar</code>
          </p>
        </section>
        <section slot="end" style=${paneStyle}>
          <strong>النهاية المنطقية</strong>
          <p style="margin: var(--lr-space-s) 0 0">
            <code>unbrokenpanecontentmustwrapinsideanarrowallocatedsplitpanelwithoutcreatingahorizontalscrollbar</code>
          </p>
        </section>
      </lr-split-panel>
    </div>
  `,
};

export const HairlineDivider: Story = {
  render: () => html`
    <style>
      @media (hover: hover) and (pointer: fine) {
        .hairline-divider {
          --lr-split-panel-divider-min-hit-area: var(--lr-space-l);
          --lr-split-panel-divider-hit-area: var(--lr-space-l);
        }
      }
    </style>
    <lr-split-panel
      class="hairline-divider"
      style="
        block-size: 12rem;
        --lr-split-panel-divider-width: var(--lr-size-1px);
        --lr-split-panel-divider-color: var(--lr-color-border-subtle);
      "
    >
      <div slot="start" style=${paneStyle}>Files</div>
      <div slot="end" style=${paneStyle}>Preview</div>
    </lr-split-panel>
  `,
};

export const RememberedDivider: Story = {
  render: () => html`<lr-split-panel storage-key="storybook-workbench" default-position="35" primary="start"
      style="block-size:12rem">
    <section slot="start">Outline</section>
    <section slot="end">Content</section>
  </lr-split-panel>`,
};

/** Below `stack-breakpoint` (measured on the component's own inline size) the panes stack at their
 *  natural block size and the divider disappears. Drag the frame's corner to cross it. */
export const StackedBelowBreakpoint: Story = {
  render: () => html`<div
    style="resize: inline; overflow: auto; inline-size: 40rem; max-inline-size: 100%; block-size: 16rem; border: 1px dashed var(--lr-color-border)"
  >
    <lr-split-panel stack-breakpoint="32rem" position="40">
      <div slot="start" style="padding: var(--lr-space-m)">Controls pane</div>
      <div slot="end" style="padding: var(--lr-space-m)">Results pane</div>
    </lr-split-panel>
  </div>`,
};
