import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { createRef, ref } from 'lit/directives/ref.js';
import '../../lr-details.js';
import '../../lr-checkbox.js';
import '../../lr-badge.js';
import type { LyraDetails } from './details.class.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

const meta: Meta = { title: 'Disclosure/Details', component: 'lr-details', tags: ['autodocs'] };
export default meta;
export const Default: StoryObj = { render: () => html`<lr-details summary="More information">Additional details.</lr-details>` };

export const SummaryMethods: StoryObj = {
  render: () => {
    const panel = createRef<LyraDetails>();
    return html`
      <button type="button" @click=${() => panel.value?.focus({ preventScroll: true })}>Focus summary</button>
      <button type="button" @click=${() => panel.value?.click()}>Toggle details</button>
      <lr-details ${ref(panel)} summary="Account settings">Manage your account preferences.</lr-details>
    `;
  },
};

/** A present host `aria-label` names the native summary trigger, including an explicitly empty
 *  attribute; without it, the trigger keeps its content-derived name. */
export const AccessibleNamePrecedence: StoryObj = {
  render: () => html`<lr-details summary="Visible fallback" aria-label="Security settings">
    Configure access and verification options.
  </lr-details>`,
};

/** Disabled disclosures keep their native summary semantics and announced disabled state while
 * leaving sequential Tab navigation, matching a disabled `lr-accordion-item` trigger. */
export const Disabled: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          'The summary exposes `aria-disabled="true"`, blocks pointer/keyboard activation, and uses `tabindex="-1"` so sequential navigation skips the unavailable disclosure.',
      },
    },
  },
  render: () => html`
    <lr-details summary="Unavailable settings" disabled>
      These settings are unavailable.
    </lr-details>
  `,
};

/** Header actions are ordinary sibling controls, so they retain their own name, keyboard stop,
 *  and activation even when the disclosure trigger is disabled. */
export const HeaderActions: StoryObj = {
  name: 'Sibling header actions',
  render: () => html`
    <lr-details summary="Project settings">
      <button slot="header-actions" type="button">Add member</button>
      Invite collaborators and choose their project roles.
    </lr-details>
  `,
};

export const ResponsiveHeaderActions: StoryObj = {
  render: () => html`
    <style>
      lr-details.responsive-actions::part(header-actions) {
        flex: 1 1 12rem;
        min-inline-size: min(100%, 12rem);
        padding: var(--lr-space-xs);
        box-sizing: border-box;
      }
      .details-action-group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--lr-space-s);
        min-inline-size: 0;
      }
      .details-action-group lr-checkbox { flex: 1 1 auto; min-inline-size: 0; }
    </style>
    <div style="inline-size: min(100%, 24rem)">
      <lr-details class="responsive-actions" summary="Settings">
        <span slot="header-actions" class="details-action-group">
          <lr-checkbox size="s">Show distribution details</lr-checkbox>
          <lr-badge>Live</lr-badge>
        </span>
        Choose which distribution details to display.
      </lr-details>
    </div>
  `,
};

/** Unsized disclosures follow document flow; explicitly sized panels own a bounded scrollport. */
export const NaturalAndBoundedSizing: StoryObj = {
  render: () => html`
    <div style="display:grid;gap:var(--lr-space-l);max-inline-size:28rem">
      <div>
        <p>An unsized panel between ordinary flow content.</p>
        <lr-details summary="Natural content size" open>
          A short disclosure keeps its natural height inside this auto grid row.
        </lr-details>
        <p>Following content stays immediately below the panel.</p>
      </div>
      <div style="block-size:16rem">
        <lr-details style="block-size:100%" summary="Fill a bounded parent" open>
          ${Array.from({ length: 12 }, (_, index) => html`<p>Scrollable detail ${index + 1}</p>`)}
        </lr-details>
      </div>
    </div>
  `,
};

export const GroupedWithCustomIcons: StoryObj = {
  name: 'Named group, appearance, and custom icons',
  parameters: {
    docs: {
      description: {
        story:
          'Disclosures with the same non-empty `name` in one document or shadow root are mutually exclusive. `icon-placement` is logical, and the two icon slots select closed/open artwork without replacing the summary control. The icon wrapper exports both `icon` and the Shoelace-compatible `summary-icon` part.',
      },
    },
  },
  render: () => html`
    <div style="display:grid; gap:var(--lr-space-xs); max-inline-size:28rem;">
      <lr-details
        name="project-settings"
        appearance="filled"
        icon-placement="start"
        summary="Generation settings"
        open
      >
        <span slot="expand-icon">＋</span>
        <span slot="collapse-icon">−</span>
        Configure the generation model and limits.
      </lr-details>
      <lr-details
        name="project-settings"
        appearance="filled"
        icon-placement="start"
        summary="Publishing settings"
      >
        <span slot="expand-icon">＋</span>
        <span slot="collapse-icon">−</span>
        Configure destinations and review policy.
      </lr-details>
    </div>
  `,
};

