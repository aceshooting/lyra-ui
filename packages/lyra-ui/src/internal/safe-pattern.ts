// The schema validator of lyra-gen carries the same file, and a test there compares the two.

/** A compiled pattern whose cost stays proportional to the text it is tested against. */
export interface SafePattern {
  /** The same pattern for the native engine. Its own methods may backtrack without bound. */
  readonly native: RegExp;
  test(text: string): boolean;
}

type Matches = (character: string) => boolean;
type AssertionKind = '^' | '$' | 'b' | 'B';
type PatternNode =
  | { readonly kind: 'character'; readonly matches: Matches }
  | { readonly kind: 'assertion'; readonly assertion: AssertionKind }
  | { readonly kind: 'sequence'; readonly items: readonly PatternNode[] }
  | { readonly kind: 'choice'; readonly options: readonly PatternNode[] }
  | { readonly kind: 'repeat'; readonly item: PatternNode; readonly min: number; readonly max: number };
type Instruction =
  | { readonly op: 'character'; readonly matches: Matches }
  | { readonly op: 'assertion'; readonly assertion: AssertionKind }
  | { readonly op: 'jump'; targets: readonly number[] }
  | { readonly op: 'accept' };

const MAX_PATTERN_LENGTH = 512;
const MAX_INSTRUCTIONS = 2_048;
/** A bounded quantifier with more choices than this counts as an open-ended one. */
const FEW_CHOICES = 8;
/** Open-ended quantifiers in one sequence that native backtracking may combine. */
const MAX_OPEN_QUANTIFIERS = 2;

/** The pattern needs the native engine: a lookaround, a modifier group, or too many copies. */
class NotLinear extends Error {}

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

