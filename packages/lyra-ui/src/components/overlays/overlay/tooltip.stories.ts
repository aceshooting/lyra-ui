import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-tooltip.js';
import '../../lr-icon-button.js';
import '../../lr-button.js';
import '../../lr-drawer.js';
import type { LyraTooltip } from '../../lr-tooltip.js';

const meta: Meta = {
  parameters: { docs: { description: { component: 'Open popovers, dropdowns and tooltips reposition when their effective host or inherited text direction changes, preserving open state and lifecycle events. Removing content safely omits tooltip fallback text.' } } }, title: 'Overlay/Tooltip', component: 'lr-tooltip', tags: ['autodocs'] };
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: (_args, context) =>
    html`<lr-tooltip .open=${context.viewMode !== 'docs'} manual show-delay="0"
      >Helpful context<button slot="trigger">Hover or focus</button></lr-tooltip
    >`,
};

/** The hidden light-DOM description proxy lets the icon button's focused native control resolve
 *  the tooltip text through `ariaDescribedByElements`, despite both components having shadows. */
export const LyraIconButtonTrigger: Story = {
  render: () => html`
    <lr-tooltip show-delay="0">
      Explain this action
      <lr-icon-button slot="trigger" icon="help" aria-label="Help"></lr-icon-button>
    </lr-tooltip>
  `,
};

/** `full-width-trigger` lets a block trigger fill its grid column, so a truncated one-line title
 *  ellipsizes and the tooltip carries the full text. */
export const FullWidthTrigger: Story = {
  render: () => html`
    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 12rem)); gap: var(--lr-space-s)">
      <lr-tooltip full-width-trigger show-delay="0" content="Summarize the quarterly revenue report by region">
        <button slot="trigger" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis">
          Summarize the quarterly revenue report by region
        </button>
      </lr-tooltip>
      <lr-tooltip full-width-trigger show-delay="0" content="Draft a reply to the latest support ticket">
        <button slot="trigger" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis">
          Draft a reply to the latest support ticket
        </button>
      </lr-tooltip>
    </div>
  `,
};

/** A help tooltip in a `nowrap` table header: the bubble still wraps its prose. With a hide delay
 *  the pointer can move onto the bubble and rest there, and a single touch tap opens it once even
 *  though `hover` and `click` are both listed. */
export const InTableHeader: Story = {
  render: () => html`
    <table>
      <thead>
        <tr>
          <th style="white-space: nowrap">
            Energy
            <lr-tooltip trigger="hover focus click" show-delay="0" hide-delay="350"
              content="Energy produced over the selected period, net of conversion and transmission losses, in kilowatt-hours.">
              <lr-icon-button slot="trigger" icon="info" aria-label="About energy"></lr-icon-button>
            </lr-tooltip>
          </th>
        </tr>
      </thead>
    </table>
  `,
};

/** `content` beside a named trigger written across lines: the indentation left in the default
 *  slot is whitespace only, so it counts as nothing slotted and `content` paints and describes. */
export const ContentWithNamedTrigger: Story = {
  render: () => html`
    <lr-tooltip content="Archived tags are hidden from search" show-delay="0">
      <lr-icon-button slot="trigger" icon="info" aria-label="About archived tags"></lr-icon-button>
    </lr-tooltip>
  `,
};

export const KeyboardFocusOnly: Story = {
  name: 'Keyboard focus only',
  parameters: {
    docs: {
      description: {
        story:
          'The default `hover focus` trigger opens on keyboard focus only: the focused control must match `:focus-visible` and no pointer press may have preceded it. Click **Open drawer** and its initial focus lands on the help button without showing the tooltip; open it with Enter instead and the tooltip appears with the focus ring. Either way the focused button is described by the tooltip text.',
      },
    },
  },
  render: () => html`
    <lr-button
      @click=${(event: Event) => {
        const drawer = (event.currentTarget as HTMLElement).nextElementSibling as HTMLElement & {
          open: boolean;
        };
        drawer.open = true;
      }}
      >Open drawer</lr-button
    >
    <lr-drawer label="Filters">
      <lr-tooltip show-delay="0">
        Explain these filters
        <lr-icon-button slot="trigger" icon="help" aria-label="Filter help"></lr-icon-button>
      </lr-tooltip>
    </lr-drawer>
  `,
};