export const Sizes: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "`size` runs the library's shared ladder. Both spellings of a tier work (`s`/`small`, `m`/`medium`, `l`/`large`), so markup migrated from Web Awesome or Shoelace needs no attribute rewrite.",
      },
    },
  },
  render: () => html`
    <div style="inline-size:24rem">
      ${(['2xs', 'xs', 's', 'm', 'l', 'xl'] as const).map(
        (size) =>
          html`<lr-details size=${size} summary=${`Size "${size}"`}
            >The panel and its summary both take the tier's rhythm.</lr-details
          >`,
      )}
    </div>
  `,
};

export const ThemedAppearancesAndStates: StoryObj = {
  name: 'Themed appearances and states',
  parameters: {
    docs: {
      description: {
        story:
          'Appearance, hover, and pressed paint use inheritable component-scoped hooks, so one disclosure family can be themed without changing shared surface or brand tokens.',
      },
    },
  },
  render: () => html`
    <div
      style="
        display: grid;
        gap: var(--lr-space-s);
        --lr-details-outlined-bg: ${storyColor('surface')};
        --lr-details-outlined-border-color: ${storyColor('border')};
        --lr-details-filled-bg: ${storyColor('successQuiet')};
        --lr-details-filled-border-color: ${storyColor('success')};
        --lr-details-filled-outlined-bg: ${storyColor('warningQuiet')};
        --lr-details-filled-outlined-border-color: ${storyColor('warning')};
        --lr-details-summary-hover-bg: ${storyColor('dangerQuiet')};
        --lr-details-summary-active-bg: ${storyColor('danger')};
        --lr-details-gap: var(--lr-space-l);
        --lr-details-radius: var(--lr-radius-pill);
      "
    >
      <lr-details appearance="outlined" summary="Outlined">Outlined content.</lr-details>
      <lr-details appearance="filled" summary="Filled">Filled content.</lr-details>
      <lr-details appearance="filled-outlined" summary="Filled outlined">
        Hover and press this summary to exercise the scoped state hooks.
      </lr-details>
    </div>
  `,
};

export const NarrowRtlLongContent: StoryObj = {
  name: 'Narrow RTL long content (320px)',
  parameters: {
    docs: {
      description: {
        story:
          'An exact 320px RTL allocation keeps an expanded long localized summary, sibling header action, and content block inside the disclosure surface.',
      },
    },
  },
  render: () => html`
    <div
      dir="rtl"
      style="inline-size: 320px; max-inline-size: 100%; border: var(--lr-border-width-thin) dashed var(--lr-color-border);"
    >
      <lr-details open>
        <span slot="summary">عنوانتفاصيلمحليطويلجداًبدونأيفرصةللفصلالتلقائي</span>
        <button slot="header-actions" type="button">إضافة</button>
        <p>محتوىتفصيليمحليطويلجداًبدونأيفرصةللفصلالتلقائي</p>
        <button type="button">إجراءمحليطويلجداًبدونأيفرصةللفصلالتلقائي</button>
      </lr-details>
    </div>
  `,
};

export const Lifecycle: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          'Opening emits `lr-show` (cancelable), then `lr-toggle`, then `lr-after-show`; closing mirrors it. The `lr-toggle` detail includes `source`: `user` for summary activation, `programmatic` for the API or `open`, and `peer` for a named sibling close. The `animating` CSS state exists until that settled boundary. `await details.show()` and `await details.hide()` settle after the matching `lr-after-*` event. Because the native `<details>` toggle is intercepted, a vetoed `lr-show` cannot leave the panel visually expanded.',
      },
    },
  },
  render: () => html`
    <lr-details
      summary="Vetoes the first open attempt"
      @lr-show=${(event: Event) => {
        const el = event.currentTarget as HTMLElement & { dataset: DOMStringMap };
        if (el.dataset['refused']) return;
        el.dataset['refused'] = 'yes';
        event.preventDefault();
      }}
    >
      The first click is refused by an <code>lr-show</code> listener; the second one opens the panel.
    </lr-details>
  `,
};

export const CompactRoundedSummary: StoryObj = {
  render: () => html`
    <lr-details
      appearance="plain"
      summary="Sources"
      open
      style="
        --lr-form-control-height: 28px;
        --lr-details-summary-padding-block: var(--lr-space-2xs);
        --lr-details-summary-radius: var(--lr-radius-pill);
      "
    >
      Release notes and component documentation
    </lr-details>
  `,
};

export const SummaryHoverColor: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-details-summary-hover-color` recolors the summary text on hover and press without touching its resting `--lr-details-summary-color`; it falls back to the resting colour when unset.',
      },
    },
  },
  render: () => html`
    <lr-details
      summary="Hover the summary"
      style="
        --lr-details-summary-color: var(--lr-color-text-quiet);
        --lr-details-summary-hover-color: var(--lr-color-brand);
      "
    >
      The summary text turns brand-coloured on hover.
    </lr-details>
  `,
};

/** `lazy` leaves the body unrendered until the first open and keeps it afterwards; each nested
 *  lazy disclosure defers its own body. */
export const LazyBody: StoryObj = {
  render: () => html`<lr-details lazy summary="Monthly breakdown">
    <p>Rendered on first open.</p>
    <lr-details lazy summary="Per-region detail">
      <p>Rendered when this inner panel first opens.</p>
    </lr-details>
  </lr-details>`,
};
