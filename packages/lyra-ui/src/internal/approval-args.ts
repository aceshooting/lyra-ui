import { isPlainDataRecord } from './data-descriptors.js';

const MAX_APPROVAL_ARG_NODES = 50_000;
const MAX_APPROVAL_ARG_DEPTH = 256;

/**
 * Compares two approval argument snapshots structurally without invoking property accessors or
 * expanding shared/cyclic graphs past a fixed work budget. Returns `false` when comparison exceeds
 * 50,000 entries and containers, 256 nested levels, encounters an accessor or non-plain value, or
 * fails closed on reflection traps.
 */
export function sameApprovalArgs(previous: unknown, next: unknown): boolean {
  let remaining = MAX_APPROVAL_ARG_NODES;
  function equal(left: unknown, right: unknown, depth: number): boolean {
    // JSON-equal leaves: NaN matches NaN (unlike `===`) while +0 and -0 stay equal (unlike `Object.is`).
    if (left === right || (Number.isNaN(left) && Number.isNaN(right))) return true;
    if (depth > MAX_APPROVAL_ARG_DEPTH || !left || !right || typeof left !== 'object' || typeof right !== 'object') {
      return false;
    }
    if (Array.isArray(left) || Array.isArray(right)) {
      if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    } else if (!isPlainDataRecord(left) || !isPlainDataRecord(right)) {
      return false;
    }
    const keys = Object.keys(left);
    remaining -= keys.length + 1;
    if (remaining < 0 || keys.length !== Object.keys(right).length) return false;
    return keys.every((key) => {
      const before = Object.getOwnPropertyDescriptor(left, key);
      const after = Object.getOwnPropertyDescriptor(right, key);
      return (
        before !== undefined &&
        after !== undefined &&
        Object.hasOwn(before, 'value') &&
        Object.hasOwn(after, 'value') &&
        equal(before.value, after.value, depth + 1)
      );
    });
  }
  try {
    return equal(previous, next, 0);
  } catch {
    return false;
  }
}

/** What a reviewer is asked to decide: the fields that identify it, then its arguments. */
export interface ApprovalProposal {
  readonly identity: readonly unknown[];
  readonly args?: unknown;
}

/** Whether two proposals ask the same question. Arguments that cannot be compared count as changed. */
export function sameProposal(shown: ApprovalProposal, current: ApprovalProposal): boolean {
  return shown.identity.length === current.identity.length
    && shown.identity.every((value, index) => Object.is(value, current.identity[index]))
    && (Object.is(shown.args, current.args) || sameApprovalArgs(shown.args, current.args));
}