export const ExternalOwner: Story = {
  name: 'Interaction ownership and external positioning',
  parameters: {
    docs: {
      description: {
        story:
          'A slotted trigger wins interaction and `aria-describedby` ownership. With no slotted trigger, a live HTML `for` target owns both, as shown here. Direct `.anchor` is positioning-only, while `showAt()` has no DOM interaction/ARIA owner.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; gap: 1rem; align-items: center;">
      <button id="tooltip-external-owner">Hover or focus this external owner</button>
      <lr-tooltip for="tooltip-external-owner" show-delay="0">
        The <code>for</code> target owns interaction and the description because no trigger is slotted.
      </lr-tooltip>
    </div>
  `,
};

export const ShoelaceSlotShape: Story = {
  name: 'Default trigger + content slot',
  parameters: {
    docs: {
      description: {
        story:
          'Shoelace markup puts the trigger in the default slot and tooltip content in `slot="content"`. A named `trigger` instead selects the Web Awesome/default-content shape.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-tooltip .open=${context.viewMode !== 'docs'} manual>
      <button type="button">Default-slot trigger</button>
      <span slot="content">Named tooltip content</span>
    </lr-tooltip>
  `,
};

export const CompatibilityOptions: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`without-arrow` suppresses the mapped default arrow, `hoist` switches absolute positioning to fixed, and `disabled` blocks interaction and programmatic opening.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; gap: 2rem;">
      <lr-tooltip without-arrow hoist show-delay="0">
        Fixed without an arrow
        <button slot="trigger">Hoisted</button>
      </lr-tooltip>
      <lr-tooltip disabled content="This cannot open"><button>Disabled</button></lr-tooltip>
    </div>
  `,
};

export const ActionableContent: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Actionable default-slot content (including controls inside nested open shadow roots) promotes the popup from `role="tooltip"` to a named `role="dialog"` and keeps it open while pointer or focus is inside. Escape from popup content closes it and restores trigger focus. Use `<lr-popover>` instead when the trigger should own conventional click-to-open behavior.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-tooltip .open=${context.viewMode !== 'docs'} manual show-delay="0" aria-label="Helpful actions">
      <button slot="trigger">Hover or focus</button>
      <a href="#tooltip-action-target">Learn more</a>
    </lr-tooltip>
    <span id="tooltip-action-target"></span>
  `,
};

function onSurfaceClick(e: MouseEvent): void {
  const surface = e.currentTarget as HTMLElement;
  const tooltip = surface.parentElement!.querySelector('lr-tooltip') as LyraTooltip;
  // showAt() anchors to an arbitrary point with no DOM interaction owner -- exactly the contract a
  // canvas/SVG surface like lr-graph composes with for hover detail (see llms-full.txt).
  tooltip.showAt({ x: e.clientX, y: e.clientY });
}

export const VirtualAnchor: Story = {
  name: 'showAt() — anchored to a click point (virtual anchor, no slotted trigger)',
  parameters: {
    docs: {
      description: {
        story:
          'Instead of a DOM anchor, `showAt({ x, y })` anchors the tooltip to an arbitrary rectangle -- here, the point clicked inside the surface below. The virtual anchor wins positioning and has no DOM interaction/ARIA owner. There is no hover/blur to close it, so it stays open until Escape or an explicit `open = false`; another click reanchors it and keeps it open.',
      },
    },
  },
  render: () => html`
    <div>
      <div
        @click=${onSurfaceClick}
        style="width:20rem;height:10rem;border:1px dashed var(--lr-color-border);display:flex;align-items:center;justify-content:center;cursor:crosshair;"
      >
        Click anywhere — the tooltip anchors to that point
      </div>
      <lr-tooltip>Anchored to your click.</lr-tooltip>
    </div>
  `,
};

export const ClickTrigger: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`trigger` takes a space-separated list of `hover`, `focus`, `click` and `manual`, defaulting to `"hover focus"`. `focus` means keyboard focus; pointer and scripted focus that follows a pointer press do not open it. `show-delay` and `hide-delay` are independent, so a tooltip can appear instantly and linger on the way out.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; gap: 2rem;">
      <lr-tooltip trigger="click" show-delay="0">
        Click again to dismiss.
        <button slot="trigger">Click me</button>
      </lr-tooltip>
      <lr-tooltip trigger="hover focus" show-delay="0" hide-delay="600" arrow-placement="center">
        Lingers for 600ms after you leave.
        <button slot="trigger">Hover me</button>
      </lr-tooltip>
    </div>
  `,
};

export const ManualLifecycle: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`trigger="manual"` leaves the tooltip entirely to `show()`/`hide()`, which bypass both delays. `lr-show`/`lr-hide` are cancelable; `lr-after-show`/`lr-after-hide` fire once the transition has finished.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; gap: 1rem; align-items: center;">
      <button
        @click=${(e: Event) =>
          ((e.currentTarget as HTMLElement).parentElement!.querySelector('lr-tooltip') as LyraTooltip).show()}
      >
        show()
      </button>
      <button
        @click=${(e: Event) =>
          ((e.currentTarget as HTMLElement).parentElement!.querySelector('lr-tooltip') as LyraTooltip).hide()}
      >
        hide()
      </button>
      <lr-tooltip trigger="manual">
        Driven only from script.
        <span slot="trigger">Anchor</span>
      </lr-tooltip>
    </div>
  `,
};

export const PositioningStrategy: Story = {
  parameters: { docs: { description: { story: '`positioning-strategy` is the one property every anchored surface in the library spells the same way. `<lr-tooltip>` keeps its mirrored `absolute` default; the retained `hoist` boolean is the exact alias of `positioning-strategy="fixed"`, and writing either spelling updates the other so the two attributes can never disagree.' } } },
  render: () => html`
    <div style="overflow: hidden; padding: 1rem; border: 1px solid currentColor;">
      <lr-tooltip content="Escapes the clipping ancestor" positioning-strategy="fixed">
        <button>Hover me</button>
      </lr-tooltip>
    </div>
  `,
};

export const TopLayer: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A header with its own `z-index` is a stacking context: an overlay inside it paints beneath a sibling surface stacked higher, whatever `z-index` the overlay itself sets. `top-layer` opts the bubble into the browser top layer, above that sibling, without moving any DOM node. Open the unset control on the left to compare with the one on the right.',
      },
    },
  },
  render: () => html`
    <div style="block-size: 16rem">
      <div
        style="position: relative; z-index: 1000; display: flex; gap: var(--lr-space-l); padding: var(--lr-space-s) var(--lr-space-m); background: var(--lr-color-surface-raised)"
      >
        <lr-tooltip content="Covered by the sibling surface" placement="bottom">
          <button slot="trigger">Unset</button>
        </lr-tooltip>
        <lr-tooltip content="Painted above the sibling surface" placement="bottom" top-layer>
          <button slot="trigger">top-layer</button>
        </lr-tooltip>
      </div>
      <div
        style="position: relative; z-index: 1100; block-size: 12rem; padding: var(--lr-space-m); background: var(--lr-color-surface)"
      >
        Sibling surface (z-index: 1100)
      </div>
    </div>
  `,
};

