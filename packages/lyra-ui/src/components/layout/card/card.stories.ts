import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-card.js';
import '../../lr-help.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

const meta: Meta = {
  title: 'Card',
  component: 'lr-card',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A generic content surface that mirrors the public card contracts under the `lr-` prefix. `orientation` uses the shared `LyraOrientation` type and switches between vertical sections and horizontal media/body/actions; no redundant card-only orientation alias is exported. `image` aliases `media`, dedicated header/footer action slots preserve native controls even on linked cards, and `with-*` hints make those wrappers available during SSR. `appearance`, `actionable`, and `href` retain Lyra\'s stronger surface and activation APIs.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

// Built in, so that the documentation loads nothing from another site.
const VALLEY_PICTURE =
  'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%22400%22%20height=%22200%22%20viewBox=%220%200%2090%2060%22%20preserveAspectRatio=%22xMidYMid%20slice%22%3E%3Cpath%20fill=%22%23bfdbfe%22%20d=%22M0%200h90v60H0z%22/%3E%3Cpath%20fill=%22%2364748b%22%20d=%22M0%2034%2022%2010l16%2020L56%208l34%2028v24H0z%22/%3E%3Cpath%20fill=%22%2315803d%22%20d=%22M0%2040q24-10%2044%202%2022-10%2046%200v18H0z%22/%3E%3Cpath%20fill=%22%2338bdf8%22%20d=%22M42%2038q-6%208%204%2012t-6%2010h16q8-7-2-11t-6-11z%22/%3E%3C/svg%3E';

export const Outlined: Story = {
  render: () => html`
    <lr-card style="max-inline-size:20rem;">
      A bordered surface with padding — the default <code>appearance="outlined"</code>.
    </lr-card>
  `,
};

export const ShoelaceThemeHooks: Story = {
  name: 'Shoelace-compatible theme hooks',
  render: () => html`
    <lr-card
      style="max-inline-size:20rem;--border-color:var(--lr-color-brand);--border-radius:var(--lr-radius-pill);--border-width:var(--lr-border-width-medium);--padding:var(--lr-space-l)"
    >
      Border and padding styled through the upstream hooks.
    </lr-card>
  `,
};

export const ContainerShape: Story = {
  render: () => html`
    <div data-lr-theme-scope style="display: grid; gap: 1rem; max-inline-size: 28rem; --lr-theme-border-radius-container: 1.5rem">
      <lr-card>The container shape input reaches this card.</lr-card>
      <lr-card href="/details">Linked cards share the same outline and content clipping.</lr-card>
      <lr-card style="--border-radius: 0.25rem">This card keeps its own corner radius.</lr-card>
    </div>
  `,
};

export const Filled: Story = {
  render: () => html`
    <lr-card appearance="filled" style="max-inline-size:20rem;"> A quiet-brand filled surface, no border. </lr-card>
  `,
};

export const FilledOutlined: Story = {
  name: 'Filled + outlined',
  render: () => html`
    <lr-card appearance="filled-outlined" style="max-inline-size:20rem;">
      A quiet-brand filled surface that keeps its border.
    </lr-card>
  `,
};

export const Accent: Story = {
  render: () => html`
    <lr-card appearance="accent" style="max-inline-size:20rem;">
      A brand-colored accent stripe on the leading edge instead of a full border.
    </lr-card>
  `,
};

export const Plain: Story = {
  render: () => html`
    <lr-card appearance="plain" style="max-inline-size:20rem;"> No border, no background — layout only. </lr-card>
  `,
};

export const Actionable: Story = {
  render: () => html`
    <lr-card actionable style="max-inline-size:20rem;">
      Hover or focus this card to see the border-color and cursor affordance for a clickable tile.
    </lr-card>
  `,
};

export const ProgrammaticActivation: Story = {
  name: 'Programmatic click()',
  parameters: {
    docs: {
      description: {
        story:
          'Calling `click()` on the host activates the native whole-card button (or linked anchor). A passive card remains inert.',
      },
    },
  },
  render: () => html`
    <div>
      <lr-card
        id="programmatic-card"
        actionable
        style="max-inline-size:20rem;"
        @lr-card-activate=${() => {
          const output = document.getElementById('programmatic-card-status');
          if (output) output.textContent = 'Card activated.';
        }}
      >
        Programmatically activatable card
      </lr-card>
      <button
        type="button"
        @click=${() => document.getElementById('programmatic-card')?.click()}
      >
        Call host click()
      </button>
      <p id="programmatic-card-status" aria-live="polite">Not activated.</p>
    </div>
  `,
};

export const IndependentStateTheme: Story = {
  name: 'Independent appearance and state theme',
  render: () => html`
    <div
      style="
        display: grid;
        gap: var(--lr-space-s);
        max-inline-size: var(--lr-size-24rem);
        --lr-card-filled-bg: ${storyColor('successQuiet')};
        --lr-card-filled-outlined-bg: ${storyColor('warningQuiet')};
        --lr-card-accent-border-color: ${storyColor('success')};
        --lr-card-interactive-hover-border-color: ${storyColor('warning')};
        --lr-card-interactive-active-border-color: ${storyColor('danger')};
        --lr-card-interactive-active-overlay: ${storyColor('dangerQuiet')};
      "
    >
      <lr-card appearance="filled">Filled surface</lr-card>
      <lr-card appearance="filled-outlined">Filled-outlined surface</lr-card>
      <lr-card appearance="accent">Accent surface</lr-card>
      <lr-card actionable>Hover or press the interactive surface</lr-card>
    </div>
  `,
};

/** `actionable` **without** `href` makes the whole card activatable: `[part="base"]` becomes
 *  focusable, Enter/Space activate it, and `lr-card-activate` fires. A click that originates in a
 *  slotted control (the Edit button, the Details link) is left to that control — the card
 *  deliberately carries no `role="button"`, so its own buttons and links stay real, focusable
 *  controls rather than an axe `nested-interactive` violation. */
export const ActivateWithoutHref: Story = {
  name: 'actionable (no href) — lr-card-activate',
  render: () => html`
    <div>
      <lr-card
        actionable
        style="max-inline-size:20rem;"
        @lr-card-activate=${() => {
          const out = document.getElementById('card-activate-log');
          if (out) out.textContent = `Card activated at ${new Date().toLocaleTimeString()}`;
        }}
      >
        <span slot="header" style="font-weight:600;">Rooftop install No. 4021</span>
        <button
          slot="actions"
          type="button"
          style="border:none;background:none;color:var(--lr-color-brand);font:inherit;font-size:0.75rem;font-weight:600;cursor:pointer;padding:0;"
          @click=${() => {
            const out = document.getElementById('card-activate-log');
            if (out) out.textContent = 'Edit button clicked — the card did NOT activate.';
          }}
        >
          Edit
        </button>
        Click anywhere on the body, or focus the card and press Enter or Space.
        <span slot="footer" style="font-size:0.75rem;"><a href="#details">Details</a></span>
      </lr-card>
      <p id="card-activate-log">Nothing activated yet.</p>
    </div>
  `,
};

export const AsLink: Story = {
  name: 'href (stretched link with independent actions)',
  render: () => html`
    <div>
      <lr-card href="#linked-card-details" style="max-inline-size:20rem;">
        <span slot="header" style="font-weight:600;">Q3 report</span>
        <span>Click the report to open it here, or middle-click to open it in a new tab.</span>
        <button
          slot="footer-actions"
          type="button"
          @click=${() => {
            const output = document.getElementById('linked-card-action-status');
            if (output) output.textContent = 'Download started without following the card link.';
          }}
        >
          Download
        </button>
      </lr-card>
      <p id="linked-card-action-status" aria-live="polite">No action yet.</p>
    </div>
  `,
};

export const WithAllSlots: Story = {
  name: 'header / media / footer / action slots',
  render: () => html`
    <lr-card style="max-inline-size:20rem;">
      <img
        slot="media"
        src=${VALLEY_PICTURE}
        alt=""
        style="inline-size:100%; display:block;"
      />
      <span slot="header" style="font-weight:600;">Rooftop install No. 4021</span>
      <button
        slot="header-actions"
        type="button"
        style="border:none;background:none;color:var(--lr-color-brand);font:inherit;font-size:0.75rem;font-weight:600;cursor:pointer;padding:0;"
        @click=${() => alert('Edit (demo only)')}
      >
        Edit
      </button>
      Body content describing the card in more detail — any content is accepted here.
      <span slot="footer" style="font-size:0.75rem; color:var(--lr-color-text-quiet);">Updated 2 days ago</span>
      <button slot="footer-actions" type="button">Open report</button>
    </lr-card>
  `,
};

export const LabelEnd: Story = {
  name: 'label-end slot (help icon beside the title)',
  render: () => html`
    <lr-card style="max-inline-size:20rem;">
      <span slot="header" style="font-weight:600;">Revenue</span>
      <lr-help slot="label-end" label="About revenue">Net of refunds, per calendar month.</lr-help>
      <button slot="header-actions" type="button">Edit</button>
      Body content.
    </lr-card>
  `,
};

export const Horizontal: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Horizontal cards arrange `image`/`media`, the default body, and `actions` in logical order. Their own 30rem container query stacks those sections when the card—not the viewport—gets narrow.',
      },
    },
  },
  render: () => html`
    <lr-card
      orientation="horizontal"
      style="inline-size:42rem; max-inline-size:100%; --spacing:var(--lr-space-s);"
    >
      <div
        slot="image"
        role="img"
        aria-label="Solar panels on a roof"
        style="inline-size:12rem; min-block-size:8rem; background:linear-gradient(135deg, var(--lr-color-brand-quiet), var(--lr-color-surface-raised));"
      ></div>
      <div>
        <strong>Rooftop generation report</strong>
        <p>Review production, storage, and export totals for this installation.</p>
      </div>
      <button slot="actions" type="button">Open</button>
    </lr-card>
  `,
};

