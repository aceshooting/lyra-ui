import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-dock-panel.js';

const meta: Meta = {
  title: 'DockPanel',
  component: 'lr-dock-panel',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

const mainContent = html`
  <div style="padding: 1rem;">
    <h3 style="margin-top: 0;">Main content</h3>
    <p>The dock panel drops in next to this content with no layout restructuring — no shared
    parent needs to become an <code>&lt;lr-multi-split&gt;</code> child list.</p>
  </div>
`;

export const DockedEnd: Story = {
  render: () => html`
    <div style="position: relative; height: 20rem; border: 1px solid var(--lr-color-border); display: flex;">
      <div style="flex: 1; overflow: auto;">${mainContent}</div>
      <lr-dock-panel placement="end" extent="280px" min-extent="180px" max-extent="480px">
        <div style="padding: 1rem;">
          <strong>Docked to the end edge</strong>
          <p>Drag the left edge (in LTR) to resize, or focus it and press ArrowLeft/ArrowRight.</p>
        </div>
      </lr-dock-panel>
    </div>
  `,
};

/** A frameless dock whose slotted list owns scrolling under a sticky toolbar. */
export const FramelessContentScroll: Story = {
  render: () => html`
    <div style="position: relative; height: 20rem; border: 1px solid var(--lr-color-border); display: flex;">
      <div style="flex: 1; overflow: auto;">${mainContent}</div>
      <lr-dock-panel placement="end" extent="280px" aria-label="Results"
        style="--lr-dock-panel-bg: transparent; --lr-dock-panel-border: 0; --lr-dock-panel-content-overflow: hidden;">
        <div style="block-size: 100%; overflow: auto;">
          <div style="position: sticky; inset-block-start: 0; padding: 0.5rem 1rem; background: var(--lr-color-surface-raised);">
            <strong>Sticky toolbar</strong>
          </div>
          ${Array.from({ length: 40 }, (_, index) => html`<div style="padding: 0.25rem 1rem;">Result ${index + 1}</div>`)}
        </div>
      </lr-dock-panel>
    </div>
  `,
};

export const CappedResize: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Each pointer or keyboard step proposes an extent through lr-resize-request. Preventing a step keeps the current size; lr-resize-change reports an accepted drag when released.',
      },
    },
  },
  render: () => html`
    <div style="position:relative;block-size:16rem;display:flex">
      <main style="flex:1;min-inline-size:0">Resize the panel up to 360px.</main>
      <lr-dock-panel placement="end" extent="280px" min-extent="180px" max-extent="480px"
        @lr-resize-request=${(event: CustomEvent<{ extent: string }>) => {
          if (parseFloat(event.detail.extent) > 360) event.preventDefault();
        }}>Panel content</lr-dock-panel>
    </div>
  `,
};

export const DockedStart: Story = {
  render: () => html`
    <div style="position: relative; height: 20rem; border: 1px solid var(--lr-color-border); display: flex;">
      <lr-dock-panel placement="start" extent="240px" min-extent="160px" max-extent="400px">
        <div style="padding: 1rem;">
          <strong>Docked to the start edge</strong>
          <p>Drag the right edge (in LTR) to resize.</p>
        </div>
      </lr-dock-panel>
      <div style="flex: 1; overflow: auto;">${mainContent}</div>
    </div>
  `,
};

export const CollapsibleSidebar: Story = {
  args: { disabled: false },
  render: ({ disabled }) => html`
    <div style="position: relative; height: 20rem; border: 1px solid var(--lr-color-border); display: flex;">
      <div style="flex: 1; overflow: auto;">${mainContent}</div>
      <lr-dock-panel placement="end" extent="280px" collapsible ?disabled=${disabled}
        style="--lr-dock-panel-handle-color: var(--lr-color-border-strong); --lr-dock-panel-handle-size: var(--lr-border-width-thick)">
        <div style="padding: 1rem;">
          <strong>Collapsible</strong>
          <p>The chevron button collapses this panel to a persistent rail without losing its
          restored size.</p>
        </div>
      </lr-dock-panel>
    </div>
  `,
};

export const DockedBottom: Story = {
  render: () => html`
    <div style="position: relative; height: 20rem; border: 1px solid var(--lr-color-border); display: flex; flex-direction: column;">
      <div style="flex: 1; overflow: auto;">${mainContent}</div>
      <lr-dock-panel placement="bottom" extent="140px" min-extent="80px" max-extent="320px" collapsible>
        <div style="padding: 1rem;">
          <strong>Docked to the bottom edge</strong>
          <p>Drag the top edge, or use ArrowUp/ArrowDown while the handle is focused.</p>
        </div>
      </lr-dock-panel>
    </div>
  `,
};

export const RtlDockedEnd: Story = {
  render: () => html`
    <div dir="rtl" style="position: relative; height: 20rem; border: 1px solid var(--lr-color-border); display: flex;">
      <div style="flex: 1; overflow: auto;">${mainContent}</div>
      <lr-dock-panel placement="end" extent="280px" min-extent="180px" max-extent="480px">
        <div style="padding: 1rem;">
          <strong>RTL, docked to the end edge</strong>
          <p>"end" now renders on the physical left; the draggable inner edge and arrow-key
          directions both mirror to match.</p>
        </div>
      </lr-dock-panel>
    </div>
  `,
};

