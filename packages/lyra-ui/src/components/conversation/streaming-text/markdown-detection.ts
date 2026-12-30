import { extendsText } from '../../../internal/text-prefix.js';

/**
 * Lightweight, deliberately-imperfect signals that the currently-displayed
 * text contains Markdown syntax worth routing through the composed Markdown
 * renderer rather than a plain `white-space: pre-wrap` node. Checked in order against
 * the whole string; the first match short-circuits. None of these need to be
 * airtight -- a false positive just renders ordinary prose through
 * Markdown mode (which renders plain prose fine); a false negative just
 * renders literal `**`/backticks/etc. as plain text until more of the stream
 * arrives.
 * @internal
 */
export const APPEND_MONOTONIC_MARKDOWN_PATTERNS: readonly RegExp[] = [
  /^ {0,3}#{1,6}\s+\S/m, // ATX heading: "# Heading"
  /```/, // fenced code block
  /\*\*[^*\n]+\*\*/, // **bold**
  /`[^`\n]+`/, // inline code
  /^ {0,3}[-*+]\s+\S/m, // bullet list item
  /^ {0,3}\d+\.\s+\S/m, // numbered list item
  /\[[^\]]+\]\([^)\s]+\)/, // [text](url)
  /^ {0,3}>\s?\S/m, // blockquote
];

// The trailing boundary may be the current end of a stream. Appending a
// word character can therefore invalidate a prior match (`_x_` -> `_x_a`).
/** @internal */
export const BOUNDARY_SENSITIVE_MARKDOWN_PATTERNS: readonly RegExp[] = [
  /(?:^|[^\w])_[^_\n]+_(?:[^\w]|$)/, // _italic_
];

const MARKDOWN_PATTERNS: readonly RegExp[] = [
  ...APPEND_MONOTONIC_MARKDOWN_PATTERNS,
  ...BOUNDARY_SENSITIVE_MARKDOWN_PATTERNS,
];

/** Runs {@link APPEND_MONOTONIC_MARKDOWN_PATTERNS}/{@link BOUNDARY_SENSITIVE_MARKDOWN_PATTERNS}
 *  against `text`, used whenever `contentMode` is left unset (auto-detect). Exported so the
 *  heuristic is directly testable without going through either variant's render cycle. */
export function looksLikeMarkdown(text: string): boolean {
  if (!text) return false;
  return MARKDOWN_PATTERNS.some((pattern) => pattern.test(text));
}

type CharacterTest = (character: string) => boolean;
type Atom = readonly [CharacterTest, number, number];
type SignalStart = 'any' | 'line' | 'boundary';
const character = (value: string): CharacterTest => input => input === value;
const space: CharacterTest = input => /\s/.test(input);
const nonspace: CharacterTest = input => !space(input);
const atom = (test: CharacterTest, min = 1, max = min): Atom => [test, min, max];
const LINE_BREAK = /[\n\r\u2028\u2029]/;
const WORD = /\w/;

/**
 * Small finite-state matchers retain delimiter state without retaining or rescanning a suffix.
 * Every signal has at most a dozen states, so its active set is a bitmask and each state's
 * epsilon closure is precomputed: stepping one character allocates nothing.
 */