export const IconButtonLabel: Story = {
  render: () => html`
    <lr-tooltip content="Add item" label-mode="label">
      <button type="button"><span aria-hidden="true">+</span></button>
    </lr-tooltip>
  `,
};

function onTooltipReturnFocusOpen(event: MouseEvent): void {
  const button = event.currentTarget as HTMLButtonElement;
  const root = button.parentElement!;
  const tooltip = root.querySelector<LyraTooltip>('lr-tooltip')!;
  void tooltip.show({ returnFocusTo: () => root.querySelector<HTMLButtonElement>('[data-return-focus]') });
}

export const ReturnFocusTo: Story = {
  name: 'Focus return from actionable content',
  parameters: {
    docs: {
      description: {
        story: 'Escape from a focused control inside the tooltip normally returns focus to the trigger. `show({ returnFocusTo })` looks up the current Show help button at close, without writing ARIA on it; the `returnFocusTo` property is the persistent form, also used by `showAt()`.',
      },
    },
  },
  render: () => html`
    <div>
      <button type="button" data-return-focus @click=${onTooltipReturnFocusOpen}>Show help</button>
      <lr-tooltip trigger="manual">
        <button type="button" slot="trigger">Help</button>
        <a href="#details">Read the details</a>
      </lr-tooltip>
    </div>
  `,
};
