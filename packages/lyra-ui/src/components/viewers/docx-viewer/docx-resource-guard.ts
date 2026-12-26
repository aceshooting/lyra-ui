import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { DOCX_ZIP_LIMITS, DocxZipAdmissionError, inspectDocxZip } from '../../../internal/docx-zip-admission.js';
import {
  assertOoxmlPartsWithinLimits,
  OFFICE_RELATIONSHIP,
  type VerifiedZipEntry,
} from '../../../internal/ooxml-part-guard.js';

const DEFAULT_MAX_DOCX_ENTRIES = DOCX_ZIP_LIMITS.entries;
const DEFAULT_MAX_DOCX_UNCOMPRESSED_BYTES = DOCX_ZIP_LIMITS.expanded;
const DEFAULT_MAX_DOCX_XML_NODES = DOCX_ZIP_LIMITS.nodes;
const DOCX_XML_PART_NAME = /\.(?:xml|rels)$/i;
/** Relationship types whose targets Mammoth parses as XML, whatever the target part is named. */
const MAMMOTH_XML_PART_TYPES = new Set(
  ['officeDocument', 'styles', 'numbering', 'footnotes', 'endnotes', 'comments']
    .map((kind) => OFFICE_RELATIONSHIP + kind),
);

export interface DocxResourceGuardOptions {
  signal?: AbortSignal;
  maxXmlNodes?: number;
  strictAdmission?: boolean;
}

const XML_NAME_START_RE = /^[\p{L}_:]$/u;
const XML_NAME_CHAR_RE = /^[\p{L}\p{N}\p{M}_.:-]$/u;
const XML_SPACE_RE = /^\s$/u;

function isAsciiXmlNameStart(code: number): boolean {
  return (code >= 65 && code <= 90)
    || (code >= 97 && code <= 122)
    || code === 95
    || code === 58;
}

function isAsciiXmlNameChar(code: number): boolean {
  return isAsciiXmlNameStart(code)
    || (code >= 48 && code <= 57)
    || code === 45
    || code === 46;
}

function isAsciiXmlSpace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11;
}

/** @internal */
export function createDocxXmlDepthInspector(maxDepth: number): { write(chunk: Uint8Array): void; close(): void } {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let depth = 0;
  let state: 'text' | 'open' | 'tag' | 'close' | 'bang' | 'comment' | 'cdata' | 'pi' = 'text';
  let bang = '';
  let tail = '';
  let quote = '';
  let lastNonSpace = '';
  let tagName = '';
  let readingTagName = false;
  let closeName = '';
  let closeNameEnded = false;
  const names: string[] = [];
  const invalid = (): never => { throw new LyraResourceLimitError('The DOCX archive contains invalid XML.'); };
  const consume = (text: string): void => {
    const length = text.length;
    let index = 0;
    while (index < length) {
      if (state === 'text') {
        const lt = text.indexOf('<', index);
        if (lt < 0) return;
        state = 'open';
        index = lt + 1;
        continue;
      }
      if (state === 'comment' || state === 'cdata' || state === 'pi') {
        const marker = state === 'comment' ? '-->' : state === 'cdata' ? ']]>' : '?>';
        const keep = marker.length - 1;
        if (tail) {
          const probe = tail + text.slice(index, index + keep);
          const hit = probe.indexOf(marker);
          if (hit >= 0) {
            index += hit + marker.length - tail.length;
            state = 'text';
            tail = '';
            continue;
          }
        }
        const found = text.indexOf(marker, index);
        if (found >= 0) {
          state = 'text';
          tail = '';
          index = found + marker.length;
          continue;
        }
        tail = (tail + text.slice(Math.max(index, length - keep))).slice(-keep);
        return;
      }
      const code = text.charCodeAt(index);
      if (state === 'open') {
        if (code === 33) { state = 'bang'; bang = ''; index++; continue; }
        if (code === 63) { state = 'pi'; tail = ''; index++; continue; }
        if (code === 47) { state = 'close'; closeName = ''; closeNameEnded = false; index++; continue; }
        if (isAsciiXmlNameStart(code)) {
          if (++depth > maxDepth) throw new LyraResourceLimitError('The DOCX archive contains overly deep XML.');
          const start = index++;
          while (index < length && isAsciiXmlNameChar(text.charCodeAt(index))) index++;
          state = 'tag';
          quote = '';
          tagName = text.slice(start, index);
          lastNonSpace = text[index - 1]!;
          readingTagName = true;
          continue;
        }
        if (code > 0x7f) {
          const char = String.fromCodePoint(text.codePointAt(index)!);
          if (XML_NAME_START_RE.test(char)) {
            if (++depth > maxDepth) throw new LyraResourceLimitError('The DOCX archive contains overly deep XML.');
            state = 'tag';
            quote = '';
            lastNonSpace = char;
            tagName = char;
            readingTagName = true;
            index += char.length;
            continue;
          }
        }
        invalid();
      }
      if (state === 'bang') {
        bang += text[index++]!;
        if (bang === '--') { state = 'comment'; tail = ''; }
        else if (bang === '[CDATA[') { state = 'cdata'; tail = ''; }
        else if (!'--'.startsWith(bang) && !'[CDATA['.startsWith(bang)) invalid();
        continue;
      }
      if (state === 'close') {
        if (code === 62) {
          if (!closeName || names.pop() !== closeName) invalid();
          depth--;
          state = 'text';
          index++;
          continue;
        }
        if (!closeNameEnded && isAsciiXmlNameChar(code)) {
          const start = index++;
          while (index < length && isAsciiXmlNameChar(text.charCodeAt(index))) index++;
          closeName += text.slice(start, index);
          continue;
        }
        if (isAsciiXmlSpace(code)) {
          if (!closeName) invalid();
          closeNameEnded = true;
          index++;
          continue;
        }
        if (code > 0x7f) {
          const char = String.fromCodePoint(text.codePointAt(index)!);
          if (!closeNameEnded && XML_NAME_CHAR_RE.test(char)) { closeName += char; index += char.length; continue; }
          if (XML_SPACE_RE.test(char) && closeName) { closeNameEnded = true; index += char.length; continue; }
        }
        invalid();
      }
      if (readingTagName) {
        if (isAsciiXmlNameChar(code)) {
          const start = index++;
          while (index < length && isAsciiXmlNameChar(text.charCodeAt(index))) index++;
          tagName += text.slice(start, index);
          lastNonSpace = text[index - 1]!;
          continue;
        }
        if (code > 0x7f) {
          const char = String.fromCodePoint(text.codePointAt(index)!);
          if (XML_NAME_CHAR_RE.test(char)) {
            tagName += char;
            lastNonSpace = char;
            index += char.length;
            continue;
          }
        }
        names.push(tagName);
        readingTagName = false;
      }
      if (quote) {
        const endQuote = text.indexOf(quote, index);
        if (endQuote < 0) return;
        quote = '';
        index = endQuote + 1;
        continue;
      }
      if (code === 34 || code === 39) {
        quote = code === 34 ? '"' : "'";
        index++;
      } else if (code === 62) {
        if (lastNonSpace === '/') { names.pop(); depth--; }
        state = 'text';
        index++;
      } else if (code === 60) {
        invalid();
      } else if (isAsciiXmlSpace(code)) {
        index++;
      } else if (code <= 0x7f) {
        lastNonSpace = text[index++]!;
      } else {
        const char = String.fromCodePoint(text.codePointAt(index)!);
        if (!XML_SPACE_RE.test(char)) lastNonSpace = char;
        index += char.length;
      }
    }
  };
  return {
    write(chunk) {
      try { consume(decoder.decode(chunk, { stream: true })); }
      catch (error) { if (error instanceof LyraResourceLimitError) throw error; invalid(); }
    },
    close() {
      try { consume(decoder.decode()); }
      catch (error) { if (error instanceof LyraResourceLimitError) throw error; invalid(); }
      if (state !== 'text' || depth !== 0 || names.length !== 0) invalid();
    },
  };
}

