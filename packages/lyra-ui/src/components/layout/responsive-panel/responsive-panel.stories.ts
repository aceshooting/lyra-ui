import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-responsive-panel.js';
import '../../lr-page.js';
import type { LyraResponsivePanel } from '../../lr-responsive-panel.js';

const meta: Meta = {
  title: 'ResponsivePanel',
  component: 'lr-responsive-panel',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The same slotted content either docked inline or presented as a full-screen/bottom-sheet overlay. `mode="auto"` (the default) compares the panel’s allocated inline size with `overlay-breakpoint`; `mode="inline"`/`mode="overlay"` force a presentation.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

function openPanel(e: Event): void {
  const trigger = e.currentTarget as HTMLElement;
  const panel = trigger.parentElement!.querySelector('lr-responsive-panel') as LyraResponsivePanel;
  panel.open = true;
}

function vetoPanelClose(event: Event): void {
  event.preventDefault();
  const panel = event.currentTarget as LyraResponsivePanel;
  const status = panel.querySelector<HTMLOutputElement>('[data-close-veto-status]');
  if (status) {
    status.textContent = `Kept open: ${(event as CustomEvent<{ reason: string }>).detail.reason} was vetoed.`;
  }
}

export const DockedInline: Story = {
  name: 'mode="inline" (docked)',
  render: () => html`
    <lr-responsive-panel mode="inline" open style="max-width: 20rem; --lr-responsive-panel-docked-radius: var(--lr-radius); --lr-responsive-panel-bg: var(--lr-color-surface-raised);">
      <span slot="header" style="font-weight: 600;">Filters</span>
      <div style="display: flex; flex-direction: column; gap: 0.5rem;">
        <label><input type="checkbox" checked /> Show archived</label>
        <label><input type="checkbox" /> Only mine</label>
      </div>
      <div slot="footer">
        <button>Apply</button>
      </div>
    </lr-responsive-panel>
  `,
};

/** A docked panel that fills its sized host and lets the slotted list own scrolling. */
export const ContentOwnedScrolling: Story = {
  render: () => html`
    <div style="block-size: 18rem; max-inline-size: 20rem;">
      <lr-responsive-panel mode="inline" open label="Results"
        style="block-size: 100%; --lr-responsive-panel-docked-block-size: 100%; --lr-responsive-panel-body-overflow: hidden; --lr-responsive-panel-padding: 0;">
        <div style="block-size: 100%; overflow: auto;">
          <div style="position: sticky; inset-block-start: 0; padding: 0.5rem 1rem; background: var(--lr-color-surface-raised);">
            <strong>Sticky toolbar</strong>
          </div>
          ${Array.from({ length: 40 }, (_, index) => html`<div style="padding: 0.25rem 1rem;">Result ${index + 1}</div>`)}
        </div>
      </lr-responsive-panel>
    </div>
  `,
};

export const PageAsideOverlay: Story = {
  name: 'Page aside above a sticky header',
  parameters: {
    docs: {
      description: {
        story:
          'The overlay enters the browser top layer while its host remains in the page aside. Sticky headers and clipped ancestors do not cover its controls.',
      },
    },
  },
  render: () => html`
    <lr-page style="--lr-page-header-height: 5rem; --lr-page-aside-width: 20rem;">
      <button
        slot="header"
        @click=${(event: Event) => {
          const page = (event.currentTarget as HTMLElement).closest('lr-page');
          page?.querySelector('lr-responsive-panel')?.show();
        }}
      >Open settings</button>
      <h1>Page content</h1>
      <p>The page header and aside retain their default sticky behavior.</p>
      <lr-responsive-panel slot="aside" mode="overlay" label="Settings">
        <h2 slot="header">Settings</h2>
        <label><input type="checkbox" /> Show archived records</label>
        <button
          slot="footer"
          @click=${(event: Event) => {
            (event.currentTarget as HTMLElement).closest('lr-responsive-panel')?.hide();
          }}
        >Close settings</button>
      </lr-responsive-panel>
    </lr-page>
  `,
};

export const ThemedOverlay: Story = {
  name: 'Themed overlay surface (cssprops)',
  parameters: {
    docs: {
      description: {
        story:
          'Set the overlay scrim, panel background, and panel shadow on this panel or any ancestor. These properties affect only the overlay presentation; docked inline panels retain their page-surface treatment.',
      },
    },
  },
  render: () => html`
    <div
      style="
        --lr-responsive-panel-overlay-color: var(--lr-color-danger-quiet);
        --lr-responsive-panel-overlay-panel-bg: var(--lr-color-surface);
        --lr-responsive-panel-overlay-panel-shadow: var(--lr-shadow-xl);
      "
    >
      <lr-responsive-panel mode="overlay" shape="bottom-sheet" open label="Themed settings">
        <span slot="header" style="font-weight: 600;">Themed settings</span>
        <p style="margin: 0;">This sheet inherits its scrim, surface, and elevation from its wrapper.</p>
        <div slot="footer"><button type="button">Apply</button></div>
      </lr-responsive-panel>
    </div>
  `,
};

export const ForcedOverlayFullscreen: Story = {
  name: 'mode="overlay" shape="fullscreen"',
  render: () => html`
    <div>
      <button @click=${openPanel}>Open panel</button>
      <lr-responsive-panel mode="overlay" shape="fullscreen" label="Settings">
        <span slot="header" style="font-weight: 600;">Settings</span>
        <p style="margin: 0;">Fullscreen covers the entire viewport -- no docked layout, no visible backdrop.</p>
        <div slot="footer">
          <button
            @click=${(e: Event) =>
              ((e.target as HTMLElement).closest('lr-responsive-panel') as LyraResponsivePanel).close('cancel')}
          >
            Close
          </button>
        </div>
      </lr-responsive-panel>
    </div>
  `,
};

export const ForcedOverlayBottomSheet: Story = {
  name: 'mode="overlay" shape="bottom-sheet"',
  render: (_args, context) => html`
    <div>
      <button @click=${openPanel}>Open panel</button>
      <lr-responsive-panel
        mode="overlay"
        shape="bottom-sheet"
        label="Share"
        .open=${context.viewMode !== 'docs'}
      >
        <span slot="header" style="font-weight: 600;">Share</span>
        <div style="display: flex; flex-direction: column; gap: 0.5rem;">
          <button dir="auto">Copy link</button>
          <button dir="auto">Share to...</button>
        </div>
      </lr-responsive-panel>
    </div>
  `,
};

export const ForcedOverlaySide: Story = {
  name: 'mode="overlay" shape="start"/"end" (side/drawer)',
  parameters: {
    docs: {
      description: {
        story:
          'The `start`/`end` shapes anchor the overlay panel to the matching *logical* inline edge instead of covering or spanning the full viewport, like a docked sidebar\'s slide-in-from-the-edge counterpart. Both examples below use `dir="rtl"` on their wrapper, so the `start`-shaped panel anchors to the right instead of the left -- the anchored edge, and the panel\'s rounded free edge, flip together with no `:dir()` selector involved.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; gap: 1rem;">
      <div dir="rtl">
        <button @click=${openPanel}>Open start</button>
        <lr-responsive-panel mode="overlay" shape="start" label="Navigation">
          <span slot="header" style="font-weight: 600;">Navigation</span>
          <nav style="display: flex; flex-direction: column; gap: 0.5rem;">
            <a href="#">Dashboard</a>
            <a href="#">Reports</a>
            <a href="#">Settings</a>
          </nav>
        </lr-responsive-panel>
      </div>
      <div dir="rtl">
        <button @click=${openPanel}>Open end</button>
        <lr-responsive-panel mode="overlay" shape="end" label="Details">
          <span slot="header" style="font-weight: 600;">Details</span>
          <p style="margin: 0;">Side-anchored detail content.</p>
        </lr-responsive-panel>
      </div>
    </div>
  `,
};

export const PopoverWithNarrowSheet: Story = {
  name: 'shape="popover" narrow-shape="bottom-sheet"',
  parameters: { docs: { description: { story: 'Anchored to its control and non-modal on a wide viewport; a modal bottom sheet at or below `narrow-breakpoint`. The field keeps its text and focus when the viewport crosses that width.' } } },
  render: () => html`<button
      id="filters-toggle"
      @click=${(event: Event) => {
        const panel = (event.currentTarget as HTMLElement).parentElement!.querySelector('lr-responsive-panel')!;
        if (panel.open) panel.close();
        else panel.show();
      }}
    >Filters</button>
    <lr-responsive-panel mode="overlay" shape="popover" for="filters-toggle" placement="bottom-start" narrow-shape="bottom-sheet" label="Filters">
      <label>Name <input /></label>
      <button slot="footer">Apply</button>
    </lr-responsive-panel>`,
};

export const CancelableClose: Story = {
  name: 'Cancelable close veto',
  parameters: {
    docs: {
      description: {
        story:
          'The same cancelable `lr-close-request` event covers `close()`, Escape, and backdrop dismissal. This listener calls `preventDefault()`, so each attempt leaves the panel, focus trap, and scroll lock active.',
      },
    },
  },
  render: () => html`
    <lr-responsive-panel
      mode="overlay"
      shape="bottom-sheet"
      open
      label="Unsaved changes"
      @lr-close-request=${vetoPanelClose}
    >
      <span slot="header" style="font-weight: 600;">Unsaved changes</span>
      <p style="margin: 0;">Try the footer button, Escape, or the backdrop. Each close request is vetoed.</p>
      <div slot="footer" style="display: grid; gap: var(--lr-space-s);">
        <button
          @click=${(event: Event) =>
            ((event.currentTarget as HTMLElement).closest('lr-responsive-panel') as LyraResponsivePanel).close('footer')}
        >
          Try closing
        </button>
        <output data-close-veto-status role="status">No close request yet.</output>
      </div>
    </lr-responsive-panel>
  `,
};

export const AutoModeResolvesToOverlayHere: Story = {
  name: 'mode="auto" (allocation-based)',
  parameters: {
    docs: {
      description: {
        story:
          'Resize the bounded wrapper below. The same panel switches presentation when its own allocation crosses `overlay-breakpoint`, independently of the browser viewport.',
      },
    },
  },
  render: () => html`
    <div style="inline-size: min(100%, 36rem); resize: horizontal; overflow: auto;">
      <button @click=${openPanel}>Open panel</button>
      <lr-responsive-panel mode="auto" overlay-breakpoint="32rem" open label="Conversation history">
        <span slot="header" style="font-weight: 600;">History</span>
        <p style="margin: 0;">
          Resize this wrapper across 32rem. The panel follows its allocation without replacing this content.
        </p>
        <div slot="footer">
          <button
            @click=${(e: Event) =>
              ((e.target as HTMLElement).closest('lr-responsive-panel') as LyraResponsivePanel).close('cancel')}
          >
            Close
          </button>
        </div>
      </lr-responsive-panel>
    </div>
  `,
};

export const SettingsSidebarPattern: Story = {
  name: 'Realistic pattern: allocation-responsive settings panel',
  parameters: {
    docs: {
      description: {
        story:
          'This open panel is docked while its flex allocation is wider than 28rem and becomes a modal bottom sheet below that allocation. Resize the canvas or wrapper to exercise both states.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; gap: 1rem; align-items: flex-start;">
      <div style="flex: 1; min-inline-size: 12rem; padding: 1rem; border: 1px dashed var(--lr-color-border); border-radius: 0.375rem;">
        Main content area
      </div>
      <button @click=${openPanel}>Open settings (below 900px)</button>
      <lr-responsive-panel
        mode="auto"
        overlay-breakpoint="28rem"
        shape="bottom-sheet"
        open
        label="Settings"
        style="min-inline-size: 16rem;"
      >
        <span slot="header" style="font-weight: 600;">Settings</span>
        <div style="display: flex; flex-direction: column; gap: 0.5rem;">
          <label><input type="checkbox" checked /> Notifications</label>
          <label><input type="checkbox" /> Dark mode</label>
        </div>
      </lr-responsive-panel>
    </div>
  `,
};

export const NarrowLongContent: Story = {
  name: 'Narrow long content LTR/RTL (320px)',
  parameters: {
    docs: {
      description: {
        story:
          'Paired exact 320px docked allocations keep unbroken localized header, body, and footer content inside the panel. The same wrappers also protect the overlay presentation, whose panel fills the viewport rather than an ancestor allocation.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m);">
      ${(['ltr', 'rtl'] as const).map(
        (direction) => html`
          <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
            <lr-responsive-panel mode="inline" open style="inline-size: 100%;">
              <span slot="header"
                >${direction === 'rtl'
                  ? 'عنوانلوحةمحليطويلجداًبدونأيفرصةللفصلالتلقائي'
                  : 'InternationalizedResponsivePanelHeaderWithoutAnyNaturalBreakOpportunity'}</span
              >
              ${direction === 'rtl'
                ? 'محتوىلوحةمحليطويلجداًبدونأيفرصةللفصلالتلقائي'
                : 'InternationalizedResponsivePanelBodyWithoutAnyNaturalBreakOpportunity'}
              <button slot="footer" type="button"
                >${direction === 'rtl'
                  ? 'إجراءلوحةمحليطويلجداًبدونأيفرصةللفصلالتلقائي'
                  : 'InternationalizedResponsivePanelFooterActionWithoutAnyNaturalBreakOpportunity'}</button
              >
            </lr-responsive-panel>
          </div>
        `,
      )}
    </div>
  `,
};


export const FromNativeModal: Story = {
  parameters: { docs: { description: { story: 'Open the native dialog, then open the layout surface. Its action remains usable, and Escape returns focus to the native opener.' } } },
  render: () => html`<section>
    <button @click=${(event: Event) => (event.currentTarget as HTMLElement).parentElement!.querySelector('dialog')!.showModal()}>Open native dialog</button>
    <dialog><button @click=${(event: Event) => {
      const panel = (event.currentTarget as HTMLElement).closest('section')!.querySelector('lr-responsive-panel')!;

      panel.open = true;
    }}>Open tools</button></dialog>
    <lr-responsive-panel mode="overlay" label="Tools"><button>Apply</button></lr-responsive-panel>
  </section>`,
};
