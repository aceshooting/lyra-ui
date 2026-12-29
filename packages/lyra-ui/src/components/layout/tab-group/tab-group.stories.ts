import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import "../../lr-tab-group.js";
import "../../lr-tab.js";
import "../../lr-tab-panel.js";
import "../../lr-button.js";
import { storyColor } from "../../../../../../.storybook/theme-contract.js";

const meta: Meta = {
  title: "Tabs",
  component: "lr-tab-group",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "An APG tab strip composed from canonical `<lr-tab panel>` + `<lr-tab-panel name>` pairs. The group synchronizes each child's reflected `active` SSR hint, emits `{ name }`, exposes `show(name)`, restores author-owned slot state when a child is released, and retains logical placement and scroll-control aliases. Rich tab-label element roots are decorative, inert content while projected, so each real tab button remains the sole action and uses only accessibility-exposed flattened label text for its accessible name.",
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const standardTabs = () => html`
  <lr-tab panel="input">Input</lr-tab>
  <lr-tab panel="preview">Preview</lr-tab>
  <lr-tab panel="settings">Settings</lr-tab>
  <lr-tab-panel name="input" style="padding: 0.75rem 0;"
    >Raw input goes here.</lr-tab-panel
  >
  <lr-tab-panel name="preview" style="padding: 0.75rem 0;"
    >Rendered preview goes here.</lr-tab-panel
  >
  <lr-tab-panel name="settings" style="padding: 0.75rem 0;"
    >Settings form goes here.</lr-tab-panel
  >
`;

export const Default: Story = {
  render: () => html` <lr-tab-group> ${standardTabs()} </lr-tab-group> `,
};

/** A host `aria-label` names the internal tablist by presence, including an explicitly empty
 * attribute; without it, the tablist has no localized fallback name. */
export const AccessibleNamePrecedence: Story = {
  render: () => html`
    <lr-tab-group aria-label="Workspace sections">
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab panel="preview">Preview</lr-tab>
      <lr-tab-panel name="input" style="padding: 0.75rem 0;"
        >Raw input goes here.</lr-tab-panel
      >
      <lr-tab-panel name="preview" style="padding: 0.75rem 0;"
        >Rendered preview goes here.</lr-tab-panel
      >
    </lr-tab-group>
  `,
};

export const WithDisabledTab: Story = {
  render: () => html`
    <lr-tab-group>
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab panel="preview" disabled>Preview</lr-tab>
      <lr-tab panel="settings">Settings</lr-tab>
      <lr-tab-panel name="input" style="padding: 0.75rem 0;"
        >Raw input goes here.</lr-tab-panel
      >
      <lr-tab-panel name="preview" style="padding: 0.75rem 0;"
        >Nothing to preview yet.</lr-tab-panel
      >
      <lr-tab-panel name="settings" style="padding: 0.75rem 0;"
        >Settings form goes here.</lr-tab-panel
      >
    </lr-tab-group>
  `,
};

export const InitiallyActive: Story = {
  render: () => html`
    <lr-tab-group active="preview"> ${standardTabs()} </lr-tab-group>
  `,
};

export const UnpairedPanelIgnored: Story = {
  parameters: {
    docs: {
      description: {
        story:
          "An `<lr-tab-panel>` with no matching `<lr-tab panel>` is not adopted by the group and never produces a tab.",
      },
    },
  },
  render: () => html`
    <lr-tab-group>
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab panel="settings">Settings</lr-tab>
      <lr-tab-panel name="input" style="padding: 0.75rem 0;"
        >Raw input goes here.</lr-tab-panel
      >
      <lr-tab-panel name="preview"
        >This unpaired panel is ignored.</lr-tab-panel
      >
      <lr-tab-panel name="settings" style="padding: 0.75rem 0;"
        >Settings form goes here.</lr-tab-panel
      >
    </lr-tab-group>
  `,
};

export const ChangeEvent: Story = {
  render: () => html`
    <div>
      <lr-tab-group
        @lr-tab-show=${(e: CustomEvent<{ name: string }>) => {
          const out = document.getElementById("tabs-change-log");
          if (out) out.textContent = `Active tab: ${e.detail.name}`;
        }}
      >
        ${standardTabs()}
      </lr-tab-group>
      <p id="tabs-change-log">Active tab: input</p>
    </div>
  `,
};

const crowdedTabs = [
  ["overview", "Overview"],
  ["activity", "Activity history"],
  ["artifacts", "Generated artifacts"],
  ["evaluations", "Evaluations"],
  ["settings", "Workspace settings"],
  ["permissions", "Permissions and access"],
] as const;

const crowdedPanels = () => html`
  ${crowdedTabs.map(
    ([id, label]) => html`<lr-tab panel=${id}>${label}</lr-tab>`
  )}
  ${crowdedTabs.map(
    ([id, label]) =>
      html`<lr-tab-panel name=${id} style="padding: 0.75rem 0;"
        >${label} panel</lr-tab-panel
      >`
  )}
`;

export const ScrollableOverflow: Story = {
  name: "Scrollable overflow (scroll controls)",
  parameters: {
    docs: {
      description: {
        story:
          "A horizontal tab row that does not fit stays natively scrollable and gains a scroll control at each end, mirroring `wa-tab-group`/`sl-tab-group`. Both the controls and the edge fade appear only while the row genuinely overflows, from the same measurement, so a row that fits gets neither. The controls are pointer affordances: they are `aria-hidden` and out of the tab order, because the roving `tabindex` already puts every tab one arrow key away and focusing a tab scrolls it into view.",
      },
    },
  },
  render: () => html`
    <div style="inline-size: 375px; max-inline-size: 100%;">
      <lr-tab-group>${crowdedPanels()}</lr-tab-group>
    </div>
  `,
};

export const MoreMenuOverflow: Story = {
  name: "Overflow menu",
  parameters: {
    docs: {
      description: {
        story:
          'Tabs that do not fit move into More. Permissions and access starts selected, so the trigger shows the active state until its tab fits in the strip.',
      },
    },
  },
  render: () => html`
    <div style="inline-size: var(--lr-size-20rem); max-inline-size: 100%;">
      <lr-tab-group overflow="menu" active="permissions" aria-label="Workspace">
        ${crowdedPanels()}
      </lr-tab-group>
    </div>
  `,
};

export const NavigationSlots: Story = {
  name: 'Brand and action in the tab strip',
  render: () => html`
    <div style="inline-size: var(--lr-size-30rem); max-inline-size: 100%;">
      <lr-tab-group overflow="menu" aria-label="Workspace">
        <strong slot="nav-start">Workspace</strong>
        ${crowdedPanels()}
        <lr-button slot="nav-end" size="small">New project</lr-button>
      </lr-tab-group>
    </div>
  `,
};

export const ScrollableOverflowRtl: Story = {
  name: "Scrollable overflow under RTL",
  parameters: {
    docs: {
      description: {
        story:
          '"Previous" and "next" are logical, so both the controls and their chevrons mirror: the control that scrolls toward the tabs\' inline start sits on the right and points right. The chevron is turned by the wrapping `scroll-button-glyph` part, never by the icon itself.',
      },
    },
  },
  render: () => html`
    <div dir="rtl" style="inline-size: 375px; max-inline-size: 100%;">
      <lr-tab-group>${crowdedPanels()}</lr-tab-group>
    </div>
  `,
};

export const WithoutScrollControls: Story = {
  name: "Overflow without scroll controls",
  parameters: {
    docs: {
      description: {
        story:
          "`without-scroll-controls` (Shoelace spells it `no-scroll-controls`; both work and neither is deprecated) leaves the overflowing row natively scrollable with the edge fade as its only affordance.",
      },
    },
  },
  render: () => html`
    <div style="inline-size: 375px; max-inline-size: 100%;">
      <lr-tab-group without-scroll-controls>${crowdedPanels()}</lr-tab-group>
    </div>
  `,
};

/** The selected tab's text color, its underline color, and the hover color of an *unselected* tab
 *  are three independent hooks. Before them, recoloring the selection meant hijacking library-wide
 *  `--lr-color-brand`/`--lr-color-text`, which repainted hovered-unselected tabs with it too. */
export const ThemedSelection: Story = {
  name: "Themed selection (cssprops)",
  parameters: {
    docs: {
      description: {
        story:
          "Set `--lr-tab-group-selected-color`, `--lr-tab-group-indicator-color` and `--lr-tab-group-hover-color` on the element or any ancestor — none are declared on `:host`, so an ancestor value is never shadowed. Hover the unselected tabs to see the hover color stay independent of the selected one.",
      },
    },
  },
  render: () => html`
    <div
      style="--lr-tab-group-selected-color: ${storyColor(
        "success"
      )}; --lr-tab-group-indicator-color: ${storyColor(
        "success"
      )}; --lr-tab-group-hover-color: ${storyColor("brand")};"
    >
      <lr-tab-group> ${standardTabs()} </lr-tab-group>
    </div>
  `,
};

/** The tab and overflow-control interaction states use separate inherited hooks, so pressing a
 *  tab or a scroll control does not require changing the selected or hover colors. */
export const ThemedInteractionStates: Story = {
  name: "Themed interaction states (cssprops)",
  parameters: {
    docs: {
      description: {
        story:
          "Press an unselected tab or either visible overflow control. The tab and scroll-control hover/pressed hooks inherit from this wrapper while the selected tab keeps its normal treatment.",
      },
    },
  },
  render: () => html`
    <div
      style="inline-size: 220px; max-inline-size: 100%; --lr-tab-group-active-bg: ${storyColor(
        "warningQuiet"
      )}; --lr-tab-group-active-color: ${storyColor(
        "warning"
      )}; --lr-tab-group-scroll-button-hover-color: ${storyColor(
        "success"
      )}; --lr-tab-group-scroll-button-active-bg: ${storyColor(
        "successQuiet"
      )}; --lr-tab-group-scroll-button-active-color: ${storyColor("success")};"
    >
      <lr-tab-group>${crowdedPanels()}</lr-tab-group>
    </div>
  `,
};

export const CanonicalModel: StoryObj = {
  name: "Canonical child model (lr-tab / lr-tab-panel)",
  parameters: {
    docs: {
      description: {
        story:
          'The `<lr-tab>` + `<lr-tab-panel>` shape is the sole child contract and mirrors `wa-tab-group`/`sl-tab-group`, so markup renames mechanically. The group assigns private projection `slot` attributes itself, restores author values when it releases a child, exposes its real unnamed slot as `defaultSlot`, and projects each tab\'s content into the real `role="tab"` button. Direct default-slot element roots are inert while projected, while only accessibility-exposed flattened text gives the real button its accessible name; use text or glyph markup rather than a second action.',
      },
    },
  },
  render: () => html`
    <lr-tab-group>
      <lr-tab panel="general" active>General</lr-tab>
      <lr-tab panel="advanced">Advanced</lr-tab>
      <lr-tab panel="danger" disabled>Danger zone</lr-tab>
      <lr-tab-panel name="general" active style="padding: 0.75rem 0;"
        >General settings go here.</lr-tab-panel
      >
      <lr-tab-panel name="advanced" style="padding: 0.75rem 0;"
        >Advanced settings go here.</lr-tab-panel
      >
      <lr-tab-panel name="danger" style="padding: 0.75rem 0;"
        >Danger zone.</lr-tab-panel
      >
    </lr-tab-group>
  `,
};

export const RichElementLabel: StoryObj = {
  name: "Rich element label (inert projection)",
  parameters: {
    docs: {
      description: {
        story:
          "A rich tab label can combine decorative glyphs and a badge without creating another action. Its direct default-slot element roots are inert while projected; the descriptor’s aria-label names the real tab button.",
      },
    },
  },
  render: () => html`
    <lr-tab-group label="Mailbox panels">
      <lr-tab panel="inbox" active aria-label="Inbox, 3 unread messages">
        <span aria-hidden="true">✉</span>
        <span>Inbox</span>
        <span>3 unread</span>
      </lr-tab>
      <lr-tab panel="archive">Archive</lr-tab>
      <lr-tab-panel name="inbox" active>Unread messages.</lr-tab-panel>
      <lr-tab-panel name="archive">Archived messages.</lr-tab-panel>
    </lr-tab-group>
  `,
};

export const ClosableElementTabs: StoryObj = {
  name: "Closable lr-tab request",
  parameters: {
    docs: {
      description: {
        story:
          '`closable` adds the mapped close affordance without adding a second focus stop inside the real tab button. Click the glyph, press Delete on the focused tab, or activate its named close button with a screen reader. Each action emits `lr-close` from the tab. This example handles the request by removing the matching tab and panel.',
      },
    },
  },
  render: () => html`
    <lr-tab-group
      aria-label="Open documents"
      @lr-close=${(event: CustomEvent<null>) => {
        const tab = event.target;
        const group = event.currentTarget;
        if (!(tab instanceof HTMLElement) || !(group instanceof HTMLElement))
          return;
        // A dialog or a nested tab group inside a panel emits lr-close too.
        if (tab.localName !== "lr-tab" || tab.parentElement !== group) return;
        const panelName = tab.getAttribute("panel");
        tab.remove();
        for (const child of Array.from(group.children)) {
          if (
            child.localName === "lr-tab-panel" &&
            child.getAttribute("name") === panelName
          ) {
            child.remove();
            break;
          }
        }
      }}
    >
      <lr-tab panel="overview">Overview</lr-tab>
      <lr-tab panel="notes" active closable>Notes</lr-tab>
      <lr-tab-panel name="overview">Overview content.</lr-tab-panel>
      <lr-tab-panel name="notes" active>Notes content.</lr-tab-panel>
    </lr-tab-group>
  `,
};

export const ProgrammaticShow: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "The Activity tab is hidden from the strip. The Show activity button opens its paired panel through `show(name)`, which emits the usual hide/show events and keeps the child `active` attributes synchronized.",
      },
    },
  },
  render: () => html`
    <div>
      <lr-tab-group aria-label="Workspace">
        <lr-tab panel="overview" active>Overview</lr-tab>
        <lr-tab panel="notes">Notes</lr-tab>
        <lr-tab panel="activity" hidden>Activity</lr-tab>
        <lr-tab-panel name="overview" active>Overview content.</lr-tab-panel>
        <lr-tab-panel name="notes">Notes content.</lr-tab-panel>
        <lr-tab-panel name="activity">Activity content.</lr-tab-panel>
      </lr-tab-group>
      <button
        type="button"
        @click=${(event: Event) => {
          const button = event.currentTarget as HTMLButtonElement;
          button.parentElement?.querySelector("lr-tab-group")?.show("activity");
        }}
      >
        Show activity
      </button>
    </div>
  `,
};

