import {
  markdownFenceClosePattern,
  parseMarkdownFenceOpener,
  type MarkdownCodeBlockRecord,
} from './markdown-fence.js';
import { Slugger } from '../../../internal/slugger.js';
import { extendsText, ownText } from '../../../internal/text-prefix.js';
import { normalizeMarkdownLeadingTabs } from './markdown-shared.js';
import type { MarkdownParserCapabilities, MarkdownLexicalState, MarkdownDefinition, MarkdownLexToken, MarkdownHeadingItem, PendingHighlight } from './markdown-shared.js';

const MARKDOWN_PROGRESSIVE_GROUP_TARGET = 2048;
const MARKDOWN_PROGRESSIVE_GROUP_RENDERS_PER_FRAME = 32;
const MARKDOWN_PROGRESSIVE_COMMIT_MAX = 65_536;
const MARKDOWN_PROGRESSIVE_BLOCK_MAX = 2000;
const MARKDOWN_PROGRESSIVE_HOLD_MAX = 32_768;
const MARKDOWN_PROGRESSIVE_HIGHLIGHT_MAX = 8192;
const MARKDOWN_PROGRESSIVE_REF_RECOMPUTE_MAX = 8;

type Definitions = Record<string, MarkdownDefinition>;
interface MarkdownProgressiveRender {
  html: string;
  rawHtml: string;
  state: MarkdownLexicalState;
  hasRawHtml: boolean;
  hadMathFallback: boolean;
  headings: MarkdownHeadingItem[];
  codeBlocks: MarkdownCodeBlockRecord[];
  pendingKeys: PendingHighlight[];
}
interface MarkdownProgressiveBlock extends Omit<MarkdownProgressiveRender, 'rawHtml' | 'pendingKeys'> {
  pendingKeys: Array<Pick<PendingHighlight, 'key'>>;
  definitions: Definitions;
  /** Whether its source holds a `[`, so a changed link definition can change its output. */
  mayReference: boolean;
  start: number;
  end: number;
  evidenceEnd: number;
  eofOnly: boolean;
  balanced: boolean;
  seedState: MarkdownLexicalState;
}
export interface MarkdownProgressiveOptions {
  parser: MarkdownParserCapabilities;
  gfm: boolean;
  tabSize: number;
  render(source: string, rawSource: string, links: Definitions, state: MarkdownLexicalState, slugger: Slugger, prefixCount: number, preview?: boolean): MarkdownProgressiveRender;
}
export interface MarkdownProgressiveStats {
  frames: number; lexedUnits: number; committedUnits: number; groupRenders: number;
  recomputes: number; stalls: number; highlightDispatches: number;
}
export type MarkdownPreview = Pick<MarkdownProgressiveRender, 'html' | 'codeBlocks'>;
export type MarkdownTail = { kind: 'text'; text: string } | { kind: 'open-fence'; text: string; language: string };
interface Candidate { start: number; end: number; evidenceEnd: number; eofOnly: boolean }

/** Tests effective per-render configuration, never mutating the parser's defaults. */
export function markdownProgressiveEligible(parser: MarkdownParserCapabilities, gfm: boolean): boolean {
  if (typeof parser.Lexer !== 'function' || typeof parser.parser !== 'function' || typeof parser.walkTokens !== 'function') return false;
  const defaults = parser.defaults;
  if (defaults['pedantic'] === true || defaults['async'] === true) return false;
  const extensions = defaults['extensions'] as { block?: unknown[]; startBlock?: unknown[] } | undefined;
  if (extensions?.block?.length || extensions?.startBlock?.length) return false;
  for (const [name, constructor] of [['tokenizer', parser.Tokenizer], ['hooks', parser.Hooks]] as const) {
    const value = defaults[name];
    if (value == null) continue;
    if (typeof value !== 'object' || Object.values(value).some((entry) => typeof entry === 'function')) return false;
    if (constructor && value.constructor !== constructor) return false;
  }
  try {
    const probe = new parser.Lexer({ ...defaults, gfm, async: false });
    return Boolean(probe.tokens?.links && probe.state && typeof probe.blockTokens === 'function' && typeof probe.options.tokenizer?.def === 'function');
  } catch { return false; }
}

const NEEDS_SLOW_NORMALIZATION = /[\r\t\u2028\u2029]/;

function hasNonWhitespaceRange(text: string, start: number, end: number): boolean {
  for (let index = start; index < end; index += 1) {
    const code = text.charCodeAt(index);
    if (code > 0x20 && code !== 0xa0 && code !== 0xfeff) {
      if (code < 0x1680 || !/\s/.test(text[index]!)) return true;
    }
  }
  return false;
}