class MarkdownSignal {
  private readonly edges: Array<Array<readonly [CharacterTest, number]>> = [[]];
  private readonly closures: readonly number[];
  readonly accepting: number;
  constructor(atoms: readonly Atom[], readonly start: SignalStart = 'any') {
    const epsilon: number[][] = [[]];
    const addState = (): number => {
      this.edges.push([]);
      epsilon.push([]);
      return this.edges.length - 1;
    };
    let current = 0;
    for (const [test, min, max] of atoms) {
      for (let index = 0; index < min; index++) {
        const next = addState();
        this.edges[current]!.push([test, next]);
        current = next;
      }
      if (max === Infinity) this.edges[current]!.push([test, current]);
      else for (let index = min; index < max; index++) {
        const next = addState();
        this.edges[current]!.push([test, next]);
        epsilon[current]!.push(next);
        current = next;
      }
    }
    this.closures = epsilon.map((_, state) => {
      let mask = 0;
      const pending = [state];
      while (pending.length > 0) {
        const next = pending.pop()!;
        if (mask & (1 << next)) continue;
        mask |= 1 << next;
        pending.push(...epsilon[next]!);
      }
      return mask;
    });
    this.accepting = 1 << (this.edges.length - 1);
  }
  step(current: number, input: string, lineStart: boolean, wordBoundary: boolean): number {
    if (this.start === 'any' || (this.start === 'line' ? lineStart : wordBoundary)) current |= this.closures[0]!;
    let next = 0;
    for (let state = 0; current !== 0; state++, current >>>= 1) {
      if ((current & 1) === 0) continue;
      for (const [test, target] of this.edges[state]!) {
        if ((next & (1 << target)) === 0 && test(input)) next |= this.closures[target]!;
      }
    }
    return next;
  }
}
function markdownSignals(): MarkdownSignal[] {
  const indent = atom(character(' '), 0, 3);
  const whitespace = atom(space, 1, Infinity);
  return [
    new MarkdownSignal([indent, atom(character('#'), 1, 6), whitespace, atom(nonspace)], 'line'),
    new MarkdownSignal([atom(character('`'), 3)]),
    new MarkdownSignal([atom(character('*'), 2), atom(c => c !== '*' && c !== '\n', 1, Infinity), atom(character('*'), 2)]),
    new MarkdownSignal([atom(character('`')), atom(c => c !== '`' && c !== '\n', 1, Infinity), atom(character('`'))]),
    new MarkdownSignal([indent, atom(c => /[-*+]/.test(c)), whitespace, atom(nonspace)], 'line'),
    new MarkdownSignal([indent, atom(c => /\d/.test(c), 1, Infinity), atom(character('.')), whitespace, atom(nonspace)], 'line'),
    new MarkdownSignal([atom(character('[')), atom(c => c !== ']', 1, Infinity), atom(character(']')), atom(character('(')), atom(c => c !== ')' && nonspace(c), 1, Infinity), atom(character(')'))]),
    new MarkdownSignal([indent, atom(character('>')), atom(space, 0, 1), atom(nonspace)], 'line'),
    new MarkdownSignal([atom(character('_')), atom(c => c !== '_' && c !== '\n', 1, Infinity), atom(character('_'))], 'boundary'),
  ];
}

// Build the transition tables once, on first use. Only the active state masks vary per reply.
let compiledSignals: readonly MarkdownSignal[] | undefined;

/** Append-only equivalent of looksLikeMarkdown; arbitrary replacements reset the finite state. */
export class IncrementalMarkdownDetector {
  private source = '';
  private readonly signals = compiledSignals ??= markdownSignals();
  private readonly active = new Uint32Array(this.signals.length);
  private permanent = false;
  private boundaryPending = false;
  scannedCodeUnits = 0;
  update(source: string): boolean {
    if (!extendsText(source, this.source)) {
      this.source = '';
      this.active.fill(0);
      this.permanent = false;
      this.boundaryPending = false;
    }
    if (!this.permanent) for (let index = this.source.length; index < source.length; index++) {
      const input = source[index]!; this.scannedCodeUnits++;
      if (this.boundaryPending && !WORD.test(input)) this.permanent = true;
      this.boundaryPending = false;
      const previous = source[index - 1];
      const lineStart = previous === undefined || LINE_BREAK.test(previous);
      const wordBoundary = previous === undefined || !WORD.test(previous);
      for (let signal = 0; signal < this.signals.length; signal++) {
        const matcher = this.signals[signal]!;
        const next = matcher.step(this.active[signal]!, input, lineStart, wordBoundary);
        this.active[signal] = next;
        if ((next & matcher.accepting) === 0) continue;
        if (signal === this.signals.length - 1) this.boundaryPending = true;
        else this.permanent = true;
      }
      if (this.permanent) break;
    }
    this.source = source;
    return this.permanent || this.boundaryPending;
  }
}
