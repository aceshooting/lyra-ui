import type { LyraGenNode, LyraGenResult } from './types.js';

const encoder = new TextEncoder();

/** Exact UTF-8 byte length of a string, reusing one module-level encoder. */
export function utf8Bytes(value: string): number {
  return encoder.encode(value).byteLength;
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
