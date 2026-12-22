import { applyViewPatch, findNode, validateView } from './runtime.js';
import type { LyraGenPatch, LyraGenValidationOptions } from './runtime.js';
import { isRepairableCode, isValidatedView } from './isolation.js';
import { snapshotJson } from './schema.js';
import type { LyraGenCatalog, LyraGenDiagnostic, LyraGenNode, LyraGenResult, LyraGenView } from './types.js';
export { formatRepairMessage } from './repair-message.js';
export type { LyraGenRepairMessageOptions } from './repair-message.js';

export interface LyraGenRepairRequest {
  readonly surfaceId: string;
  readonly expectedRevision: number;
  readonly nodes: readonly LyraGenNode[];
  readonly diagnostics: readonly LyraGenDiagnostic[];
}
export interface LyraGenRepairLimits { readonly maxAttempts?: number; readonly maxElapsedMs?: number; readonly maxTokens?: number }
const failed = <T>(code: string, message: string): LyraGenResult<T> => ({ ok: false, diagnostics: [{ code, message, path: '', severity: 'error' }] });
/**
 * Whether a host may ask a model to fix this diagnostic: a content-shape failure in
 * `REPAIRABLE_DIAGNOSTIC_CODES`, with schema failures admitted only for a node's own properties (an
 * action payload or query parameter schema failure stays terminal). Repairable only permits a
 * repair request; every repaired candidate is validated again as a whole.
 */
export function isRepairableDiagnostic(diagnostic: LyraGenDiagnostic): boolean {
  return diagnostic !== null && typeof diagnostic === 'object' && typeof diagnostic.code === 'string' && isRepairableCode(diagnostic.code, typeof diagnostic.path === 'string' ? diagnostic.path : '');
}
const forbidden = (diagnostic: LyraGenDiagnostic) => !isRepairableDiagnostic(diagnostic);

/** Explicitly scope repair to known nodes; security, resource and identity failures are terminal. */
export function createRepairRequest(view: LyraGenView, nodeIds: readonly string[], diagnostics: readonly LyraGenDiagnostic[]): LyraGenResult<LyraGenRepairRequest> {
  if (!diagnostics.length || diagnostics.some(forbidden)) return failed('repair.forbidden', 'These diagnostics cannot be repaired automatically.');
  if (!nodeIds.length || nodeIds.length > 32 || new Set(nodeIds).size !== nodeIds.length) return failed('repair.scope', 'Repair needs one to 32 distinct node identities.');
  const nodes = nodeIds.map(id => findNode(view, id));
  if (nodes.some(node => !node)) return failed('repair.scope', 'Repair targets must exist in the current view.');
  const admitted = snapshotJson({ surfaceId: view.surfaceId, expectedRevision: view.revision, nodes, diagnostics });
  return admitted.ok ? { ok: true, value: admitted.value as unknown as LyraGenRepairRequest, diagnostics: [] } : admitted;
}

