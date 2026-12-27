// The schema validator of lyra-gen carries the same file, and a test there compares the two.

/** A compiled pattern whose cost stays proportional to the text it is tested against. */
export interface SafePattern {
  /** The same pattern for the native engine. Its own methods may backtrack without bound. */
  readonly native: RegExp;
  test(text: string): boolean;
  /** For each UTF-16 offset of the text and its end, 1 where a match begins. */
  starts(text: string): Uint8Array;
}

type Matches = (character: string) => boolean;
/** Decides an assertion from the characters around a position; `undefined` is an end of the text. */
type Holds = (before: string | undefined, after: string | undefined) => boolean;
interface Lookaround { readonly kind: 'lookaround'; readonly body: PatternNode; readonly ahead: boolean; readonly negative: boolean }
type PatternNode =
  | { readonly kind: 'character'; readonly matches: Matches }
  | { readonly kind: 'assertion'; readonly holds: Holds }
  | Lookaround
  | { readonly kind: 'sequence'; readonly items: readonly PatternNode[] }
  | { readonly kind: 'choice'; readonly options: readonly PatternNode[] }
  | { readonly kind: 'repeat'; readonly item: PatternNode; readonly min: number; readonly max: number };
type Instruction =
  | { readonly op: 'character'; readonly matches: Matches }
  | { readonly op: 'count'; readonly matches: Matches; readonly min: number; readonly max: number }
  | { readonly op: 'assertion'; readonly holds: Holds }
  | { readonly op: 'lookaround'; readonly index: number }
  | { readonly op: 'jump'; targets: readonly number[] }
  | { readonly op: 'accept' };
type Program = readonly Instruction[];
interface LookaroundProgram { readonly program: Program; readonly ahead: boolean; readonly negative: boolean }
interface Compiled {
  readonly main: Program;
  /** Inner lookarounds precede the ones that contain them. */
  readonly lookarounds: readonly LookaroundProgram[];
}
interface Flags { readonly i: boolean; readonly m: boolean; readonly s: boolean }

const MAX_PATTERN_LENGTH = 512;
/** Bounds the instructions of a pattern and its lookarounds together, and so the work per character. */
const MAX_INSTRUCTIONS = 2_048;
/** The share of that bound one counter takes, because it remembers positions of the text. */
const COUNTER_COST = 32;

/** The pattern needs more instructions than the matcher may spend on each character. */
class TooLarge extends Error {}

/** The end index of the escape that starts at `index`, as the `u` flag reads it. */
function escapeEnd(source: string, index: number): number {
  const rest = source.slice(index);
  const long = /^\\(?:u\{[^}]*\}|u[dD][89abAB][\da-fA-F]{2}\\u[dD][c-fC-F][\da-fA-F]{2}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|[pP]\{[^}]*\}|c[a-zA-Z])/.exec(rest);
  return index + (long ? long[0].length : 2);
}

function classEnd(source: string, index: number): number {
  let end = index + 1;
  while (source[end] !== ']') end = source[end] === '\\' ? escapeEnd(source, end) : end + 1;
  return end + 1;
}

interface Quantifier {
  readonly min: number;
  readonly max: number;
  readonly end: number;
}

function readQuantifier(source: string, index: number): Quantifier | null {
  const match = /^(?:([*+?])|\{(\d+)(?:(,)(\d*))?\})\??/.exec(source.slice(index, index + 64));
  if (!match) return null;
  const end = index + match[0].length;
  if (match[1]) return { min: match[1] === '+' ? 1 : 0, max: match[1] === '?' ? 1 : Number.POSITIVE_INFINITY, end };
  const min = Number(match[2]);
  return { min, max: !match[3] ? min : match[4] ? Number(match[4]) : Number.POSITIVE_INFINITY, end };
}