/** Incremental line normalization with a withheld CR and raw/normalized line-boundary mapping. */
class NormalizedSource {
  raw = '';
  text = '';
  completeEnd = 0;
  displayEnd = 0;
  private processed = 0;
  private column = 0;
  private leading = true;
  private lineHasText = false;
  private readonly starts: Array<readonly [number, number]> = [[0, 0]];
  constructor(private readonly tabSize: number) {}
  append(raw: string, eof = false): void {
    this.raw = raw;
    const rawStart = this.processed;
    if (rawStart >= raw.length) return;
    const chunk = raw.slice(rawStart);
    if (!NEEDS_SLOW_NORMALIZATION.test(chunk)) {
      const baseOffset = this.text.length;
      this.text += chunk;
      let segStart = 0;
      let nl = chunk.indexOf('\n');
      while (nl !== -1) {
        const lineEnd = baseOffset + nl + 1;
        this.completeEnd = lineEnd;
        if (this.lineHasText || hasNonWhitespaceRange(chunk, segStart, nl)) this.displayEnd = lineEnd;
        this.lineHasText = false;
        this.column = 0;
        this.leading = true;
        this.starts.push([lineEnd, rawStart + nl + 1]);
        segStart = nl + 1;
        nl = chunk.indexOf('\n', segStart);
      }
      if (segStart < chunk.length) {
        if (this.leading) {
          let allSpaces = true;
          for (let index = segStart; index < chunk.length; index += 1) {
            if (chunk.charCodeAt(index) !== 32) {
              allSpaces = false;
              break;
            }
          }
          if (allSpaces) this.column += chunk.length - segStart;
          else this.leading = false;
        }
        if (!this.lineHasText && hasNonWhitespaceRange(chunk, segStart, chunk.length)) this.lineHasText = true;
        if (this.lineHasText) this.displayEnd = baseOffset + chunk.length;
      }
      this.processed = raw.length;
      return;
    }
    let appended = '';
    for (let i = rawStart; i < raw.length; i++) {
      const character = raw[i]!;
      if (character === '\r' && i === raw.length - 1 && !eof) break;
      if (character === '\r' || character === '\n') {
        if (character === '\r' && raw[i + 1] === '\n') i++;
        appended += '\n';
        this.completeEnd = this.text.length + appended.length;
        if (this.lineHasText) this.displayEnd = this.completeEnd;
        this.lineHasText = false;
        this.column = 0;
        this.leading = true;
        this.starts.push([this.completeEnd, i + 1]);
      } else {
        if (this.leading && (character === ' ' || character === '\t')) {
          const count = character === '\t' ? this.tabSize - this.column % this.tabSize : 1;
          appended += ' '.repeat(count);
          this.column += count;
        } else {
          appended += character;
          this.leading = character === '\u2028' || character === '\u2029';
          if (this.leading) this.column = 0;
        }
        if (!/\s/.test(character)) this.lineHasText = true;
        if (this.lineHasText) this.displayEnd = this.text.length + appended.length;
      }
      this.processed = i + 1;
    }
    this.text += appended;
  }
  rawOffset(offset: number): number {
    let low = 0, high = this.starts.length;
    while (low + 1 < high) {
      const middle = (low + high) >>> 1;
      if (this.starts[middle]![0] <= offset) low = middle; else high = middle;
    }
    const [normalized, raw] = this.starts[low]!;
    if (offset === normalized) return raw;
    // Groups end at line starts except EOF; the latter maps to all remaining raw input.
    return offset === this.text.length ? this.raw.length : raw + offset - normalized;
  }
}

function decisive(line: string): boolean {
  const match = /^( *)(\S)/.exec(line);
  return Boolean(match && (match[1]!.length >= 4 || !/[#>*+\-=_`~<|["'(\d]/.test(match[2]!)));
}

/** `source` without its unfinished last line. */
const completeLines = (source: string): string => source.slice(0, source.lastIndexOf('\n') + 1);

function hasFenceClose(source: string, completeEnd = source.length): boolean {
  const opening = parseMarkdownFenceOpener(source);
  if (!opening) return false;
  const pattern = markdownFenceClosePattern(opening);
  return pattern.test(completeLines(source.slice(opening.end, completeEnd)));
}

const HTML_VOID_TAGS = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|basefont|bgsound|frame|keygen|param)$/;
const HTML_RAW_TEXT_TAGS = /^(?:script|style|textarea|title|xmp|iframe|noembed|noframes|noscript|plaintext)$/;
const HTML_TAG_OPEN_RE = /<\/?([a-z][\w:-]*)/yi;

function ownDefinition(value: MarkdownDefinition): MarkdownDefinition {
  return {
    href: typeof value.href === 'string' ? ownText(value.href) : value.href,
    title: typeof value.title === 'string' ? ownText(value.title) : value.title,
  };
}

function cloneDefinitions(source: Definitions): Definitions {
  const copy = Object.create(null) as Definitions;
  for (const [label, value] of Object.entries(source)) {
    copy[ownText(label)] = ownDefinition(value);
  }
  return copy;
}

function definitionsEqual(left: Definitions, right: Definitions): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  for (let index = 0; index < leftKeys.length; index++) {
    const key = leftKeys[index]!;
    if (!Object.hasOwn(right, key)) return false;
    const a = left[key]!;
    const b = right[key]!;
    if (a.href !== b.href || (a.title ?? null) !== (b.title ?? null)) return false;
  }
  return true;
}

function headingsEqual(left: readonly MarkdownHeadingItem[], right: readonly MarkdownHeadingItem[]): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index++) {
    const a = left[index]!;
    const b = right[index]!;
    if (a.id !== b.id || a.label !== b.label || a.level !== b.level) return false;
  }
  return true;
}