export const SsrPresenceHints: Story = {
  name: 'SSR presence hints',
  parameters: {
    docs: {
      description: {
        story:
          '`with-header`, `with-header-actions`, `with-media`, `with-footer`, and `with-footer-actions` expose the corresponding wrappers before slot assignment is measurable. After hydration, populated slots are detected automatically, so the hints may remain in server-rendered markup.',
      },
    },
  },
  render: () => html`
    <lr-card
      with-header
      with-header-actions
      with-media
      with-footer
      with-footer-actions
      style="max-inline-size:24rem;"
    >
      <span slot="header"><strong>Server-rendered report</strong></span>
      <button slot="header-actions" type="button">Pin</button>
      <span slot="media" style="display:block; padding:var(--lr-space-m);">Media placeholder</span>
      The section wrappers are present before hydration and stay synchronized afterward.
      <span slot="footer">Updated just now</span>
      <button slot="footer-actions" type="button">Open</button>
    </lr-card>
  `,
};

export const HeaderOnly: Story = {
  name: 'header slot only (no media/footer)',
  render: () => html`
    <lr-card style="max-inline-size:20rem;">
      <span slot="header" style="font-weight:600;">Untitled document</span>
      Body content with just a header row above it — media and footer stay hidden since nothing is
      slotted into them.
    </lr-card>
  `,
};

