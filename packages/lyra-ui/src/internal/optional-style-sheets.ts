/** The style axes whose values can live in an optional stylesheet. */
export type OptionalSheetAxis = 'look' | 'surface' | 'density' | 'accent';

/** The part of a style selection that decides which optional stylesheets it needs. */
interface SheetSelection {
  readonly look: string;
  readonly tokens: object | null;
  readonly surface: string;
  readonly density: string;
  readonly accentName: string | null;
}

/** The loader that the theme bootstrap installs on the document. An older one has only `ensure()`. */
export interface OptionalLookLoader {
  failed: string;
  pending: string;
  ensure(look: string): Promise<boolean> | undefined;
  ensureField?(field: string, value: string): Promise<boolean> | undefined;
  failedFields?: Map<string, string>;
  lookFallback?: string;
}

const SHEET_AXES: readonly string[] = ['look', 'surface', 'density', 'accent'] satisfies OptionalSheetAxis[];

export function optionalLookLoader(root: Document): OptionalLookLoader | undefined {
  return (root as unknown as Record<symbol, OptionalLookLoader>)[Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1')];
}

/** The value whose stylesheet an axis needs, or null when it needs none, as for a look made of tokens. */
export function sheetValue(state: SheetSelection, axis: OptionalSheetAxis): string | null {
  return axis === 'look' ? (state.tokens ? null : state.look)
    : axis === 'surface' ? state.surface
    : axis === 'density' ? state.density
    : state.accentName;
}

export function stylesheetError(axis: OptionalSheetAxis): Error {
  return Object.assign(new Error(`Could not load the ${axis} stylesheet.`), { axis });
}

function sheetAxes<Field extends string>(fields: readonly Field[]): (Field & OptionalSheetAxis)[] {
  return fields.filter((field): field is Field & OptionalSheetAxis => SHEET_AXES.includes(field));
}

/** The listed fields whose requested sheet failed before, so that loading it now is a recovery. */
export function failedSheetFields<Field extends string>(loader: OptionalLookLoader, fields: readonly Field[], next: SheetSelection): Set<Field> {
  return new Set<Field>(sheetAxes(fields).filter(axis => {
    const value = sheetValue(next, axis);
    return Boolean(value) && (loader.failedFields?.get(axis) === value || (axis === 'look' && loader.failed === value));
  }));
}

/** Loads the optional sheets a pending selection needs for the listed fields; rejects naming a failed field that is still current. */
export async function loadStyleSheets<Field extends string>(
  loader: OptionalLookLoader, fields: readonly Field[], next: SheetSelection, current: (field: Field) => boolean,
): Promise<void> {
  await Promise.all(sheetAxes(fields).map(async axis => {
    const value = sheetValue(next, axis);
    if (!value) return;
    const pending = loader.ensureField ? loader.ensureField(axis, value) : axis === 'look' ? loader.ensure(value) : undefined;
    if (pending && !await pending && current(axis)) throw stylesheetError(axis);
  }));
}
