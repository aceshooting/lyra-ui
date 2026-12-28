import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import "../../lr-dashboard-grid.js";
import type {
  LyraDashboardCell,
  LyraDashboardGrid,
  LyraDashboardLayoutChangeDetail,
} from '../../lr-dashboard-grid.js';

const layout: LyraDashboardCell[] = [
  {
    cellId: "users",
    x: 0,
    y: 0,
    w: 4,
    h: 2,
    label: "Active users",
    widget: { type: "stat", props: { label: "Active users", value: "1,204" } },
  },
  {
    cellId: "errors",
    x: 4,
    y: 0,
    w: 4,
    h: 2,
    label: "Errors",
    widget: { type: "stat", props: { label: "Errors", value: "3" } },
  },
  {
    cellId: "latency",
    x: 8,
    y: 0,
    w: 4,
    h: 2,
    label: "p95 latency",
    widget: { type: "stat", props: { label: "p95 latency", value: "212ms" } },
  },
  {
    cellId: "summary",
    x: 0,
    y: 2,
    w: 12,
    h: 3,
    label: "Summary",
    widget: {
      type: "markdown",
      props: { content: "Nothing needs attention right now." },
    },
  },
];
const unbrokenCustomCellText = "LocalizationWithoutBreakOpportunity".repeat(20);

const meta: Meta = {
  title: "Dashboard Grid",
  component: "lr-dashboard-grid",
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () =>
    html`<lr-dashboard-grid
      style="width:100%"
      .layout=${layout}
    ></lr-dashboard-grid>`,
};

export const Editable: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Pointer-drag/resize a cell (mouse) or focus one and use Ctrl/Cmd+Arrow to move, Ctrl/Cmd+Shift+Arrow to resize -- both paths are fully equivalent. This controlled-host example applies each `lr-layout-change` proposal immediately; only that round trip produces the success announcement.',
      },
    },
  },
  render: () => html`
    <lr-dashboard-grid
      style="width:100%"
      cells-draggable
      cells-resizable
      collision="push"
      .layout=${layout}
      @lr-layout-change=${(
        event: CustomEvent<LyraDashboardLayoutChangeDetail>
      ) => {
        (event.currentTarget as LyraDashboardGrid).layout = event.detail.layout;
      }}
    ></lr-dashboard-grid>
  `,
};

export const CssTrackGeometry: Story = {
  name: 'Pointer snapping with CSS track geometry',
  parameters: {
    docs: { description: { story: 'The public CSS column, row-height, and gap overrides determine the painted pointer pitch. This controlled example applies each proposed layout; drag or resize in either text direction to follow the visible tracks and gutters.' } },
  },
  render: () => html`
    <lr-dashboard-grid cells-draggable cells-resizable collision="overlap"
      style="inline-size: 100%; --lr-dashboard-grid-resize-handle-color: var(--lr-color-brand); --lr-dashboard-grid-columns: 8; --lr-dashboard-grid-row-height: 40px; --lr-dashboard-grid-gap: 12px;"
      .layout=${[{ cellId: 'preview', x: 0, y: 0, w: 2, h: 2, label: 'Preview' }]}
      @lr-layout-change=${(event: CustomEvent<LyraDashboardLayoutChangeDetail>) => {
        (event.currentTarget as LyraDashboardGrid).layout = event.detail.layout;
      }}>
      <div cell-id="preview">Drag or resize this preview.</div>
    </lr-dashboard-grid>
  `,
};

export const ThemedInteractionElevation: Story = {
  name: "Themed drag/resize elevation",
  parameters: {
    docs: {
      description: {
        story:
          "Start dragging or resizing a cell to see a component-scoped --lr-dashboard-grid-interaction-shadow override, and hover a resize handle to see --lr-dashboard-grid-resize-handle-hover-bg over a --lr-dashboard-grid-resize-handle-hit-area corner target.",
      },
    },
  },
  render: () => html`
    <lr-dashboard-grid
      style="
        width:100%;
        --lr-dashboard-grid-interaction-shadow:
          0 0 var(--lr-space-xs) var(--lr-space-2xs) var(--lr-color-brand);
        --lr-dashboard-grid-resize-handle-hover-bg: var(--lr-color-warning-quiet);
        --lr-dashboard-grid-resize-handle-hit-area: var(--lr-size-2rem);
      "
      cells-draggable
      cells-resizable
      .layout=${layout}
    ></lr-dashboard-grid>
  `,
};