/** Matches one character natively, so classes, properties and escapes keep their exact meaning. */
function characterMatcher(atom: string): Matches {
  if (!/^[\\[.]/.test(atom)) return (character) => character === atom;
  const native = new RegExp(`^${atom}$`, 'u');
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

/** Parses a pattern the native `u` constructor has already accepted. */
function parse(source: string): PatternNode {
  let index = 0;
  const parseChoice = (): PatternNode => {
    const options = [parseSequence()];
    while (source[index] === '|') {
      index += 1;
      options.push(parseSequence());
    }
    return options.length === 1 ? options[0]! : { kind: 'choice', options };
  };
  const parseSequence = (): PatternNode => {
    const items: PatternNode[] = [];
    while (index < source.length && source[index] !== '|' && source[index] !== ')') {
      let item = parseAtom();
      const quantifier = readQuantifier(source, index);
      if (quantifier) {
        index = quantifier.end;
        item = { kind: 'repeat', item, min: quantifier.min, max: quantifier.max };
      }
      items.push(item);
    }
    return items.length === 1 ? items[0]! : { kind: 'sequence', items };
  };
  const parseAtom = (): PatternNode => {
    const start = index;
    const character = source[index]!;
    if (character === '(') {
      const opening = /^\((?:\?:|\?<[^=!>][^>]*>)?(?!\?)/.exec(source.slice(index));
      if (!opening) throw new NotLinear();
      index += opening[0].length;
      const group = parseChoice();
      index += 1;
      return group;
    }
    if (character === '^' || character === '$') {
      index += 1;
      return { kind: 'assertion', assertion: character };
    }
    if (character === '\\') {
      const escaped = source[index + 1];
      index = escapeEnd(source, index);
      if (escaped === 'b' || escaped === 'B') return { kind: 'assertion', assertion: escaped };
    } else if (character === '[') {
      index = classEnd(source, index);
    } else {
      index += String.fromCodePoint(source.codePointAt(index)!).length;
    }
    return { kind: 'character', matches: characterMatcher(source.slice(start, index)) };
  };
  return parseChoice();
}

/** Lays the tree out as instructions; counted repeats become copies. */
function compile(root: PatternNode): readonly Instruction[] {
  const program: Instruction[] = [];
  let work = 0;
  const spend = (): void => {
    work += 1;
    if (work > MAX_INSTRUCTIONS) throw new NotLinear();
  };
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
      program.push({ op: 'assertion', assertion: node.assertion });
    } else if (node.kind === 'sequence') {
      node.items.forEach(emit);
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
  emit(root);
  program.push({ op: 'accept' });
  return program;
}

const isWord = (character: string | undefined): boolean => character !== undefined && /^\w$/.test(character);

/** Follows every alternative at once, so each character visits each instruction at most once. */
function run(program: readonly Instruction[], text: string): boolean {
  const characters = Array.from(text);
  const visited = new Uint32Array(program.length);
  let active: number[] = [];
  for (let position = 0; position <= characters.length; position += 1) {
    const step = position + 1;
    // The pattern may begin at every position, as an unanchored native test does.
    const stack = [...active, 0];
    active = [];
    while (stack.length > 0) {
      const at = stack.pop()!;
      if (visited[at] === step) continue;
      visited[at] = step;
      const instruction = program[at]!;
      if (instruction.op === 'accept') return true;
      if (instruction.op === 'jump') {
        for (const target of instruction.targets) stack.push(target);
      } else if (instruction.op === 'character') {
        if (position < characters.length && instruction.matches(characters[position]!)) active.push(at + 1);
      } else {
        const boundary = isWord(characters[position - 1]) !== isWord(characters[position]);
        const holds = instruction.assertion === '^' ? position === 0
          : instruction.assertion === '$' ? position === characters.length
            : instruction.assertion === 'b' ? boundary : !boundary;
        if (holds) stack.push(at + 1);
      }
    }
  }
  return false;
}

/**
 * Whether native backtracking stays affordable: no repeated group holds a choice of its own, at any
 * depth, and few open-ended quantifiers follow one another. A lookaround is left as soon as it
 * matches, so its quantifiers do not combine with those around it.
 */
function backtracksLittle(source: string): boolean {
  interface Group { choice: boolean; open: number; readonly lookaround: boolean }
  const stack: Group[] = [];
  let group: Group = { choice: false, open: 0, lookaround: false };
  for (let index = 0; index < source.length;) {
    const character = source[index]!;
    let closed: Group | undefined;
    if (character === '(') {
      stack.push(group);
      group = { choice: false, open: 0, lookaround: /^\(\?<?[=!]/.test(source.slice(index, index + 4)) };
      const opening = /^\((?:\?(?:<?[=!]|<[^>]*>|[a-z-]*:))?/.exec(source.slice(index))!;
      index += opening[0].length;
      continue;
    }
    if (character === ')') {
      closed = group;
      group = stack.pop()!;
      if (closed.open > MAX_OPEN_QUANTIFIERS) return false;
      if (!closed.lookaround) {
        group.choice ||= closed.choice;
        group.open += closed.open;
      }
      index += 1;
    } else if (character === '|') {
      group.choice = true;
      index += 1;
      continue;
    } else {
      index = character === '\\' ? escapeEnd(source, index) : character === '[' ? classEnd(source, index) : index + 1;
    }
    const quantifier = readQuantifier(source, index);
    if (!quantifier) continue;
    index = quantifier.end;
    if (closed?.choice && quantifier.max > 1) return false;
    if (quantifier.max > quantifier.min) group.choice = true;
    if (quantifier.max - quantifier.min > FEW_CHOICES) group.open += 1;
  }
  return group.open <= MAX_OPEN_QUANTIFIERS;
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
 * the exponential cost native backtracking can reach. Ordinary patterns run on a linear matcher.
 * Lookarounds and very large counts need the native engine and are admitted only where it cannot
 * backtrack far. Returns `null` for a malformed or overlong pattern, a backreference, and any pattern
 * neither engine can run cheaply. `whole` makes the pattern match the complete text.
 */
export function compileSafePattern(pattern: unknown, whole = false): SafePattern | null {
  if (typeof pattern !== 'string' || pattern.length > MAX_PATTERN_LENGTH) return null;
  const source = whole ? `^(?:${pattern})$` : pattern;
  let native: RegExp;
  try {
    native = new RegExp(source, 'u');
  } catch {
    return null;
  }
  if (hasBackreference(source)) return null;
  try {
    const program = compile(parse(source));
    return { native, test: (text) => run(program, text) };
  } catch (error) {
    if (!(error instanceof NotLinear)) throw error;
    return backtracksLittle(source) ? { native, test: native.test.bind(native) } : null;
  }
}
