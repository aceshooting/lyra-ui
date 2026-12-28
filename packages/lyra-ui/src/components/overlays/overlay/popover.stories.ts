import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-popover.js';
import '../../lr-button.js';
import type { LyraPopover } from '../../lr-popover.js';

const meta: Meta = {
  parameters: { docs: { description: { component: 'Open popovers, dropdowns and tooltips reposition when their effective host or inherited text direction changes, preserving open state and lifecycle events.' } } }, title: 'Overlay/Popover', component: 'lr-popover', tags: ['autodocs'] };
export default meta;
type Story = StoryObj;

// Forced open in the story canvas (but not in autodocs, viewMode === 'docs') so the visual-
// regression harness and anyone opening the story sees the actual popover surface rather than a
// bare closed trigger -- the same `.open` pattern lr-dialog and lr-drawer use.
export const Default: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The mapped defaults are `placement="top"`, `distance="8"`, with the arrow visible.',
      },
    },
  },
  render: (_args, context) =>
    html`<lr-popover .open=${context.viewMode !== 'docs'}
      ><button slot="trigger">Open details</button><p>Floating content.</p></lr-popover
    >`,
};

export const WithoutArrow: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`without-arrow` suppresses the mapped default arrow.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-popover .open=${context.viewMode !== 'docs'} without-arrow>
      <button slot="trigger">Open plain surface</button>
      <p>No arrow is rendered.</p>
    </lr-popover>
  `,
};

/** `aria-label` names the semantic popup inside the shadow tree. An explicitly empty attribute
 * intentionally suppresses the localized fallback when a consuming application needs it unnamed. */
export const AccessibleName: Story = {
  render: (_args, context) => html`
    <lr-popover aria-label="Additional account information" .open=${context.viewMode !== 'docs'}>
      <button slot="trigger">Open account details</button>
      <p>Account details available to assistive technology under the supplied popup name.</p>
    </lr-popover>
  `,
};

/** The semantic native control alone owns expanded state and the popup relationship; the
 *  generic Lyra button host remains free of generated widget ARIA. */
export const LyraButtonTrigger: Story = {
  parameters: { docs: { description: { story: 'The native button inside `lr-button` owns popup state and controls the public popover host. Ownership follows a replacement native control and restores authored attributes when the popover disconnects.' } } },
  render: (_args, context) => html`
    <lr-popover .open=${context.viewMode !== 'docs'}>
      <lr-button slot="trigger" tabindex="0">Open details</lr-button>
      <p>Floating content controlled by the Lyra button.</p>
    </lr-popover>
  `,
};

function onSurfaceClick(e: MouseEvent): void {
  const surface = e.currentTarget as HTMLElement;
  const popover = surface.parentElement!.querySelector('lr-popover') as LyraPopover;
  // showAt() anchors to an arbitrary point with no DOM interaction owner -- exactly the contract a
  // canvas/SVG surface like lr-graph composes with (see llms-full.txt for a node-click example).
  if (popover.open) {
    void popover.hide();
    return;
  }
  const rect = surface.getBoundingClientRect();
  popover.showAt({
    x: e.detail === 0 ? rect.x + rect.width / 2 : e.clientX,
    y: e.detail === 0 ? rect.y + rect.height / 2 : e.clientY,
  }, { interactionBoundary: surface, returnFocusTo: surface });
}

export const VirtualAnchor: Story = {
  name: 'showAt() — anchored to a click point (virtual anchor, no slotted trigger)',
  parameters: {
    docs: {
      description: {
        story:
          'Instead of a DOM anchor, `showAt({ x, y })` anchors the popover to an arbitrary rectangle -- here, the point clicked inside the surface below. The virtual anchor wins positioning and has no DOM interaction/ARIA owner. The optional `interactionBoundary` lets this surface toggle it closed on a second activation without becoming a DOM trigger. Escape or an outside click still dismisses it.',
      },
    },
  },
  render: () => html`
    <div>
      <button
        type="button"
        @click=${onSurfaceClick}
        style="width:20rem;height:10rem;border:1px dashed var(--lr-color-border);display:flex;align-items:center;justify-content:center;cursor:crosshair;"
      >
        Click anywhere — activate again to close
      </button>
      <lr-popover><p>Anchored to your click.</p></lr-popover>
    </div>
  `,
};

export const Arrow: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A pointer at the popup edge renders by default; `without-arrow` removes it. `arrow-placement` chooses between tracking the anchor (`anchor`, the default), the middle of the edge (`center`), or one logical end of it (`start`/`end`, kept `arrow-padding` from the corner). The arrow part name also carries the resolved side, so `::part(arrow arrow-top)` styles one direction.',
      },
    },
  },
  render: (_args, context) => html`
    <div style="display: flex; gap: 4rem; padding-block: 3rem;">
      <lr-popover .open=${context.viewMode !== 'docs'} placement="bottom">
        <button slot="trigger">Anchor arrow</button>
        <p>Points back at the trigger's centre.</p>
      </lr-popover>
      <lr-popover .open=${context.viewMode !== 'docs'} arrow-placement="start" arrow-padding="12" placement="bottom-start">
        <button slot="trigger">Start arrow</button>
        <p>Pinned 12px from the popup's logical start corner.</p>
      </lr-popover>
    </div>
  `,
};

export const ExternalAnchor: Story = {
  name: 'Interaction ownership and external positioning',
  parameters: {
    docs: {
      description: {
        story:
          'A slotted trigger wins click and ARIA ownership. With no slotted trigger, a live HTML `for` target owns both; the first example demonstrates that shape. In the second, `for` changes positioning while the slotted trigger remains the owner. Direct `.anchor` is positioning-only, and `showAt()` has no DOM owner. `skidding` slides the popup along the anchor edge.',
      },
    },
  },
  render: (_args, context) => html`
    <div style="display: flex; flex-direction: column; gap: 2rem;">
      <button id="popover-external-owner">This external button opens and owns the popover</button>
      <lr-popover for="popover-external-owner">
        <p>The live HTML <code>for</code> target owns click and generated ARIA because no trigger is slotted.</p>
      </lr-popover>
      <div id="popover-external-anchor" style="padding: 0.5rem; border: 1px dashed var(--lr-color-border);">
        The popup is positioned against this box
      </div>
      <lr-popover .open=${context.viewMode !== 'docs'} for="popover-external-anchor" skidding="16">
        <button slot="trigger">Trigger lives down here</button>
        <p>Anchored elsewhere, triggered here.</p>
      </lr-popover>
    </div>
  `,
};

export const VirtualElementAnchor: Story = {
  name: 'Virtual element anchor',
  parameters: {
    docs: {
      description: {
        story:
          '`virtualElement` accepts a virtual element: any object with `getBoundingClientRect()` and an optional `contextElement`. Select some text in the paragraph to anchor the popover to the selection; the anchor persists until replaced.',
      },
    },
  },
  render: () => {
    const onSelect = (event: Event): void => {
      const root = (event.currentTarget as HTMLElement).parentElement!;
      const popover = root.querySelector<LyraPopover>('lr-popover')!;
      const selection = root.ownerDocument.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0).cloneRange();
      popover.virtualElement = { getBoundingClientRect: () => range.getBoundingClientRect(), contextElement: root };
      void popover.show();
    };
    return html`
      <div>
        <p @mouseup=${onSelect} @keyup=${onSelect}>
          Select any words in this sentence to show a popover above the selected text.
        </p>
        <lr-popover placement="top"><p>Anchored to the selection.</p></lr-popover>
      </div>
    `;
  },
};

function onCollectionClick(event: MouseEvent): void {
  const boundary = event.currentTarget as HTMLElement;
  const target = (event.target as Element).closest('button');
  if (!target) return;
  const popover = boundary.parentElement!.querySelector<LyraPopover>('lr-popover')!;
  popover.interactionBoundary = boundary;
  if (popover.open && popover.anchor === target) {
    void popover.hide();
    return;
  }
  popover.anchor = target;
  void popover.show();
}

export const DomInteractionBoundary: Story = {
  name: 'DOM anchors in an interaction boundary',
  parameters: {
    docs: {
      description: {
        story: 'The property-only `interactionBoundary` keeps pointer presses within a collection inside light-dismiss containment. Each button owns its activation handler; switching `.anchor` preserves the open popup and automatic DOM positioning without a hide/show cycle. Activate the current point again, press Escape, or click outside to close. The boundary adds no generated ARIA or focus-return behavior.',
      },
    },
  },
  render: () => html`
    <div>
      <div @click=${onCollectionClick} style="display:flex;gap:var(--lr-space-2xl);padding:var(--lr-space-l)">
        <button type="button">First point</button>
        <button type="button">Second point</button>
        <button type="button">Third point</button>
      </div>
      <lr-popover placement="bottom"><p>Details follow the selected DOM point.</p></lr-popover>
    </div>
  `,
};

function onReturnFocusOpen(event: MouseEvent): void {
  const button = event.currentTarget as HTMLButtonElement;
  const root = button.parentElement!;
  const popover = root.querySelector<LyraPopover>('lr-popover')!;
  popover.anchor = button;
  void popover.show({ returnFocusTo: () => root.querySelector<HTMLButtonElement>('[data-return-focus]') });
}

export const ReturnFocusTo: Story = {
  name: 'Focus return for a code-opened popover',
  parameters: {
    docs: {
      description: {
        story: 'A popover opened by code next to an element (`.anchor` plus `trigger="manual"`) has no interaction owner, so focus would fall to the page on close. `show({ returnFocusTo })` looks up the current button at close and returns focus to it on Escape, light dismiss and `hide()` for that opening only, without writing `aria-haspopup`, `aria-expanded` or `aria-controls` on it. The `returnFocusTo` property is the persistent form; a per-call option wins over it.',
      },
    },
  },
  render: () => html`
    <div>
      <button type="button" data-return-focus @click=${onReturnFocusOpen}>Show details</button>
      <lr-popover trigger="manual" placement="bottom">
        <p>Press Escape: focus returns to the button.</p>
        <button type="button" data-popover="close">Close</button>
      </lr-popover>
    </div>
  `,
};

export const DisclosureNavigation: Story = {
  name: 'Disclosure navigation (popup-role="none")',
  parameters: {
    docs: {
      description: {
        story:
          'A list of links is neither a `dialog` nor a `menu`. `popup-role="none"` renders no role and no generated `aria-label`, and leaves `aria-haspopup` off the trigger, so the slotted `<nav>` owns the semantics and a screen reader announces "navigation, link" rather than "menu, menu item". The `aria-expanded`/`aria-controls` wiring the WAI-ARIA disclosure-navigation pattern needs is unchanged, as are light dismiss, Escape, and focus return.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-popover .open=${context.viewMode !== 'docs'} popup-role="none" placement="bottom-start">
      <button slot="trigger">Products</button>
      <nav aria-label="Products">
        <ul style="margin: 0; padding-inline-start: 1.25rem;">
          <li><a href="#overview">Overview</a></li>
          <li><a href="#pricing">Pricing</a></li>
          <li><a href="#changelog">Changelog</a></li>
        </ul>
      </nav>
    </lr-popover>
  `,
};

