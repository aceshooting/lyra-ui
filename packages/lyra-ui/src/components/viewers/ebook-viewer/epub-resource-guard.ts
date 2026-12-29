import { passiveBlob } from '../../../internal/document-object-url.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { assertZipArchiveWithinLimits, createXmlComplexityInspectorFactory, type ZipEntryInspector } from '../../../internal/zip-resource-guard.js';
import { zipEntryLookupNames } from '../../../internal/zip-resource-guard-parser.js';
import { inheritedDataValue, savedCallable } from './ebook-engine-records.js';

const DEFAULT_MAX_EPUB_ENTRIES = 10_000;
const DEFAULT_MAX_EPUB_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
const DEFAULT_MAX_EPUB_XML_NODES = 250_000;
const MAX_EPUB_PACKAGE_BYTES = 8 * 1024 * 1024;
const EPUB_XML_PART_NAME = /\.(?:xhtml?|html?|xml|opf|ncx|rels)$/i;
const EPUB_XML_MEDIA_TYPE = /(?:xml|html)$/i;

function joinEntryPath(base: string, target: string): string {
  const parts = (target.startsWith('/') ? target.slice(1) : `${base}${target}`).split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (part === '..') resolved.pop();
    else if (part !== '.' && part !== '') resolved.push(part);
  }
  return resolved.join('/');
}

