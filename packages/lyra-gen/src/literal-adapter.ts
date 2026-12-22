import type { LyraGenComponent } from './types.js';

type PropertyAdapter = NonNullable<LyraGenComponent['prepareProperties']>;

const literalAdapters = new WeakSet<PropertyAdapter>();

/**
 * Marks a property adapter that needs no locale or host callback: its output is its input plus fixed
 * JSON values, so a static export can write it out like authored properties.
 */
export function literalAdapter(adapter: PropertyAdapter): PropertyAdapter {
  literalAdapters.add(adapter);
  return adapter;
}

export const isLiteralAdapter = (adapter: PropertyAdapter | undefined): adapter is PropertyAdapter => adapter !== undefined && literalAdapters.has(adapter);
