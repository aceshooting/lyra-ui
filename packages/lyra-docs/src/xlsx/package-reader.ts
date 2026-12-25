import { Inflate } from 'fflate';
import { DocxZipAdmissionError, inspectDocxZip, type DocxZipEntry } from '@aceshooting/lyra-ui/utils/docx-zip-admission.js';
import { CRC32_TABLE } from '../shared/crc32.js';
import { CONTENT_TYPE_NS, PACKAGE_REL_NS, resolveOoxmlPart } from '../shared/ooxml.js';
import { XLSX_LIMITS } from './limits.js';
import { attribute, checkCancelled, checkpoint, decodeXml, refuse, scanXml, XlsxRefusal, type Cancellation, type XmlBudget, type XmlSource } from './xml-scan.js';
import type { XlsxKind, XlsxPackageInfo } from './types.js';

export const CONTENT_TYPES_PART = '[Content_Types].xml';
const kinds = new Map<string, XlsxKind>([
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml', 'xlsx'],
  ['application/vnd.ms-excel.sheet.macroenabled.main+xml', 'xlsm'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml', 'xltx'],
  ['application/vnd.ms-excel.template.macroenabled.main+xml', 'xltm'],
]);
const macroType = /^application\/vnd\.ms-(?:office\.vbaproject|excel\.(?:intl)?macrosheet\+xml)$/;
const signatureType = 'application/vnd.openxmlformats-package.digital-signature-origin';
/** The compound file header of `.xls` and of every password-protected workbook. */
const compoundFile = [0xd0, 0xcf, 0x11, 0xe0];

export interface Relationship {
  readonly id: string;
  /** The last segment of the relationship type, which transitional and strict files share. */
  readonly kind: string;
  /** The part, spelled as in the archive; null for an external, missing or malformed target. */
  readonly target: string | null;
}

/** One admitted archive. Parts are inflated on demand; the original bytes stay as they came. */
export class XlsxPackage {
  /** Shared by every part read while opening; saving reads a few parts again with a budget of its own. */
  readonly budget: XmlBudget = { nodes: XLSX_LIMITS.nodes };
  private readonly byName: ReadonlyMap<string, DocxZipEntry>;
  kind: XlsxKind = 'xlsx';
  hasMacros = false;
  readOnlyReason: XlsxPackageInfo['readOnlyReason'] = null;
  workbook = '';

  constructor(readonly bytes: Uint8Array, readonly entries: readonly DocxZipEntry[]) {
    // Part names compare without letter case; the archive check already refused two that differ only by case.
    this.byName = new Map(entries.map(entry => [entry.name.toLowerCase(), entry]));
  }
  /** The archive's own spelling of a part name, or null when there is no such part. */
  find(name: string): string | null { return this.byName.get(name.toLowerCase())?.name ?? null; }

  async read(name: string, cancellation?: Cancellation): Promise<Uint8Array> {
    const entry = this.byName.get(name.toLowerCase());
    return entry ? inflateEntry(this.bytes, entry, cancellation) : refuse();
  }
  async readXml(name: string, cancellation?: Cancellation): Promise<XmlSource> { return decodeXml(await this.read(name, cancellation)); }

  /** The relationships of a part, or of the package for an empty name. */
  async relationships(owner: string, cancellation?: Cancellation, budget = this.budget): Promise<readonly Relationship[]> {
    const part = this.find(relationshipsPart(owner));
    if (part === null) return [];
    const found: Relationship[] = [], ids = new Set<string>();
    await scanXml((await this.readXml(part, cancellation)).text, budget, { open: (tag, depth) => {
      if (tag.uri !== PACKAGE_REL_NS || tag.local !== (depth === 1 ? 'Relationships' : 'Relationship') || depth > 2) refuse();
      if (depth === 1) return;
      const id = attribute(tag, 'Id'), type = attribute(tag, 'Type'), target = attribute(tag, 'Target');
      if (!id || !type || target === undefined || ids.has(id)) refuse();
      ids.add(id);
      const resolved = attribute(tag, 'TargetMode') === 'External' ? null : resolveOoxmlPart(`/${owner}`, target);
      found.push({ id, kind: type.slice(type.lastIndexOf('/') + 1), target: resolved === null ? null : this.find(resolved.slice(1)) });
    } }, cancellation);
    return found;
  }
}

export function relationshipsPart(owner: string): string {
  const slash = owner.lastIndexOf('/') + 1;
  return `${owner.slice(0, slash)}_rels/${owner.slice(slash)}.rels`;
}

async function inflateEntry(bytes: Uint8Array, entry: DocxZipEntry, cancellation?: Cancellation): Promise<Uint8Array> {
  // The archive check bounded the declared size, so the output is allocated once and can never outgrow it.
  const output = new Uint8Array(entry.size);
  let size = 0, crc = 0xffffffff;
  const receive = (chunk: Uint8Array): void => {
    if (size + chunk.length > entry.size) refuse('resource-limit');
    output.set(chunk, size);
    size += chunk.length;
    for (let index = 0; index < chunk.length; index++) crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ chunk[index]!) & 255]!;
  };
  if (entry.method === 0) receive(bytes.subarray(entry.start, entry.start + entry.packed));
  else {
    const inflater = new Inflate(receive);
    // Bounded compressed slices also bound what one step can produce.
    for (let offset = 0; offset < entry.packed; offset += 4096) {
      const end = Math.min(entry.packed, offset + 4096);
      try { inflater.push(bytes.subarray(entry.start + offset, entry.start + end), end === entry.packed); }
      catch (error) { throw error instanceof XlsxRefusal ? error : new XlsxRefusal('invalid-document'); }
      if (offset % 65_536 === 0) await checkpoint(cancellation);
    }
  }
  if (size !== entry.size || ((crc ^ 0xffffffff) >>> 0) !== entry.crc) refuse();
  return output;
}

