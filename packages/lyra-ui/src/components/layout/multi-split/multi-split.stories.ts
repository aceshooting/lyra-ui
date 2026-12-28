import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import type { LyraMultiSplit, LyraMultiSplitToggleDetail } from './multi-split.class.js';
import '../../lr-button.js';

const meta: Meta = {
  title: 'Multi Split',
  component: 'lr-multi-split',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Persisted panels require unique, nonempty, whitespace-stable panel-id values; invalid identity fails persistence closed without rewriting author markup.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const AllocatedFloatingDrawer: Story = {
  name: 'Floating drawer keeps its allocation',
  render: () => html`<div style="inline-size:24rem;padding:1rem;border:1px solid var(--lr-color-border)">
    <button @click=${(event: Event) => {
      const split = (event.currentTarget as HTMLElement).parentElement?.querySelector('lr-multi-split');
      if (split) split.open = true;
    }}>Open tools</button>
    <lr-multi-split collapse="start" style="block-size:auto">
      <div aria-label="Tools">
        <button @click=${(event: Event) => {
          const split = (event.currentTarget as HTMLElement).closest('lr-multi-split');
          if (split) split.open = false;
        }}>Close tools</button>
      </div>
      <div style="min-block-size:12rem">The drawer covers this split's allocation.</div>
    </lr-multi-split>
    <p>Following content keeps its place while the drawer is open.</p>
  </div>`,
};

export const PixelMinimumWithGutter: Story = {
  parameters: { docs: { description: { story: 'A 600px allocation with a 40px divider leaves 560px for panels. The first panel keeps its feasible 300px minimum and the second receives 260px; percentage sizes remain unchanged.' } } },
  render: () => html`<lr-multi-split style="inline-size:600px;block-size:12rem;--lr-multi-split-divider-target-size:40px"
    .sizes=${[50, 50]} .panelConstraints=${[{ minPx: 300 }, { minPx: 260 }]}>
    <div>Minimum 300px</div><div>Minimum 260px</div>
  </lr-multi-split>`,
};

export const FontRelativeGutter: Story = {
  parameters: { docs: { description: { story: 'The 2em divider resolves to 32px in its own 16px font. A larger panel font leaves the divider budget and feasible 300px/268px panel floors unchanged.' } } },
  render: () => html`<lr-multi-split style="inline-size:600px;block-size:12rem;font-size:16px;--lr-multi-split-divider-target-size:2em"
    .sizes=${[50, 50]} .panelConstraints=${[{ minPx: 300 }, { minPx: 268 }]}>
    <div style="font-size:32px">Minimum 300px</div><div>Minimum 268px</div>
  </lr-multi-split>`,
};

function capMultiSplitResize(event: Event): void {
  const request = event as CustomEvent<{ sizes: number[] }>;
  if (request.detail.sizes[0]! > 65) request.preventDefault();
}

function logMultiSplitToggle(event: Event): void {
  const toggle = event as CustomEvent<LyraMultiSplitToggleDetail>;
  console.info(event.type, {
    expanded: toggle.detail.expanded,
    cancelable: toggle.cancelable,
  });
}

export const Default: Story = {
  args: { disabled: false },
  render: ({ disabled }) => html`
    <lr-multi-split ?disabled=${disabled}
      style="height: 8rem; border: 1px solid var(--lr-color-border)"
    >
      <div panel-id="navigation" style="padding: 0.5rem">Panel A</div>
      <div panel-id="content" style="padding: 0.5rem">Panel B</div>
      <div panel-id="inspector" style="padding: 0.5rem">Panel C</div>
    </lr-multi-split>
  `,
};

export const Vertical: Story = {
  render: () => html`
    <lr-multi-split
      orientation="vertical"
      style="height: 16rem; border: 1px solid var(--lr-color-border)"
    >
      <div style="padding: 0.5rem">Panel A</div>
      <div style="padding: 0.5rem">Panel B</div>
      <div style="padding: 0.5rem">Panel C</div>
    </lr-multi-split>
  `,
};

export const FixedHeightLongPanels: Story = {
  name: 'Fixed-height long-panel scrolling with unbroken content (320px)',
  render: () => html`
    <div style="display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--lr-space-m)">
      <lr-multi-split
        style="inline-size: 320px; max-inline-size: 100%; block-size: 200px; border: 1px solid var(--lr-color-border)"
      >
        <div style="padding: 0.5rem">
          <strong>First pane</strong>
          <p>
            Long direct-panel content stays inside this fixed-height split.
            Scroll this pane independently to read the rest of this repeated
            explanatory content. Long direct-panel content stays inside this
            fixed-height split. Scroll this pane independently to read the rest
            of this repeated explanatory content.
          </p>
          <code
            >unbrokenpanelcontentmustwrapinsideanarrowallocatedsplitwithoutcreatingahorizontalscrollbar</code
          >
        </div>
        <div style="padding: 0.5rem">
          <strong>Second pane</strong>
          <p>
            Each direct panel owns its native overflow, so one long pane does
            not spill into content below the split. Scroll this pane
            independently to reach the rest of the repeated explanatory content.
            Each direct panel owns its native overflow, so one long pane does
            not spill into content below the split.
          </p>
          <code
            >unbrokenpanelcontentmustwrapinsideanarrowallocatedsplitwithoutcreatingahorizontalscrollbar</code
          >
        </div>
      </lr-multi-split>

      <lr-multi-split
        dir="rtl"
        style="inline-size: 320px; max-inline-size: 100%; block-size: 200px; border: 1px solid var(--lr-color-border)"
      >
        <div style="padding: 0.5rem">
          <strong>لوحة أولى</strong>
          <p>
            يبقى المحتوى الطويل داخل اللوحة ذات الارتفاع الثابت ويمكن تمرير كل
            لوحة بشكل مستقل. يبقى المحتوى الطويل داخل اللوحة ذات الارتفاع الثابت
            ويمكن تمرير كل لوحة بشكل مستقل.
          </p>
          <code
            >unbrokenpanelcontentmustwrapinsideanarrowallocatedsplitwithoutcreatingahorizontalscrollbar</code
          >
        </div>
        <div style="padding: 0.5rem">
          <strong>لوحة ثانية</strong>
          <p>
            لا ينسكب المحتوى إلى ما يلي التقسيم عند استخدام مساحة ثابتة. لا
            ينسكب المحتوى إلى ما يلي التقسيم عند استخدام مساحة ثابتة.
          </p>
          <code
            >unbrokenpanelcontentmustwrapinsideanarrowallocatedsplitwithoutcreatingahorizontalscrollbar</code
          >
        </div>
      </lr-multi-split>
    </div>
  `,
};

export const FixedPixelRangePanel: Story = {
  render: () => html`
    <lr-multi-split
      style="height: 8rem; border: 1px solid var(--lr-color-border)"
      .panelConstraints=${[{ minPx: 160, maxPx: 320 }, null]}
    >
      <div style="padding: 0.5rem">
        Sidebar — pinned between 160px and 320px regardless of the split's own
        percent-based sizing or a container resize
      </div>
      <div style="padding: 0.5rem">
        Main content — fills the rest, percent-based as usual
      </div>
    </lr-multi-split>
  `,
};

export const AchievableDividerAriaBounds: Story = {
  name: 'Adjacent achievable divider bounds',
  parameters: {
    docs: {
      description: {
        story:
          'Each divider separator reports the leading panel percentage as aria-valuenow. Its aria-valuemin/max are the range currently achievable within that adjacent pair, after applying both panels’ constraints—not global whole-track bounds.',
      },
    },
  },
  render: () => html`
    <lr-multi-split
      style="height: 8rem; border: 1px solid var(--lr-color-border)"
      .sizes=${[50, 30, 20]}
      .panelConstraints=${[
        { minPercent: 20, maxPercent: 60 },
        { minPercent: 15, maxPercent: 35 },
        { minPercent: 10, maxPercent: 40 },
      ]}
    >
      <div style="padding: 0.5rem">Panel A</div>
      <div style="padding: 0.5rem">Panel B</div>
      <div style="padding: 0.5rem">Panel C</div>
    </lr-multi-split>
  `,
};

export const ResponsiveCollapse: Story = {
  render: () => html`
    <div
      style="resize: horizontal; overflow: hidden; inline-size: 100%; min-inline-size: 12rem; max-inline-size: 100%; border: 1px dashed var(--lr-color-border); padding: 0.5rem;"
    >
      <p
        style="margin: 0 0 0.5rem; font: 12px sans-serif; color: var(--lr-color-text-quiet)"
      >
        Drag this box's bottom-right corner to shrink it. lr-multi-split only
        handles the width-collapse mechanics (and signals the current state via
        the <code>data-collapse-state</code> attribute + the
        <code>lr-multi-split-collapse-change</code> event) — below 640px the
        sidebar clamps to a fixed <code>rail-width</code>; below 400px it
        instead becomes a floating overlay card, and the divider beside it
        releases its gutter and line so the main content fills the whole
        width (the rail keeps its divider). The sidebar's own content is
        expected to adapt itself to the clamped width (e.g. via its own
        container query); this demo just clips its label.
      </p>
      <lr-multi-split
        collapse="start"
        rail-width="3.5rem"
        style="height: 12rem; border: 1px solid var(--lr-color-border)"
        @lr-multi-split-collapse-change=${(e: CustomEvent<{ state: string }>) =>
          console.log('lr-multi-split-collapse-change', e.detail.state)}
      >
        <div
          style="padding: 0.5rem; background: var(--lr-color-brand-quiet); overflow: hidden"
        >
          Sidebar (collapse="start")
        </div>
        <div style="padding: 0.5rem">
          Main content — grows to fill whatever space the sidebar frees up
        </div>
      </lr-multi-split>
    </div>
  `,
};

export const FloatingDrawerDismissal: Story = {
  name: 'Cancelable floating drawer dismissal',
  parameters: {
    docs: {
      description: {
        story:
          'Escape and the backdrop propose a cancelable `lr-toggle-request` before closing this floating drawer. Moving the effective collapse state away from floating instead forces a noncancelable close after its collapse-change event.',
      },
    },
  },
  render: () => html`
    <lr-multi-split
      collapse="start"
      collapse-state="floating"
      .open=${true}
      style="height: 12rem; border: 1px solid var(--lr-color-border)"
      @lr-toggle-request=${logMultiSplitToggle}
      @lr-toggle=${logMultiSplitToggle}
    >
      <div style="padding: 0.5rem; background: var(--lr-color-brand-quiet)">
        Floating drawer — press Escape or click the backdrop to propose dismissal.
      </div>
      <div style="padding: 0.5rem">Main content behind the drawer</div>
    </lr-multi-split>
  `,
};

export const CollapseBreakpointLengths: Story = {
  render: () => html`
    <div
      style="resize: horizontal; overflow: hidden; inline-size: 100%; min-inline-size: 12rem; max-inline-size: 100%; border: 1px dashed var(--lr-color-border); padding: 0.5rem;"
    >
      <p
        style="margin: 0 0 0.5rem; font: 12px sans-serif; color: var(--lr-color-text-quiet)"
      >
        The same 640px/400px thresholds authored as CSS lengths (<code
          >rail-breakpoint="40rem" float-breakpoint="25rem"</code
        >) — identical crossing widths at the default 16px root font size, but
        they now track it. Try it: run
        <code>document.documentElement.style.fontSize = '20px'</code> in the
        console and this split rails at 800px instead. <code>px</code>/<code
          >em</code
        >
        and the original bare number are accepted too; an unparseable or
        viewport-relative value (<code>80vw</code>) falls back to the documented
        <code>640</code>/<code>400</code> defaults rather than switching
        collapse off.
      </p>
      <lr-multi-split
        collapse="start"
        rail-breakpoint="40rem"
        float-breakpoint="25rem"
        rail-width="3.5rem"
        style="height: 12rem; border: 1px solid var(--lr-color-border)"
        @lr-multi-split-collapse-change=${(e: CustomEvent<{ state: string }>) =>
          console.log('lr-multi-split-collapse-change (rem)', e.detail.state)}
      >
        <div
          style="padding: 0.5rem; background: var(--lr-color-brand-quiet); overflow: hidden"
        >
          Sidebar
        </div>
        <div style="padding: 0.5rem">Main content</div>
      </lr-multi-split>
    </div>
  `,
};

export const CollapseBreakpointBasisViewport: Story = {
  render: () => html`
    <p
      style="margin: 0 0 0.5rem; font: 12px sans-serif; color: var(--lr-color-text-quiet)"
    >
      <code>collapse-breakpoint-basis="viewport"</code> keys the collapse
      thresholds off the viewport via <code>matchMedia</code> instead of the
      split's own allocation — use it to collapse in step with a page-level
      <code>@media</code> layout. Resize the browser window (not a wrapper) past
      640px and 400px. Note <code>(max-width:)</code> is inclusive, so viewport
      basis crosses 1px later than container basis, which compares strictly
      <code>&lt;</code>. The first paint is already in the right state — no
      <code>ResizeObserver</code> round-trip — and that initial state is not
      announced as a <code>lr-multi-split-collapse-change</code>.
    </p>
    <lr-multi-split
      collapse="start"
      collapse-breakpoint-basis="viewport"
      rail-width="3.5rem"
      style="height: 12rem; border: 1px solid var(--lr-color-border)"
      @lr-multi-split-collapse-change=${(e: CustomEvent<{ state: string }>) =>
        console.log(
          'lr-multi-split-collapse-change (viewport)',
          e.detail.state
        )}
    >
      <div
        style="padding: 0.5rem; background: var(--lr-color-brand-quiet); overflow: hidden"
      >
        Sidebar
      </div>
      <div style="padding: 0.5rem">Main content</div>
    </lr-multi-split>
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
        Drag this box's bottom-right corner to shrink it below 500px — the split
        stacks its panels (<code
          >orientation-breakpoint="500" narrow-orientation="vertical"</code
        >) even though the surrounding page is wide. The observation boundary is
        the split's own measured allocation, not the viewport. Add
        <code>orientation-breakpoint-basis="viewport"</code> to key off the
        viewport via <code>matchMedia</code> instead of the split's own width —
        the only way two siblings in one row can flip together at a shared
        breakpoint.
      </p>
      <lr-multi-split
        orientation-breakpoint="500"
        narrow-orientation="vertical"
        style="height: 12rem; border: 1px solid var(--lr-color-border)"
        @lr-multi-split-orientation-change=${(
          e: CustomEvent<{ orientation: string }>
        ) =>
          console.log(
            'lr-multi-split-orientation-change',
            e.detail.orientation
          )}
      >
        <div style="padding: 0.5rem">Panel A</div>
        <div style="padding: 0.5rem">Panel B</div>
      </lr-multi-split>
    </div>

    <div
      style="resize: horizontal; overflow: hidden; inline-size: 100%; min-inline-size: 8rem; max-inline-size: 100%; border: 1px dashed var(--lr-color-border); padding: 0.5rem; margin-block-start: 1rem;"
    >
      <p
        style="margin: 0 0 0.5rem; font: 12px sans-serif; color: var(--lr-color-text-quiet)"
      >
        The same breakpoint authored as a CSS length
        (<code>orientation-breakpoint="31.25rem"</code>) — identical crossing
        width at the default 16px root font size, but it tracks the root
        font size like a <code>@container</code> query (a <code>@media</code>
        rule does not; <code>orientation-breakpoint-basis="viewport"</code>
        matches one). Try it: run
        <code>document.documentElement.style.fontSize = '32px'</code> in the
        console and this split stacks at twice the width, while the
        <code>500</code> one above doesn't move. <code>px</code>/<code>em</code>
        are accepted too; an unparseable or viewport-relative value
        (<code>80vw</code>) behaves as unset.
      </p>
      <lr-multi-split
        orientation-breakpoint="31.25rem"
        narrow-orientation="vertical"
        style="height: 12rem; border: 1px solid var(--lr-color-border)"
        @lr-multi-split-orientation-change=${(
          e: CustomEvent<{ orientation: string }>
        ) =>
          console.log(
            'lr-multi-split-orientation-change (rem)',
            e.detail.orientation
          )}
      >
        <div style="padding: 0.5rem">Panel A</div>
        <div style="padding: 0.5rem">Panel B</div>
      </lr-multi-split>
    </div>
  `,
};

export const PercentPanelConstraints: Story = {
  render: () => html`
    <lr-multi-split
      style="height: 8rem; border: 1px solid var(--lr-color-border)"
      .panelConstraints=${[
        { minPx: 200, minPercent: 20, maxPercent: 50 },
        null,
      ]}
    >
      <div style="padding: 0.5rem">
        Sidebar — at least 200px AND at least 20% (whichever is stricter), at
        most 50%
      </div>
      <div style="padding: 0.5rem">Main content — fills the rest</div>
    </lr-multi-split>
  `,
};

export const CancelableResize: Story = {
  name: 'Cancelable resize',
  parameters: {
    docs: {
      description: {
        story:
          'The `lr-resize-request` event proposes each pointer or keyboard size change before the split commits it. This example vetoes a first-panel size above 65%, so the existing `lr-resize` event only follows accepted proposals; `lr-resize-change` fires once when a drag or keyboard step settles.',
      },
    },
  },
  render: () => html`
    <lr-multi-split
      style="height: 10rem; border: 1px solid var(--lr-color-border)"
      @lr-resize-request=${capMultiSplitResize}
    >
      <div style="padding: 0.5rem; background: var(--lr-color-surface-raised)">
        This pane can grow to 65%.
      </div>
      <div style="padding: 0.5rem">
        Further drag or ArrowRight proposals are vetoed.
      </div>
    </lr-multi-split>
  `,
};

export const DisabledCollapseIntent: Story = {
  name: 'Forced collapse remains inert while disabled',
  parameters: {
    docs: {
      description: {
        story:
          '`collapse-state="floating"` can retain consumer intent, but with the default `collapse="none"` the effective state reflects as `wide`: both panels remain in-flow and no backdrop, focus trap, event, or scroll lock is created.',
      },
    },
  },
  render: () => html`
    <lr-multi-split
      collapse-state="floating"
      open
      style="height: 10rem; border: 1px solid var(--lr-color-border)"
    >
      <div style="padding: 0.5rem; background: var(--lr-color-surface-raised)">
        Collapse intent is disabled
      </div>
      <div style="padding: 0.5rem">Main content remains alongside it.</div>
    </lr-multi-split>
  `,
};

function togglePaneFromTrigger(event: Event): void {
  const trigger = event.currentTarget as HTMLElement;
  trigger
    .closest('[data-multi-split-demo]')
    ?.querySelector('lr-multi-split')
    ?.togglePane();
}

export const ConsumerOwnedTrigger: Story = {
  name: 'Consumer-owned trigger with expandPane / collapsePane / togglePane',
  parameters: {
    docs: {
      description: {
        story:
          'The split renders no collapsed UI of its own, so the trigger is the consumer’s. Associate its id through `for` (or assign the `trigger` property) to synchronize `aria-expanded`/`aria-controls` and return focus when the drawer closes. `togglePane()` picks the mechanism the pane’s current band provides: pinning `wide`/`rail` above the float breakpoint, and opening or closing the floating drawer below it. `release-pin-on-breakpoint` drops a pin created for one band once the measured band or the effective orientation moves on, instead of leaving it to leak into the next layout. `--lr-multi-split-floating-panel-inset` insets the drawer from the split’s own edges.',
      },
    },
  },
  render: () => html`
    <div data-multi-split-demo>
      <button id="split-inspector-trigger" type="button" @click=${togglePaneFromTrigger}>Toggle inspector</button>
      <lr-multi-split
        collapse="end"
        for="split-inspector-trigger"
        release-pin-on-breakpoint
        style="height: 10rem; margin-block-start: 0.5rem; border: 1px solid var(--lr-color-border); --lr-multi-split-floating-panel-inset: 0.5rem"
      >
        <div style="padding: 0.5rem">Main content</div>
        <div
          aria-label="Inspector"
          style="padding: 0.5rem; background: var(--lr-color-surface-raised)"
        >
          Inspector
        </div>
      </lr-multi-split>
    </div>
  `,
};


export const FromNativeModal: Story = {
  parameters: { docs: { description: { story: 'Open the native dialog, then open the layout surface. Its action remains usable, and Escape returns focus to the native opener.' } } },
  render: () => html`<section>
    <button @click=${(event: Event) => (event.currentTarget as HTMLElement).parentElement!.querySelector('dialog')!.showModal()}>Open native dialog</button>
    <dialog><button @click=${(event: Event) => {
      const panel = (event.currentTarget as HTMLElement).closest('section')!.querySelector('lr-multi-split')!;
      panel.collapseState = 'floating';
      panel.open = true;
    }}>Open tools</button></dialog>
    <lr-multi-split collapse="start" style="inline-size:400px;block-size:240px"><div aria-label="Tools"><button>Apply</button></div><div>Application content</div></lr-multi-split>
  </section>`,
};

const WORKBENCH_PANELS = [
  { id: 'explorer', title: 'Explorer', body: 'Project files' },
  { id: 'editor', title: 'Editor', body: 'The document being edited' },
  { id: 'preview', title: 'Preview', body: 'Rendered output' },
  { id: 'inspector', title: 'Inspector', body: 'Properties of the selection' },
] as const;

/** The host owns the strip: it mirrors each panel's fold onto its own chevron. */
function syncWorkbenchControls(split: LyraMultiSplit): void {
  for (const panel of split.querySelectorAll<HTMLElement>('[panel-id]')) {
    const collapsed = panel.hasAttribute('data-panel-collapsed');
    const toggle = panel.querySelector<HTMLButtonElement>('.workbench-toggle');
    const title = panel.querySelector('.workbench-title')?.textContent ?? '';
    if (!toggle) continue;
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    toggle.setAttribute('aria-label', `${collapsed ? 'Expand' : 'Collapse'} ${title}`);
  }
}

export const WorkbenchPanelCollapse: Story = {
  name: 'Workbench with collapsible panels',
  parameters: {
    docs: {
      description: {
        story:
          'Any panel folds to a rail at any width: each header chevron calls `togglePanel()`, and the panel paints its own strip (a rotated title and the expand chevron) under `[data-panel-collapsed]`. The freed width goes to the open panels within their `panelConstraints` (the Inspector stops at 18rem), the dividers beside a folded panel keep resizing its open neighbours, and the folded set persists with the sizes under `storage-key`. `--lr-multi-split-collapsed-panel-size` sets the rail.',
      },
    },
  },
  render: () => html`
    <style>
      .workbench-panel { display: flex; flex-direction: column; gap: var(--lr-space-xs); padding: var(--lr-space-xs); }
      .workbench-header { display: flex; align-items: center; gap: var(--lr-space-xs); }
      .workbench-title { margin: 0; font-size: var(--lr-font-size-sm); white-space: nowrap; }
      .workbench-toggle { min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size); }
      .workbench-panel[data-panel-collapsed] { padding-inline: 0; align-items: center; }
      .workbench-panel[data-panel-collapsed] .workbench-header { flex-direction: column; }
      .workbench-panel[data-panel-collapsed] .workbench-title { writing-mode: vertical-rl; }
      .workbench-panel[data-panel-collapsed] .workbench-body { display: none; }
      .workbench-panel[data-panel-collapsed] .workbench-chevron { display: inline-block; transform: scaleX(-1); }
      :dir(rtl) .workbench-chevron { display: inline-block; transform: scaleX(-1); }
      :dir(rtl) .workbench-panel[data-panel-collapsed] .workbench-chevron { transform: none; }
    </style>
    <lr-multi-split
      storage-key="storybook-workbench"
      style="block-size: 16rem; border: 1px solid var(--lr-color-border); --lr-multi-split-collapsed-panel-size: 2.75rem"
      .panelConstraints=${[null, { minPx: 160 }, null, { maxPx: 288 }]}
      ${ref((element) => {
        if (element) void (element as LyraMultiSplit).updateComplete.then(() => syncWorkbenchControls(element as LyraMultiSplit));
      })}
      @lr-multi-split-panel-collapse-change=${(event: Event) => syncWorkbenchControls(event.currentTarget as LyraMultiSplit)}
    >
      ${WORKBENCH_PANELS.map(
        (panel) => html`<section class="workbench-panel" panel-id=${panel.id} aria-labelledby=${`workbench-${panel.id}-title`}>
          <header class="workbench-header">
            <button
              class="workbench-toggle"
              type="button"
              aria-expanded="true"
              aria-controls=${`workbench-${panel.id}-body`}
              aria-label=${`Collapse ${panel.title}`}
              @click=${(event: Event) => {
                const section = (event.currentTarget as HTMLElement).closest('section')!;
                section.closest<LyraMultiSplit>('lr-multi-split')!.togglePanel(section);
              }}
            ><span class="workbench-chevron" aria-hidden="true">&lsaquo;</span></button>
            <h3 class="workbench-title" id=${`workbench-${panel.id}-title`}>${panel.title}</h3>
          </header>
          <div class="workbench-body" id=${`workbench-${panel.id}-body`}>${panel.body}</div>
        </section>`
      )}
    </lr-multi-split>
  `,
};
