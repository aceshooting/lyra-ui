import type { LyraSelect } from '../../../lyra-ui/src/components/forms/select/select.class.js';
import type { LyraTable, TableColumn } from '../../../lyra-ui/src/components/data/table/table.class.js';
import type { LyraFilterBar } from '../../../lyra-ui/src/components/layout/filter-bar/filter-bar.class.js';
import type { LyraDataGrid } from '../../../lyra-ui/src/components/data/data-grid/data-grid.class.js';
import type { LyraPivotTable } from '../../../lyra-ui/src/components/data/pivot-table/pivot-table.class.js';
import type { LyraDataView } from '../../../lyra-ui/src/components/data/data-view/data-view.class.js';

/** Concrete host choices made by the reviewed catalog, not arbitrary consumer generics. */
export type CatalogScalar = string | number | boolean | null;
export type CatalogScalarRecord = Readonly<Record<string, CatalogScalar>>;
export type CatalogPivotData = readonly CatalogScalarRecord[];
export type CatalogPivotTarget = LyraPivotTable['data'];
export type CatalogDataViewRows = readonly CatalogScalarRecord[];
export type CatalogDataViewTarget = LyraDataView['rows'];
export type CatalogSelectValue = LyraSelect<false>['value'];
export type CatalogColumnKey = `c${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15}`;
export type CatalogTableRow = Partial<Record<CatalogColumnKey, string | number | boolean | null>>;
export type CatalogTableRows = LyraTable<CatalogTableRow>['rows'];
export type CatalogTableColumns = LyraTable<CatalogTableRow>['columns'];
export type CatalogSerializedColumns = readonly Omit<TableColumn<CatalogTableRow>, 'cell'>[];
export type CatalogPreparedColumns = readonly {
  key: CatalogColumnKey;
  label: string;
  sortable?: boolean;
  cell: (row: unknown) => string;
}[];
export type CatalogGridData = LyraDataGrid<CatalogTableRow>['data'];
export type CatalogGridColumns = LyraDataGrid<CatalogTableRow>['columns'];
export type CatalogPreparedGridColumns = readonly {
  field: CatalogColumnKey;
  label: string;
  sortable?: boolean;
  align?: 'start' | 'center' | 'end';
  width?: number;
  minWidth?: number;
  sortFn: 'basic' | 'datetime';
  formatter: (value: unknown, row: unknown) => string;
}[];
export type CatalogFilterValue = LyraFilterBar['value'];

export type CatalogAutoGutter = number | 'auto' | undefined;
