/** Shared tabular export types used by `data-export`, `data-export-csv`, and `gen-view.class`. */

/** One exported cell: plain JSON scalars only. */
export type DataExportCell = string | number | boolean | null;

/** The tabular data behind one node of a view. */
export interface DataExportTable {
  readonly nodeId: string;
  /** The node role, e.g. `table` or `series-chart`. */
  readonly role: string;
  /** The node's label, caption or summary; else the nearest labelled ancestor's label or heading; else the node id (empty under `untitled: 'empty'`). */
  readonly title: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly DataExportCell[])[];
}

/** Column headings for generated tables; hosts translate these. */
export interface DataExportHeadings {
  readonly label: string;
  readonly value: string;
  readonly index: string;
  readonly stage: string;
  readonly comparison: string;
  readonly unit: string;
  readonly caption: string;
  readonly delta: string;
  readonly min: string;
  readonly max: string;
  readonly used: string;
  readonly limit: string;
  readonly id: string;
  readonly parent: string;
  readonly source: string;
  readonly target: string;
  readonly text: string;
  readonly weight: string;
  readonly group: string;
  readonly q1: string;
  readonly median: string;
  readonly q3: string;
  readonly x: string;
  readonly y: string;
  readonly radius: string;
  readonly status: string;
  readonly kind: string;
  readonly start: string;
  readonly end: string;
  readonly duration: string;
  readonly time: string;
  readonly location: string;
  readonly longitude: string;
  readonly latitude: string;
}