export const NarrowRtlLongContent: Story = {
  name: 'Narrow RTL long content (320px)',
  parameters: {
    docs: {
      description: {
        story:
          'An exact 320px allocation exercises `extent`, `min-extent`, long independently scrolling dock/main content, logical RTL end placement, and the collapsed rail with restored expansion size.',
      },
    },
  },
  render: () => html`
    <div
      dir="rtl"
      style="display:flex;inline-size:320px;max-inline-size:100%;block-size:16rem;overflow:hidden;border:1px solid var(--lr-color-border)"
    >
      <main style="flex:1 1 0;min-inline-size:0;overflow:auto;padding:var(--lr-space-s)">
        <strong>مساحة العمل الرئيسية ذات العنوان الطويل جدًا</strong>
        <p>MainWorkspaceContentWithoutAnyNaturalBreakOpportunityMainWorkspaceContentWithoutAnyNaturalBreakOpportunity</p>
      </main>
      <lr-dock-panel
        placement="end"
        extent="240px"
        min-extent="160px"
        max-extent="280px"
        collapsible
      >
        <div style="padding:var(--lr-space-s);white-space:nowrap">
          DockPanelLocalizedContentWithoutAnyNaturalBreakOpportunityDockPanelLocalizedContentWithoutAnyNaturalBreakOpportunity
        </div>
      </lr-dock-panel>
    </div>
  `,
};

export const LiveContainerBounds: Story = {
  name: 'Live container bounds',
  parameters: {
    docs: {
      description: {
        story:
          'Drag the native resize corner on the outer box. The panel clamps immediately when the box becomes narrower than its extent, keeps the separator range truthful, reports its current pixel extent through the effective locale, and does not grow back implicitly when space returns.',
      },
    },
  },
  render: () => html`
    <div
      style="position:relative;resize:horizontal;overflow:auto;inline-size:400px;max-inline-size:100%;min-inline-size:180px;block-size:16rem;border:1px solid var(--lr-color-border)"
    >
      <div style="padding:var(--lr-space-s);max-inline-size:8rem">
        Resize this containing block.
      </div>
      <lr-dock-panel
        lang="ar-EG"
        style="position:absolute;inset-block:0;inset-inline-end:0"
        placement="end"
        extent="350px"
        min-extent="120px"
        .strings=${{ resizeValuePixels: 'العرض {value} بكسل' }}
      >
        <div style="padding:var(--lr-space-s)">
          Live bounds keep the rendered panel and separator ARIA in sync.
        </div>
      </lr-dock-panel>
    </div>
  `,
};

export const NotResizable: Story = {
  render: () => html`
    <div style="position: relative; height: 12rem; border: 1px solid var(--lr-color-border); display: flex;">
      <div style="flex: 1; overflow: auto;">${mainContent}</div>
      <lr-dock-panel placement="end" extent="220px" without-resize collapsible>
        <div style="padding: 1rem;">Fixed-size panel — no drag handle renders at all.</div>
      </lr-dock-panel>
    </div>
  `,
};

export const CollapsedRail: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Rail items show only while collapsed, after the toggle, and each one calls `expand()`. The `collapse-icon` and `expand-icon` slots replace the chevron with panel glyphs; the toggle keeps its localized name.',
      },
    },
  },
  render: () => html`
    <div style="position:relative;block-size:20rem;display:flex">
      <lr-dock-panel placement="start" extent="240px" collapsible collapsed>
        <lr-icon slot="collapse-icon" name="close"></lr-icon>
        <lr-icon slot="expand-icon" name="check"></lr-icon>
        <lr-icon-button slot="rail" icon="search" label="Search"
          @click=${(event: Event) => { (event.currentTarget as HTMLElement).closest('lr-dock-panel')?.expand(); }}></lr-icon-button>
        <lr-icon-button slot="rail" icon="calendar" label="Calendar"
          @click=${(event: Event) => { (event.currentTarget as HTMLElement).closest('lr-dock-panel')?.expand(); }}></lr-icon-button>
        <div style="padding:1rem"><strong>Sections</strong><p>Search and calendar live here.</p></div>
      </lr-dock-panel>
      <main style="flex:1;min-inline-size:0;padding:1rem">Collapse the panel to see its rail.</main>
    </div>
  `,
};

export const ConsumerOwnedToggle: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Without `collapsible` there is no built-in toggle: a button in the content header calls `collapse()` and a rail item calls `expand()`, both firing the cancelable `lr-toggle-request` and `lr-toggle`. Collapsing moves focus to that rail item.',
      },
    },
  },
  render: () => html`
    <div style="position:relative;block-size:16rem;display:flex">
      <main style="flex:1;min-inline-size:0;padding:1rem">Main content</main>
      <lr-dock-panel placement="end" extent="260px">
        <lr-icon-button slot="rail" icon="search" label="Show details"
          @click=${(event: Event) => { (event.currentTarget as HTMLElement).closest('lr-dock-panel')?.expand(); }}></lr-icon-button>
        <div style="display:flex;align-items:center;justify-content:space-between;padding:var(--lr-space-xs) var(--lr-space-s)">
          <strong>Details</strong>
          <lr-icon-button icon="close" label="Collapse details"
            @click=${(event: Event) => { (event.currentTarget as HTMLElement).closest('lr-dock-panel')?.collapse(); }}></lr-icon-button>
        </div>
      </lr-dock-panel>
    </div>
  `,
};
