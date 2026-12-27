import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from './data-descriptors.js';
import type {
  ShikiLanguageInput,
  ShikiLanguageLoader,
  ShikiLanguageSource,
} from './shiki/core.js';

const emptyLanguages: Readonly<Record<string, ShikiLanguageInput>> = Object.freeze({});
const combinedMaps = new WeakMap<object, WeakMap<object, Readonly<Record<string, ShikiLanguageSource>>>>();

/** Keeps concrete grammar readback separate from lazy loaders while sharing one stable map with
 * the highlighter. Concrete own data entries win; accessors are never invoked during merging. */
export function combineShikiLanguageSources(
  languages: Readonly<Record<string, ShikiLanguageInput>> | undefined,
  loaders: Readonly<Record<string, ShikiLanguageLoader>> | undefined,
): Readonly<Record<string, ShikiLanguageSource>> | undefined {
  if (loaders === null || typeof loaders !== 'object') return languages;
  const concrete = languages !== null && typeof languages === 'object' ? languages : emptyLanguages;
  let byConcrete = combinedMaps.get(loaders);
  if (!byConcrete) {
    byConcrete = new WeakMap();
    combinedMaps.set(loaders, byConcrete);
  }
  const cached = byConcrete.get(concrete);
  if (cached) return cached;
  const combined = Object.create(null) as Record<string, ShikiLanguageSource>;
  for (const source of [concrete, loaders]) {
    let keys: string[];
    try { keys = Object.getOwnPropertyNames(source); } catch { continue; }
    for (const key of keys) {
      if (Object.hasOwn(combined, key)) continue;
      let descriptor: PropertyDescriptor | undefined;
      try { descriptor = Object.getOwnPropertyDescriptor(source, key); } catch { continue; }
      if (descriptor?.enumerable && 'value' in descriptor) {
        Object.defineProperty(combined, key, {
          value: descriptor.value, enumerable: true, configurable: true, writable: true,
        });
      }
    }
  }
  Object.freeze(combined);
  byConcrete.set(concrete, combined);
  return combined;
}

const MAX_PROJECTED_LANGUAGES = 10_000;
const MAX_PROJECTED_LANGUAGE_INSPECTIONS = MAX_PROJECTED_LANGUAGES * 2;

/** Copies grammar-map entries through data descriptors so optional loading never invokes a
 * consumer accessor while it discovers the requested language. Grammar values stay opaque. */
export function projectLanguages<Value extends ShikiLanguageSource = ShikiLanguageSource>(value: unknown): Record<string, Value> | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  try {
    if (Array.isArray(value)) return undefined;
    const projected = Object.create(null) as Record<string, Value>;
    // Own-name discovery avoids Object.keys()/for-in's implicit enumerable-descriptor probe, so
    // one hostile Proxy descriptor cannot hide a later valid grammar. Structural reflection and
    // admitted enumerable grammars have separate limits: opaque/non-enumerable names never spend
    // an admission slot, while the total descriptor walk remains bounded.
    const keys = Object.getOwnPropertyNames(value);
    let inspected = 0;
    let admitted = 0;
    for (const key of keys) {
      if (inspected >= MAX_PROJECTED_LANGUAGE_INSPECTIONS || admitted >= MAX_PROJECTED_LANGUAGES) break;
      inspected += 1;
      const descriptor = getOwnDataDescriptor(value, key);
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
        !descriptor.enumerable
      )
        continue;
      Object.defineProperty(projected, key, {
        value: descriptor.value as Value,
        enumerable: true,
        configurable: false,
        writable: false,
      });
      admitted += 1;
    }
    return Object.freeze(projected);
  } catch {
    return undefined;
  }
}
