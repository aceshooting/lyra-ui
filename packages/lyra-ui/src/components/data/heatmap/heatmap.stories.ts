import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { CalendarDay } from './calendar-grid.js';
import type { CalendarCellPos, LyraHeatmap, MatrixCellPos } from '../../lr-heatmap.js';

const meta: Meta = {
  title: 'Heatmap',
  component: 'lr-heatmap',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Annotations, legend stops, and color steps are bounded clone-owned frozen snapshots; calendar days use unique valid ISO-date identity with the first occurrence winning before every count, scale, paint, focus, selection, and event path. Create and reassign a new array after changes.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-heatmap
      cell-size="24"
      value-label="events"



     .data=${{ kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], colLabels: ['0h', '6h', '12h', '18h'], values: [
        [1, 4, 9, 2],
        [0, 2, 6, 3],
        [5, 8, 3, 1],
        [-1, 1, 4, 7],
        [2, 3, 5, 6],
      ] }}></lr-heatmap>
  `,
};

export const PngExport: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Call exportData(\'png\') after the heatmap paints to capture its axes, cells, canvas overlays, and frozen label bands without the DOM legend or tooltip.',
      },
    },
  },
  render: () => html`
    <div @click=${(event: Event) => {
      const container = event.currentTarget as HTMLElement;
      const heatmap = container.querySelector('lr-heatmap') as LyraHeatmap;
      const output = container.querySelector('output');
      if (output) output.textContent = heatmap.exportData('png') ? 'PNG snapshot ready.' : 'PNG is not ready yet.';
    }}>
      <lr-heatmap
        sticky-labels="both"
        style="--lr-heatmap-grid-max-block-size: 12rem"
        cell-size="24"
        .data=${{
          kind: 'matrix',
          rowLabels: ['Mon', 'Tue', 'Wed', 'Thu'],
          colLabels: ['0h', '6h', '12h', '18h'],
          values: [
            [1, 4, 9, 2],
            [0, 2, 6, 3],
            [5, 8, 3, 1],
            [-1, 1, 4, 7],
          ],
        }}
      ></lr-heatmap>
      <button type="button">Export PNG</button>
      <output aria-live="polite">No export yet.</output>
    </div>
  `,
};

export const SqrtScaleFitToWidth: Story = {
  render: () => html`
    <lr-heatmap
      scale="sqrt"
      fit-to-width
      value-label="requests"



     .data=${{ kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed'], colLabels: ['0h', '6h', '12h', '18h'], values: [
        [1, 8, 400, 20],
        [0, 2, 6, 3],
        [-1, 1, 4, 7],
      ] }}></lr-heatmap>
  `,
};

export const CalendarMode: Story = {
  render: () => {
    const days: CalendarDay[] = [];
    const start = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 120; i++) {
      const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      const value = Math.round(Math.abs(Math.sin(i / 6)) * 10);
      days.push({ date, value });
    }
    return html`
      <lr-heatmap value-label="commits" bucket-count="5"  .data=${{ kind: 'calendar', days: days }}></lr-heatmap>
    `;
  },
};

/** Calendar-specific `weekdayLabelWidth: 'auto'` measures an application-supplied long weekday
 * label instead of clipping it inside the original 28px gutter. */
export const CalendarWeekdayLabelWidth: Story = {
  render: () => html`
    <lr-heatmap
      .data=${{
        kind: 'calendar',
        days: [{ date: '2026-01-05', value: 3 }],
        weekdayLabelWidth: 'auto',
        weekdayLabelText: (weekday: number) =>
          ({ 1: 'Monday — operations', 3: 'Wednesday — operations', 5: 'Friday — operations' })[
            weekday
          ],
      }}
    ></lr-heatmap>
  `,
};

export const CustomTheme: Story = {
  render: () => html`
    <lr-heatmap
      style="
        --lr-heatmap-scale-lo: var(--lr-color-danger-quiet);
        --lr-heatmap-scale-hi: var(--lr-color-danger);
        --lr-heatmap-no-data-fill: var(--lr-color-no-data);
        --lr-heatmap-label-font: 11px monospace;
      "
      cell-size="24"
      value-label="events"



     .data=${{ kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed'], colLabels: ['0h', '6h', '12h'], values: [
        [1, 4, 9],
        [0, 2, 6],
        [-1, 1, 4],
      ] }}></lr-heatmap>
  `,
};

/**
 * Hover a cell for its tooltip, tab to the grid and use the arrow keys (or Home/End) to
 * move the focus ring (the shared light-DOM polite sink announces each move),
 * and click or press Enter/Space on a cell to see its `lr-cell-activate`
 * detail logged below.
 */
export const HoverFocusClick: Story = {
  render: () => {
    const onCellClick = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const out = document.getElementById('cell-click-out');
      if (out) out.textContent = JSON.stringify(detail);
    };
    return html`
      <lr-heatmap
        cell-size="28"
        value-label="events"



        @lr-cell-activate=${onCellClick}
       .data=${{ kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], colLabels: ['0h', '6h', '12h', '18h'], values: [
          [1, 4, 9, 2],
          [0, 2, 6, 3],
          [5, 8, 3, 1],
          [-1, 1, 4, 7],
          [2, 3, 5, 6],
        ] }}></lr-heatmap>
      <p>Last <code>lr-cell-activate</code> detail: <code id="cell-click-out">(none yet)</code></p>
    `;
  },
};

/**
 * Opts into persistent native buttons over the canvas for consumers that need
 * one accessible control per cell. The overlay keeps a roving tab stop and
 * exposes the controlled `selectedCell` as `aria-selected`. Focus a cell and press R to replace the
 * value matrix; the same semantic cell remains the sole roving stop.
 */
export const AccessibleCells: Story = {
  render: () => html`
    <lr-heatmap
      accessible-cells
      cell-size="28"
      value-label="events"



      .selectedCell=${{ row: 1, col: 2 }}
      @keydown=${(event: KeyboardEvent) => {
        if (event.key.toLocaleLowerCase() !== 'r') return;
        const heatmap = event.currentTarget as LyraHeatmap;
        if (heatmap.data.kind !== 'matrix') return;
        heatmap.data = {
          ...heatmap.data,
          values: heatmap.data.values.map((row) => row.map((value) => value + 1)),
        };
      }}
     .data=${{ kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed'], colLabels: ['0h', '6h', '12h', '18h'], values: [
        [1, 4, 9, 2],
        [0, 2, 6, 3],
        [5, 8, 3, 1],
      ] }}></lr-heatmap>
  `,
};

/**
 * Cells flagged via `annotations` get a stroked ring; ones with a `label`
 * also surface a swatch + text entry in the legend.
 */
export const Annotations: Story = {
  render: () => html`
    <lr-heatmap
      cell-size="24"
      value-label="events"



      .annotations=${[
        { row: 0, col: 2, label: 'Peak load' },
        { row: 2, col: 1, label: 'Incident' },
      ]}
     .data=${{ kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], colLabels: ['0h', '6h', '12h', '18h'], values: [
        [1, 4, 9, 2],
        [0, 2, 6, 3],
        [5, 8, 3, 1],
        [-1, 1, 4, 7],
        [2, 3, 5, 6],
      ] }}></lr-heatmap>
  `,
};

export const Selection: Story = {
  render: () => html`
    <lr-heatmap



      .selectedCell=${{ row: 1, col: 2 }}
     .data=${{ kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed'], colLabels: ['00h', '06h', '12h', '18h'], values: [
        [3, 8, 12, 4],
        [1, 2, 9, 5],
        [0, 4, 6, 2],
      ] }}></lr-heatmap>
  `,
};

/**
 * `cellText` overrides the built-in localized tooltip/keyboard-announcement template — here with
 * application-specific French phrasing — for both matrix and calendar modes. Ordinary translation
 * can instead provide the heatmap locale keys through `registerLyraLocale()` or `.strings`.
 */
export const CustomCellText: Story = {
  render: () => html`
    <lr-heatmap
      cell-size="28"
      value-label="évènements"



      .cellText=${(pos: { row?: number; col?: number }, value: number) => {
        const rows = ['Lun', 'Mar', 'Mer'];
        const cols = ['0h', '6h', '12h'];
        const valueText = value < 0 ? 'aucune donnée' : String(value);
        return `Ligne ${rows[pos.row!]}, Col ${cols[pos.col!]} : ${valueText}`;
      }}
     .data=${{ kind: 'matrix', rowLabels: ['Lun', 'Mar', 'Mer'], colLabels: ['0h', '6h', '12h'], values: [
        [1, 4, 9],
        [0, 2, 6],
        [-1, 1, 4],
      ] }}></lr-heatmap>
  `,
};

/**
 * `columnX` overrides where each week column is painted (and hit-tested) in
 * calendar mode — here spaced wider than the default formula, to show how a
 * consumer could pass the same coordinate function to a sibling chart for
 * pixel-perfect column alignment.
 */
export const CalendarColumnAlignment: Story = {
  render: () => {
    const days: CalendarDay[] = [];
    const start = Date.UTC(2026, 0, 4); // a Sunday
    for (let i = 0; i < 42; i++) {
      const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      const value = Math.round(Math.abs(Math.sin(i / 5)) * 10);
      days.push({ date, value });
    }
    const columnX = (week: number) => 32 + week * 20;
    return html`
      <lr-heatmap
        value-label="commits"
        bucket-count="5"


       .data=${{ kind: 'calendar', days: days, columnX: columnX }}></lr-heatmap>
    `;
  },
};

/**
 * When `cellColor` paints a domain of its own, `legendStops` keeps the legend honest: the
 * two-endpoint gradient bar is replaced by one swatch per stop, so the key matches the grid
 * instead of the `--lr-heatmap-scale-lo`/`-hi` ramp the grid no longer follows.
 *
 * Here each day is shaded by its share of the busiest day, with a 12% opacity floor so "some
 * activity, however small" stays visible; the stops reuse the same shading function. A stop's
 * label defaults to the component's own numeric formatting of `value` — only the zero stop needs
 * an explicit `label` override.
 */
export const CustomScaleLegend: Story = {
  render: () => {
    const days: CalendarDay[] = [];
    const start = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 120; i++) {
      const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      const value = Math.max(0, Math.round(Math.sin(i / 9) * 12));
      days.push({ date, value });
    }
    const max = days.reduce((hi, d) => Math.max(hi, d.value), 0);
    /** A percentage of the accent color with a 12% floor, so a 1-event day still reads as "some". */
    const shade = (ratio: number) =>
      `color-mix(in srgb, var(--lr-color-brand) ${Math.round(Math.max(0.12, ratio) * 100)}%, transparent)`;
    return html`
      <lr-heatmap
        value-label="events"

        .cellColor=${(_pos: unknown, value: number) => (value > 0 ? shade(value / max) : undefined)}
        .legendStops=${[
          { value: 0, color: 'var(--lr-color-no-data)', label: 'none' },
          { value: Math.round(max * 0.25), color: shade(0.25) },
          { value: Math.round(max * 0.5), color: shade(0.5) },
          { value: Math.round(max * 0.75), color: shade(0.75) },
          { value: max, color: shade(1) },
        ]}
       .data=${{ kind: 'calendar', days: days }}></lr-heatmap>
    `;
  },
};

/** Custom content stays in the heatmap's own legend row alongside its built-in scale. */
export const CustomLegendSlot: Story = {
  render: () => html`
    <lr-heatmap
      .data=${{
        kind: 'matrix',
        rowLabels: ['North', 'South'],
        colLabels: ['Q1', 'Q2'],
        values: [
          [2, 8],
          [4, 6],
        ],
      }}
    >
      <span slot="legend">Forecast range</span>
    </lr-heatmap>
  `,
};

/**
 * A `legendStops` entry may omit `color` entirely, rendering a **caption-only** stop: label text
 * with no `[part="legend-swatch"]` element in the DOM. That is what a GitHub-style
 * "Less ▢▢▢▢ More" key needs bare captions at each end. The colored stops use `label: ''`
 * to omit their visible captions and keep the formatted value as the swatch's accessible name.
 */
export const CaptionOnlyLegendStops: Story = {
  render: () => {
    const days: CalendarDay[] = [];
    const start = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 120; i++) {
      const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      days.push({ date, value: Math.round(Math.abs(Math.sin(i / 6)) * 10) });
    }
    const shade = (ratio: number) =>
      `color-mix(in srgb, var(--lr-color-brand) ${Math.round(ratio * 100)}%, transparent)`;
    return html`
      <lr-heatmap
        value-label="commits"

        .legendStops=${[
          { value: 0, label: 'Less' },
          { value: 3, color: shade(0.25), label: '' },
          { value: 5, color: shade(0.5), label: '' },
          { value: 8, color: shade(0.75), label: '' },
          { value: 10, color: shade(1), label: '' },
          { value: 11, label: 'More' },
        ]}
       .data=${{ kind: 'calendar', days: days }}></lr-heatmap>
    `;
  },
};

/**
 * `fit-to-width` divides the whole host width across the grid, which turns a short calendar in a
 * wide pane into a handful of giant blocks. `max-cell-size` caps that, and `min-cell-size` raises
 * the built-in 4px floor so a long calendar in a narrow pane overflows rather than collapsing into
 * hairlines. Both are ignored while `fit-to-width` is unset. The canvas is sized from the *clamped*
 * cell size, so a capped grid deliberately leaves the rest of the host width unfilled.
 */
export const ClampedFitToWidth: Story = {
  render: () => {
    const days: CalendarDay[] = [];
    const start = Date.UTC(2026, 0, 4); // a Sunday -> 5 clean week columns
    for (let i = 0; i < 35; i++) {
      const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      days.push({ date, value: Math.round(Math.abs(Math.sin(i / 4)) * 10) });
    }
    return html`
      <div style="display: grid; gap: 1.5rem;">
        <div>
          <p style="margin: 0 0 0.25rem; font: 0.75rem system-ui;">fit-to-width, unclamped</p>
          <lr-heatmap fit-to-width value-label="commits"  .data=${{ kind: 'calendar', days: days }}></lr-heatmap>
        </div>
        <div>
          <p style="margin: 0 0 0.25rem; font: 0.75rem system-ui;">fit-to-width, max-cell-size="26"</p>
          <lr-heatmap
            fit-to-width
            max-cell-size="26"
            value-label="commits"

           .data=${{ kind: 'calendar', days: days }}></lr-heatmap>
        </div>
        <div>
          <p style="margin: 0 0 0.25rem; font: 0.75rem system-ui;">max-cell-size="26", --lr-heatmap-grid-justify: center</p>
          <lr-heatmap
            fit-to-width
            max-cell-size="26"
            value-label="commits"
            style="--lr-heatmap-grid-justify: center"
            .data=${{ kind: 'calendar', days: days }}></lr-heatmap>
        </div>
        <div style="inline-size: 180px;">
          <p style="margin: 0 0 0.25rem; font: 0.75rem system-ui;">narrow host, min-cell-size="14"</p>
          <lr-heatmap
            fit-to-width
            min-cell-size="14"
            value-label="commits"

           .data=${{ kind: 'calendar', days: days }}></lr-heatmap>
        </div>
      </div>
    `;
  },
};

/**
 * In calendar mode the position passed to `cellText`, `cellColor` and `cellInteractive` carries the
 * resolved ISO `date` alongside `week`/`weekday` — for gap positions with no entry in `days` too.
 * Here `cellInteractive` retires every date after the data ends (no tooltip, no keyboard stop), and
 * `cellText` writes the date straight into the tooltip without re-deriving the grid's anchor
 * arithmetic.
 */
export const DateAwareCallbacks: Story = {
  render: () => {
    const days: CalendarDay[] = [];
    const start = Date.UTC(2026, 0, 4);
    for (let i = 0; i < 70; i++) {
      const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      if (i % 5 !== 0) days.push({ date, value: Math.round(Math.abs(Math.sin(i / 4)) * 10) });
    }
    const lastDay = days[days.length - 1]!.date;
    return html`
      <lr-heatmap
        value-label="commits"

        .cellInteractive=${(pos: MatrixCellPos | CalendarCellPos) =>
          (pos as CalendarCellPos).date <= lastDay}
        .cellText=${(pos: MatrixCellPos | CalendarCellPos, value: number) =>
          `${(pos as CalendarCellPos).date}: ${value < 0 ? 'no data' : value}`}
       .data=${{ kind: 'calendar', days: days }}></lr-heatmap>
    `;
  },
};

/** `annotations` in calendar mode match by ISO `date` instead of `row`/`col`. */
export const CalendarAnnotations: Story = {
  render: () => {
    const days: CalendarDay[] = [];
    const start = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 120; i++) {
      const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      const value = Math.round(Math.abs(Math.sin(i / 6)) * 10);
      days.push({ date, value });
    }
    return html`
      <lr-heatmap
        value-label="commits"
        bucket-count="5"

        .annotations=${[{ date: '2026-02-14', label: 'Release day' }]}
       .data=${{ kind: 'calendar', days: days }}></lr-heatmap>
    `;
  },
};

/**
 * Column labels are horizontal by default, so in a dense matrix where every column is far narrower
 * than its label they shorten to an ellipsis or drop. `col-label-rotation` leans each label back over the columns to its
 * left, anchored at its own column, and `col-label-height="auto"` sizes the band to the rotated
 * extent so no magic number is needed.
 */
export const RotatedColumnLabels: Story = {
  render: () => {
    const colLabels = [
      'Bosnia and Herzegovina',
      'United Arab Emirates',
      'Trinidad and Tobago',
      'Papua New Guinea',
      'Czech Republic',
    ];
    const rowLabels = ['Q1', 'Q2', 'Q3'];
    const values = rowLabels.map((_row, r) =>
      colLabels.map((_col, c) => Math.round(Math.abs(Math.sin((r + 1) * (c + 2))) * 10)),
    );
    return html`
      <lr-heatmap
        cell-size="34"
        row-label-width="auto"
        col-label-rotation="45"
        col-label-height="auto"
        .data=${{ kind: 'matrix', rowLabels, colLabels, values }}
      ></lr-heatmap>
    `;
  },
};

/**
 * Labels and cells share one bitmap, so a tall matrix scrolls its column header away and leaves the
 * columns unidentifiable. `sticky-labels` repaints a band into its own layer instead — `"rows"`
 * holds the row gutter through horizontal scrolling, `"cols"` holds the column band through
 * vertical scrolling, `"both"` holds both — and the frozen band is painted from the same resolved
 * geometry as the cells, so it follows `row-label-width="auto"` rather than hardcoding a gutter the
 * way a hand-rolled light-DOM mirror row has to. The scrollport is `::part(grid)`; bound its height
 * with `--lr-heatmap-grid-max-block-size` so there is something to scroll vertically.
 */
export const FrozenAxes: Story = {
  render: () => {
    const rowLabels = [
      'Bosnia and Herzegovina',
      'United Arab Emirates',
      'Trinidad and Tobago',
      'Papua New Guinea',
      'Czech Republic',
      'Dominican Republic',
      'Equatorial Guinea',
      'Solomon Islands',
      'Marshall Islands',
      'Saint Kitts and Nevis',
      'Antigua and Barbuda',
      'Sao Tome and Principe',
    ];
    const colLabels = Array.from({ length: 18 }, (_value, index) => `W${index + 1}`);
    const values = rowLabels.map((_row, r) =>
      colLabels.map((_col, c) => Math.round(Math.abs(Math.sin((r + 1) * (c + 2))) * 10)),
    );
    return html`
      <lr-heatmap
        cell-size="32"
        value-label="incidents"
        sticky-labels="both"
        row-label-width="auto"
        style="--lr-heatmap-grid-max-block-size: 260px"
        .data=${{ kind: 'matrix', rowLabels, colLabels, values }}
      ></lr-heatmap>
    `;
  },
};

export const LiveSignedDomain: Story = {
  parameters: { docs: { description: { story: 'Toggle a signed domain without replacing matrix data. The missing cell remains no data; the supplied negative value enters the color ramp. Keyboard focus preserves neighboring cell fills. Invalid authored colors retain the default ramp fallback and report diagnostics only in development.' } } },
  render: () => html`
    <div>
      <lr-button @click=${(event: Event) => {
        const heatmap = (event.currentTarget as HTMLElement).parentElement?.querySelector<LyraHeatmap>('lr-heatmap');
        if (heatmap) heatmap.domain = heatmap.domain ? undefined : [-5, 5];
      }}>Toggle signed domain</lr-button>
      <lr-heatmap accessible-cells
        .data=${{ kind: 'matrix', rowLabels: ['Values'], colLabels: ['Missing', 'Negative', 'Positive'], values: [[undefined, -2, 3]] }}
      ></lr-heatmap>
    </div>
  `,
};

export const WeeklyAvailability: Story = {
  parameters: {
    docs: { description: { story: 'Controlled day/hour selection. Click or drag to paint/erase; Shift+arrows selects a rectangle, Shift+Space toggles the focused row, and Ctrl/Meta+Space toggles its column. Row and column methods also support application-owned toolbar controls. The grid scrolls inside a narrow allocation while labels stay visible.' } },
  },
  render: () => html`
    <section style="max-inline-size: 100%; inline-size: var(--lr-size-38rem)">
      <p>Choose available hours. Drag to select or clear a run of cells.</p>
      <div style="display: flex; flex-wrap: wrap; gap: var(--lr-space-xs); margin-block-end: var(--lr-space-s)">
        <lr-button size="s" @click=${(event: Event) => {
          (event.currentTarget as HTMLElement).closest('section')!.querySelector('lr-heatmap')!.toggleRowSelection(0);
        }}>Toggle Monday</lr-button>
        <lr-button size="s" @click=${(event: Event) => {
          (event.currentTarget as HTMLElement).closest('section')!.querySelector('lr-heatmap')!.toggleColumnSelection(9);
        }}>Toggle 09:00</lr-button>
      </div>
      <lr-heatmap multiple accessible-cells sticky-labels="both" cell-size="40"
        style="--lr-heatmap-grid-max-block-size: var(--lr-size-20rem)"
        aria-label="Weekly availability" value-label="availability"
        .data=${{
          kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
          colLabels: Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0')),
          values: Array.from({ length: 7 }, () => Array(24).fill(1)),
        }}
        .selectedCells=${[{ row: 0, col: 9 }, { row: 0, col: 10 }]}
        @lr-selection-change=${(event: CustomEvent<import('../../lr-heatmap.js').HeatmapSelectionChangeDetail>) => {
          (event.currentTarget as LyraHeatmap).selectedCells = event.detail.selectedCells;
        }}
      ></lr-heatmap>
    </section>
  `,
};


export const LabelAndDescription: Story = {
  parameters: { docs: { description: { story: '`label` names the heatmap the way it names `lr-chart`; `description` replaces the generated summary as the accessible description. A host `aria-label` would still win.' } } },
  render: () => html`
    <lr-heatmap label="Support tickets by weekday and shift" description="Tickets opened per shift over the last four weeks."
      value-label="tickets"
      .data=${{
        kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], colLabels: ['Early', 'Day', 'Late'],
        values: [[4, 12, 7], [3, 15, 6], [5, 11, 9], [2, 14, 8], [6, 10, 3]],
      }}
    ></lr-heatmap>
  `,
};

export const MatrixPresentation: Story = {
  parameters: { docs: { description: { story: 'A fluid 7×24 activity matrix with 1px column gaps, 2px row gaps, 2px rounded corners, and every third hour painted on the axis. Hover or use arrow keys: every hour retains its full label.' } } },
  render: () => html`
    <lr-heatmap fit-to-width cell-gap-x="1" cell-gap-y="2" cell-radius="2" col-label-interval="3"
      aria-label="Hourly activity" value-label="events"
      style="inline-size:var(--lr-size-38rem);max-inline-size:100%"
      .data=${{
        kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        colLabels: Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`),
        values: Array.from({ length: 7 }, (_, day) => Array.from({ length: 24 }, (_, hour) => (day * 7 + hour * 3) % 16)),
      }}
    ></lr-heatmap>
  `,
};

export const ContributionGraphRoundedSpacedCells: Story = {
  name: 'Contribution graph with rounded spaced cells',
  parameters: { docs: { description: { story: 'A GitHub-style contribution graph that stays in calendar mode: explicit `cell-gap-x`, `cell-gap-y` and `cell-radius` space and round the calendar cells while week columns, weekday and month labels, date tooltips, selection and `lr-cell-activate` keep working. With none of those attributes set, calendar spacing is unchanged. `calendarGeometry` reports the painted layout.' } } },
  render: () => {
    const days: CalendarDay[] = [];
    const start = Date.UTC(2026, 0, 4);
    for (let i = 0; i < 26 * 7; i++) {
      const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      days.push({ date, value: Math.round(Math.abs(Math.sin(i / 5) * Math.cos(i / 17)) * 8) });
    }
    return html`
      <lr-heatmap cell-size="11" cell-gap-x="3" cell-gap-y="3" cell-radius="2" bucket-count="5"
        aria-label="Contributions" value-label="contributions"
        .data=${{ kind: 'calendar', days }}
      ></lr-heatmap>
    `;
  },
};

export const WithoutLegend: Story = {
  parameters: { docs: { description: { story: 'Set `without-legend` — the same name and polarity `lr-chart` uses — to drop the colour key entirely. The row leaves the DOM rather than being hidden, taking its swatches, endpoint labels, value caption, annotation entries and `legend` slot with it, so it contributes no layout box. Cells, tooltips, keyboard interaction and the generated accessible summary are untouched.' } } },
  render: () => html`
    <div style="display:flex;gap:var(--lr-space-l);flex-wrap:wrap;align-items:flex-start">
      <lr-heatmap
        aria-label="Weekly activity with a legend" value-label="events"
        .data=${{
          kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed'],
          colLabels: ['Morning', 'Noon', 'Evening'],
          values: [[1, 6, 3], [4, 2, 8], [7, 5, 2]],
        }}
      ></lr-heatmap>
      <lr-heatmap
        without-legend
        aria-label="Weekly activity without a legend" value-label="events"
        .data=${{
          kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed'],
          colLabels: ['Morning', 'Noon', 'Evening'],
          values: [[1, 6, 3], [4, 2, 8], [7, 5, 2]],
        }}
      ></lr-heatmap>
    </div>
  `,
};

export const ReadableDenseRows: Story = {
  parameters: {
    docs: {
      description: {
        story: '144 columns fit the available width while 20 rows keep a 28px pitch. Resize the panel to compare; minimum column size can require horizontal overflow in narrow allocations. row-height has no effect on calendar grids.',
      },
    },
  },
  render: () => html`
    <div style="inline-size: min(100%, 94rem); overflow: auto">
      <lr-heatmap
        fit-to-width row-height="28" col-label-interval="12"
        row-label-width="auto" col-label-height="auto" col-label-rotation="-45"
        .data=${{
          kind: 'matrix',
          rowLabels: Array.from({ length: 20 }, (_, row) => `Series ${row + 1}`),
          colLabels: Array.from({ length: 144 }, (_, col) => `${Math.floor(col / 6)}:${String(col % 6 * 10).padStart(2, '0')}`),
          values: Array.from({ length: 20 }, (_, row) => Array.from({ length: 144 }, (_, col) => (row * 3 + col) % 20)),
        }}
      ></lr-heatmap>
    </div>
  `,
};

export const CalendarIgnoresRowHeight: Story = {
  parameters: {
    docs: { description: { story: 'row-height is matrix-only: this calendar keeps its default 11px square cells.' } },
  },
  render: () => html`
    <lr-heatmap row-height="28" .data=${{
      kind: 'calendar',
      days: Array.from({ length: 28 }, (_, day) => ({ date: `2026-09-${String(day + 1).padStart(2, '0')}`, value: day % 5 })),
    }}></lr-heatmap>
  `,
};


export const IndependentHoverOutline: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The hover outline can be transparent while Tab navigation keeps the keyboard focus ring. Pressed feedback retains the focus color. The second heatmap uses accessible cell buttons.',
      },
    },
  },
  render: () => html`
    ${[false, true].map(accessible => html`
      <lr-heatmap
        .accessibleCells=${accessible}
        style="--lr-heatmap-hover-ring-color: transparent"
        .data=${{ kind: 'matrix', rowLabels: ['A', 'B'], colLabels: ['X', 'Y'], values: [[1, 2], [3, 4]] }}
      ></lr-heatmap>
    `)}
  `,
};

