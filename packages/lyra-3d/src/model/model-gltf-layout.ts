interface GltfViewShape { readonly length: number; readonly stride: number | null }
interface GltfAccessorShape { readonly view: number; readonly offset: number; readonly count: number; readonly components: number; readonly component: number }
interface GltfAccessorLayout {
  /** `packed` elements are already contiguous, `interleaved` rows share one array, `separate` rows are copied out. */
  readonly kind: 'packed' | 'interleaved' | 'separate';
  readonly elementBytes: number;
  readonly strideBytes: number;
  /** Offset of the first copied byte inside the view. */
  readonly start: number;
  /** Bytes the shared array needs beyond the end of the view. */
  readonly padding: number;
}

export function gltfComponentBytes(component: number): number {
  return component === 5120 || component === 5121 ? 1 : component === 5122 || component === 5123 ? 2 : 4;
}

/**
 * Chooses the storage of each admitted accessor. Call it once per accessor, in document order.
 * A strided view backs at most one shared array, so many accessors cannot multiply its bytes, and an
 * array is shared only while its padding stays within what admission charged for the accessor.
 */
export function createGltfAccessorLayout(views: readonly GltfViewShape[]): (accessor: GltfAccessorShape) => GltfAccessorLayout {
  const shared = new Map<number, string>();
  return (accessor) => {
    const view = views[accessor.view]!;
    const elementBytes = accessor.components * gltfComponentBytes(accessor.component);
    const strideBytes = view.stride || elementBytes;
    if (strideBytes === elementBytes) return { kind: 'packed', elementBytes, strideBytes, start: accessor.offset, padding: 0 };
    const column = accessor.offset % strideBytes; const start = accessor.offset - column;
    const padding = Math.max(0, start + accessor.count * strideBytes - view.length);
    const rows = `${start}:${accessor.count}:${accessor.component}`; const owner = shared.get(accessor.view);
    if (column + elementBytes <= strideBytes && padding <= accessor.count * accessor.components * 4 && (owner === undefined || owner === rows)) {
      shared.set(accessor.view, rows);
      return { kind: 'interleaved', elementBytes, strideBytes, start, padding };
    }
    return { kind: 'separate', elementBytes, strideBytes, start: accessor.offset, padding: 0 };
  };
}
