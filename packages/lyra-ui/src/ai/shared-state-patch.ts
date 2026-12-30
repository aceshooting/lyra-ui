import { isSafeNonArrayObject as isRecord } from '../internal/object-guards.js';
import { cloneOwnedValue } from '../internal/owned-value-clone.js';
import {
  createProviderSnapshotBudget,
  snapshotProviderValue,
  type ProviderSnapshotLimits,
} from './snapshot.js';

export type SharedStatePatchOperation =
  | { op: 'add' | 'replace'; path: string; value: unknown }
  | { op: 'remove'; path: string };

export interface SharedStatePatchConfig {
  readonly snapshotLimits: ProviderSnapshotLimits;
  readonly maxPatchOperations: number;
}

export type CheckedSharedStatePatchResult =
  | { ok: true; value: unknown; bytes: number }
  | { ok: false; failure: 'invalid-root' | 'invalid-patch' | 'limit'; root: unknown };

const FORBIDDEN_PATH_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);
const ARRAY_INDEX = /^(0|[1-9][0-9]*)$/;

function pointerSegments(path: string): string[] | null {
  if (path === '') return [];
  if (!path.startsWith('/')) return null;
  const rawSegments = path.slice(1).split('/');
  if (rawSegments.some((segment) => /~(?:[^01]|$)/.test(segment))) return null;
  const segments = rawSegments.map((segment) => segment.replace(/~1/g, '/').replace(/~0/g, '~'));
  return segments.some((segment) => FORBIDDEN_PATH_SEGMENTS.has(segment)) ? null : segments;
}

function validPatchKeys(record: Record<string, unknown>, operation: string): boolean {
  const expected = operation === 'remove' ? ['op', 'path'] : ['op', 'path', 'value'];
  const keys = Object.keys(record).sort();
  return keys.length === expected.length && keys.every((key, index) => key === expected.sort()[index]);
}

function arrayIndex(segment: string): number | null {
  if (!ARRAY_INDEX.test(segment)) return null;
  const index = Number(segment);
  return Number.isSafeInteger(index) ? index : null;
}

function applyPatchOperation(root: unknown, operation: SharedStatePatchOperation): unknown {
  const segments = pointerSegments(operation.path);
  if (!segments) return root;
  if (!segments.length) return operation.op === 'remove' ? null : operation.value;

  let parent: unknown = root;
  for (const segment of segments.slice(0, -1)) {
    if (Array.isArray(parent)) {
      const index = arrayIndex(segment);
      if (index === null || index >= parent.length) return root;
      parent = parent[index];
    } else if (isRecord(parent)) {
      if (!Object.hasOwn(parent, segment)) return root;
      parent = parent[segment];
    } else {
      return root;
    }
  }

  const key = segments.at(-1)!;
  if (Array.isArray(parent)) {
    if (key === '-') {
      if (operation.op === 'add') parent.push(operation.value);
      return root;
    }
    const index = arrayIndex(key);
    if (index === null) return root;
    if (operation.op === 'add') {
      if (index <= parent.length) parent.splice(index, 0, operation.value);
    } else if (operation.op === 'remove') {
      if (index < parent.length) parent.splice(index, 1);
    } else if (index < parent.length) {
      parent[index] = operation.value;
    }
    return root;
  }
  if (!isRecord(parent)) return root;
  if (operation.op === 'add') parent[key] = operation.value;
  else if (operation.op === 'remove') {
    if (Object.hasOwn(parent, key)) delete parent[key];
  } else if (Object.hasOwn(parent, key)) {
    parent[key] = operation.value;
  }
  return root;
}

/** Validates and owns an RFC 6902 add/replace/remove patch against configured snapshot ceilings. */
export function parseJsonPatchOperations(
  value: unknown,
  config: SharedStatePatchConfig,
): SharedStatePatchOperation[] | null {
  const owned = snapshotProviderValue<unknown>(
    value,
    createProviderSnapshotBudget(config.snapshotLimits),
  );
  if (!owned.ok || !Array.isArray(owned.value) || owned.value.length > config.maxPatchOperations) {
    return null;
  }
  const operations: SharedStatePatchOperation[] = [];
  for (const candidate of owned.value) {
    if (!isRecord(candidate)) return null;
    const operation = candidate['op'];
    const path = candidate['path'];
    if (
      (operation !== 'add' && operation !== 'replace' && operation !== 'remove')
      || typeof path !== 'string'
      || pointerSegments(path) === null
      || !validPatchKeys(candidate, operation)
    ) {
      return null;
    }
    operations.push(
      operation === 'remove'
        ? { op: operation, path }
        : { op: operation, path, value: candidate['value'] },
    );
  }
  return operations;
}

/** Applies a patch to a cloned root and re-validates the patched output against configured ceilings. */
export function applyCheckedSharedStatePatch(
  value: unknown,
  patch: unknown,
  config: SharedStatePatchConfig,
): CheckedSharedStatePatchResult {
  const root = snapshotProviderValue<unknown>(
    value,
    createProviderSnapshotBudget(config.snapshotLimits),
  );
  if (!root.ok) return { ok: false, failure: 'invalid-root', root: null };
  const operations = parseJsonPatchOperations(patch, config);
  if (!operations) return { ok: false, failure: 'invalid-patch', root: root.value };
  if (operations.length === 0) return { ok: true, value: root.value, bytes: root.bytes };

  // A replaced root needs no copy of the old one.
  let next = operations[0]!.path === '' ? null : cloneOwnedValue(root.value);
  for (const operation of operations) next = applyPatchOperation(next, operation);
  const checked = snapshotProviderValue<unknown>(
    next,
    createProviderSnapshotBudget(config.snapshotLimits),
  );
  if (!checked.ok) return { ok: false, failure: 'limit', root: root.value };
  return { ok: true, value: checked.value, bytes: checked.bytes };
}
