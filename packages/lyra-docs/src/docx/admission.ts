import { Inflate } from 'fflate';
import { SaxesParser } from 'saxes';
import { DOCX_ZIP_LIMITS, DocxZipAdmissionError, inspectDocxZip, validDocxZipName, type DocxZipEntry } from '@aceshooting/lyra-ui/utils/docx-zip-admission.js';
import { CRC32_TABLE } from '../shared/crc32.js';
import { inspectDocxImage, isDocxMetafileSignature, isDocxRasterSignature } from './image-bytes.js';
import { isSafeDocxHyperlink } from './hyperlink-policy.js';
import { isUint8Array } from '../shared/realm-brands.js';
import { CONTENT_TYPE_NS as TYPE_NS, OFFICE_REL_NS, PACKAGE_REL_NS as REL_NS, resolveOoxmlSegments, WORD_NS } from '../shared/ooxml.js';
import { recordSvgElement, withinSvgReferenceLimits, type SvgNodeRecord } from './svg-reference-limits.js';
import type { SvgStyleSheet } from './svg-style-rules.js';
import type { DocxRefusalCode, DocxResult } from './types.js';

// The input cap matches the largest package the session exports, so a saved document always reopens.
const LIMITS = { ...DOCX_ZIP_LIMITS, totalPixels: 64_000_000, images: 256, svgStyle: 262_144 };
/** External targets the engine records but never fetches: links, Word templates and linked pictures. */
const INERT_EXTERNAL = new Set(['hyperlink', 'attachedTemplate', 'image']);
/** Embedded content that can execute or import foreign markup stays refused; fonts and OLE/chart packages are opaque. */
const ACTIVE_INTERNAL = new Set(['aFChunk', 'control']);
const OFFICE_REL = `${OFFICE_REL_NS}/`;
/** SVG content that can run script, load or embed foreign content, or animate a reference into a navigation. */
const ACTIVE_SVG = new Set(['script', 'foreignobject', 'handler', 'listener', 'iframe', 'object', 'embed', 'animate', 'set',
  'animatemotion', 'animatetransform', 'animatecolor', 'discard']);