/** @internal A conservative HTML tokenizer used before sanitizing independently-rendered groups. */
export function markdownHtmlBalanced(html: string): boolean {
  const stack: string[] = [];
  let cursor = 0;
  while (cursor < html.length) {
    const raw = stack.at(-1);
    if (raw && HTML_RAW_TEXT_TAGS.test(raw)) {
      if (raw === 'plaintext') return false;
      const closing = new RegExp(`</${raw}(?=[\\s>])`, 'ig');
      closing.lastIndex = cursor;
      const match = closing.exec(html);
      if (!match) return false;
      cursor = match.index;
    } else {
      cursor = html.indexOf('<', cursor);
      if (cursor < 0) break;
    }
    if (html.startsWith('<!--', cursor)) {
      const end = html.indexOf('-->', cursor + 4);
      if (end < 0) return false;
      cursor = end + 3;
      continue;
    }
    const next = html[cursor + 1];
    if (next === '!' || next === '?') {
      const end = html.indexOf('>', cursor + 2);
      if (end < 0) return false;
      cursor = end + 1;
      continue;
    }
    HTML_TAG_OPEN_RE.lastIndex = cursor;
    const tag = HTML_TAG_OPEN_RE.exec(html);
    if (!tag) { cursor++; continue; }
    const name = tag[1]!.toLowerCase();
    let quote = '', end = cursor + tag[0].length;
    for (; end < html.length; end++) {
      const character = html[end]!;
      if (quote) { if (character === quote) quote = ''; }
      else if (character === '"' || character === '\x27') quote = character;
      else if (character === '>') break;
    }
    if (end === html.length) return false;
    if (html[cursor + 1] === '/') {
      const index = stack.lastIndexOf(name);
      if (index >= 0) stack.splice(index, 1);
    } else if (!HTML_VOID_TAGS.test(name) && !(html[end - 1] === '/' && (stack.includes('svg') || stack.includes('math') || name === 'svg' || name === 'math'))) stack.push(name);
    cursor = end + 1;
  }
  return stack.length === 0;
}