export const ProgrammaticFocus: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          '`focusTab(name)` moves keyboard focus to the real tab button and the roving tab stop with it. Under the default `activation="auto"` it also selects that tab, as `show()` does. If the tab button cannot receive focus, the method returns `false` and leaves the selection and roving stop unchanged. `lr-tab.focus()` forwards the same way. Use it after `show(name)` or when closing an overlay opened from a tab.',
      },
    },
  },
  render: () => html`
    <div>
      <lr-tab-group id="focus-tabs">
        <lr-tab panel="overview">Overview</lr-tab>
        <lr-tab panel="activity">Activity</lr-tab>
        <lr-tab-panel name="overview">Overview content.</lr-tab-panel>
        <lr-tab-panel name="activity">Activity content.</lr-tab-panel>
      </lr-tab-group>
      <button
        type="button"
        @click=${() => {
          const group = document.getElementById('focus-tabs') as HTMLElement & {
            focusTab(name: string): boolean;
          };
          group.focusTab('activity');
        }}
      >
        Focus activity
      </button>
      <button
        type="button"
        @click=${() => {
          (document.querySelector('#focus-tabs lr-tab[panel="overview"]') as HTMLElement).focus();
        }}
      >
        Focus overview through lr-tab.focus()
      </button>
    </div>
  `,
};

