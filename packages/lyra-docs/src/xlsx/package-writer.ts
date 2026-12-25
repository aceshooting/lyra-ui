import { Deflate } from 'fflate';
import { DocxZipAdmissionError, inspectDocxZip } from '@aceshooting/lyra-ui/utils/docx-zip-admission.js';
import { CRC32_TABLE } from '../shared/crc32.js';
import { XLSX_LIMITS } from './limits.js';
import { checkpoint, refuse, type Cancellation } from './xml-scan.js';
import type { XlsxPackage } from './package-reader.js';

const chunkSize = 65_536;
async function deflatePart(bytes: Uint8Array, cancellation?: Cancellation): Promise<{ packed: Uint8Array; crc: number }> {
  const chunks: Uint8Array[] = [];
  let crc = 0xffffffff;
  const deflater = new Deflate({ level: 6 }, chunk => { chunks.push(chunk); });
  for (let offset = 0; ; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize), last = offset + chunkSize >= bytes.length;
    for (let index = 0; index < chunk.length; index++) crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ chunk[index]!) & 255]!;
    deflater.push(chunk, last);
    await checkpoint(cancellation);
    if (last) return { packed: concatenate(chunks), crc: (crc ^ 0xffffffff) >>> 0 };
  }
}
function concatenate(chunks: readonly Uint8Array[]): Uint8Array {
  const output = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
  return output;
}

/**
 * The archive with some parts replaced or left out. Every other entry keeps its compressed bytes, its header
 * fields and its place, so an unchanged part cannot differ in any way.
 */
export async function writePackage(source: XlsxPackage, changed: ReadonlyMap<string, Uint8Array>, removed: ReadonlySet<string>, cancellation?: Cancellation): Promise<Uint8Array> {
  const { bytes, entries } = source, input = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The archive check found the entries by walking the directory, which starts where the last entry ends.
  let record = entries.reduce((end, entry) => Math.max(end, entry.end), 0), offset = 0, kept = 0;
  const files: Uint8Array[] = [], directory: Uint8Array[] = [];
  for (const entry of entries) {
    const size = 46 + input.getUint16(record + 28, true) + input.getUint16(record + 30, true) + input.getUint16(record + 32, true);
    const central = bytes.slice(record, record + size), local = bytes.slice(entry.offset, entry.start);
    record += size;
    if (removed.has(entry.name)) continue;
    const centralView = new DataView(central.buffer), localView = new DataView(local.buffer), content = changed.get(entry.name);
    let data = bytes.subarray(entry.start, entry.start + entry.packed), { crc, method } = entry, expanded = entry.size;
    if (content) {
      if (content.length > XLSX_LIMITS.partBytes) refuse('resource-limit');
      ({ packed: data, crc } = await deflatePart(content, cancellation));
      method = 8; expanded = content.length;
      for (const [view, at] of [[centralView, 6], [localView, 4]] as const) view.setUint16(at, Math.max(view.getUint16(at, true), 20), true);
    }
    // Sizes always stand in the local header, so an entry written as a stream needs no trailing record.
    for (const [view, start] of [[centralView, 8], [localView, 6]] as const) {
      view.setUint16(start, entry.flags & ~8, true);
      view.setUint16(start + 2, method, true);
      view.setUint32(start + 8, crc, true);
      view.setUint32(start + 12, data.length, true);
      view.setUint32(start + 16, expanded, true);
    }
    centralView.setUint32(42, offset, true);
    files.push(local, data); directory.push(central);
    offset += local.length + data.length; kept++;
  }
  const end = bytes.slice(record), endView = new DataView(end.buffer);
  endView.setUint16(8, kept, true); endView.setUint16(10, kept, true);
  endView.setUint32(12, directory.reduce((size, central) => size + central.length, 0), true);
  endView.setUint32(16, offset, true);
  const output = concatenate([...files, ...directory, end]);
  if (output.length > XLSX_LIMITS.bytes) refuse('resource-limit');
  // The result passes the same archive check as any file that is opened.
  try { inspectDocxZip(output, undefined, false); }
  catch (error) { refuse(error instanceof DocxZipAdmissionError ? error.code : 'save-failed'); }
  return output;
}
