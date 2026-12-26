import { LyraResourceLimitError } from './resource-loader.js';
import { assertZipArchiveWithinLimits, verifyZipEntries, type VerifiedZipEntry, type ZipEntryInfo, type ZipEntryInspector } from './zip-resource-guard.js';
import { zipEntryLookupNames } from './zip-resource-guard-parser.js';

export interface ZipPartLimits {
  /** Document kind named in error messages. */
  readonly description: string;
  readonly maxEntries: number;
  readonly maxUncompressedBytes: number;
  /** Largest single part kept. */
  readonly maxPartBytes: number;
  /** Combined ceiling for every part one reader keeps. */
  readonly maxTotalBytes: number;
  readonly signal?: AbortSignal | undefined;
  /** Pre-validated entry table shared with an earlier guard pass to avoid re-parsing headers. */
  readonly verifiedEntries?: readonly VerifiedZipEntry[] | undefined;
  /** Throw `LyraResourceLimitError` when a wanted part exceeds `maxPartBytes` or `maxTotalBytes`. */
  readonly throwOnLimit?: boolean | undefined;
}

/** One entry of an OOXML relationships part. */
export interface OoxmlRelationship {
  id: string;
  type: string;
  target: string;
  external: boolean;
}

/** Resolves `.`/`..` segments of an archive path. */
export function normalizePath(path: string): string {
  if (
    path.length > 0
    && !path.startsWith('/')
    && !path.endsWith('/')
    && !path.startsWith('.')
    && !path.includes('//')
    && !path.includes('/.')
  ) {
    return path;
  }
  const resolved: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') resolved.pop();
    else resolved.push(segment);
  }
  return resolved.join('/');
}

export function directoryOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** OOXML target resolution: a relationship target is a URI reference, so its query and fragment
 *  are dropped, `\` reads as `/` and each segment is percent-decoded; an absolute target is
 *  package-rooted and a relative one joins the source part's directory. */
export function resolveTarget(base: string, target: string): string {
  const path = target.replace(/[?#].*$/s, '').replace(/\\/g, '/').split('/').map(decodeSegment).join('/');
  return normalizePath(path.startsWith('/') ? path : `${base}/${path}`);
}

export function relationshipsPathOf(part: string): string {
  const directory = directoryOf(part);
  const name = part.slice(directory.length ? directory.length + 1 : 0);
  return `${directory ? `${directory}/` : ''}_rels/${name}.rels`;
}

const DECODERS: Partial<Record<'utf-8' | 'utf-16le' | 'utf-16be', TextDecoder>> = {};

function decode(bytes: Uint8Array): string {
  const label = bytes[0] === 0xff && bytes[1] === 0xfe
    ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return (DECODERS[label] ??= new TextDecoder(label)).decode(bytes);
}

/** Parses an XML part without a document type; `null` for malformed input or a missing parser. */
export function parseXml(bytes: Uint8Array | null | undefined, parser: DOMParser | null): Document | null {
  if (!bytes || !parser) return null;
  const text = decode(bytes);
  // Entity declarations can expand far beyond the measured bytes; OOXML never needs them.
  if (/<!DOCTYPE/i.test(text)) return null;
  let doc: Document;
  try {
    doc = parser.parseFromString(text, 'application/xml');
  } catch {
    return null;
  }
  if (doc.documentElement.localName === 'parsererror' || doc.getElementsByTagName('parsererror').length > 0) return null;
  return doc;
}

export function relationshipsIn(doc: Document | null): OoxmlRelationship[] {
  if (!doc) return [];
  const elements = doc.getElementsByTagNameNS('*', 'Relationship');
  const results = new Array<OoxmlRelationship>(elements.length);
  for (let index = 0; index < elements.length; index++) {
    const element = elements[index]!;
    results[index] = {
      id: element.getAttribute('Id') ?? '',
      type: element.getAttribute('Type') ?? '',
      target: element.getAttribute('Target') ?? '',
      external: element.getAttribute('TargetMode') === 'External',
    };
  }
  return results;
}

/** Byte-capped reader of selected archive parts, sharing one total budget across passes. */
export class ZipPartReader {
  private total = 0;
  private namesCollected = false;
  private verifiedEntries: readonly VerifiedZipEntry[] | undefined;
  private readonly lookupCache = new Map<string, readonly string[]>();
  readonly names = new Set<string>();

  constructor(private readonly source: ArrayBuffer, private readonly limits: ZipPartLimits) {
    this.verifiedEntries = limits.verifiedEntries;
  }

  /** Reads the wanted parts; absent parts are omitted, and oversized parts either omit or throw per `throwOnLimit`. */
  async read(wanted: ReadonlySet<string>): Promise<Map<string, Uint8Array>> {
    const parts = new Map<string, Uint8Array>();
    if (wanted.size === 0 && this.namesCollected) return parts;
    const baseOptions = {
      description: this.limits.description,
      maxEntries: this.limits.maxEntries,
      maxUncompressedBytes: this.limits.maxUncompressedBytes,
      ...(this.limits.signal ? { signal: this.limits.signal } : {}),
    };
    if (!this.verifiedEntries) {
      this.verifiedEntries = verifyZipEntries(this.source, baseOptions) ?? undefined;
    }
    await assertZipArchiveWithinLimits(this.source, {
      ...baseOptions,
      ...(this.verifiedEntries ? { verifiedEntries: this.verifiedEntries } : {}),
      inspectOnlySelected: true,
      createInspector: (entry) => this.inspect(entry, wanted, parts),
    });
    this.namesCollected = true;
    return parts;
  }

  private inspect(entry: ZipEntryInfo, wanted: ReadonlySet<string>, parts: Map<string, Uint8Array>): ZipEntryInspector | undefined {
    let lookups = this.lookupCache.get(entry.name);
    if (!lookups) {
      lookups = zipEntryLookupNames(entry.name);
      this.lookupCache.set(entry.name, lookups);
    }
    if (!this.namesCollected) {
      for (const name of lookups) this.names.add(name);
    }
    const name = lookups.find((lookup) => wanted.has(lookup));
    if (name === undefined || parts.has(name)) return undefined;
    if (entry.uncompressedBytes > this.limits.maxPartBytes) {
      if (this.limits.throwOnLimit) {
        throw new LyraResourceLimitError(`The ${this.limits.description} archive contains an oversized part.`);
      }
      return undefined;
    }
    if (this.limits.throwOnLimit && this.total + entry.uncompressedBytes > this.limits.maxTotalBytes) {
      throw new LyraResourceLimitError(`The ${this.limits.description} archive parts are too large to read.`);
    }
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    let fits = true;
    return {
      write: (chunk) => {
        if (!fits) return;
        bytes += chunk.byteLength;
        this.total += chunk.byteLength;
        if (bytes > this.limits.maxPartBytes || this.total > this.limits.maxTotalBytes) {
          fits = false;
          chunks.length = 0;
          if (this.limits.throwOnLimit) {
            throw new LyraResourceLimitError(`The ${this.limits.description} archive parts are too large to read.`);
          }
          return;
        }
        chunks.push(chunk.slice());
      },
      close: () => {
        if (!fits) return;
        if (chunks.length === 1) {
          parts.set(name, chunks[0]!);
          return;
        }
        const joined = new Uint8Array(bytes);
        let offset = 0;
        for (const chunk of chunks) {
          joined.set(chunk, offset);
          offset += chunk.byteLength;
        }
        parts.set(name, joined);
      },
    };
  }
}