export const Placement: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "`start` and `end` are logical, so they mirror under RTL. Either one turns the tablist vertical, which switches the navigation keys to Up/Down per the WAI-ARIA APG.",
      },
    },
  },
  render: () => html`
    ${(["top", "bottom", "start", "end"] as const).map(
      (placement) => html`
        <p style="margin-block: 1rem 0.25rem; font-weight: 600;">
          placement="${placement}"
        </p>
        <lr-tab-group placement=${placement}>
          <lr-tab panel="one-${placement}">First</lr-tab>
          <lr-tab panel="two-${placement}">Second</lr-tab>
          <lr-tab-panel name="one-${placement}" style="padding: 0.75rem;"
            >First panel.</lr-tab-panel
          >
          <lr-tab-panel name="two-${placement}" style="padding: 0.75rem;"
            >Second panel.</lr-tab-panel
          >
        </lr-tab-group>
      `
    )}
  `,
};

export const VerticalLongLabelsNarrow: StoryObj = {
  name: "Vertical long labels at 320px (LTR / RTL)",
  parameters: {
    docs: {
      description: {
        story:
          "The `--lr-tab-group-vertical-nav-max-inline-size` hook bounds a logical start/end strip without fixing its width. At an exact 320px allocation, long labels ellipsize while the adjacent panel remains usable in both directions.",
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-l);">
      <div style="inline-size: 320px; max-inline-size: 100%;">
        <p style="margin-block: 0 var(--lr-space-xs);">LTR / start</p>
        <lr-tab-group
          placement="start"
          style="--lr-tab-group-vertical-nav-max-inline-size: var(--lr-size-10rem);"
        >
          <lr-tab panel="overview"
            >Overview with an intentionally long navigation label</lr-tab
          >
          <lr-tab panel="history"
            >Complete audit history for this workspace</lr-tab
          >
          <lr-tab-panel name="overview">Overview panel.</lr-tab-panel>
          <lr-tab-panel name="history">History panel.</lr-tab-panel>
        </lr-tab-group>
      </div>
      <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%;">
        <p style="margin-block: 0 var(--lr-space-xs);">RTL / end</p>
        <lr-tab-group
          placement="end"
          style="--lr-tab-group-vertical-nav-max-inline-size: var(--lr-size-10rem);"
        >
          <lr-tab panel="overview">نظرة عامة بعنوان تنقل طويل للغاية</lr-tab>
          <lr-tab panel="history">سجل المراجعة الكامل لمساحة العمل</lr-tab>
          <lr-tab-panel name="overview">لوحة النظرة العامة.</lr-tab-panel>
          <lr-tab-panel name="history">لوحة السجل.</lr-tab-panel>
        </lr-tab-group>
      </div>
    </div>
  `,
};

export const ElementModelLongContentNarrow: StoryObj = {
  name: "Element-model long content at 320px (LTR / RTL)",
  parameters: {
    docs: {
      description: {
        story:
          "The upstream lr-tab and lr-tab-panel child model keeps both an unbroken tab label and active panel content within an exact 320px allocation in LTR and RTL.",
      },
    },
  },
  render: () => {
    const longTab =
      "AnExtremelyLongUnbrokenElementModelTabLabelThatMustRemainContained".repeat(
        4
      );
    const longPanel =
      "AnExtremelyLongUnbrokenElementModelTabPanelValueThatMustRemainContained".repeat(
        4
      );
    return html`
      <div style="display: grid; gap: var(--lr-space-l);">
        ${(
          [
            { direction: "ltr", placement: "start" },
            { direction: "rtl", placement: "end" },
          ] as const
        ).map(
          ({ direction, placement }) => html`
            <div
              dir=${direction}
              style="inline-size: 320px; max-inline-size: 100%;"
            >
              <lr-tab-group placement=${placement} style="inline-size: 100%;">
                <lr-tab panel="details" active>${longTab}</lr-tab>
                <lr-tab panel="history">History</lr-tab>
                <lr-tab-panel name="details" active>${longPanel}</lr-tab-panel>
                <lr-tab-panel name="history">History panel.</lr-tab-panel>
              </lr-tab-group>
            </div>
          `
        )}
      </div>
    `;
  },
};

export const ManualActivation: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          'With `activation="manual"` the arrow keys move focus only and Enter or Space commits. The APG requires this whenever revealing a panel is expensive — automatic activation would load every panel the user arrows past.',
      },
    },
  },
  render: () => html`
    <lr-tab-group activation="manual">
      <lr-tab panel="cheap">Cheap</lr-tab>
      <lr-tab panel="expensive">Expensive</lr-tab>
      <lr-tab panel="also-expensive">Also expensive</lr-tab>
      <lr-tab-panel name="cheap" style="padding: 0.75rem 0;"
        >Already loaded.</lr-tab-panel
      >
      <lr-tab-panel name="expensive" style="padding: 0.75rem 0;"
        >Fetched on demand.</lr-tab-panel
      >
      <lr-tab-panel name="also-expensive" style="padding: 0.75rem 0;"
        >Also fetched on demand.</lr-tab-panel
      >
    </lr-tab-group>
  `,
};

/** The hover preview's width, style, color, and inward offset can be themed separately without
 *  changing the focus ring or adding a pressed state to the panel. */
export const ThemedHoverOutline: Story = {
  name: 'Themed hover outline (cssprops)',
  parameters: {
    docs: {
      description: {
        story:
          'Hover the active panel to see `--lr-tab-group-panel-hover-outline-width`, `--lr-tab-group-panel-hover-outline-style`, `--lr-tab-group-panel-hover-outline-color`, and `--lr-tab-group-panel-hover-outline-offset` inherited from its ancestor. Pressing the panel intentionally keeps the same hover preview: it is a container, not an action.',
      },
    },
  },
  render: () => html`
    <div
      style="--lr-tab-group-panel-hover-outline-width: var(--lr-border-width-thick); --lr-tab-group-panel-hover-outline-style: dashed; --lr-tab-group-panel-hover-outline-color: ${storyColor(
        'warning',
      )}; --lr-tab-group-panel-hover-outline-offset: calc(-1 * var(--lr-border-width-thick));"
    >
      <lr-tab-group aria-label="Themed hover outline">
        ${standardTabs()}
      </lr-tab-group>
    </div>
  `,
};

export const ManualFocusRemoval: StoryObj = {
  parameters: { docs: { description: { story: 'Use ArrowRight to focus the unselected second tab, then Delete to close it. Focus returns to a surviving tab while the first panel remains selected, without show/hide notifications.' } } },
  render: () => html`<lr-tab-group activation="manual" @lr-close=${(event: Event) => {
    const tab = event.target as HTMLElement;
    const group = event.currentTarget as HTMLElement;
    if (tab.localName !== 'lr-tab' || tab.parentElement !== group) return;
    const name = tab.getAttribute('panel');
    tab.remove();
    for (const panel of group.querySelectorAll(':scope > lr-tab-panel')) {
      if (panel.getAttribute('name') === name) panel.remove();
    }
  }}><lr-tab panel="a">First</lr-tab><lr-tab panel="b" closable>Close me</lr-tab><lr-tab panel="c">Third</lr-tab>
    <lr-tab-panel name="a">First panel</lr-tab-panel><lr-tab-panel name="b">Second panel</lr-tab-panel><lr-tab-panel name="c">Third panel</lr-tab-panel>
  </lr-tab-group>`,
};

export const FilledPanel: Story = {
  render: () => html`
    <lr-tab-group fill-body style="block-size: 16rem">
      <lr-tab panel="files">Files</lr-tab>
      <lr-tab panel="summary">Summary</lr-tab>
      <lr-tab-panel name="files">
        <div style="block-size: 100%; display: flex; flex-direction: column">
          <strong>Recent files</strong>
          <ul style="overflow: auto; margin-block: 0">
            ${Array.from({ length: 24 }, (_, index) => html`<li>Document ${index + 1}</li>`)}
          </ul>
        </div>
      </lr-tab-panel>
      <lr-tab-panel name="summary">24 recent files</lr-tab-panel>
    </lr-tab-group>
  `,
};

/** Style the tab buttons, track and panel wrapper through group tokens. */
export const ContainedTrackTokens: Story = {
  render: () => html`
    <lr-tab-group
      style="--lr-tab-group-nav-bg: var(--lr-color-surface-container); --lr-tab-group-nav-border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle); --lr-tab-group-nav-padding: var(--lr-space-xs); --lr-tab-group-nav-radius: var(--lr-radius-pill); --lr-tab-group-tab-radius: var(--lr-radius-pill); --lr-tab-group-tab-selected-bg: var(--lr-color-brand-quiet); --lr-tab-group-tab-hover-bg: var(--lr-color-surface-raised); --lr-tab-group-track-width: 0px; --lr-tab-group-indicator-color: transparent"
    >
      <lr-tab panel="overview">Overview</lr-tab>
      <lr-tab panel="activity">Activity</lr-tab>
      <lr-tab-panel name="overview">Project overview</lr-tab-panel>
      <lr-tab-panel name="activity">Recent activity</lr-tab-panel>
    </lr-tab-group>
  `,
};

export const TabMetricsTokens: Story = {
  render: () => html`
    <lr-tab-group
      style="--lr-tab-group-tab-padding: var(--lr-space-m) var(--lr-space-l); --lr-tab-group-tab-font-size: var(--lr-font-size-lg); --lr-tab-group-tab-min-block-size: 3rem; --lr-tab-group-track-width: var(--lr-border-width-medium); --lr-tab-group-panel-padding-block-start: var(--lr-space-l)"
    >
      ${standardTabs()}
    </lr-tab-group>
  `,
};

/** Long labels end in an ellipsis once a tab reaches its maximum width. */
export const CappedTabWidth: Story = {
  render: () => html`<lr-tab-group aria-label="Open documents" style="--lr-tab-group-tab-max-inline-size: 10rem">
    <lr-tab panel="report">Quarterly report with regional details</lr-tab><lr-tab panel="notes">Notes</lr-tab>
    <lr-tab-panel name="report">Report</lr-tab-panel><lr-tab-panel name="notes">Notes</lr-tab-panel>
  </lr-tab-group>`,
};

export const CenteredTabs: Story = {
  render: () => html`<lr-tab-group style="--lr-tab-group-tablist-justify:center">
    <lr-tab panel="overview">Overview</lr-tab><lr-tab panel="details">Details</lr-tab>
    <lr-tab-panel name="overview">Overview</lr-tab-panel><lr-tab-panel name="details">Details</lr-tab-panel>
  </lr-tab-group>`,
};

export const DrawerOverflow: Story = {
  render: () => html`<lr-tab-group overflow="drawer" mobile-breakpoint="48rem" aria-label="Workspace">
    ${standardTabs()}
  </lr-tab-group>`,
};

export const RouteNavigation: Story = {
  render: () => html`<lr-tab-group without-panels aria-label="Settings" active="account">
    <lr-tab panel="account" href="#account">Account</lr-tab>
    <lr-tab panel="appearance" href="#appearance">Appearance</lr-tab>
    <lr-tab panel="privacy" href="#privacy">Privacy</lr-tab>
  </lr-tab-group>`,
};

/** The markup for a server-rendered page that must work without JavaScript; hydrated, it is the usual strip. */
export const StaticFallback: Story = {
  render: () => html`<lr-tab-group static-fallback active="prices" aria-label="Offer">
    <lr-tab panel="prices" href="#prices">Prices</lr-tab><lr-tab panel="terms" href="#terms">Terms</lr-tab>
    <lr-tab-panel id="prices" name="prices">Prices</lr-tab-panel><lr-tab-panel id="terms" name="terms">Terms</lr-tab-panel>
  </lr-tab-group>`,
};

/** The group keeps its natural height, and the box around it scrolls strip and panel together. */
export const NaturalHeight: Story = {
  render: () => html`<div style="block-size: 12rem; overflow: auto" tabindex="0" role="region" aria-label="Report">
    <lr-tab-group
      aria-label="Report"
      style="--lr-tab-group-block-size: auto; --lr-tab-group-body-overflow: visible; --lr-tab-group-gap: 0px; --lr-tab-group-tablist-gap: var(--lr-space-2xs)"
    >
      <lr-tab panel="summary">Summary</lr-tab><lr-tab panel="detail">Detail</lr-tab>
      <lr-tab-panel name="summary"><div style="block-size: 24rem">A long summary.</div></lr-tab-panel>
      <lr-tab-panel name="detail">Detail</lr-tab-panel>
    </lr-tab-group>
  </div>`,
};