const isWord = (character: string | undefined): boolean => character !== undefined && /^\w$/.test(character);
const isWordIgnoringCase = (character: string | undefined): boolean => character !== undefined && /^\w$/iu.test(character);
const isLineEnd = (character: string | undefined): boolean => character !== undefined && /^[\n\r\u2028\u2029]$/.test(character);

/** Matches one character natively, so classes, properties and escapes keep their exact meaning. */
function characterMatcher(atom: string, flags: Flags): Matches {
  if (!flags.i && !/^[\\[.]/.test(atom)) return (character) => character === atom;
  const native = new RegExp(`^${atom}$`, `u${flags.i ? 'i' : ''}${flags.s ? 's' : ''}`);
  // The copies of a counted atom share this matcher and ask about the same character one after another.
  let last: string | undefined;
  let matched = false;
  return (character) => {
    if (character !== last) {
      last = character;
      matched = native.test(character);
    }
    return matched;
  };
}

function assertion(token: string, flags: Flags): Holds {
  if (token === '^') return (before) => before === undefined || (flags.m && isLineEnd(before));
  if (token === '$') return (_before, after) => after === undefined || (flags.m && isLineEnd(after));
  const word = flags.i ? isWordIgnoringCase : isWord;
  return (before, after) => (word(before) !== word(after)) === (token === 'b');
}

/** Parses a pattern the native `u` constructor has already accepted. */
function parse(source: string, ignoreCase: boolean): PatternNode {
  let index = 0;
  const parseChoice = (flags: Flags): PatternNode => {
    const options = [parseSequence(flags)];
    while (source[index] === '|') {
      index += 1;
      options.push(parseSequence(flags));
    }
    return options.length === 1 ? options[0]! : { kind: 'choice', options };
  };
  const parseSequence = (flags: Flags): PatternNode => {
    const items: PatternNode[] = [];
    while (index < source.length && source[index] !== '|' && source[index] !== ')') {
      let item = parseAtom(flags);
      const quantifier = readQuantifier(source, index);
      if (quantifier) {
        index = quantifier.end;
        item = { kind: 'repeat', item, min: quantifier.min, max: quantifier.max };
      }
      items.push(item);
    }
    return items.length === 1 ? items[0]! : { kind: 'sequence', items };
  };
  const parseGroup = (flags: Flags): PatternNode => {
    const [opening, look, added = '', removed = ''] =
      /^\((?:\?(?:(<?[=!])|<[^>]*>|([ims]*)(?:-([ims]*))?:))?/.exec(source.slice(index))!;
    index += opening.length;
    const flag = (name: keyof Flags): boolean => added.includes(name) || (flags[name] && !removed.includes(name));
    const body = parseChoice({ i: flag('i'), m: flag('m'), s: flag('s') });
    index += 1;
    return look ? { kind: 'lookaround', body, ahead: look.length === 1, negative: look.endsWith('!') } : body;
  };
  const parseAtom = (flags: Flags): PatternNode => {
    const start = index;
    const character = source[index]!;
    if (character === '(') return parseGroup(flags);
    if (character === '^' || character === '$') {
      index += 1;
      return { kind: 'assertion', holds: assertion(character, flags) };
    }
    if (character === '\\') {
      const escaped = source[index + 1]!;
      index = escapeEnd(source, index);
      if (escaped === 'b' || escaped === 'B') return { kind: 'assertion', holds: assertion(escaped, flags) };
    } else if (character === '[') {
      index = classEnd(source, index);
    } else {
      index += String.fromCodePoint(source.codePointAt(index)!).length;
    }
    return { kind: 'character', matches: characterMatcher(source.slice(start, index), flags) };
  };
  return parseChoice({ i: ignoreCase, m: false, s: false });
}

/** Lays the tree out as instructions; counted repeats become copies, or a counter for one character. */
function compile(root: PatternNode, readBackward = false): Compiled {
  const lookarounds: LookaroundProgram[] = [];
  const known = new Map<Lookaround, number>();
  let work = 0;
  const spend = (cost = 1): void => {
    work += cost;
    if (work > MAX_INSTRUCTIONS) throw new TooLarge();
  };
  /** `backward` lays the pattern out to be read from the end of the text to its start. */
  const layOut = (tree: PatternNode, backward: boolean): Program => {
    const program: Instruction[] = [];
    const jump = (): { op: 'jump'; targets: readonly number[] } => {
      spend();
      const instruction = { op: 'jump' as const, targets: [] as readonly number[] };
      program.push(instruction);
      return instruction;
    };
    const emit = (node: PatternNode): void => {
      spend();
      if (node.kind === 'character') {
        program.push({ op: 'character', matches: node.matches });
      } else if (node.kind === 'assertion') {
        program.push({ op: 'assertion', holds: node.holds });
      } else if (node.kind === 'lookaround') {
        let index = known.get(node);
        if (index === undefined) {
          // A lookahead holds where its text begins, so it is read backward and ends there.
          const inner = layOut(node.body, node.ahead);
          index = lookarounds.push({ program: inner, ahead: node.ahead, negative: node.negative }) - 1;
          known.set(node, index);
        }
        program.push({ op: 'lookaround', index });
      } else if (node.kind === 'sequence') {
        (backward ? [...node.items].reverse() : node.items).forEach(emit);
      } else if (node.kind === 'choice') {
        const enter = jump();
        const starts: number[] = [];
        const exits = node.options.map((option) => {
          starts.push(program.length);
          emit(option);
          return jump();
        });
        enter.targets = starts;
        for (const exit of exits) exit.targets = [program.length];
      } else if (node.item.kind === 'character' && (node.max === Number.POSITIVE_INFINITY ? node.min : node.max) > COUNTER_COST) {
        spend(COUNTER_COST);
        program.push({ op: 'count', matches: node.item.matches, min: node.min, max: node.max });
      } else {
        for (let count = 0; count < node.min; count += 1) emit(node.item);
        if (node.max === Number.POSITIVE_INFINITY) {
          const start = program.length;
          const loop = jump();
          emit(node.item);
          jump().targets = [start];
          loop.targets = [start + 1, program.length];
          return;
        }
        const skips: (() => void)[] = [];
        for (let count = node.min; count < node.max; count += 1) {
          const skip = jump();
          const next = program.length;
          skips.push(() => { skip.targets = [next, program.length]; });
          emit(node.item);
        }
        for (const close of skips) close();
      }
    };
    emit(tree);
    program.push({ op: 'accept' });
    return program;
  };
  return { main: layOut(root, readBackward), lookarounds };
}

/** The positions where the runs of a counter that are still going began, oldest first. */
interface Runs { readonly starts: number[]; first: number }

/**
 * Follows every alternative at once, so each character visits each instruction at most once. The
 * pattern may begin at every position, as an unanchored native test does. Reports each position
 * where a match ends to `accept`, which returns whether to stop there.
 */
function scan(
  program: Program,
  characters: readonly string[],
  lookarounds: readonly Uint8Array[],
  backward: boolean,
  accept: (position: number) => boolean,
): void {
  const { length } = characters;
  const visited = new Uint32Array(program.length);
  const counters = new Map<number, Runs>();
  let active: number[] = [];
  for (let step = 0; step <= length; step += 1) {
    const position = backward ? length - step : step;
    const before = characters[position - 1];
    const after = characters[position];
    const next = backward ? before : after;
    const stack = [...active, 0];
    active = [];
    while (stack.length > 0) {
      const at = stack.pop()!;
      if (visited[at] === step + 1) continue;
      visited[at] = step + 1;
      const instruction = program[at]!;
      if (instruction.op === 'accept') {
        if (accept(position)) return;
      } else if (instruction.op === 'jump') {
        for (const target of instruction.targets) stack.push(target);
      } else if (instruction.op === 'character') {
        if (next !== undefined && instruction.matches(next)) active.push(at + 1);
      } else if (instruction.op === 'count') {
        const runs = counters.get(at);
        if (!runs) counters.set(at, { starts: [step], first: 0 });
        // Without an upper bound the oldest run reaches every count first.
        else if (instruction.max !== Number.POSITIVE_INFINITY) runs.starts.push(step);
        if (instruction.min === 0) stack.push(at + 1);
      } else if (instruction.op === 'assertion' ? instruction.holds(before, after) : lookarounds[instruction.index]![position] === 1) {
        stack.push(at + 1);
      }
    }
    for (const [at, runs] of counters) {
      const { matches, min, max } = program[at] as Extract<Instruction, { op: 'count' }>;
      if (step + 1 - runs.starts[runs.first]! > max) runs.first += 1;
      if (next === undefined || !matches(next) || runs.first === runs.starts.length) counters.delete(at);
      else if (step + 1 - runs.starts[runs.first]! >= min) active.push(at + 1);
    }
  }
}

/** Decides each lookaround for all positions in one pass, inner ones first. */
function decide(lookarounds: readonly LookaroundProgram[], characters: readonly string[]): readonly Uint8Array[] {
  const decided: Uint8Array[] = [];
  for (const { program, ahead, negative } of lookarounds) {
    const holds = new Uint8Array(characters.length + 1).fill(negative ? 1 : 0);
    scan(program, characters, decided, ahead, (position) => {
      holds[position] = negative ? 0 : 1;
      return false;
    });
    decided.push(holds);
  }
  return decided;
}

function run({ main, lookarounds }: Compiled, text: string): boolean {
  const characters = Array.from(text);
  let found = false;
  scan(main, characters, decide(lookarounds, characters), false, () => { found = true; return true; });
  return found;
}

/** Reads the pattern from the end of the text, so it ends where a match begins. */
function matchStarts({ main, lookarounds }: Compiled, text: string): Uint8Array {
  const characters = Array.from(text);
  const offsets = [0];
  for (const character of characters) offsets.push(offsets.at(-1)! + character.length);
  const starts = new Uint8Array(text.length + 1);
  scan(main, characters, decide(lookarounds, characters), true, (position) => {
    starts[offsets[position]!] = 1;
    return false;
  });
  return starts;
}

/** Whether the pattern refers back to a group, which no linear engine can match. */
function hasBackreference(source: string): boolean {
  for (let index = 0; index < source.length;) {
    if (source[index] === '[') index = classEnd(source, index);
    else if (source[index] !== '\\') index += 1;
    else if (/[1-9k]/.test(source[index + 1]!)) return true;
    else index = escapeEnd(source, index);
  }
  return false;
}

/**
 * Compiles an untrusted pattern, read with the `u` flag and searched for anywhere in the text, without
 * the exponential cost native backtracking can reach: every accepted pattern runs on a linear matcher.
 * Returns `null` for a malformed or overlong pattern, a backreference, and a pattern whose counted
 * groups are too large for that matcher. `whole` makes the pattern match the complete text.
 * `ignoreCase` adds the `i` flag.
 */
export function compileSafePattern(pattern: unknown, whole = false, ignoreCase = false): SafePattern | null {
  if (typeof pattern !== 'string' || pattern.length > MAX_PATTERN_LENGTH) return null;
  const source = whole ? `^(?:${pattern})$` : pattern;
  let native: RegExp;
  try {
    native = new RegExp(source, ignoreCase ? 'iu' : 'u');
  } catch {
    return null;
  }
  if (hasBackreference(source)) return null;
  try {
    const root = parse(source, ignoreCase);
    const program = compile(root);
    let backward: Compiled | undefined;
    return {
      native,
      test: (text) => run(program, text),
      starts: (text) => matchStarts(backward ??= compile(root, true), text),
    };
  } catch (error) {
    if (!(error instanceof TooLarge)) throw error;
    return null;
  }
}