export const HoverTrigger: Story = {
  name: 'trigger="hover" with delays and a bridge',
  parameters: {
    docs: {
      description: {
        story:
          '`trigger="hover"` opens the surface on pointer entry after `show-delay` and closes it after `hide-delay` once the pointer leaves both the trigger and the popup. It deliberately never moves focus, so an autofocus target inside is left alone. `hover-bridge` has the positioner clip an invisible quad across the `distance` gap, so travelling from the trigger to the popup never leaves both at once. Clicking the trigger pins the surface open; clicking again releases the pin and closes it.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-popover
      .open=${context.viewMode !== 'docs'}
      trigger="hover"
      show-delay="120"
      hide-delay="200"
      hover-bridge
      distance="12"
      placement="bottom"
    >
      <button slot="trigger">Hover me</button>
      <p>Cross the gap without losing the surface, then click the trigger to pin it.</p>
    </lr-popover>
  `,
};

export const HoverCard: Story = {
  name: 'trigger="hover-card" over list rows',
  parameters: {
    docs: {
      description: {
        story:
          '`trigger="hover-card"` is a supplementary preview: it opens after the pointer rests on its owner (or on keyboard focus), stays open while the pointer is over the owner or the card, never pins on click (the click goes to the row and dismisses the card), and adds no disclosure ARIA to the owner. One popover serves every row: `forElement` is re-pointed at the hovered or focused row, no ids needed. The first focus on a row comes before the popover knows it, so this story calls `show()` for keyboard focus.',
      },
    },
  },
  render: () => {
    const point = async (event: Event): Promise<void> => {
      const row = (event.target as Element).closest('li');
      const card = (event.currentTarget as HTMLElement).querySelector<LyraPopover>('lr-popover');
      if (!row || !card || card.forElement === row) return;
      card.forElement = row;
      if (event.type !== 'focusin' || !row.matches(':focus-visible')) return;
      await card.updateComplete;
      await card.hide();
      if (row.matches(':focus')) await card.show();
    };
    return html`
      <div @pointerover=${point} @focusin=${point} style="max-inline-size: 16rem;">
        <ul style="display: grid; gap: var(--lr-space-xs); margin: 0; padding: 0; list-style: none;">
          ${['Research', 'Design', 'Support'].map(
            (name) => html`<li tabindex="0" style="padding: var(--lr-space-xs) var(--lr-space-s);">${name}</li>`,
          )}
        </ul>
        <lr-popover trigger="hover-card" show-delay="300" hide-delay="150" hover-bridge placement="right-start">
          <p>Folder details</p>
          <button data-popover="close">Edit</button>
        </lr-popover>
      </div>
    `;
  },
};

export const FocusTrigger: Story = {
  name: 'trigger="focus" with focus-within retention',
  parameters: {
    docs: {
      description: {
        story:
          '`trigger="focus"` opens the surface when the trigger takes focus and keeps it open while focus stays anywhere inside it, so a keyboard user can tab straight from the trigger into the content. It closes when focus leaves the whole surface. `trigger="manual"` disables every interaction and leaves the surface to `show()`/`hide()`/`open`.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-popover .open=${context.viewMode !== 'docs'} trigger="focus" placement="bottom-start">
      <button slot="trigger">Focus me</button>
      <p>Tab onward and the surface stays open:</p>
      <button>An action inside</button>
    </lr-popover>
  `,
};

export const TriggerList: Story = {
  name: 'trigger="hover focus click" on an external for= trigger',
  parameters: {
    docs: {
      description: {
        story:
          '`trigger` is a space-separated list over the same four keywords `<lr-tooltip>` accepts, so a pointer user and a keyboard user reach the same surface. With `trigger="hover focus click"`, clicking a surface already revealed by hover or focus pins it without hiding it or moving focus; a second click closes it. Every keyword also works on the `for=` shape, where the interaction owner is a real element outside the popover: the listeners bind to that element, not to the host it is not inside. Unrecognized keywords are dropped, `manual` wins over anything beside it, and a list left with nothing recognized falls back to `click` rather than stranding the content.',
      },
    },
  },
  render: (_args, context) => html`
    <button id="popover-list-trigger" type="button">Hover or focus, then click to pin</button>
    <lr-popover
      .open=${context.viewMode !== 'docs'}
      for="popover-list-trigger"
      trigger="hover focus click"
      hide-delay="200"
      placement="bottom-start"
    >
      <p>Reached by pointer and by keyboard, from a trigger that lives outside this element.</p>
    </lr-popover>
  `,
};

export const PositioningStrategy: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`positioning-strategy` is the one property `<lr-popover>`, `<lr-dropdown>` and `<lr-select>` all spell the same way. `<lr-popover>` keeps its own `fixed` default; `<lr-dropdown>`/`<lr-select>` keep `absolute`, where the retained `hoist` boolean is the exact alias of `positioning-strategy="fixed"`. Writing either spelling updates the other, so the two attributes can never disagree.',
      },
    },
  },
  render: (_args, context) => html`
    <div style="overflow: hidden; padding: 1rem; border: 1px solid currentColor;">
      <lr-popover .open=${context.viewMode !== 'docs'} positioning-strategy="absolute">
        <button slot="trigger">Scrolls with its container</button>
        <p>Positioned against the containing block.</p>
      </lr-popover>
    </div>
  `,
};

