import type { LyraGenDiagnostic } from './types.js';

export const LYRA_GEN_FAILURE_CATEGORIES = /* @__PURE__ */ Object.freeze([
  'syntax', 'identity', 'security', 'budget', 'catalog', 'accessibility', 'validation', 'lifecycle', 'internal'
] as const);
export type LyraGenFailureCategory = typeof LYRA_GEN_FAILURE_CATEGORIES[number];
/** Local observation only. The library never supplies source, paths, messages, identifiers or values. */
export type LyraGenFailureCallback = (categories: readonly LyraGenFailureCategory[]) => void | Promise<void>;

function categoryFor(code: string): LyraGenFailureCategory {
  if (/^(?:limit\.|lines\.limit-)|-limit$|^(?:source\.bytes|ssr\.bytes|(?:repair|export|csv|print|answer)\.limit|model-context\.size)$/u.test(code)) return 'budget';
  if (/^identity\.|^(?:(?:lines\.)?duplicate-id|invalid-id|lines\.id(?:-required)?|(?:answer|ssr|template)\.identity|template\.key-duplicate)$/u.test(code)) return 'identity';
  if (/^(?:security\.|content\.|forbidden-|unsafe-)|^(?:json\.(?:key|prototype|accessor|cycle)|(?:action|binding)\.unknown|(?:state|reference)\.unauthorized|lines\.unsafe-key)$/u.test(code)) return 'security';
  if (/^catalog\.|^(?:view\.catalog|props\.unknown|unknown-tag|lines\.(?:catalog-mismatch|unknown-type))$/u.test(code)) return 'catalog';
  if (code.startsWith('a11y.')) return 'accessibility';
  if (/^revision\.|^(?:reference\.stale|cancelled|stream-closed|lines\.(?:cancelled|closed)|ssr\.interrupted)$/u.test(code)) return 'lifecycle';
  if (code.startsWith('lines.encode.')) return 'validation';
  if (/^(?:json|lines)\.|^(?:source\.(?:incomplete|json)|ssr\.json|expected-(?:token|attribute-value|json-key)|invalid-(?:name|entity|unicode|json-unicode|input|json|json-string)|mismatched-(?:tag|close)|unclosed-tag|attribute-separator|duplicate-(?:attribute|json-key|text)|mixed-content|nonfinite-number|raw-less-than|trailing-content|unfinished-(?:attribute|element|json|json-number|json-string|tag))$/u.test(code)) return 'syntax';
  if (/^invalid-(?:action|bindings|reads|live-reads|data-query|repeat|item-reads|visible|checks|computes|a11y|slot|text|context)$/u.test(code)) return 'validation';
  if (/^(?:schema|view|node|props|children|binding|action|state|snapshot|patch|pointer|repair|read|live|query|repeat|item|condition|compute|block|isolation|tool-input|model-context|export|template|function|reference|answer|convert|ssr|csv|print|authoring)\./u.test(code)) return 'validation';
  return 'internal';
}

/** Stable unique categories only; codes and all other diagnostic fields stay at the caller. */
export function summarizeFailureCategories(diagnostics: readonly LyraGenDiagnostic[]): readonly LyraGenFailureCategory[] {
  const found = new Set<LyraGenFailureCategory>();
  try {
    if (!Array.isArray(diagnostics)) return Object.freeze(['internal']);
    const length = Math.min(100, diagnostics.length);
    if (diagnostics.length > length) found.add('budget');
    for (let index = 0; index < length; index++) {
      const itemDescriptor = Object.getOwnPropertyDescriptor(diagnostics, String(index));
      const item: unknown = itemDescriptor && 'value' in itemDescriptor ? itemDescriptor.value : undefined;
      const codeDescriptor = item !== null && typeof item === 'object' ? Object.getOwnPropertyDescriptor(item, 'code') : undefined;
      const code: unknown = codeDescriptor && 'value' in codeDescriptor ? codeDescriptor.value : undefined;
      found.add(typeof code === 'string' ? categoryFor(code) : 'internal');
    }
  } catch { found.add('internal'); }
  return Object.freeze(LYRA_GEN_FAILURE_CATEGORIES.filter(category => found.has(category)));
}

/** Opt-in observation without awaiting the observer; failures cannot interrupt the caller. */
export function notifyFailureCategories(diagnostics: readonly LyraGenDiagnostic[], callback?: LyraGenFailureCallback): void {
  if (typeof callback !== 'function') return;
  try { void Promise.resolve(callback(summarizeFailureCategories(diagnostics))).catch(() => undefined); } catch { /* Observation cannot interrupt a failure boundary. */ }
}