/**
 * Checks ZIP expansion and XML-node complexity before Mammoth expands a DOCX archive, including
 * parts Mammoth reaches through relationships under any name.
 */
export async function assertDocxArchiveWithinLimits(
  source: ArrayBuffer,
  maxEntries: number = DEFAULT_MAX_DOCX_ENTRIES,
  maxUncompressedBytes: number = DEFAULT_MAX_DOCX_UNCOMPRESSED_BYTES,
  options: DocxResourceGuardOptions = {},
): Promise<void> {
  let verifiedEntries: VerifiedZipEntry[] | undefined;
  if (options.strictAdmission) {
    try {
      verifiedEntries = inspectDocxZip(new Uint8Array(source), options.signal).map((entry) => ({
        name: entry.name,
        compressedBytes: entry.packed,
        uncompressedBytes: entry.size,
        compression: entry.method,
        crc: entry.crc,
        localOffset: entry.offset,
        dataOffset: entry.start,
      }));
    } catch (error) {
      if (error instanceof DocxZipAdmissionError && error.code === 'aborted') {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }
      throw new LyraResourceLimitError('The DOCX archive is malformed or exceeds its resource limits.');
    }
  }
  await assertOoxmlPartsWithinLimits(source, {
    guardOptions: {
      description: 'DOCX',
      maxEntries,
      maxUncompressedBytes,
      maxEntryBytes: options.strictAdmission ? DOCX_ZIP_LIMITS.entry : undefined,
      verifyCrc: options.strictAdmission,
      verifiedEntries,
      signal: options.signal,
    },
    partName: DOCX_XML_PART_NAME,
    isPartType: (type) => MAMMOTH_XML_PART_TYPES.has(type),
    maxNodes: options.maxXmlNodes ?? DEFAULT_MAX_DOCX_XML_NODES,
    extend: options.strictAdmission
      ? (counter) => {
          const depth = createDocxXmlDepthInspector(DOCX_ZIP_LIMITS.depth);
          return {
            write(chunk: Uint8Array) { counter.write(chunk); depth.write(chunk); },
            close() { counter.close(); depth.close(); },
          };
        }
      : undefined,
  });
}
