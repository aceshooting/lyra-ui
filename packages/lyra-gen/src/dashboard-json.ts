import { snapshotJson } from './schema.js';
import type { JsonValue } from './types.js';

/** Why a dashboard store or a saved dashboard document refused an operation. */
export class DashboardError extends Error {
  readonly code: 'denied' | 'invalid' | 'missing' | 'conflict' | 'unpublished';
  constructor(code: DashboardError['code'], message: string) {
    super(message);
    this.name = 'DashboardError';
    this.code = code;
  }
}

/**
 * Reject executable or accessor values before serialization, with bounded traversal. It checks that a
 * document is plain JSON and nothing more, so the package keeps it private: hosts admit a saved
 * dashboard with `validateDashboardDefinition()`.
 */
export function copyDashboardJson(input: unknown): JsonValue {
  const result = snapshotJson(input, { maxNodes: 50000, maxDepth: 48, maxBytes: 2_000_000 });
  if (!result.ok) throw new DashboardError('invalid', result.diagnostics.map(item => item.message).join('; '));
  return result.value;
}
