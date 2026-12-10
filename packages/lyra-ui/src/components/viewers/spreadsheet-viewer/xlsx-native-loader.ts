import { createOptionalPeerLoader, hasPeerMethods } from '../../../internal/optional-peer-capabilities.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import type { XlsxNativeLimits, XlsxNativeSheet, XlsxSaxApi, XlsxUnzipApi } from './xlsx-native-reader.js';

/** The built-in `.xlsx` reader, ready to parse once both of its optional peers resolved. */
export interface NativeXlsxReader {
  read(
    source: ArrayBuffer,
    limits: XlsxNativeLimits,
    checkpoint?: () => Promise<boolean>,
  ): Promise<XlsxNativeSheet[] | null>;
}

const fflate = /* @__PURE__ */ createOptionalPeerLoader<XlsxUnzipApi>({
  load: () => import('fflate'),
  isCapability: (candidate): candidate is XlsxUnzipApi => hasPeerMethods(candidate, 'unzipSync'),
  warningKey: 'lyra-spreadsheet-viewer-fflate-unavailable',
  warning: '<lr-spreadsheet-viewer> could not load the optional fflate peer of its built-in .xlsx reader.',
  sharedDiagnostics: false,
});

const saxes = /* @__PURE__ */ createOptionalPeerLoader<XlsxSaxApi>({
  load: () => import('saxes'),
  isCapability: (candidate): candidate is XlsxSaxApi => hasPeerMethods(candidate, 'SaxesParser'),
  warningKey: 'lyra-spreadsheet-viewer-saxes-unavailable',
  warning: '<lr-spreadsheet-viewer> could not load the optional saxes peer of its built-in .xlsx reader.',
  sharedDiagnostics: false,
});

/**
 * Resolves the built-in reader when both `fflate` and `saxes` load, else `null`. The parser
 * module itself loads only then, so a page that never reads a workbook without SheetJS never
 * downloads it.
 */
export async function loadNativeXlsxReaderCached(): Promise<NativeXlsxReader | null> {
  const [unzip, sax] = await Promise.all([fflate.get(), saxes.get()]);
  if (!unzip || !sax) return null;
  const { readXlsxWorkbook } = await import('./xlsx-native-reader.js');
  const deps = { unzipSync: unzip.unzipSync.bind(unzip), SaxesParser: sax.SaxesParser };
  return {
    read: (source, limits, checkpoint) => readXlsxWorkbook(new Uint8Array(source), deps, limits, checkpoint),
  };
}

/** Whether `bytes` opens with a ZIP local-file or end-of-directory signature. */
export function isZipWorkbook(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b
    && ((bytes[2] === 3 && bytes[3] === 4) || (bytes[2] === 5 && bytes[3] === 6));
}

/**
 * The viewer's single development diagnostic for a workbook neither reader can read: SheetJS did
 * not load, and the built-in reader either did not load or cannot read the format.
 */
export function warnNoSpreadsheetReader(): void {
  if (DEV_DIAGNOSTICS) {
    devWarnOnce(
      'lyra-spreadsheet-viewer-reader-unavailable',
      '<lr-spreadsheet-viewer> could not read a workbook: its optional xlsx peer did not load, and the built-in .xlsx reader needs both the fflate and saxes peers and reads only .xlsx.',
    );
  }
}

/** Forgets both cached peer loads. */
export function clearNativeXlsxReaderCache(): void {
  fflate.clear();
  saxes.clear();
}

/** Replaces the peer imports (tests simulating a missing peer); `undefined` restores them. */
export function overrideNativeXlsxPeers(imports: { fflate?: () => Promise<unknown>; saxes?: () => Promise<unknown> } = {}): void {
  fflate.override(imports.fflate);
  saxes.override(imports.saxes);
}
