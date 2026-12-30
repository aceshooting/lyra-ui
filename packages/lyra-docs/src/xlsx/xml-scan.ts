import { SaxesParser, type SaxesTagNS } from 'saxes';
import { XLSX_LIMITS } from './limits.js';
import type { XlsxRefusalCode } from './types.js';

/** Unwinds one operation with the code its caller returns. The message never reaches a user. */
export class XlsxRefusal extends Error {
  constructor(readonly code: XlsxRefusalCode) { super(code); }
}
export function refuse(code: XlsxRefusalCode = 'invalid-document'): never { throw new XlsxRefusal(code); }

/** The cancellation of one operation, read without running caller code. */
export interface Cancellation { readonly aborted: () => boolean }
export function checkCancelled(cancellation?: Cancellation): void { if (cancellation?.aborted()) refuse('aborted'); }

let lastYield = 0;
/** Yield to the event loop at most every 8 ms, so a large workbook neither blocks input nor crawls on timer clamping. */
export async function checkpoint(cancellation?: Cancellation): Promise<void> {
  checkCancelled(cancellation);
  if (performance.now() - lastYield < 8) return;
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  lastYield = performance.now();
  checkCancelled(cancellation);
}

/** The text of an XML part, and whether its bytes started with a byte order mark. */
export interface XmlSource { readonly text: string; readonly mark: boolean }
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const encoder = new TextEncoder();

/** Decodes a part so that `encodeXml()` gives back the same bytes. Only UTF-8 is accepted. */
export function decodeXml(bytes: Uint8Array): XmlSource {
  let text: string;
  try { text = decoder.decode(bytes); }
  catch { return refuse(); }
  const mark = text.startsWith('\ufeff');
  return { text: mark ? text.slice(1) : text, mark };
}
export function encodeXml(text: string, mark: boolean): Uint8Array {
  // A part declared as ASCII gets character references, which only new cell texts can need.
  const own = /^<\?xml[^>]*\sencoding\s*=\s*["']us-ascii["']/i.test(text) ? text.replace(/[^\0-\x7f]/gu, character => `&#${character.codePointAt(0)!};`) : text;
  return encoder.encode(mark ? `\ufeff${own}` : own);
}

/** Offsets are positions in the scanned text: `start` is the tag's `<`, `end` is just after its `>`. */
export interface XmlHandlers {
  /** `depth` is 1 for the root element. */
  open?(tag: SaxesTagNS, depth: number, start: number, end: number): void;
  close?(tag: SaxesTagNS, depth: number, start: number, end: number): void;
  text?(text: string): void;
}
/** Elements still allowed in this package. */
export interface XmlBudget { nodes: number }

/** The value of an attribute without a namespace. */
export const attribute = (tag: SaxesTagNS, name: string): string | undefined => tag.attributes[name]?.value;
/** The value of a `r:id` attribute, whatever its prefix is, in a transitional or strict file. */
export function relationshipId(tag: SaxesTagNS): string | undefined {
  for (const key in tag.attributes) {
    const candidate = tag.attributes[key]!;
    if (candidate.local === 'id' && /\/officeDocument\/(?:2006\/)?relationships$/.test(candidate.uri)) return candidate.value;
  }
  return undefined;
}
/** An `xsd:boolean` attribute. */
export function flag(tag: SaxesTagNS, name: string, fallback = false): boolean {
  const value = attribute(tag, name);
  return value === undefined ? fallback : value === '1' || value === 'true' || value === 'on';
}
/** A non-negative integer attribute; anything else is refused rather than read as zero. */
export function count(tag: SaxesTagNS, name: string): number | undefined {
  const value = attribute(tag, name);
  if (value === undefined) return undefined;
  return /^\s*\d{1,10}\s*$/.test(value) ? Number(value) : refuse();
}

const chunkSize = 16_384;

/** Parses one part, refusing document types, processing overruns and anything that is not well formed. */
export async function scanXml(text: string, budget: XmlBudget, handlers: XmlHandlers, cancellation?: Cancellation): Promise<void> {
  const parser = new SaxesParser({ xmlns: true });
  let depth = 0;
  // `<` cannot occur inside a tag, so the last one before a tag's end is where that tag starts.
  const startOf = (end: number): number => text.lastIndexOf('<', end - 1);
  parser.on('error', () => refuse());
  parser.on('doctype', () => refuse());
  parser.on('xmldecl', declaration => {
    if (declaration.encoding !== undefined && !/^(?:utf-?8|us-ascii)$/i.test(declaration.encoding)) refuse();
  });
  parser.on('opentag', tag => {
    if (++depth > XLSX_LIMITS.depth || --budget.nodes < 0) refuse('resource-limit');
    if (handlers.open) { const end = parser.position; handlers.open(tag, depth, startOf(end), end); }
  });
  parser.on('closetag', tag => {
    if (handlers.close) { const end = parser.position; handlers.close(tag, depth, startOf(end), end); }
    depth--;
  });
  if (handlers.text) {
    const receive = (chunk: string) => handlers.text!(chunk);
    parser.on('text', receive);
    parser.on('cdata', receive);
  }
  for (let offset = 0; offset < text.length; offset += chunkSize) {
    parser.write(text.slice(offset, offset + chunkSize));
    await checkpoint(cancellation);
  }
  parser.close();
}

const escapedUnit = /_x([0-9A-Fa-f]{4})_/g;
/** Workbook strings write characters that XML cannot hold as `_xHHHH_`. */
export function decodeCellText(text: string): string {
  return text.includes('_x') ? text.replace(escapedUnit, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))) : text;
}
// Escaping the following character can itself supply the closing underscore of an escape.
const mustEscape = /_(?=x[0-9A-Fa-f]{4})|[\u0000-\u0008\u000b-\u001f\ufffe\uffff]|\p{Surrogate}/gu;
/** Element content that `decodeCellText()` reads back as exactly `text`. */
export function encodeCellText(text: string): string {
  return text.replace(mustEscape, unit => `_x${unit.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