export const RaisedCellBudget: Story = {
  render: () => html`<lr-heatmap max-cells="20000" fit-to-width .data=${{
    kind: 'matrix', rowLabels: Array.from({ length: 200 }, (_, i) => `Row ${i + 1}`),
    colLabels: Array.from({ length: 100 }, (_, i) => `Column ${i + 1}`),
    values: Array.from({ length: 200 }, (_, row) => Array.from({ length: 100 }, (_, col) => (row + col) % 100)),
  }}></lr-heatmap>`,
};

export const IndexedMatrixSource: Story = {
  parameters: { docs: { description: { story: 'A lazy million-cell matrix with a constant-time aggregate formula. The provider owns its index; no raw matrix is copied. Overview tiles select half-open aggregate ranges. Exact keyboard cells use absolute coordinates; missing null values activate as NaN. CSV contains current tiles only. A controlled viewport can be round-tripped after revealSourceCell silently pans it. Source mode does not expand row, column or drag gestures into dense selectedCells.' } } },
  render: () => {
    const source = {
      revision: 1, rowCount: 1000, columnCount: 1000, domain: { min: 0, max: 999999 },
      query(bounds: { rowStart: number; rowEnd: number; columnStart: number; columnEnd: number }) {
        const count = (bounds.rowEnd - bounds.rowStart) * (bounds.columnEnd - bounds.columnStart);
        const min = bounds.rowStart * 1000 + bounds.columnStart;
        const max = (bounds.rowEnd - 1) * 1000 + bounds.columnEnd - 1;
        return [{ ...bounds, count, validCount: count, min, max, sum: count * (min + max) / 2 }];
      },
      getCell(row: number, column: number) { return { value: row * 1000 + column, rowLabel: String(row + 1), columnLabel: String(column + 1) }; },
    };
    const host = (event: Event) => (event.currentTarget as HTMLElement).parentElement?.parentElement?.querySelector<LyraHeatmap>('[data-matrix-example]');
    const window = (event: Event, offset: number) => {
      const element = host(event); if (!element) return;
      const start = Math.max(0, Math.min(980, (element.matrixViewport?.rowStart ?? 0) + offset));
      element.matrixViewport = { rowStart: start, rowEnd: start + 20, columnStart: start, columnEnd: start + 20 };
      void element.revealSourceCell(start, start);
    };
    return html`<section>
      <div>
        <button @click=${(event: Event) => { const element = host(event); if (element) element.matrixViewport = null; }}>Overview</button>
        <button @click=${(event: Event) => window(event, 500)}>Middle detail</button>
        <button @click=${(event: Event) => window(event, -20)}>Previous window</button>
        <button @click=${(event: Event) => window(event, 20)}>Next window</button>
      </div>
      <lr-heatmap data-matrix-example accessible-cells .matrixSource=${source}></lr-heatmap>
    </section>`;
  },
};