export const NarrowHeaderActions: Story = {
  name: 'Narrow header with long content and actions',
  parameters: {
    docs: {
      description: {
        story:
          'At a 320px allocation, long or translated header content wraps and the actions group can move to another line without overflowing the card.',
      },
    },
  },
  render: () => html`
    <lr-card style="inline-size:320px; max-inline-size:100%;">
      <span slot="header" style="font-weight:600;">
        Vierteljährliche Energieerzeugungsprognose für die Dachanlage
      </span>
      <span slot="actions">
        <button type="button">Review</button>
        <button type="button">Share</button>
      </span>
      Body content remains within the same narrow allocation.
    </lr-card>
  `,
};

/**
 * A definite allocation clips; the public `body` part is where a consumer opts into scrolling.
 */
export const FixedHeightTileGrid: Story = {
  name: 'Fixed-height tiles: clipped body vs. scrolling body',
  parameters: {
    docs: {
      description: {
        story:
          '`[part="base"]` stretches to the host allocation and clips its overflow — that clip is what keeps a full-bleed `media`/`image` child inside the rounded border. In an auto-sized row a card just grows, but in a fixed grid row body content taller than the row is clipped silently. The card exposes no overflow hook of its own, because the public `body` part already carries the whole decision: one `::part(body) { overflow: auto }` rule is enough, since a non-visible overflow also zeroes the body automatic minimum size so it can shrink into the tile. The left tile is the clipped default, the right one the escape hatch.',
      },
    },
  },
  render: () => html`
    <div class="card-tile-grid">
      <style>
        .card-tile-grid {
          display: grid;
          grid-template-columns: repeat(2, 16rem);
          grid-template-rows: 12rem;
          gap: var(--lr-space-m);
        }
        .card-tile-grid lr-card.scrolls::part(body) {
          overflow: auto;
          overscroll-behavior: contain;
        }
      </style>
      <lr-card>
        <span slot="header" style="font-weight:600;">Clipped (default)</span>
        <p>Sizing notes for the rooftop array, the inverter selection, and the expected shading losses.</p>
        <p>Everything past the bottom edge of this tile is clipped, with no scrollbar and no affordance.</p>
        <p>That is the same overflow rule that keeps a slotted image inside the rounded corners.</p>
      </lr-card>
      <lr-card class="scrolls">
        <span slot="header" style="font-weight:600;">Scrolling body</span>
        <p>Sizing notes for the rooftop array, the inverter selection, and the expected shading losses.</p>
        <p>The body owns its own scrolling here, so the card keeps its tile height and its corners.</p>
        <p>Set <code>max-block-size</code> or <code>scrollbar-gutter</code> on the same rule when you need them.</p>
      </lr-card>
    </div>
  `,
};