function definitionHeld(source: string, tokenize?: (source: string) => MarkdownLexToken | undefined): boolean {
  const opener = /^ {0,3}\[(?!\s*\])(?:\\[\s\S]|[^[\]\\])+\]: *(?:\n[ \t]*)?(?:[^<\s][^\s]*|<.*?>)(?: +(?:\n[ \t]*)?| *\n[ \t]*)(["'(])/.exec(source);
  if (!opener) return false;
  const token = tokenize?.(source);
  if (token && token.title != null) return false;
  const complete = source.slice(opener[0].length, source.lastIndexOf('\n') + 1);
  return opener[1] === '"' ? !/(^|[^\\])"/.test(complete)
    : opener[1] === '(' ? !/[()]/.test(complete) : !/'|\n\n/.test(complete);
}

/** A bounded, append-aware document session. Only immutable groups enter its public block list. */
export class MarkdownProgressiveSession {
  readonly blocks: MarkdownProgressiveBlock[] = [];
  readonly stats: MarkdownProgressiveStats = { frames: 0, lexedUnits: 0, committedUnits: 0, groupRenders: 0, recomputes: 0, stalls: 0, highlightDispatches: 0 };
  private normalized: NormalizedSource;
  private changedFrom: number | undefined;
  private projectionFrom = 0;
  private readonly projectedRecords: MarkdownCodeBlockRecord[] = [];
  private readonly projectedHeadings: MarkdownHeadingItem[] = [];
  private readonly recordEnds: number[] = [];
  private readonly headingEnds: number[] = [];
  private changed(index: number): void {
    this.changedFrom = Math.min(this.changedFrom ?? index, index);
    this.projectionFrom = Math.min(this.projectionFrom, index);
  }
  takeChangedFrom(): number | undefined { const index = this.changedFrom; this.changedFrom = undefined; return index; }
  private project(): void {
    if (this.projectionFrom === Infinity) return;
    const start = this.projectionFrom;
    this.projectedRecords.length = this.recordEnds[start - 1] ?? 0;
    this.projectedHeadings.length = this.headingEnds[start - 1] ?? 0;
    for (let index = start; index < this.blocks.length; index++) {
      const block = this.blocks[index]!;
      this.projectedRecords.push(...block.codeBlocks); this.projectedHeadings.push(...block.headings);
      this.recordEnds[index] = this.projectedRecords.length; this.headingEnds[index] = this.projectedHeadings.length;
    }
    this.recordEnds.length = this.headingEnds.length = this.blocks.length;
    this.projectionFrom = Infinity;
  }
  recordOffset(index: number): number { this.project(); return this.recordEnds[index - 1] ?? 0; }
  private committedEnd = 0;
  private definitions: Definitions = Object.create(null) as Definitions;
  private committedDefinitions: Definitions = Object.create(null) as Definitions;
  private definitionChanges = 0;
  private deferredDefinitions = false;
  private plan: Candidate[] = [];
  private planIndex = 0;
  private lastLexEnd = -1;
  private lastLexStart = -1;
  private lastLexSize = 0;
  private lastCompleteEnd = -1;
  private lastDecisive = false;
  private fenceScan?: { start: number; end: number; closed: boolean };
  private hintsEnabled = true;
  private waitForInput = false;
  private frozen = false;
  private eof = false;
  private recomputeFrom?: number;
  private propagatingSlug = false;
  private propagatingState = false;
  private slugger = new Slugger();
  private sluggerDirty = false;
  private readonly invalidated = new Set<number>();
  private readonly highlightQueue = new Map<string, PendingHighlight>();
  private readonly memo = new Map<string, { result: MarkdownProgressiveRender; slugger: Slugger }>();
  private readonly replayEnds: readonly number[];
  private lastPreview?: { source: string; start: number; links: Definitions; result: MarkdownPreview };

  constructor(private readonly options: MarkdownProgressiveOptions, replay?: readonly MarkdownProgressiveBlock[]) {
    this.normalized = new NormalizedSource(options.tabSize);
    this.replayEnds = replay?.map((block) => block.end) ?? [];
  }
  private suspendedSource?: string;
  /** Drops transient scan buffers after final rendering; retained blocks support stable re-entry. */
  suspend(): void {
    this.suspendedSource = this.source;
    this.normalized = new NormalizedSource(this.options.tabSize);
    this.plan = []; this.planIndex = 0; this.memo.clear(); this.highlightQueue.clear();
    this.fenceScan = undefined;
    this.lastPreview = undefined;
    this.lastLexEnd = this.lastCompleteEnd = -1;
  }
  private restoreSource(): void {
    if (this.suspendedSource === undefined) return;
    const source = this.suspendedSource; this.suspendedSource = undefined;
    this.normalized.append(source, this.eof);
  }
  get source(): string { return this.suspendedSource ?? this.normalized.raw; }
  get end(): number { return this.committedEnd; }
  get failed(): boolean { return this.frozen; }
  get isComplete(): boolean {
    return (
      !this.frozen &&
      this.eof &&
      this.recomputeFrom === undefined &&
      this.planIndex >= this.plan.length &&
      (this.suspendedSource !== undefined || this.committedEnd === this.normalized.text.length)
    );
  }
  get hadMathFallback(): boolean { return this.blocks.some((block) => block.hadMathFallback); }
  get hasDefinitions(): boolean { return Object.keys(this.definitions).length > 0; }
  get hasHeldMarkup(): boolean { return this.memo.size > 0; }
  get records(): MarkdownCodeBlockRecord[] { this.project(); return this.projectedRecords; }
  get headings(): MarkdownHeadingItem[] { this.project(); return this.projectedHeadings; }
  get pending(): boolean { return !this.frozen && (!this.waitForInput && this.planIndex < this.plan.length || this.recomputeFrom !== undefined || this.highlightQueue.size > 0); }

  private ensureSlugger(upTo = this.blocks.length): void {
    this.slugger = new Slugger();
    const end = Math.min(upTo, this.blocks.length);
    for (let index = 0; index < end; index++) {
      for (const heading of this.blocks[index]!.headings) this.slugger.slug(heading.label);
    }
    this.sluggerDirty = false;
  }

  private advanceRecompute(index: number): void {
    if (this.propagatingSlug || this.propagatingState) {
      this.recomputeFrom = index + 1 < this.blocks.length ? index + 1 : undefined;
      return;
    }
    let nextInvalidated = Infinity;
    for (const candidate of this.invalidated) {
      if (candidate > index && candidate < this.blocks.length && candidate < nextInvalidated) {
        nextInvalidated = candidate;
      }
    }
    if (nextInvalidated === Infinity) {
      this.recomputeFrom = undefined;
      if (index + 1 < this.blocks.length) this.sluggerDirty = true;
      return;
    }
    for (let cursor = index + 1; cursor < nextInvalidated; cursor++) {
      for (const heading of this.blocks[cursor]!.headings) this.slugger.slug(heading.label);
    }
    this.recomputeFrom = nextInvalidated;
  }

  update(source: string): void {
    this.restoreSource();
    if (source === this.source) return;
    if (!extendsText(source, this.source)) {
      const previousDefinitions = this.definitions;
      let low = 0, high = Math.min(source.length, this.source.length) + 1;
      while (low + 1 < high) {
        const middle = (low + high) >>> 1;
        if (source.slice(0, middle) === this.source.slice(0, middle)) low = middle; else high = middle;
      }
      const keep = this.blocks.findIndex((block) => block.evidenceEnd > low);
      if (keep >= 0) {
        this.blocks.length = keep;
        this.changed(keep);
        for (const index of [...this.invalidated]) if (index >= keep) this.invalidated.delete(index);
        if (this.recomputeFrom !== undefined && this.recomputeFrom >= keep) this.recomputeFrom = undefined;
      }
      this.propagatingSlug = false;
      this.propagatingState = false;
      this.committedEnd = this.blocks.at(-1)?.end ?? 0;
      this.sluggerDirty = true;
      this.normalized = new NormalizedSource(this.options.tabSize);
      this.definitions = Object.create(null) as Definitions;
      this.committedDefinitions = Object.create(null) as Definitions;
      this.definitionChanges = 0;
      this.deferredDefinitions = false;
      this.memo.clear();
      this.lastPreview = undefined;
      this.frozen = false;
      // What was scanned of the former source says nothing about this one, even at the same offsets.
      this.lastLexStart = this.lastLexEnd = this.lastCompleteEnd = -1;
      this.fenceScan = undefined;
      this.normalized.append(source);
      for (const block of this.blocks) for (const [label, value] of Object.entries(block.definitions)) {
        const ownedLabel = ownText(label);
        if (!Object.hasOwn(this.definitions, ownedLabel)) this.definitions[ownedLabel] = ownDefinition(value);
      }
      Object.assign(this.committedDefinitions, this.definitions);
      if (!definitionsEqual(previousDefinitions, this.definitions)) {
        this.blocks.forEach((block, index) => { if (block.mayReference) this.invalidate(index); });
      }
      this.plan = [];
      this.planIndex = 0;
    } else this.normalized.append(source);
    if (this.waitForInput) { this.plan = []; this.planIndex = 0; }
    // Safe candidates already waiting behind a frame budget remain valid after an append.
    // Keeping them also avoids re-lexing a long partial line for each arriving character.
    this.waitForInput = false;
  }

  resume(): void {
    this.restoreSource();
    const eofIndex = this.blocks.findIndex((block) => block.eofOnly);
    if (eofIndex >= 0) {
      this.blocks.length = eofIndex;
      this.changed(eofIndex);
      for (const index of [...this.invalidated]) if (index >= eofIndex) this.invalidated.delete(index);
      if (this.recomputeFrom !== undefined && this.recomputeFrom >= eofIndex) this.recomputeFrom = undefined;
    }
    this.propagatingSlug = false;
    this.propagatingState = false;
    this.committedEnd = this.blocks.at(-1)?.end ?? 0;
    if (eofIndex >= 0) {
      const previousDefinitions = this.definitions;
      const lexer = this.lexer();
      lexer.blockTokens(this.normalized.text.slice(0, this.committedEnd), lexer.tokens);
      this.committedDefinitions = cloneDefinitions(lexer.tokens.links);
      this.definitions = cloneDefinitions(this.committedDefinitions);
      if (!definitionsEqual(previousDefinitions, this.definitions)) {
        this.blocks.forEach((block, index) => { if (block.mayReference) this.invalidate(index); });
      }
    }
    this.sluggerDirty = true;
    this.eof = false;
    this.plan = [];
    this.planIndex = 0;
    this.lastPreview = undefined;
    this.lastLexEnd = this.lastCompleteEnd = -1;
    this.waitForInput = false;
  }

  invalidateHighlights(keys: readonly string[]): void {
    this.lastPreview = undefined;
    const wanted = new Set(keys);
    this.blocks.forEach((block, index) => {
      if (block.pendingKeys.some(({ key }) => wanted.has(key))) this.invalidate(index);
    });
    this.memo.clear();
  }
  invalidateMath(): void {
    this.lastPreview = undefined;
    this.blocks.forEach((block, index) => { if (block.hadMathFallback) this.invalidate(index); });
    this.memo.clear();
  }
  private invalidate(index: number): void {
    this.invalidated.add(index);
    this.recomputeFrom = Math.min(this.recomputeFrom ?? index, index);
    this.sluggerDirty = true;
  }
  nextHighlight(): PendingHighlight | undefined {
    const entry = this.highlightQueue.entries().next().value as [string, PendingHighlight] | undefined;
    if (!entry) return undefined;
    this.highlightQueue.delete(entry[0]);
    this.stats.highlightDispatches++;
    return entry[1];
  }
  drainHighlights(): PendingHighlight[] {
    if (this.highlightQueue.size === 0) return [];
    const pending = [...this.highlightQueue.values()];
    this.highlightQueue.clear();
    this.stats.highlightDispatches += pending.length;
    return pending;
  }

  private lexer() {
    return new this.options.parser.Lexer({ ...this.options.parser.defaults, gfm: this.options.gfm, async: false });
  }

  private preparePlan(eof: boolean): void {
    const source = this.normalized.text;
    const start = this.committedEnd;
    if (start !== this.lastLexStart) {
      this.lastLexStart = start;
      this.lastLexEnd = start;
      this.lastLexSize = 0;
      this.lastCompleteEnd = -1;
      this.fenceScan = undefined;
    }
    const completeEnd = this.normalized.completeEnd;
    const partial = source.slice(completeEnd);
    const isDecisive = decisive(partial);
    const end = eof || isDecisive ? source.length : completeEnd;
    const size = end - start;
    if (!eof && completeEnd === this.lastCompleteEnd && isDecisive === this.lastDecisive) return;
    const delta = source.slice(Math.max(start, this.lastLexEnd));
    const hint = this.hintsEnabled && /\n[ \t]*\n(?![*+-](?:\s|$)|\d{1,9}[.)](?:\s|$))[^\s]/.test(delta);
    const tail = source.slice(start, end);
    const opening = parseMarkdownFenceOpener(tail);
    let justClosed = false;
    if (opening) {
      if (this.fenceScan?.start !== start) this.fenceScan = { start, end: start + opening.end, closed: false };
      const scan = this.fenceScan;
      const pattern = markdownFenceClosePattern(opening);
      if (!scan.closed && completeEnd > scan.end) {
        scan.closed = pattern.test(completeLines(source.slice(scan.end, completeEnd)));
        justClosed = scan.closed;
        scan.end = completeEnd;
      }
      if (!eof && this.lastLexEnd >= start + opening.end && !scan.closed) {
        this.lastCompleteEnd = completeEnd;
        this.lastDecisive = isDecisive;
        return;
      }
    }
    if (!eof && !justClosed && size > 2_048 && size < this.lastLexSize * 1.25 && size - this.lastLexSize < 16_384 && !hint) return;
    this.lastCompleteEnd = completeEnd;
    this.lastDecisive = isDecisive;
    this.lastLexEnd = end;
    this.lastLexSize = size;
    this.stats.lexedUnits += tail.length;
    const lexer = this.lexer();
    lexer.blockTokens(tail, lexer.tokens);
    const tokens = lexer.tokens;
    const tokenEnds: number[] = [];
    let offset = 0;
    for (const token of tokens) {
      while (!tail.startsWith(token.raw, offset)) {
        const duplicate = lexer.options.tokenizer?.def?.(tail.slice(offset));
        if (duplicate?.raw && typeof duplicate['tag'] === 'string' && lexer.tokens.links[duplicate['tag']]) offset += duplicate.raw.length;
        else { this.stats.stalls++; return; }
      }
      offset += token.raw.length;
      tokenEnds.push(offset);
    }
    let last = tokens.length - 1;
    while (last >= 0 && tokens[last]!.type === 'space') last--;
    const plan: Candidate[] = [];
    let groupStart = start;
    let definitionBoundary: number | undefined;
    for (let index = 0; index <= last; index++) {
      const token = tokens[index]!;
      if (token.type === 'space') continue;
      const tokenEnd = tokenEnds[index]!;
      let after = index + 1;
      while (after < tokens.length && tokens[after]!.type === 'space') after++;
      const followed = after < tokens.length;
      const rawStart = tokenEnd - token.raw.length;
      const onCompleteLine = start + tokenEnd <= completeEnd;
      let closed = onCompleteLine && (token.type === 'heading' || token.type === 'hr' || token.type === 'code' && hasFenceClose(token.raw));
      if (!closed && /^(?:paragraph|table|blockquote|def|html)$/.test(token.type)) {
        const htmlOpen = token.type === 'html' && /^ {0,3}(?:<(?:script|pre|style|textarea)[\s>]|<!--|<\?|<![A-Z]|<!\[CDATA\[)/i.test(token.raw);
        const nextStart = tail[tokenEnd - 1] === '\n' ? tokenEnd : tail.indexOf('\n', tokenEnd) + 1;
        const nextEnd = nextStart > 0 ? tail.indexOf('\n', nextStart) : -1;
        closed = !htmlOpen && nextEnd >= 0 && /^[\t ]*$/.test(tail.slice(nextStart, nextEnd));
      }
      const held = !eof && tail.length - rawStart < MARKDOWN_PROGRESSIVE_HOLD_MAX && definitionHeld(tail.slice(rawStart), lexer.options.tokenizer?.def?.bind(lexer.options.tokenizer));
      if (held) { definitionBoundary = rawStart; break; }
      if (!eof && !followed && !closed) break;
      const groupEnd = start + (after > index + 1 ? tokenEnds[after - 1]! : tokenEnd);
      plan.push({ start: groupStart, end: groupEnd, evidenceEnd: closed ? groupEnd : start + (tokenEnds[after] ?? tail.length), eofOnly: !followed && !closed });
      groupStart = groupEnd;
    }
    if (eof && groupStart < source.length) plan.push({ start: groupStart, end: source.length, evidenceEnd: source.length, eofOnly: true });
    // Definitions in the unsettled suffix are provisional: a title may begin on its next line.
    // Only a definition inside a committed group wins permanently over later duplicates.
    let links = tokens.links;
    if (definitionBoundary !== undefined && !eof) {
      const prefixLexer = this.lexer();
      prefixLexer.blockTokens(tail.slice(0, definitionBoundary), prefixLexer.tokens);
      links = prefixLexer.tokens.links;
    }
    const linkEntries = Object.entries(links);
    let nextLinks: Definitions;
    if (linkEntries.length === 0) {
      nextLinks = this.committedDefinitions;
    } else {
      nextLinks = cloneDefinitions(this.committedDefinitions);
      for (const [label, value] of linkEntries) {
        const ownedLabel = ownText(label);
        if (!Object.hasOwn(nextLinks, ownedLabel)) nextLinks[ownedLabel] = ownDefinition(value);
      }
    }
    if (!definitionsEqual(nextLinks, this.definitions)) {
      this.definitions = nextLinks === this.committedDefinitions ? cloneDefinitions(this.committedDefinitions) : nextLinks;
      this.memo.clear();
      this.definitionChanges++;
      if (eof || this.definitionChanges <= MARKDOWN_PROGRESSIVE_REF_RECOMPUTE_MAX) {
        this.blocks.forEach((block, index) => { if (block.mayReference) this.invalidate(index); });
      } else this.deferredDefinitions = true;
    }
    this.plan = plan;
    this.planIndex = 0;
    this.hintsEnabled = !hint || plan.length > 0;
  }

  step(eof = false, unlimited = false, untilEnd = Infinity): void {
    this.restoreSource();
    if (this.frozen) return;
    this.stats.frames++;
    if (eof) {
      this.eof = true;
      this.lastPreview = undefined;
      this.normalized.append(this.source, true);
      this.plan = [];
      this.planIndex = 0;
      this.lastCompleteEnd = -1;
      if (this.deferredDefinitions) this.blocks.forEach((block, index) => { if (block.mayReference) this.invalidate(index); });
    }
    const limit = eof || unlimited ? Infinity : MARKDOWN_PROGRESSIVE_GROUP_RENDERS_PER_FRAME;
    let rendered = 0, committed = 0;
    try {
      if (this.planIndex >= this.plan.length) this.preparePlan(eof);
      if (this.sluggerDirty) {
        // An edit can truncate the committed groups after a recompute was queued behind them.
        this.ensureSlugger(Math.min(this.recomputeFrom ?? this.blocks.length, this.blocks.length));
      }
      while (this.recomputeFrom !== undefined && rendered < limit) {
        const index = this.recomputeFrom;
        const old = this.blocks[index]!;
        const previous = this.blocks[index - 1];
        const state = previous?.state ?? { inLink: false, inRawBlock: false };
        const slugger = this.slugger;
        let changedSlug = false;
        let replay: Slugger | undefined;
        if (old.headings.length > 0) {
          replay = slugger.clone();
          for (const heading of old.headings) if (replay.slug(heading.label) !== heading.id) changedSlug = true;
        }
        const changedState = old.seedState.inLink !== state.inLink || old.seedState.inRawBlock !== state.inRawBlock;
        if (!this.invalidated.delete(index) && !changedSlug && !changedState) {
          if (replay) this.slugger = replay;
          this.advanceRecompute(index);
          continue;
        }
        const prefix = this.recordOffset(index);
        const result = this.options.render(ownText(this.normalized.text.slice(old.start, old.end)), this.rawSlice(old.start, old.end), this.definitions, state, slugger, prefix);
        const { rawHtml: _rawHtml, pendingKeys, ...retained } = result;
        this.blocks[index] = { ...old, ...retained, pendingKeys: pendingKeys.map(({ key }) => ({ key })), seedState: { ...state } };
        if (!headingsEqual(old.headings, retained.headings)) this.propagatingSlug = true;
        if (old.state.inLink !== retained.state.inLink || old.state.inRawBlock !== retained.state.inRawBlock) {
          this.propagatingState = true;
        }
        this.changed(index);
        rendered++;
        this.stats.groupRenders++;
        this.stats.recomputes++;
        this.advanceRecompute(index);
      }
      if (this.recomputeFrom === undefined) {
        this.propagatingSlug = false;
        this.propagatingState = false;
        if (this.sluggerDirty && this.planIndex < this.plan.length) this.ensureSlugger(this.blocks.length);
      }
      while (this.planIndex < this.plan.length && rendered < limit && this.committedEnd < untilEnd) {
        if (this.blocks.length >= MARKDOWN_PROGRESSIVE_BLOCK_MAX) { this.frozen = true; break; }
        const first = this.plan[this.planIndex]!;
        let lastIndex = this.planIndex;
        const replayEnd = this.replayEnds[this.blocks.length];
        while (lastIndex + 1 < this.plan.length) {
          const next = this.plan[lastIndex + 1]!;
          if (replayEnd !== undefined ? next.end > replayEnd : next.end - first.start > MARKDOWN_PROGRESSIVE_GROUP_TARGET) break;
          lastIndex++;
        }
        let finished = false;
        while (lastIndex < this.plan.length && rendered < limit) {
          const last = this.plan[lastIndex]!;
          const source = ownText(this.normalized.text.slice(first.start, last.end));
          if (!eof && !unlimited && committed > 0 && committed + source.length > MARKDOWN_PROGRESSIVE_COMMIT_MAX) return;
          const previous = this.blocks.at(-1);
          const state = previous?.state ?? { inLink: false, inRawBlock: false };
          const sluggerBefore = this.slugger;
          const key = `${first.start}:${last.end}`;
          let cached = this.memo.get(key);
          if (!cached) {
            const slugger = sluggerBefore.clone();
            const result = this.options.render(source, this.rawSlice(first.start, last.end), this.definitions, state, slugger, this.records.length);
            cached = { result, slugger };
            this.memo.set(key, cached);
            rendered++;
            this.stats.groupRenders++;
          }
          const balanced = markdownHtmlBalanced(cached.result.rawHtml);
          if (!eof && !balanced && source.length < MARKDOWN_PROGRESSIVE_HOLD_MAX) { lastIndex++; continue; }
          const { rawHtml: _rawHtml, pendingKeys, ...retained } = cached.result;
          const block: MarkdownProgressiveBlock = {
            ...retained, pendingKeys: pendingKeys.map(({ key }) => ({ key })), definitions: Object.create(null) as Definitions,
            mayReference: source.includes('['), start: first.start, end: last.end,
            evidenceEnd: this.normalized.rawOffset(Math.max(...this.plan.slice(this.planIndex, lastIndex + 1).map(candidate => candidate.evidenceEnd))),
            eofOnly: this.plan.slice(this.planIndex, lastIndex + 1).some((candidate) => candidate.eofOnly),
            balanced, seedState: { ...state },
          };
          this.changed(this.blocks.length);
          this.blocks.push(block);
          this.slugger = cached.slugger;
          // Only held candidates need a memo. Committed groups retain their HTML and heading
          // ledger, so keeping a full slug snapshot for every group would grow quadratically.
          this.memo.clear();
          // Every CommonMark reference link definition contains `]:`; skip the extra lex pass when absent.
          if (source.includes(']:')) {
            const definitionLexer = this.lexer();
            definitionLexer.blockTokens(source, definitionLexer.tokens);
            this.stats.lexedUnits += source.length;
            block.definitions = cloneDefinitions(definitionLexer.tokens.links);
            for (const [label, value] of Object.entries(block.definitions)) {
              if (!Object.hasOwn(this.committedDefinitions, label)) this.committedDefinitions[label] = value;
            }
          }
          this.committedEnd = last.end;
          if (this.lastPreview && this.lastPreview.start !== this.committedEnd) this.lastPreview = undefined;
          committed += source.length;
          this.stats.committedUnits += source.length;
          for (const pending of pendingKeys) if (pending.code.length <= MARKDOWN_PROGRESSIVE_HIGHLIGHT_MAX) this.highlightQueue.set(pending.key, pending);
          this.planIndex = lastIndex + 1;
          if (this.planIndex === this.plan.length) this.lastCompleteEnd = -1;
          this.waitForInput = false;
          finished = true;
          break;
        }
        if (!finished) { this.waitForInput = lastIndex >= this.plan.length; break; }
      }
    } catch { this.frozen = true; }
  }

  private rawSlice(start: number, end: number): string {
    return ownText(this.source.slice(this.normalized.rawOffset(start), this.normalized.rawOffset(end)));
  }

  /** Renders the unsettled end from the source `complete` makes of it. `undefined` when it can only
   *  show as text: the parser failed, or settled groups are still waiting for a later frame. */
  preview(complete: (source: string) => string): MarkdownPreview | undefined {
    if (this.frozen || this.eof || !this.waitForInput && this.planIndex < this.plan.length) return undefined;
    const source = complete(this.normalized.text.slice(this.committedEnd));
    const last = this.lastPreview;
    // Chunks that only add held-back markup leave the completed source, and so its render, as it was.
    if (last?.source === source && last.start === this.committedEnd && last.links === this.definitions) return last.result;
    if (!source.trim()) return { html: '', codeBlocks: [] };
    const state = this.blocks.at(-1)?.state ?? { inLink: false, inRawBlock: false };
    if (this.sluggerDirty) this.ensureSlugger(this.blocks.length);
    try {
      const ownedSource = ownText(source);
      const result = this.options.render(ownedSource, ownedSource, this.definitions, state, this.slugger.clone(), this.records.length, true);
      this.lastPreview = { source: ownedSource, start: this.committedEnd, links: this.definitions, result };
      return result;
    } catch { return undefined; }
  }

  /** Reads the still open fence that shows `code` with the tabs it was written with. A line whose
   *  expansion differs, for example because the fence is indented, keeps the shown spaces. */
  openFenceSource(code: string): () => string {
    const { source } = this;
    const start = this.normalized.rawOffset(this.committedEnd);
    const { tabSize } = this.options;
    return () => {
      const lines = source.slice(start).split(/\r\n?|\n/).slice(1);
      return code.split('\n').map((line, index) => {
        let raw = lines[index] ?? line;
        // An indented fence takes up to three spaces off each line.
        for (let cut = 0; cut < 3 && raw[0] === ' ' && normalizeMarkdownLeadingTabs(raw, tabSize) !== line; cut++) raw = raw.slice(1);
        return normalizeMarkdownLeadingTabs(raw, tabSize) === line ? raw : line;
      }).join('\n');
    };
  }

  get tail(): MarkdownTail | null {
    const tail = this.normalized.text.slice(this.committedEnd);
    if (!tail || this.eof) return null;
    const opening = !this.frozen && parseMarkdownFenceOpener(tail);
    let closed = false;
    if (opening) {
      if (this.fenceScan?.start === this.committedEnd) {
        closed = this.fenceScan.closed || (
          this.normalized.completeEnd > this.fenceScan.end &&
          markdownFenceClosePattern(opening).test(
            completeLines(this.normalized.text.slice(this.fenceScan.end, this.normalized.completeEnd)),
          )
        );
      } else {
        closed = hasFenceClose(tail);
      }
    }
    if (opening && !closed) {
      let text = tail.slice(opening.end);
      if (opening.indent) text = text.replace(new RegExp(`^ {0,${opening.indent}}`, 'gm'), '');
      // A last line of nothing but fence characters is most likely the closing fence, still arriving.
      const last = text.lastIndexOf('\n') + 1;
      if ((opening.char === '`' ? /^ {0,3}`+$/ : /^ {0,3}~+$/).test(text.slice(last))) text = text.slice(0, last);
      return { kind: 'open-fence', text, language: opening.info.trim().split(/\s+/)[0]! };
    }
    const text = this.normalized.text.slice(this.committedEnd, Math.max(this.committedEnd, this.normalized.displayEnd));
    return text ? { kind: 'text', text } : null;
  }
}
