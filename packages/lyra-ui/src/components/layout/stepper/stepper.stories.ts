import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import "../../lr-stepper.js";
import "../../lr-step.js";
import type { LyraStepItem } from "../../lr-stepper.js";
import { storyColor } from "../../../../../../.storybook/theme-contract.js";

const wizardSteps: LyraStepItem[] = [
  { stepId: "account", label: "Account", state: "completed" },
  { stepId: "profile", label: "Profile", state: "completed" },
  { stepId: "plan", label: "Plan", state: "current" },
  { stepId: "payment", label: "Payment", state: "pending" },
  { stepId: "confirm", label: "Confirm", state: "pending", disabled: true },
];

const errorSteps: LyraStepItem[] = [
  { stepId: "account", label: "Account", state: "completed" },
  { stepId: "profile", label: "Profile", state: "error" },
  { stepId: "plan", label: "Plan", state: "pending" },
  { stepId: "payment", label: "Payment", state: "pending", disabled: true },
];

const lockedStepsWithTitle: LyraStepItem[] = [
  { stepId: "account", label: "Account", state: "current" },
  {
    stepId: "profile",
    label: "Profile",
    state: "pending",
    disabled: true,
    title: "Complete Account first",
  },
  {
    stepId: "plan",
    label: "Plan",
    state: "pending",
    disabled: true,
    title: "Complete Account first",
  },
];

const longLabelSteps: LyraStepItem[] = [
  {
    stepId: "account",
    label: "Account and organization details",
    state: "completed",
  },
  {
    stepId: "profile",
    label: "Profile and notification preferences",
    state: "current",
  },
  {
    stepId: "review",
    label: "Review and confirm everything before submitting",
    state: "pending",
  },
];