/** A bounded synchronous merge session. The host owns model calls, cancellation and token accounting. */
export class LyraGenRepairSession {
  readonly #request: LyraGenRepairRequest;
  readonly #started: number;
  readonly #maxAttempts: number;
  readonly #maxElapsedMs: number;
  readonly #maxTokens: number;
  #attempts = 0;
  #tokens = 0;
  #complete = false;
  constructor(request: LyraGenRepairRequest, limits: LyraGenRepairLimits = {}) {
    const copied = snapshotJson(request);
    if (!copied.ok || copied.value === null || typeof copied.value !== 'object' || Array.isArray(copied.value)) throw new TypeError('Invalid repair request.');
    this.#request = copied.value as unknown as LyraGenRepairRequest;
    if (
      typeof this.#request.surfaceId !== 'string' || !this.#request.surfaceId
      || typeof this.#request.expectedRevision !== 'number' || !Number.isSafeInteger(this.#request.expectedRevision) || this.#request.expectedRevision < 0
      || !Array.isArray(this.#request.diagnostics) || !this.#request.diagnostics.length || this.#request.diagnostics.some(forbidden)
      || !Array.isArray(this.#request.nodes) || !this.#request.nodes.length || this.#request.nodes.length > 32
      || this.#request.nodes.some(node => node === null || typeof node !== 'object' || Array.isArray(node) || typeof node.id !== 'string' || !node.id)
    ) throw new TypeError('Invalid repair scope or diagnostic category.');
    const cap = (value: number | undefined, fallback: number, hard: number) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(hard, Math.floor(value)) : fallback;
    this.#maxAttempts = cap(limits.maxAttempts, 2, 3);
    this.#maxElapsedMs = cap(limits.maxElapsedMs, 30_000, 60_000);
    this.#maxTokens = cap(limits.maxTokens, 4096, 16_384);
    // Monotonic: a wall-clock adjustment can neither extend nor cut the elapsed-time budget.
    this.#started = performance.now();
  }
  get attempts(): number { return this.#attempts; }
  get tokens(): number { return this.#tokens; }
  apply(current: LyraGenView, patch: LyraGenPatch, catalog: LyraGenCatalog, tokensUsed: number, options: LyraGenValidationOptions = {}): LyraGenResult<LyraGenView> {
    if (this.#complete || this.#attempts >= this.#maxAttempts || performance.now() - this.#started > this.#maxElapsedMs || !Number.isSafeInteger(tokensUsed) || tokensUsed < 0 || this.#tokens + tokensUsed > this.#maxTokens) return failed('repair.limit', 'Repair budget is exhausted or invalid.');
    this.#attempts++; this.#tokens += tokensUsed;
    let base: LyraGenView;
    const alreadyValidated = current !== null && typeof current === 'object' && isValidatedView(current);
    if (alreadyValidated) {
      base = current;
    } else {
      const admittedCurrent = snapshotJson(current, options.limits);
      if (!admittedCurrent.ok) return admittedCurrent;
      if (admittedCurrent.value === null || typeof admittedCurrent.value !== 'object' || Array.isArray(admittedCurrent.value)) return failed('revision.conflict', 'Repair cannot overwrite a newer surface revision.');
      base = admittedCurrent.value as unknown as LyraGenView;
    }
    if (base.surfaceId !== this.#request.surfaceId || base.revision !== this.#request.expectedRevision) return failed('revision.conflict', 'Repair cannot overwrite a newer surface revision.');
    const safe = snapshotJson(patch, options.limits);
    if (!safe.ok) return safe;
    const scoped = safe.value as unknown as LyraGenPatch;
    const allowed = new Set(this.#request.nodes.map(node => node.id));
    if (!scoped || !Array.isArray(scoped.operations) || scoped.operations.some(operation => !operation || !allowed.has(operation.nodeId) || operation.op !== 'replace')) return failed('repair.scope', 'Repair may replace only its declared failing nodes.');
    const checkedCurrent = validateView(base, catalog, options);
    if (!checkedCurrent.ok && checkedCurrent.diagnostics.some(forbidden)) return failed('repair.forbidden', 'The current boundary has a nonrepairable failure.');
    let result: LyraGenResult<LyraGenView>;
    if (checkedCurrent.ok) {
      result = applyViewPatch(checkedCurrent.value, scoped, catalog, options);
    } else {
      // A rejected initial boundary has no live identities to preserve. Use the single admitted copy,
      // check the scoped replace envelope, substitute only requested nodes without ancestor overlap, then validate once.
      if (scoped.surfaceId !== base.surfaceId || scoped.expectedRevision !== base.revision || base.revision >= Number.MAX_SAFE_INTEGER) return failed('revision.conflict', 'The patch does not address the current surface revision.');
      if (Object.keys(scoped).some(key => !['surfaceId', 'expectedRevision', 'operations'].includes(key)) || scoped.operations.length === 0 || scoped.operations.length > 128) return failed('patch.invalid', 'Expected between one and 128 scoped operations.');
      const replacements = new Map<string, LyraGenNode>();
      for (const operation of scoped.operations) {
        if (operation.op !== 'replace' || Object.keys(operation).some(key => !['op', 'nodeId', 'node'].includes(key))) return failed('patch.invalid', 'Invalid scoped operation.');
        if (replacements.has(operation.nodeId) || !findNode(base, operation.nodeId)) return failed('identity.conflict', 'Patch targets must exist and be distinct.');
        if (!operation.node || typeof operation.node !== 'object' || Array.isArray(operation.node) || operation.node.id !== operation.nodeId) return failed('identity.conflict', 'Replacement must retain its target identity.');
        replacements.set(operation.nodeId, operation.node);
      }
      let conflict = false;
      const replace = (node: LyraGenNode, ancestorReplaced = false): LyraGenNode => {
        const replacement = replacements.get(node.id);
        if (replacement && ancestorReplaced) { conflict = true; return node; }
        if (Array.isArray(node.children)) {
          const replaced = ancestorReplaced || replacement !== undefined;
          const children = node.children.map(child => replace(child, replaced));
          return replacement ?? { ...node, children };
        }
        return replacement ?? node;
      };
      const root = replace(base.root);
      result = conflict
        ? failed('identity.conflict', 'Patch targets cannot overlap their ancestors.')
        : validateView({ ...base, revision: base.revision + 1, root }, catalog, options);
    }
    if (result.ok) this.#complete = true;
    return result;
  }
}