function decodeTarget(href: string): string[] {
  const path = href.split(/[#?]/, 1)[0] ?? '';
  try { return [...new Set([path, decodeURIComponent(path)])]; } catch { return [path]; }
}

function hasDoctypeDeclaration(raw: string): boolean {
  for (let offset = 0; offset < raw.length;) {
    const open = raw.indexOf('<', offset);
    if (open < 0) return false;
    if (raw.startsWith('<!--', open)) {
      const end = raw.indexOf('-->', open + 4);
      if (end < 0) return false;
      offset = end + 3;
      continue;
    }
    if (raw.startsWith('<![CDATA[', open)) {
      const end = raw.indexOf(']]>', open + 9);
      if (end < 0) return false;
      offset = end + 3;
      continue;
    }
    if (raw.startsWith('<?', open)) {
      const end = raw.indexOf('?>', open + 2);
      if (end < 0) return false;
      offset = end + 2;
      continue;
    }
    if (raw.slice(open, open + 9).toUpperCase() === '<!DOCTYPE') return true;
    let quote = '';
    let end = open + 1;
    for (; end < raw.length; end++) {
      const character = raw[end]!;
      if (quote) {
        if (character === quote) quote = '';
      } else if (character === '"' || character === "'") {
        quote = character;
      } else if (character === '>') {
        break;
      }
    }
    if (end >= raw.length) return false;
    offset = end + 1;
  }
  return false;
}

export interface EpubResourceGuardOptions {
  signal?: AbortSignal;
  maxXmlNodes?: number;
  ownerDocument?: Document;
}

export interface EpubArchiveManifestInfo {
  readonly manifestTargets: ReadonlySet<string>;
  readonly packageDirs: readonly string[];
}

/** Checks ZIP expansion and document-node complexity before epub.js expands an EPUB archive,
 *  including package and content documents the container and manifest name under any extension. */
export async function assertEpubArchiveWithinLimits(
  source: ArrayBuffer,
  maxEntries = DEFAULT_MAX_EPUB_ENTRIES,
  maxUncompressedBytes = DEFAULT_MAX_EPUB_UNCOMPRESSED_BYTES,
  options: EpubResourceGuardOptions = {},
): Promise<EpubArchiveManifestInfo> {
  let countEveryEntry = false;
  const countNodes = createXmlComplexityInspectorFactory({
    includeEntry: (name) => countEveryEntry || EPUB_XML_PART_NAME.test(name),
    maxNodes: options.maxXmlNodes ?? DEFAULT_MAX_EPUB_XML_NODES,
  });
  const guardOptions = {
    description: 'EPUB',
    maxEntries,
    maxUncompressedBytes,
    signal: options.signal,
  };
  const skipped = new Set<string>();
  const captured = new Map<string, Uint8Array[]>();
  let capturedBytes = 0;
  const capture = (name: string, inspector: ZipEntryInspector | undefined): ZipEntryInspector => {
    const chunks: Uint8Array[] = [];
    captured.set(name, chunks);
    return {
      write(chunk) {
        inspector?.write(chunk);
        capturedBytes += chunk.byteLength;
        if (capturedBytes > MAX_EPUB_PACKAGE_BYTES) throw new LyraResourceLimitError('The EPUB package metadata is too large.');
        chunks.push(chunk);
      },
      close: () => inspector?.close(),
    };
  };
  const parse = (name: string): Document | null => {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const chunks = captured.get(name) ?? [];
    let text: string;
    try {
      text = chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join('') + decoder.decode();
    } catch {
      throw new LyraResourceLimitError('The EPUB package metadata is not valid UTF-8.');
    }
    if (hasDoctypeDeclaration(text)) {
      throw new LyraResourceLimitError('The EPUB package metadata cannot declare a document type.');
    }
    const DOMParserCtor = options.ownerDocument?.defaultView?.DOMParser ?? DOMParser;
    const document = new DOMParserCtor().parseFromString(text, 'application/xml');
    return document.getElementsByTagName('parsererror').length > 0 ? null : document;
  };
  const isContainer = (entryName: string): boolean => zipEntryLookupNames(entryName)
    .some((name) => name.toLowerCase() === 'meta-inf/container.xml');

  await assertZipArchiveWithinLimits(source, {
    ...guardOptions,
    createInspector: (entry) => {
      const counter = countNodes(entry);
      if (!counter) skipped.add(entry.name);
      return isContainer(entry.name) ? capture(entry.name, counter) : counter;
    },
  });

  const packages = new Set<string>();
  for (const name of captured.keys()) {
    for (const rootfile of parse(name)?.getElementsByTagNameNS('*', 'rootfile') ?? []) {
      for (const path of decodeTarget(rootfile.getAttribute('full-path') ?? '')) packages.add(joinEntryPath('', path));
    }
  }
  const named = (entryName: string, wanted: Set<string>): boolean => zipEntryLookupNames(entryName)
    .some((name) => wanted.has(joinEntryPath('', name)));
  if (packages.size === 0) return { manifestTargets: new Set<string>(), packageDirs: [] };

  // Package documents under any name: count the uncounted and read every one for its manifest.
  countEveryEntry = true;
  captured.clear();
  capturedBytes = 0;
  const uncountedPackages = new Set([...skipped].filter((name) => named(name, packages)));
  await assertZipArchiveWithinLimits(source, {
    ...guardOptions,
    inspectOnlySelected: true,
    createInspector: (entry) => {
      if (!named(entry.name, packages)) return undefined;
      return capture(entry.name, uncountedPackages.has(entry.name) ? countNodes(entry) : undefined);
    },
  });

  const targets = new Set<string>();
  const allManifestTargets = new Set<string>();
  const packageDirs = new Set<string>();
  for (const name of captured.keys()) {
    const base = [...zipEntryLookupNames(name)].find((lookup) => packages.has(joinEntryPath('', lookup))) ?? name;
    const directory = base.includes('/') ? `${base.slice(0, base.lastIndexOf('/'))}/` : '';
    packageDirs.add(directory);
    for (const item of parse(name)?.getElementsByTagNameNS('*', 'item') ?? []) {
      const itemPaths = decodeTarget(item.getAttribute('href') ?? '');
      for (const path of itemPaths) {
        const joined = joinEntryPath(directory, path);
        if (joined) allManifestTargets.add(joined);
      }
      // Test the MIME essence, so a parameter such as `; charset=utf-8` cannot hide XML content.
      const essence = (item.getAttribute('media-type') ?? '').split(';', 1)[0]!.trim();
      if (!EPUB_XML_MEDIA_TYPE.test(essence)) continue;
      for (const path of itemPaths) targets.add(joinEntryPath(directory, path));
    }
  }
  const uncounted = new Set([...skipped].filter((name) => named(name, targets) && !uncountedPackages.has(name)));
  if (uncounted.size > 0) {
    await assertZipArchiveWithinLimits(source, {
      ...guardOptions,
      inspectOnlySelected: true,
      createInspector: (entry) => (uncounted.has(entry.name) ? countNodes(entry) : undefined),
    });
  }
  return { manifestTargets: allManifestTargets, packageDirs: [...packageDirs] };
}

/**
 * Gives the files of an opened book passive types. epub.js takes a type from the file name and shows
 * the file from an object URL of this page. A style sheet needs its own type to apply. A drawing needs
 * its own to show, so it gets a `data:` address, which belongs to no page.
 */
export function usePassiveEpubFiles(book: unknown): void {
  const archive = inheritedDataValue(book, 'archive');
  const getBlob = savedCallable(archive, 'getBlob');
  const createUrl = savedCallable(archive, 'createUrl');
  if (!getBlob || !createUrl) return;
  Object.assign(archive as object, {
    getBlob: (...args: unknown[]) => (getBlob(...args) as Promise<Blob> | undefined)
      ?.then((file) => (file.type === 'text/css' ? file : passiveBlob(file))),
    createUrl: (url: string, options?: object) => createUrl(url, /\.svgz?$/i.test(url) ? { ...options, base64: true } : options),
  });
}