// A url() is inert only when its first character, after CSS whitespace and one opening quote, is
// `#`: a same-document fragment. Anything else, including an empty or quoted relative URL, fetches.
// JavaScript's `\s` also matches characters such as a no-break space, which start a relative URL.
const SVG_ATTR_EXTERNAL = /url\s*\((?![ \t\n\f\r]*["']?#)|(?:^|[^a-z0-9_-])(?:-webkit-)?image-set\s*\(|(?:^|[^a-z0-9_-])src\s*\(/i;
const SVG_CSS_EXTERNAL = /@import|url\s*\((?![ \t\n\f\r]*["']?#)|(?:^|[^a-z0-9_-])(?:-webkit-)?image-set\s*\(|(?:^|[^a-z0-9_-])src\s*\(/i;
const SVG_NS = 'http://www.w3.org/2000/svg';
const XHTML_NS = 'http://www.w3.org/1999/xhtml';
/** Attributes that name a resource to fetch or a navigation, whatever element or namespace carries them. */
const SVG_URL_ATTRIBUTES = new Set(['srcset', 'poster', 'action', 'formaction', 'ping', 'background', 'codebase', 'data', 'lowsrc', 'dynsrc', 'longdesc', 'manifest']);
/** Relationship parts are recognized by name in any letter case, as OPC part names compare case-insensitively. */
const isRelationshipsPart = (name: string) => /\.rels$/i.test(name);
/** Strip CSS block comments in a single linear scan so split tokens cannot hide external fetches. */
function stripCssComments(css: string): string {
  let out = '';
  let index = 0;
  while (index < css.length) {
    const start = css.indexOf('/*', index);
    if (start === -1) return out + css.slice(index);
    out += css.slice(index, start);
    const end = css.indexOf('*/', start + 2);
    if (end === -1) return out;
    index = end + 2;
  }
  return out;
}
/** Reject CSS external fetches, including escapes or comment splits inside SVG stylesheets and style attributes. */
function inspectSvgCss(css: string, pattern = SVG_CSS_EXTERNAL): void {
  const stripped = stripCssComments(css);
  if (css.includes('\\') || pattern.test(css) || pattern.test(stripped)) reject('external-resource');
}
/** Whether browsers apply a style element of a picture on every device. */
function certainlyApplies(node: { readonly local: string; readonly uri: string; readonly attributes: Readonly<Record<string, { readonly value: string }>> }): boolean {
  const { type, media, title } = node.attributes;
  return node.uri === SVG_NS && node.local === 'style' && !title?.value && /^(?:text\/css)?$/i.test(type?.value ?? '') && /^(?:all)?$/i.test(media?.value ?? '');
}
const isWordPart = (name: string) => name.slice(0, 5).toLowerCase() === 'word/';
/** A content type without parameters such as `; charset=utf-8`, which never change the XML family. */
const bareType = (type: string) => type.split(';', 1)[0]!.trim();
const decoder = new TextDecoder('utf-8', { fatal: true });

class Refusal extends Error {
  constructor(readonly code: DocxRefusalCode) { super(code); }
}
function reject(code: DocxRefusalCode = 'invalid-document'): never { throw new Refusal(code); }
function check(signal?: AbortSignal): void { if (signal?.aborted) reject('aborted'); }
let lastYield = 0;
/** Yield to the event loop at most every 8 ms, so large packages neither block input nor crawl on timer clamping. */
async function checkpoint(signal?: AbortSignal): Promise<void> {
  check(signal);
  if (performance.now() - lastYield < 8) return;
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  lastYield = performance.now();
  check(signal);
}
type Entry = DocxZipEntry;

async function expand(bytes: Uint8Array, entry: Entry, signal?: AbortSignal): Promise<Uint8Array> {
  let size = 0, crc = 0xffffffff;
  const chunks: Uint8Array[] = [];
  const receive = (chunk: Uint8Array): void => {
    check(signal);
    size += chunk.length;
    if (size > entry.size || size > LIMITS.entry) reject('resource-limit');
    for (let i = 0; i < chunk.length; i++) crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ chunk[i]!) & 255]!;
    chunks.push(chunk);
  };
  if (entry.method === 0) receive(bytes.subarray(entry.start, entry.start + entry.packed));
  else {
    const inflater = new Inflate(receive);
    // Feeding bounded compressed slices also bounds each decoder output allocation.
    for (let offset = 0; offset < entry.packed; offset += 4096) {
      if (offset % 65536 === 0) await checkpoint(signal);
      inflater.push(bytes.subarray(entry.start + offset, entry.start + Math.min(entry.packed, offset + 4096)), offset + 4096 >= entry.packed);
    }
    if (entry.packed === 0) reject();
  }
  if (size !== entry.size || ((crc ^ 0xffffffff) >>> 0) !== entry.crc) reject();
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
  return output;
}

interface PackageInfo { nodes: number; defaults: Map<string, string>; overrides: Map<string, string>; names: Set<string>; images: Set<string>; officeDocument: boolean }
function internalTarget(part: string, target: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//') || target.includes('\\')) reject('external-resource');
  if (target.includes('%') || /[\x00-\x20\x7f]/.test(target)) reject();
  const path = target.split('#')[0]!;
  const source = /^_rels\/\.rels$/i.test(part) ? [] : part.replace(/_rels\/([^/]+)\.rels$/i, '$1').split('/').slice(0, -1);
  const parts = resolveOoxmlSegments(source, path);
  if (!parts) reject();
  return parts.join('/');
}
async function inspectXml(bytes: Uint8Array, name: string, info: PackageInfo, signal?: AbortSignal, svg = false): Promise<void> {
  if (bytes.length > LIMITS.xml) reject('resource-limit');
  const text = decoder.decode(bytes);
  let depth = 0, root = false, styleChars = 0;
  const styleBuffers: { readonly text: string[]; applies: 'always' | 'maybe' | 'unknown' }[] = [];
  const svgStack: SvgNodeRecord[] = [];
  let svgRoot: SvgNodeRecord | null = null;
  const svgStyleSheets: SvgStyleSheet[] = [];
  const ids = new Set<string>();
  const relationships = isRelationshipsPart(name);
  const contentTypesPart = name === '[Content_Types].xml';
  const attrOf = (attributes: Record<string, { value: string }>, key: string): string => attributes[key]?.value ?? '';
  const parser = new SaxesParser({ xmlns: true });
  parser.on('error', () => reject());
  parser.on('doctype', () => reject());
  parser.on('opentag', node => {
    check(signal);
    let attrCount = 0;
    for (const key in node.attributes) {
      void key;
      if (++attrCount > 128) reject('resource-limit');
    }
    if (++depth > LIMITS.depth || ++info.nodes > LIMITS.nodes) reject('resource-limit');
    if (!root) {
      root = true;
      if (contentTypesPart && (node.local !== 'Types' || node.uri !== TYPE_NS)) reject();
      if (relationships && (node.local !== 'Relationships' || node.uri !== REL_NS)) reject();
      if (name === 'word/document.xml' && (node.local !== 'document' || node.uri !== WORD_NS)) reject();
      // A picture is an SVG document: an XHTML or foreign root would be parsed as active markup when opened on its own.
      if (svg && (node.local !== 'svg' || node.uri !== SVG_NS)) reject();
    }
    if (contentTypesPart && depth === 2) {
      if (node.uri !== TYPE_NS) reject();
      const type = bareType(attrOf(node.attributes, 'ContentType').toLowerCase());
      if (!type) reject();
      if (node.local === 'Default') {
        const ext = attrOf(node.attributes, 'Extension').toLowerCase();
        if (!ext || info.defaults.has(ext)) reject();
        info.defaults.set(ext, type);
      } else if (node.local === 'Override') {
        // OPC part names compare case-insensitively, as the engine's own content-type lookup does.
        const part = attrOf(node.attributes, 'PartName'), key = part.slice(1).toLowerCase();
        if (!part.startsWith('/') || !validDocxZipName(part.slice(1)) || info.overrides.has(key)) reject();
        info.overrides.set(key, type);
      } else reject();
    }
    if (relationships && depth > 1) {
      if (depth !== 2 || node.uri !== REL_NS || node.local !== 'Relationship') reject();
      const id = attrOf(node.attributes, 'Id'), type = attrOf(node.attributes, 'Type'),
        target = attrOf(node.attributes, 'Target'), mode = attrOf(node.attributes, 'TargetMode');
      if (!id || ids.has(id) || !type || !target || (mode && mode !== 'External' && mode !== 'Internal')) reject();
      ids.add(id);
      const kind = type.slice(type.lastIndexOf('/') + 1);
      if (mode === 'External') {
        if (!type.startsWith(OFFICE_REL) || !INERT_EXTERNAL.has(kind) ||
          (kind === 'hyperlink' && !isSafeDocxHyperlink(target))) reject('external-resource');
      } else if (!(type === OFFICE_REL + 'hyperlink' && target.startsWith('#'))) {
        const resolved = internalTarget(name, target);
        if (!info.names.has(resolved)) reject();
        // Any story part, wherever it lives, can reference a picture the engine resolves and paints.
        if (kind === 'image') info.images.add(resolved);
        if (ACTIVE_INTERNAL.has(kind)) reject();
        if (/^_rels\/\.rels$/i.test(name) && type === OFFICE_REL + 'officeDocument') {
          if (resolved !== 'word/document.xml' || info.officeDocument) reject();
          info.officeDocument = true;
        }
      }
    }
    // XHTML inside a picture would be live HTML (refresh, srcset, forms) once the picture opens as a document.
    if (svg && node.uri === XHTML_NS) reject();
    // Inline legacy image references can bypass OPC relationships.
    if (attrCount > 0) {
      for (const key in node.attributes) {
        const attribute = node.attributes[key]!;
        if ((attribute.local === 'src' || attribute.local === 'href') && attribute.uri !== 'http://www.w3.org/2000/xmlns/' && attribute.value && !attribute.value.startsWith('#')) reject('external-resource');
        if (svg) {
          // A picture opened on its own (for example in a new tab) is a document: event handlers would run.
          if (/^on/i.test(attribute.local)) reject();
          if (attribute.uri !== 'http://www.w3.org/2000/xmlns/' && SVG_URL_ATTRIBUTES.has(attribute.local.toLowerCase())) reject('external-resource');
          // Un-namespaced attributes are presentation attributes, parsed as CSS values, so escapes and
          // comments get the style sheet treatment. Namespaced editor metadata (file paths) is not CSS.
          if (attribute.uri === '')
            inspectSvgCss(attribute.value, attribute.local.toLowerCase() === 'style' ? SVG_CSS_EXTERNAL : SVG_ATTR_EXTERNAL);
          else if (attribute.uri !== 'http://www.w3.org/2000/xmlns/' && SVG_ATTR_EXTERNAL.test(attribute.value)) reject('external-resource');
        }
      }
    }
    if (svg && ACTIVE_SVG.has(node.local.toLowerCase())) reject();
    // An element inside a style sheet splits its text.
    if (styleBuffers.length) styleBuffers[styleBuffers.length - 1]!.applies = 'unknown';
    if (svg && node.local.toLowerCase() === 'style') styleBuffers.push({ text: [], applies: certainlyApplies(node) ? 'always' : 'maybe' });
    if (svg) {
      const record = recordSvgElement(node.local, node.uri === SVG_NS, Object.values(node.attributes));
      if (svgStack.length > 0) svgStack[svgStack.length - 1]!.children.push(record);
      else svgRoot = record;
      svgStack.push(record);
    }
  });
  parser.on('closetag', tag => {
    depth--;
    if (svg) {
      svgStack.pop();
      if (tag.local.toLowerCase() === 'style') {
        const { text: chunks, applies } = styleBuffers.pop()!, css = chunks.join('');
        inspectSvgCss(css);
        svgStyleSheets.push({ css, applies });
      }
    }
  });
  const countNode = () => { if (++info.nodes > LIMITS.nodes) reject('resource-limit'); };
  // Style sheets inside a picture may import or reference foreign resources.
  const styleText = (chunk: string) => {
    countNode();
    if (!styleBuffers.length) return;
    styleChars += chunk.length;
    if (styleChars > LIMITS.svgStyle) reject('resource-limit');
    styleBuffers[styleBuffers.length - 1]!.text.push(chunk);
  };
  parser.on('text', styleText);
  parser.on('cdata', styleText);
  parser.on('comment', countNode);
  // Office writes inert mso-* instructions (for example SharePoint content types) into custom XML parts.
  parser.on('processinginstruction', instruction => {
    if (svg || isWordPart(name) || relationships || name === '[Content_Types].xml' || !instruction.target.startsWith('mso-')) reject();
  });
  for (let offset = 0; offset < text.length; offset += 16384) {
    if (offset % 262144 === 0) await checkpoint(signal);
    parser.write(text.slice(offset, offset + 16384));
  }
  parser.close();
  if (!root) reject();
  if (svg && svgRoot && !withinSvgReferenceLimits(svgRoot, svgStyleSheets)) reject('resource-limit');
}


/** Validate the complete package before any engine, decoder or resource resolver receives it. */
export async function admitDocx(bytes: Uint8Array, signal?: AbortSignal): Promise<DocxResult<void>> {
  try {
    check(signal);
    if (!isUint8Array(bytes)) reject();
    if (bytes.length > LIMITS.input) reject('resource-limit');
    const entries = inspectDocxZip(bytes, signal);
    await checkpoint(signal);
    const info: PackageInfo = { nodes: 0, defaults: new Map(), overrides: new Map(), names: new Set(entries.map(entry => entry.name)), images: new Set(), officeDocument: false };
    const content = entries.find(entry => entry.name === '[Content_Types].xml')!;
    await inspectXml(await expand(bytes, content, signal), content.name, info, signal);
    const checkedImages = new Set<string>();
    let totalPixels = 0;
    const typeOf = (name: string) => {
      const leaf = name.slice(name.lastIndexOf('/') + 1);
      return info.overrides.get(name.toLowerCase()) ?? (leaf.includes('.') ? info.defaults.get(leaf.split('.').at(-1)!.toLowerCase()) : undefined) ?? '';
    };
    const isSvg = (name: string) => typeOf(name) === 'image/svg+xml' || /\.svg$/i.test(name);
    // Pictures the document body references reach the browser's decoders. Bytes claiming PNG, GIF or
    // JPEG must be well formed and within pixel limits; Windows metafiles, which no browser decodes, are
    // painted as placeholders; SVG must be plain XML without external references; anything else (WebP,
    // BMP, TIFF, unknown) is refused because browsers sniff and decode it. Unreferenced images such as
    // package thumbnails are never decoded; every PNG, GIF, JPEG or SVG under word/ (in any letter case) is still inspected.
    const inspectBodyImage = async (name: string, payload: Uint8Array): Promise<void> => {
      if (checkedImages.has(name)) return;
      checkedImages.add(name);
      if (checkedImages.size > LIMITS.images) reject('resource-limit');
      if (isDocxRasterSignature(payload)) {
        const image = inspectDocxImage(payload, { trailing: true });
        if (!image.ok) reject(image.code);
        totalPixels += image.value.pixels;
        if (totalPixels > LIMITS.totalPixels) reject('resource-limit');
      } else if (isSvg(name)) await inspectXml(payload, name, info, signal, true);
      // A compressed SVG starts like a compressed metafile.
      else if (/\.svgz$/i.test(name) || !isDocxMetafileSignature(payload)) reject();
    };
    for (const entry of entries) {
      check(signal);
      if (entry === content) continue;
      const expanded = await expand(bytes, entry, signal);
      if (entry.name.endsWith('/')) continue;
      const type = typeOf(entry.name);
      if (/\.(?:xml|rels)$/i.test(entry.name) || /(?:\+xml|\/xml)$/.test(type) && type !== 'image/svg+xml') await inspectXml(expanded, entry.name, info, signal);
      if (isWordPart(entry.name) && (isSvg(entry.name) || isDocxRasterSignature(expanded))) await inspectBodyImage(entry.name, expanded);
      await checkpoint(signal);
    }
    // Relationships may follow their targets in ZIP order, so referenced pictures are expanded
    // again once every relationship is known, avoiding retention of the complete expanded package.
    for (const name of info.images) {
      if (checkedImages.has(name)) continue;
      check(signal);
      const entry = entries.find(candidate => candidate.name === name)!;
      await inspectBodyImage(name, await expand(bytes, entry, signal));
      await checkpoint(signal);
    }
    if (!info.officeDocument || info.overrides.get('word/document.xml') !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml') reject();
    check(signal);
    return { ok: true, value: undefined };
  } catch (error) {
    return { ok: false, code: signal?.aborted ? 'aborted' : error instanceof Refusal || error instanceof DocxZipAdmissionError ? error.code : 'invalid-document' };
  }
}
