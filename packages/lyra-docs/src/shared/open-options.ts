import { ownDataRecord } from './own-data-record.js';
import { isAbortSignal } from './realm-brands.js';

/** The options of an editor's `open()`, `openUrl()` and `newDocument()`, read once as plain own data; null when refused. */
export function readOpenOptions(options: unknown, allowName: boolean): { readonly signal?: AbortSignal; readonly name?: string } | null {
  if (options === undefined) return {};
  const checked = ownDataRecord(options);
  if (!checked || Object.keys(checked).some(key => key !== 'signal' && !(allowName && key === 'name'))) return null;
  const { signal, name } = checked;
  if ((signal !== undefined && !isAbortSignal(signal)) || (name !== undefined && typeof name !== 'string')) return null;
  return { ...(signal !== undefined ? { signal } : {}), ...(name !== undefined ? { name } : {}) };
}