/** A tall matrix filling a sized panel: the key sits above the grid and only the grid scrolls. */
export const FillWithLegendOnTop: Story = {
  render: () => {
    const rowLabels = Array.from({ length: 60 }, (_value, index) => `Sensor ${index + 1}`);
    const colLabels = Array.from({ length: 24 }, (_value, index) => `${index}h`);
    const values = rowLabels.map((_row, r) => colLabels.map((_col, c) => (r * 7 + c * 3) % 11));
    return html`
      <div style="display: flex; flex-direction: column; block-size: 320px; border: 1px solid var(--lr-color-border-subtle)">
        <lr-heatmap
          fill
          legend-placement="top"
          sticky-labels="cols"
          value-label="readings"
          style="--lr-heatmap-legend-font-size: var(--lr-font-size-sm); --lr-heatmap-legend-ramp-inline-size: 10rem; --lr-heatmap-legend-padding: var(--lr-space-xs)"
          .data=${{ kind: 'matrix', rowLabels, colLabels, values }}
        ></lr-heatmap>
      </div>
    `;
  },
};

/** A tall matrix capped by its own max-block-size in an auto-height page, with a divided legend. */
export const FitBlockWithDividedLegend: Story = {
  render: () => {
    const rowLabels = Array.from({ length: 60 }, (_value, index) => `Sensor ${index + 1}`);
    const colLabels = Array.from({ length: 24 }, (_value, index) => `${index}h`);
    const values = rowLabels.map((_row, r) => colLabels.map((_col, c) => (r * 5 + c * 2) % 11));
    return html`<lr-heatmap
      fit-block
      sticky-labels="cols"
      value-label="readings"
      style="max-block-size: 20rem; --lr-heatmap-legend-divider: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
        --lr-heatmap-legend-padding: var(--lr-space-xs) 0 0; --lr-heatmap-legend-font-family: var(--lr-font-mono)"
      .data=${{ kind: 'matrix', rowLabels, colLabels, values }}
    ></lr-heatmap>`;
  },
};