export const TopLayer: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A header with its own `z-index` is a stacking context: every overlay inside it paints beneath a sibling surface stacked higher, whatever `z-index` the overlay itself sets. The header is not a containing block (no transform, filter or `contain`), so the automatic top-layer escape does not apply. `top-layer` opts the popover into the browser top layer, above the sibling, without moving any DOM node. The right popover sets `top-layer` and opens above the search surface; open the unset left one to compare.',
      },
    },
  },
  render: (_args, context) => html`
    <div style="block-size: 16rem">
      <div
        style="position: relative; z-index: 1000; display: flex; gap: var(--lr-space-l); padding: var(--lr-space-s) var(--lr-space-m); background: var(--lr-color-surface-raised)"
      >
        <lr-popover placement="bottom-start">
          <button slot="trigger">Unset</button>
          <p>Covered by the search surface.</p>
        </lr-popover>
        <lr-popover .open=${context.viewMode !== 'docs'} placement="bottom-start" top-layer>
          <button slot="trigger">top-layer</button>
          <p>Painted above the search surface.</p>
        </lr-popover>
      </div>
      <div
        style="position: relative; z-index: 1100; block-size: 12rem; padding: var(--lr-space-m); background: var(--lr-color-surface)"
      >
        Search surface (z-index: 1100)
      </div>
    </div>
  `,
};

