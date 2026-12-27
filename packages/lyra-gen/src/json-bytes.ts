import type { LyraGenNode, LyraGenResult } from './types.js';

const encoder = new TextEncoder();

/** Canonical members of `LyraGenNode`, in document order. */
export const NODE_MEMBERS = /* @__PURE__ */ Object.freeze([
  'id', 'type', 'props', 'children', 'text', 'slot',
  'bindings', 'reads', 'liveReads', 'dataQuery', 'repeat', 'itemReads',
  'visible', 'checks', 'computes', 'a11y', 'action',
] as const);

/** Own members of `LyraGenNode` compared during structural diffs (all members except `id` and `children`). */
export const NODE_OWN_MEMBERS = /* @__PURE__ */ Object.freeze([
  'type', 'props', 'text', 'slot',
  'bindings', 'reads', 'liveReads', 'dataQuery', 'repeat', 'itemReads',
  'visible', 'checks', 'computes', 'a11y', 'action',
] as const);

/** Non-prop attribute members recognized by Lyra Markup. */
export const NODE_ATTRIBUTE_MEMBERS = /* @__PURE__ */ Object.freeze([
  'id', 'slot', 'text',
  'bindings', 'reads', 'liveReads', 'dataQuery', 'repeat', 'itemReads',
  'visible', 'checks', 'computes', 'a11y', 'action',
] as const);

/** Structured node members written as `@name=JSON` directives in Lyra Lines. */
export const NODE_DIRECTIVE_MEMBERS = /* @__PURE__ */ Object.freeze([
  'slot', 'bindings', 'reads', 'liveReads', 'dataQuery', 'repeat', 'itemReads',
  'visible', 'checks', 'computes', 'a11y', 'action',
] as const);

/** Exact UTF-8 byte length of a string, reusing one module-level encoder. */
export function utf8Bytes(value: string): number {
  return encoder.encode(value).byteLength;
}

/** Surrogate-pair-aware incremental UTF-8 byte accumulator for streaming parsers. */
export class Utf8ByteCounter {
  #bytes = 0;
  #highSurrogate = false;
  get bytes(): number { return this.#bytes; }
  add(chunk: string): number {
    for (let index = 0; index < chunk.length; index++) {
      this.addCodeUnit(chunk.charCodeAt(index));
    }
    return this.#bytes;
  }
  addCodeUnit(code: number): number {
    this.#bytes += code >= 0xdc00 && code <= 0xdfff && this.#highSurrogate ? 1 : code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
    this.#highSurrogate = code >= 0xd800 && code <= 0xdbff;
    return this.#bytes;
  }
}

/** Iterative lookup of one node by identity inside a view tree. */
export function findViewNode(root: LyraGenNode, nodeId: string): LyraGenNode | undefined {
  const pending = [root];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.id === nodeId) return node;
    if (node.children) pending.push(...node.children);
  }
  return undefined;
}

/** Exact UTF-8 byte length of `JSON.stringify(value)` for a string, computed without allocating. */
export function jsonStringBytes(value: string): number {
  let bytes = 2;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code === 0x22 || code === 0x5c || code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d) bytes += 2;
    else if (code < 0x20) bytes += 6;
    else if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      const next = index + 1 < value.length ? value.charCodeAt(index + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) { bytes += 4; index++; } else bytes += 6;
    } else if (code >= 0xdc00 && code <= 0xdfff) bytes += 6;
    else bytes += 3;
  }
  return bytes;
}

export function safeKey(key: string): boolean {
  return key !== '__proto__' && key !== 'prototype' && key !== 'constructor';
}

export function pointerSegment(value: string): string {
  return value.includes('~') || value.includes('/') ? value.replace(/~/g, '~0').replace(/\//g, '~1') : value;
}

/** A single validation failure for a whole value. */
export function failure<T>(code: string, message: string): LyraGenResult<T> {
  return { ok: false, diagnostics: [{ code, path: '', message, severity: 'error' }] };
}

/** An own member of a record keyed by generated names; inherited members read as `undefined`. */
export const own = <T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined;

/** Read an own data property without invoking accessors or throwing on revoked proxies. */
export function ownDataProperty(target: unknown, key: string): { readonly present: boolean; readonly value: unknown; readonly accessor?: true } {
  if (target === null || typeof target !== 'object') return { present: false, value: undefined };
  try {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (!descriptor) return { present: false, value: undefined };
    if (!('value' in descriptor)) return { present: true, value: undefined, accessor: true };
    return { present: true, value: descriptor.value };
  } catch {
    return { present: true, value: undefined, accessor: true };
  }
}