interface ContentTypes { readonly defaults: Map<string, string>; readonly overrides: Map<string, string> }
async function readContentTypes(source: XlsxPackage, cancellation?: Cancellation): Promise<ContentTypes> {
  const types: ContentTypes = { defaults: new Map(), overrides: new Map() };
  await scanXml((await source.readXml(CONTENT_TYPES_PART, cancellation)).text, source.budget, { open: (tag, depth) => {
    if (tag.uri !== CONTENT_TYPE_NS || depth > 2 || (depth === 1 && tag.local !== 'Types')) refuse();
    if (depth === 1) return;
    const type = attribute(tag, 'ContentType')?.split(';', 1)[0]!.trim().toLowerCase();
    const key = attribute(tag, tag.local === 'Default' ? 'Extension' : 'PartName')?.toLowerCase();
    const target = tag.local === 'Default' ? types.defaults : tag.local === 'Override' ? types.overrides : refuse();
    if (!type || !key || target.has(key)) refuse();
    target.set(key, type);
  } }, cancellation);
  return types;
}

/** Admit an archive and learn what kind of workbook it is, before any sheet is read. */
export async function readXlsxPackage(bytes: Uint8Array, maxBytes: number, cancellation?: Cancellation): Promise<XlsxPackage> {
  checkCancelled(cancellation);
  if (bytes.length > maxBytes) refuse('resource-limit');
  if (compoundFile.every((byte, index) => bytes[index] === byte)) refuse('unsupported-format');
  let entries: readonly DocxZipEntry[];
  try { entries = inspectDocxZip(bytes, undefined, false); }
  catch (error) { return refuse(error instanceof DocxZipAdmissionError ? error.code : 'invalid-document'); }
  const source = new XlsxPackage(bytes, entries);
  if (source.find(CONTENT_TYPES_PART) === null) refuse(source.find('mimetype') === null ? 'invalid-document' : 'unsupported-format');
  const types = await readContentTypes(source, cancellation);
  const typeOf = (name: string): string => types.overrides.get(`/${name.toLowerCase()}`) ??
    types.defaults.get(name.slice(name.lastIndexOf('.') + 1).toLowerCase()) ?? '';
  const main = (await source.relationships('', cancellation)).filter(relationship => relationship.kind === 'officeDocument');
  if (main.length !== 1 || main[0]!.target === null) refuse();
  source.workbook = main[0]!.target;
  source.kind = kinds.get(typeOf(source.workbook)) ?? refuse('unsupported-format');
  for (const entry of entries) {
    const type = typeOf(entry.name);
    if (macroType.test(type)) source.hasMacros = true;
    if (type === signatureType) source.readOnlyReason = 'signed';
  }
  return source;
}