export const ClosableDetails: Story = {
  render: () => html`
    <lr-popover closable aria-label="Delivery details" style="--lr-overlay-content-max-block-size: 8rem">
      <button slot="trigger" type="button">Delivery details</button>
      <dl>
        <dt>Status</dt><dd>In transit</dd>
        <dt>Dispatch</dt><dd>Tuesday at 9:15</dd>
        <dt>Expected arrival</dt><dd>Thursday before 18:00</dd>
        <dt>Delivery location</dt><dd>Reception</dd>
      </dl>
    </lr-popover>
  `,
};

export const SizingAndFullWidthTrigger: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`full-width-trigger` stretches the trigger to the column. `--lr-overlay-inline-size` sets an assertive popup width, `--lr-overlay-min-inline-size` floors it, and `--lr-overlay-content-padding` pads the content.',
      },
    },
  },
  render: () => html`
    <div style="inline-size: min(100%, 20rem)">
      <lr-popover
        full-width-trigger
        placement="bottom"
        style="--lr-overlay-inline-size: 20rem; --lr-overlay-min-inline-size: 12rem; --lr-overlay-content-padding: var(--lr-space-s)"
      >
        <button slot="trigger">Choose a workspace</button>
        <p>The popup matches the column width.</p>
      </lr-popover>
    </div>
  `,
};

export const Grouped: Story = {
  render: () => html`
    <lr-popover group="toolbar"><button slot="trigger">Filters</button>Filter options</lr-popover>
    <lr-popover group="toolbar"><button slot="trigger">Columns</button>Column options</lr-popover>
  `,
};