export const LiftAndFillBody: Story = {
  name: 'Hover lift and fill-body grid',
  render: () => html`
    <div
      style="display: grid; grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); gap: var(--lr-space-m); --lr-card-interactive-hover-transform: translateY(var(--lr-size-neg-0-25rem)); --lr-card-interactive-hover-shadow: var(--lr-shadow-m); --lr-card-body-gap: var(--lr-space-s);"
    >
      <lr-card href="#starter" fill-body>
        <strong>Starter</strong>
        <span>One site.</span>
        <span style="margin-block-start: auto; color: var(--lr-color-brand)">Choose plan</span>
      </lr-card>
      <lr-card href="#team" fill-body>
        <strong>Team</strong>
        <span>Shared dashboards, alerts and five sites with daily exports.</span>
        <span style="margin-block-start: auto; color: var(--lr-color-brand)">Choose plan</span>
      </lr-card>
    </div>
  `,
};

export const OutlinedBackgroundToken: Story = {
  name: 'Retinting the default appearance',
  parameters: {
    docs: {
      description: {
        story:
          'The default `outlined` tier reads `--lr-card-outlined-bg`, alongside the filled tiers\' own `--lr-card-filled-bg`/`--lr-card-filled-outlined-bg` hooks. Retinting one themed card no longer needs a `::part(base)` rule or an app-wide `--lr-color-surface` change.',
      },
    },
  },
  render: () => html`
    <lr-card style="max-inline-size:20rem;--lr-card-outlined-bg:${storyColor('successQuiet')}">
      A retinted default surface, border untouched.
    </lr-card>
  `,
};

/** Quiet text keeps AA contrast on the tinted ground of the filled appearances. */
export const FilledQuietText: Story = {
  render: () => html`<div style="display:grid; gap:var(--lr-space-m)">
    <lr-card appearance="filled"><span style="color: var(--lr-color-text-quiet)">Quiet caption on a filled card</span></lr-card>
    <lr-card appearance="filled-outlined"><span style="color: var(--lr-color-text-quiet)">Quiet caption on a filled-outlined card</span></lr-card>
  </div>`,
};

export const DisabledActionable: Story = {
  name: 'Disabled actionable and linked cards',
  parameters: {
    docs: {
      description: {
        story:
          '`disabled` turns off the card\'s own activation: the native `activation-button` renders `disabled`, a linked card\'s stretched anchor loses its `href` and leaves the tab order, `lr-card-activate` stops firing, and the surface paints at `--lr-opacity-disabled` with a `not-allowed` cursor. A passive card has nothing to turn off, so `disabled` leaves it unchanged.',
      },
    },
  },
  render: () => html`
    <div style="display:flex;gap:var(--lr-space-m);flex-wrap:wrap;">
      <lr-card actionable style="max-inline-size:16rem;">Launch the rooftop planner</lr-card>
      <lr-card actionable disabled style="max-inline-size:16rem;">Launch the rooftop planner</lr-card>
      <lr-card href="/reports" disabled style="max-inline-size:16rem;">Quarterly report (unavailable)</lr-card>
    </div>
  `,
};

export const SelectableTiles: Story = {
  name: 'Single-select tiles with aria-pressed',
  parameters: {
    docs: {
      description: {
        story:
          'A host `aria-pressed` or `aria-current` is forwarded onto whichever native control carries the card\'s activation, the same way `<lr-button>` and `<lr-icon-button>` forward theirs. That is what lets a list of card-shaped tiles announce which one is the active selection.',
      },
    },
  },
  render: () => html`
    <div style="display:flex;gap:var(--lr-space-m);flex-wrap:wrap;">
      <lr-card actionable aria-pressed="true" aria-label="Morning route" style="max-inline-size:14rem;">
        Morning route
      </lr-card>
      <lr-card actionable aria-pressed="false" aria-label="Evening route" style="max-inline-size:14rem;">
        Evening route
      </lr-card>
    </div>
  `,
};
