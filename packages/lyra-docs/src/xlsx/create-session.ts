import { ownDataRecord } from '../shared/own-data-record.js';
import { isAbortSignal, isSignalAborted, isUint8Array, uint8ArrayByteLength } from '../shared/realm-brands.js';
import { refused, sessionLimits, XLSX_LIMITS } from './limits.js';
import { readXlsxPackage } from './package-reader.js';
import { codeOf, copyUint8Array, InternalXlsxSession, normalizeLocale } from './session.js';
import type { XlsxOpenOptions, XlsxPackageInfo, XlsxResult, XlsxSession, XlsxSessionOptions } from './types.js';
import { STRICT_SHEET_NS } from './sheet-scanner.js';
import { scanXml } from './xml-scan.js';

const sessionOptions = new Set(['readOnly', 'locale', 'maxRows', 'maxColumns', 'maxCells', 'maxBytes']);

/**
 * Create an experimental session for one workbook. It needs no DOM and no document engine, and works the
 * same in a page, a worker and Node.
 */
export function createXlsxSession(options: XlsxSessionOptions = {}): XlsxResult<XlsxSession> {
  const own = ownDataRecord(options) as (XlsxSessionOptions & Record<string, unknown>) | null;
  if (!own || Object.keys(own).some(key => !sessionOptions.has(key))) return refused('invalid-option');
  const { readOnly = false } = own, locale = normalizeLocale(own.locale ?? 'en'), limits = sessionLimits(own);
  if (typeof readOnly !== 'boolean' || locale === null || !limits) return refused('invalid-option');
  return Object.freeze({ ok: true, value: new InternalXlsxSession(readOnly, locale, limits) });
}

/**
 * Learn a package's kind, whether it has macros and whether it can only be read, without reading its cells.
 * Use it to decide about a file before opening it; a session checks the same things itself.
 */
export async function inspectXlsxPackage(bytes: Uint8Array, options: XlsxOpenOptions = {}): Promise<XlsxResult<XlsxPackageInfo>> {
  const own = ownDataRecord(options), signal = own?.['signal'];
  if (!own || Object.keys(own).some(key => key !== 'signal') || (signal !== undefined && !isAbortSignal(signal)) || !isUint8Array(bytes)) return refused('invalid-option');
  if (uint8ArrayByteLength(bytes) > XLSX_LIMITS.bytes) return refused('resource-limit');
  const ownBytes = copyUint8Array(bytes);
  if (!ownBytes) return refused('invalid-option');
  const cancellation = { aborted: () => isSignalAborted(signal) };
  try {
    const source = await readXlsxPackage(ownBytes, XLSX_LIMITS.bytes, cancellation);
    await scanXml((await source.readXml(source.workbook, cancellation)).text, source.budget, { open: (tag, depth) => {
      if (depth === 1 && tag.uri === STRICT_SHEET_NS) source.readOnlyReason ??= 'strict-format';
    } }, cancellation);
    return Object.freeze({ ok: true, value: Object.freeze({ kind: source.kind, hasMacros: source.hasMacros, readOnlyReason: source.readOnlyReason }) });
  } catch (error) { return refused(codeOf(error, 'open-failed')); }
}
