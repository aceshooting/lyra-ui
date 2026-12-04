import { escapePointerSegment } from './schema.js';
import type { JsonValue, LyraGenComponent, LyraGenDiagnostic, LyraGenNode } from './types.js';

/** @internal Diagnostic code of a legend kept for a chart with several datasets. */
export const SERIES_KEY_CODE = 'props.series-key';

/** Whether a node's own props hide the key of a chart that plots several datasets. */
function hidesKey(definition: LyraGenComponent, props: Readonly<Record<string, JsonValue>> | undefined): boolean {
  const key = definition.seriesKey;
  if (!key) return false;
  const collection = props?.[key.collection];
  if (!Array.isArray(collection) || collection.length < 2) return false;
  return key.keep ? props?.[key.property] !== true : props?.[key.property] === true;
}

/**
 * The props with the key kept: a role that declares `seriesKey` and plots more than one dataset
 * never hides its legend, so readers can tell the series apart. Returns the same object when
 * nothing changes.
 */
export function keepSeriesKey<T extends Readonly<Record<string, JsonValue>> | undefined>(definition: LyraGenComponent, props: T): T {
  const key = definition.seriesKey;
  return key && hidesKey(definition, props) ? { ...props, [key.property]: key.keep } as unknown as T : props;
}

/** A warning for every node that hides the key of a multi-dataset chart, in tree order. */
export function seriesKeyWarnings(root: LyraGenNode, components: Readonly<Record<string, LyraGenComponent>>, path = '/root', limit = 100): LyraGenDiagnostic[] {
  const warnings: LyraGenDiagnostic[] = [];
  const visit = (node: LyraGenNode, at: string): void => {
    if (warnings.length >= limit) return;
    const definition = Object.hasOwn(components, node.type) ? components[node.type] : undefined;
    if (definition && hidesKey(definition, node.props)) warnings.push(seriesKeyWarning(definition.seriesKey!.property, at));
    node.children?.forEach((child, index) => visit(child, `${at}/children/${index}`));
  };
  visit(root, path);
  return warnings;
}

/** The warning for one node whose legend is kept; `path` addresses the node. */
function seriesKeyWarning(property: string, path: string): LyraGenDiagnostic {
  return { code: SERIES_KEY_CODE, path: `${path}/props/${escapePointerSegment(property)}`, severity: 'warning', message: 'A chart with several datasets keeps its legend, so the series stay identifiable.' };
}

/** Repairs a node's props for normalization and reports it, or leaves them alone. */
export function repairSeriesKey(definition: LyraGenComponent, props: Readonly<Record<string, JsonValue>> | undefined, path: string): { readonly props: Readonly<Record<string, JsonValue>> | undefined; readonly warning?: LyraGenDiagnostic } {
  if (!hidesKey(definition, props)) return { props };
  return { props: keepSeriesKey(definition, props), warning: seriesKeyWarning(definition.seriesKey!.property, path) };
}