/** Day-by-hour picker: clicking a weekday or an hour label toggles that whole row or column. */
export const AxisLabelSelection: Story = {
  render: () => {
    const rowLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const colLabels = Array.from({ length: 24 }, (_value, index) => `${index}h`);
    const values = rowLabels.map((_row, r) => colLabels.map((_col, c) => (r + c) % 5));
    return html`<lr-heatmap
      multiple
      axis-selection="both"
      fit-to-width
      row-label-width="42"
      col-label-height="24"
      col-label-interval="3"
      style="max-inline-size: 39rem; --lr-icon-button-size-scope: 1.5rem"
      label="Availability"
      .data=${{ kind: 'matrix', rowLabels, colLabels, values }}
      @lr-selection-change=${(event: CustomEvent<{ selectedCells: readonly unknown[] }>) => {
        (event.currentTarget as HTMLElement & { selectedCells: readonly unknown[] }).selectedCells = event.detail.selectedCells;
      }}
    ></lr-heatmap>`;
  },
};

/** `valueFormatter` formats the legend endpoints, the range summary and the default cell text. */
export const FormattedValues: Story = {
  render: () => html`
    <lr-heatmap cell-size="24" value-label="energy" .valueFormatter=${(value: number) => `${value} kWh`}
      .data=${{ kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed'], colLabels: ['0h', '6h', '12h', '18h'], values: [
        [1, 4, 9, 2],
        [0, 2, 6, 3],
        [5, 8, 3, 1],
      ] }}></lr-heatmap>
  `,
};


export const FittedCalendarWindow: Story = {
  render: () => {
    const start = Date.UTC(2026, 0, 4);
    const days = Array.from({ length: 182 }, (_, index) => ({
      date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
      value: Math.round(Math.abs(Math.sin(index / 6)) * 10),
    }));
    return html`<lr-heatmap style="max-inline-size: 24rem" fit-to-width fit-calendar-window
      min-cell-size="16" max-cell-size="20" without-legend-caption value-label="commits"
      .data=${{ kind: 'calendar', days }}></lr-heatmap>`;
  },
};