const meta: Meta = {
  title: "Stepper",
  component: "lr-stepper",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "An ordered multi-step wizard/form navigation strip: label + index per step, independent pending/current/completed/error progress and disabled availability, click-to-jump. Fully data-driven and controlled -- like `lr-table`, it never mutates its own `steps`; a click or Enter/Space on a non-disabled step fires a (non-cancelable) `lr-step-select` event and the host decides whether/how `steps` changes in response.",
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Horizontal: Story = {
  render: () => html`<lr-stepper .steps=${wizardSteps}></lr-stepper>`,
};

export const Vertical: Story = {
  render: () =>
    html`<lr-stepper
      orientation="vertical"
      .steps=${wizardSteps}
    ></lr-stepper>`,
};

export const WrappedVerticalLabels: Story = {
  name: "Wrapped vertical labels",
  render: () => html`
    <div style="inline-size: 12rem">
      <lr-stepper
        orientation="vertical"
        wrap-labels
        .steps=${longLabelSteps}
      ></lr-stepper>
    </div>
  `,
  parameters: {
    docs: {
      description: {
        story:
          "Set `wrap-labels` to allow long labels to wrap when the stepper is vertical. Horizontal labels remain single-line.",
      },
    },
  },
};

export const NarrowLongLabels: Story = {
  name: "Long unbroken labels at 320px (LTR / RTL)",
  parameters: {
    docs: {
      description: {
        story:
          "At an exact 320px allocation, vertical wrap-labels steppers break long unbroken labels without widening their container in either text direction.",
      },
    },
  },
  render: () => {
    const longLabel =
      "AnExtremelyLongUnbrokenLocalizedStepperLabelThatMustRemainContained".repeat(
        4
      );
    const narrowSteps: LyraStepItem[] = [
      { stepId: "account", label: longLabel, state: "completed" },
      { stepId: "review", label: longLabel, state: "current" },
    ];
    return html`
      <div style="display: grid; gap: var(--lr-space-l);">
        ${(["ltr", "rtl"] as const).map(
          (direction) => html`
            <div
              dir=${direction}
              style="inline-size: 320px; max-inline-size: 100%;"
            >
              <lr-stepper
                orientation="vertical"
                wrap-labels
                style="inline-size: 100%;"
                .steps=${narrowSteps}
              ></lr-stepper>
            </div>
          `
        )}
      </div>
    `;
  },
};

export const WithError: Story = {
  render: () => html`<lr-stepper label="Checkout progress" .steps=${errorSteps}
    .strings=${{ stepperStateError: 'Needs attention' }}></lr-stepper>`,
};

/** Hovered, pressed, current, and error step treatments — plus the current index chip — each have
 *  their own inherited CSS hook. None is declared on the host, so a wrapper can recolor one state
 *  without hijacking shared brand, text, or danger tokens. */
export const ThemedStates: Story = {
  name: "Themed states (cssprops)",
  parameters: {
    docs: {
      description: {
        story:
          "Set the --lr-stepper-hover-* and --lr-stepper-active-* hooks alongside the current/error hooks on the element or any ancestor. Hover or press a completed step to see those interaction states remain independent.",
      },
    },
  },
  render: () => html`
    <div
      style="--lr-stepper-step-padding: var(--lr-space-xs) var(--lr-space-s); --lr-stepper-step-radius: var(--lr-radius-pill);
      --lr-stepper-step-min-block-size: var(--lr-icon-button-size); --lr-stepper-step-color: var(--lr-color-text);
      --lr-stepper-hover-bg: ${storyColor(
        "warningQuiet"
      )}; --lr-stepper-hover-color: ${storyColor(
        "warning"
      )}; --lr-stepper-active-bg: ${storyColor(
        "successQuiet"
      )}; --lr-stepper-active-color: ${storyColor(
        "success"
      )}; --lr-stepper-current-color: ${storyColor(
        "success"
      )}; --lr-stepper-current-index-bg: ${storyColor(
        "success"
      )}; --lr-stepper-current-index-color: ${storyColor(
        "onBrand"
      )}; --lr-stepper-error-color: ${storyColor("warning")};"
    >
      <lr-stepper
        .steps=${[
          { stepId: "account", label: "Account", state: "completed" },
          { stepId: "profile", label: "Profile", state: "error" },
          { stepId: "plan", label: "Plan", state: "current" },
          { stepId: "confirm", label: "Confirm", state: "pending" },
        ] as LyraStepItem[]}
      ></lr-stepper>
    </div>
  `,
};

export const LockedStepWithTitle: Story = {
  render: () => html`<lr-stepper .steps=${lockedStepsWithTitle}></lr-stepper>`,
  parameters: {
    docs: {
      description: {
        story:
          "A locked step can set `title` to explain why it's disabled -- hover a disabled step to see the native browser tooltip.",
      },
    },
  },
};

export const StepSelectEvent: Story = {
  render: () => html`
    <div>
      <lr-stepper
        .steps=${wizardSteps}
        @lr-step-select=${(e: CustomEvent<{ index: number; stepId: string }>) => {
          const out = document.getElementById("stepper-select-log");
          if (out)
            out.textContent = `Selected step: ${e.detail.stepId} (index ${e.detail.index})`;
        }}
      ></lr-stepper>
      <p id="stepper-select-log">Selected step: (none yet)</p>
    </div>
  `,
};

export const ResponsiveOrientation: Story = {
  render: () => html`
    <div
      style="resize: horizontal; overflow: hidden; inline-size: 100%; min-inline-size: 8rem; max-inline-size: 100%; border: 1px dashed var(--lr-color-border); padding: 0.5rem;"
    >
      <p
        style="margin: 0 0 0.5rem; font: 12px sans-serif; color: var(--lr-color-text-quiet)"
      >
        Drag this box's bottom-right corner to shrink it below 500px — the
        stepper switches to a vertical strip (<code
          >orientation-breakpoint="500" narrow-orientation="vertical"</code
        >) even though the surrounding page is wide. Mirrors
        <code>lr-multi-split</code>'s identically-named contract. Add
        <code>orientation-breakpoint-basis="viewport"</code> to key off the
        viewport via <code>matchMedia</code> instead of the stepper's own width
        — necessary when the stepper has a fixed width in a row that stacks at a
        shared breakpoint.
      </p>
      <lr-stepper
        orientation-breakpoint="500"
        narrow-orientation="vertical"
        .steps=${wizardSteps}
        @lr-stepper-orientation-change=${(
          e: CustomEvent<{ orientation: string }>
        ) => console.log("lr-stepper-orientation-change", e.detail.orientation)}
      ></lr-stepper>
    </div>
  `,
};

export const ResponsiveOrientationRem: Story = {
  render: () => html`
    <div
      style="resize: horizontal; overflow: hidden; inline-size: 100%; min-inline-size: 8rem; max-inline-size: 100%; border: 1px dashed var(--lr-color-border); padding: 0.5rem;"
    >
      <p
        style="margin: 0 0 0.5rem; font: 12px sans-serif; color: var(--lr-color-text-quiet)"
      >
        The same breakpoint authored as a CSS length —
        <code>orientation-breakpoint="31.25rem"</code> — which is 500px at the
        default 16px root font size. <code>rem</code> resolves against the
        <strong>document root</strong>, exactly as it does in a CSS
        <code>@media</code> query (not against the stepper), so this stays in
        step with a sibling <code>@media (max-width: 31.25rem)</code> rule even
        when the root font size changes; it is re-resolved on every measurement,
        never cached. <code>px</code> and <code>em</code> lengths and the
        historical bare number all still work.
      </p>
      <lr-stepper
        orientation-breakpoint="31.25rem"
        narrow-orientation="vertical"
        .steps=${wizardSteps}
        @lr-stepper-orientation-change=${(
          e: CustomEvent<{ orientation: string }>
        ) => console.log("lr-stepper-orientation-change", e.detail.orientation)}
      ></lr-stepper>
    </div>
  `,
};

export const ReadOnly: Story = {
  name: "Read-only progress display",
  render: () => html`<lr-stepper
    readonly
    aria-label="Onboarding progress"
    .steps=${wizardSteps}
  ></lr-stepper>`,
  parameters: {
    docs: {
      description: {
        story:
          "Set `readonly` to publish the same data as a passive progress display. Steps stop being buttons entirely -- no tab stop on any step, no pointer cursor, no `lr-step-select` -- while every state glyph, the current-step marker and the `--lr-stepper-*` hooks stay exactly as they are. It is deliberately not a disabled treatment: `disabled` means \"you may not do this\", read-only means \"there is nothing to do here\", so nothing is dimmed. The last step here carries `disabled: true`, which is inert (and therefore invisible) while read-only.",
      },
    },
  },
};

export const ReadOnlyOverflowing: Story = {
  name: "Read-only progress display, narrow enough to scroll",
  render: () => html`<div style="inline-size: 220px; max-inline-size: 100%;">
    <lr-stepper
      readonly
      aria-label="Onboarding progress"
      style="inline-size: 100%;"
      .steps=${wizardSteps}
    ></lr-stepper>
  </div>`,
  parameters: {
    docs: {
      description: {
        story:
          "A read-only strip has no tabbable step, so an overflowing one would be a scrollable region with no keyboard access at all. While both conditions hold -- read-only and genuinely overflowing -- `[part=\"base\"]` takes the tab stop itself and shows a `::part(base):focus-visible` ring; Tab reaches it and the arrow keys scroll it natively. Widen this story past its content and the stop disappears again, so a stepper that has nothing to scroll costs a keyboard user nothing.",
      },
    },
  },
};

export const ChildSteps: Story = {
  name: "Child steps with invokers",
  render: () => html`<div style="display: grid; gap: var(--lr-space-m);">
    <lr-stepper id="story-flow" label="Checkout" active="shipping" linear clickable orientation="auto">
      <lr-step name="cart" completed variant="success">Cart</lr-step>
      <lr-step name="shipping" attention="pulse">
        Shipping
        <span slot="description">Where should it go?</span>
      </lr-step>
      <lr-step name="pay">Payment</lr-step>
      <lr-step name="done" disabled>Done</lr-step>
    </lr-stepper>
    <div style="display: flex; gap: var(--lr-space-s);">
      <button type="button" data-stepper="previous story-flow">Back</button>
      <button type="button" data-stepper="next story-flow">Next</button>
    </div>
  </div>`,
  parameters: {
    docs: {
      description: {
        story:
          "With `<lr-step>` children the stepper owns the current step: `active` names it, `linear` keeps later steps locked until the earlier ones are `completed`, `clickable` turns the steps into buttons, and `orientation=\"auto\"` stacks them when the container is too narrow. `data-stepper=\"next|previous <id>\"` buttons, `goTo()`, `next()` and `previous()` move the step through a cancelable `lr-before-step-change` and a following `lr-step-change`. `lr-step` takes `completed`, `loading`, `disabled`, `variant` and `attention` (`pulse` or `bounce`, still under reduced motion).",
      },
    },
  },
};

export const ChildStepsVertical: Story = {
  name: "Child steps, vertical with descriptions",
  render: () => html`<lr-stepper orientation="vertical" label="Setup" active="b">
    <lr-step name="a" completed>Account<span slot="description">Created</span></lr-step>
    <lr-step name="b" loading>Billing<span slot="description">Verifying the card</span></lr-step>
    <lr-step name="c" variant="danger">Review<span slot="description">Needs attention</span></lr-step>
  </lr-stepper>`,
};

export const UnprefixedPropertiesAndStates: Story = {
  name: "Unprefixed custom properties and custom states",
  render: () => html`<style>
      .story-states:state(completed) { outline: var(--lr-border-width-medium) solid var(--lr-color-success); }
      .story-states lr-step:state(active) { font-weight: var(--lr-font-weight-semibold); }
    </style>
    <lr-stepper class="story-states" label="Release" orientation="vertical" style="--marker-size: 1.5rem; --connector-width: calc(var(--lr-border-width-medium) * 2); --gap: var(--lr-space-l);">
      <lr-step name="build" completed>Build</lr-step>
      <lr-step name="test" completed>Test</lr-step>
      <lr-step name="ship" completed style="--pulse-color: var(--lr-color-warning);" attention="pulse">Ship</lr-step>
    </lr-stepper>`,
  parameters: {
    docs: {
      description: {
        story:
          "`--marker-size`, `--connector-color`, `--connector-color-active`, `--connector-width`, `--connector-gap` and `--gap` alias the `--lr-stepper-*` properties, and `--pulse-color` aliases `--lr-step-pulse-color`. The stepper exposes `:state(completed)`, `:state(loading)` and `:state(stacked)`; each step exposes `:state(active)`, `:state(completed)`, `:state(loading)`, `:state(disabled)`, `:state(locked)` and `:state(clickable)`. The `steps` part names the step list.",
      },
    },
  },
};
