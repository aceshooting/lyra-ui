const CFBF_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;
const EMF_SIGNATURE = 0x464d4520;
const PLACEABLE_WMF_KEY = 0x9ac6cdd7;

/** True when `bytes` opens with the 8-byte OLE2/CFBF compound-file signature. */
export function hasCfbfMagic(bytes: Uint8Array): boolean {
  return bytes.length >= CFBF_SIGNATURE.length && CFBF_SIGNATURE.every((byte, index) => bytes[index] === byte);
}

/** True when `bytes` opens with a ZIP local-file header. */
export function hasZipMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
}

/** True when `bytes` opens with the `PAR1` signature of an Apache Parquet file. */
export function hasParquetMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x41 && bytes[2] === 0x52 && bytes[3] === 0x31;
}

/** Which Windows metafile `bytes` holds, judged by its header fields. */
export function metafileKind(bytes: Uint8Array): 'emf' | 'wmf' | null {
  if (bytes.length < 18) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const key = view.getUint32(0, true);
  if (key === PLACEABLE_WMF_KEY) return 'wmf';
  if (key === 1 && bytes.length >= 88 && view.getUint32(40, true) === EMF_SIGNATURE) return 'emf';
  const type = view.getUint16(0, true);
  const version = view.getUint16(4, true);
  return (type === 1 || type === 2) && view.getUint16(2, true) === 9 && (version === 0x0100 || version === 0x0300)
    ? 'wmf'
    : null;
}

/**
 * Whether the response type, display name or URL path announces one of `extensions` or `mimeTypes`.
 * A hint only orders the loading work; the bytes decide the format.
 */
export function hasFormatHint(
  response: Response,
  src: string,
  name: string,
  extensions: readonly string[],
  mimeTypes: readonly string[],
): boolean {
  const headers = (response as Response & { headers?: Headers }).headers;
  const contentType = headers?.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (mimeTypes.includes(contentType)) return true;
  const url = src.trim();
  const path = /^data:/i.test(url) ? '' : url.split(/[?#]/, 1)[0]!;
  return [name.trim(), path].some((candidate) => {
    const lower = candidate.toLowerCase();
    return extensions.some((extension) => lower.endsWith(extension));
  });
}
