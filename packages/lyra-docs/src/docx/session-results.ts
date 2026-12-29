import { normalizeDocxRevision } from './document-operations.js';
import { ownDataRecord } from '../shared/own-data-record.js';
import type { DocxCommandAvailability, DocxRefusalCode, DocxResult, DocxRevision, DocxSelectionLease } from './types.js';

export const ok = <T>(value: T): DocxResult<T> => Object.freeze({ ok: true, value });
export const refused = <T = never>(code: DocxRefusalCode): DocxResult<T> => Object.freeze({ ok: false, code });
export const disabled = (reason: DocxRefusalCode): DocxCommandAvailability => Object.freeze({ enabled: false, reason });
// Page-unique and unguessable without `crypto.randomUUID()`, which only secure contexts expose.
export const randomId = () => Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), part => part.toString(36)).join('-');
export function equalRevision(a: DocxRevision | null | undefined, b: DocxRevision | null | undefined) {
  return !!a && !!b && a.documentId === b.documentId && a.value === b.value;
}
export function searchRevisionOptions(value: unknown, allowSelection = false): DocxResult<{ expectedRevision?: DocxRevision; selection?: DocxSelectionLease }> {
  try {
    const options = ownDataRecord(value);
    if (!options || Object.keys(options).some(key => key !== 'expectedRevision' && !(allowSelection && key === 'selection'))) return refused('invalid-option');
    if (options['selection'] !== undefined && (!options['selection'] || typeof options['selection'] !== 'object')) return refused('invalid-option');
    const selection = options['selection'] === undefined ? {} : { selection: options['selection'] as DocxSelectionLease };
    if (options['expectedRevision'] === undefined) return ok(selection);
    const revision = normalizeDocxRevision(options['expectedRevision']);
    return revision ? ok({ expectedRevision: revision, ...selection }) : refused('invalid-option');
  } catch { return refused('invalid-option'); }
}