export const LockedCell: Story = {
  render: () =>
    html`<lr-dashboard-grid
      style="width:100%"
      cells-draggable
      cells-resizable
      .layout=${layout.map((cell) =>
        cell.cellId === "errors" ? { ...cell, locked: true } : cell
      )}
    ></lr-dashboard-grid>`,
};

export const Empty: Story = {
  render: () =>
    html`<lr-dashboard-grid style="width:100%"></lr-dashboard-grid>`,
};

export const NarrowAllocation: Story = {
  name: "Narrow allocation (320px)",
  parameters: {
    docs: {
      description: {
        story:
          "At a 320px container allocation (a @container query, not the viewport) the grid drops its column layout for a single stacked column, in the same row-major reading order the grid itself renders.",
      },
    },
  },
  render: () => html`
    <div
      style="inline-size:320px; max-inline-size:100%; border:1px dashed var(--lr-color-border);"
    >
      <lr-dashboard-grid
        style="width:100%"
        .layout=${layout}
      ></lr-dashboard-grid>
    </div>
  `,
};

export const NarrowShortResizableCustomCells: Story = {
  name: "Narrow short resizable custom cells (320px RTL)",
  parameters: {
    docs: {
      description: {
        story:
          "Short consumer-authored cells retain the shared `--lr-icon-button-size` floor while their resize handles exist, preventing an absolute handle from overlapping the previous cell or stacked gap.",
      },
    },
  },
  render: () => html`
    <div
      dir="rtl"
      style="inline-size: 320px; max-inline-size: 100%; border: var(--lr-border-width-thin) dashed var(--lr-color-border);"
    >
      <lr-dashboard-grid
        style="inline-size: 100%;"
        cells-resizable
        .layout=${[
          { cellId: "short-a", x: 0, y: 0, w: 6, h: 1, label: "Short A" },
          { cellId: "short-b", x: 6, y: 0, w: 6, h: 1, label: "Short B" },
        ] satisfies LyraDashboardCell[]}
      >
        <div cell-id="short-a">A</div>
        <div cell-id="short-b">B</div>
      </lr-dashboard-grid>
    </div>
  `,
};

export const NarrowLongCustomContent: Story = {
  name: "Narrow long custom content (320px RTL)",
  parameters: {
    docs: {
      description: {
        story:
          "A direct unbroken text run wraps inside its custom cell, while a consumer that explicitly owns overflow can retain a contained horizontal scrollport without widening the dashboard.",
      },
    },
  },
  render: () => html`
    <div
      dir="rtl"
      style="inline-size: 320px; max-inline-size: 100%; border: var(--lr-border-width-thin) dashed var(--lr-color-border);"
    >
      <lr-dashboard-grid
        style="inline-size: 100%;"
        .layout=${[
          { cellId: "wrapped", x: 0, y: 0, w: 6, h: 1, label: "Wrapped content" },
          {
            cellId: "scrollport",
            x: 6,
            y: 0,
            w: 6,
            h: 1,
            label: "Owned scrollport",
          },
        ] satisfies LyraDashboardCell[]}
      >
        <div cell-id="wrapped">${unbrokenCustomCellText}</div>
        <div cell-id="scrollport" style="overflow: auto; white-space: nowrap;">
          ${unbrokenCustomCellText}
        </div>
      </lr-dashboard-grid>
    </div>
  `,
};

export const OmittedCells: Story = {
  name: "Cell limit readback (omittedCells)",
  parameters: {
    docs: {
      description: {
        story:
          "`layout` keeps the first 1,000 positions; `omittedCells` reports how many positions the latest assignment dropped, and a smaller assignment resets it to `0`.",
      },
    },
  },
  render: () => {
    const grid = document.createElement("lr-dashboard-grid") as LyraDashboardGrid;
    grid.layout = Array.from({ length: 1_004 }, (_, index) => ({
      cellId: `cell-${index}`,
      x: index % 4,
      y: Math.floor(index / 4),
      w: 1,
      h: 1,
    }));
    return html`<p>
      Kept ${grid.layout.length} cells; omittedCells = ${grid.omittedCells}.
    </p>`;
  },
};
