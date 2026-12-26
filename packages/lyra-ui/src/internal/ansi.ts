import { sanitizeCssColor } from './safe-css.js';

/** Default color tokens applied by {@link ansiSegmentStyle} when an ANSI segment omits foreground or background colors. */
export interface AnsiSegmentStyleDefaults {
  /** Default foreground color when no ANSI foreground is set (defaults to `'inherit'`). */
  readonly fg?: string;
  /** Foreground color used when inverted (`SGR 7`) without an ANSI background (defaults to `'var(--lr-color-surface)'`). */
  readonly inverseFg?: string;
  /** Background color used when inverted (`SGR 7`) without an ANSI foreground (defaults to `fg` if not `'inherit'`, else `'var(--lr-color-text)'`). */
  readonly inverseBg?: string;
}

/** Converts parsed ANSI styles into CSSOM-safe inline declarations, sanitizing colors and handling SGR inverse. */
export function ansiSegmentStyle(
  styles: AnsiStyles,
  defaults: AnsiSegmentStyleDefaults = {},
): Record<string, string> {
  const fg = sanitizeCssColor(styles.fg);
  const bg = sanitizeCssColor(styles.bg);
  const defaultFg = defaults.fg ?? 'inherit';
  const inverseFg = defaults.inverseFg ?? 'var(--lr-color-surface)';
  const inverseBg = defaults.inverseBg ?? (defaultFg === 'inherit' ? 'var(--lr-color-text)' : defaultFg);
  return {
    'font-weight': styles.bold ? 'bold' : 'normal',
    opacity: styles.dim ? '0.7' : '1',
    'font-style': styles.italic ? 'italic' : 'normal',
    'text-decoration': styles.underline ? 'underline' : 'none',
    color: styles.inverse ? (bg ?? inverseFg) : (fg ?? defaultFg),
    'background-color': styles.inverse ? (fg ?? inverseBg) : (bg ?? 'transparent'),
  };
}

/**
 * Dependency-free ANSI/SGR (`CSI … m`) parser for rendering streamed console/terminal output as
 * styled text segments — shared by any component that needs to turn raw ANSI-colored text into
 * styled segments, rather than re-implementing this per consumer. Handles SGR color/style codes
 * and erase-in-line (`CSI K`); other CSI finals, OSC/DCS/SOS/PM/APC strings, and two- or three-byte
 * escapes such as `ESC ( B` or `ESC 7` are stripped and never interpreted. A string ends at BEL or ST
 * (`ESC \`), is aborted by CAN or SUB, and is cut short by any other ESC, which starts a new
 * sequence, so a string that never terminates cannot swallow the output after it.
 * Cursor/line-buffer control characters (`\r`/`\b`/`\t`/`\n`) are deliberately out of scope here —
 * they are a terminal-emulation concern owned by the consuming component, not this parser.
 */

export interface AnsiStyles {
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  inverse: boolean;
  /** A CSS color value: `var(--lr-terminal-color-*)` for the 16 named colors (including the
   *  16-named subset of 256-color mode), or a literal `rgb()` for 256-color indices 16-255 and
   *  truecolor. These colors are driven by arbitrary terminal output content, not the design-token
   *  palette, so a literal CSS color value here is intentional rather than a hardcoded default. */
  fg?: string;
  bg?: string;
}

/** @internal */
export interface AnsiSegment {
  text: string;
  styles: AnsiStyles;
  /** A terminal line erase operation at this position in the stream (no visible text). */
  eraseLine?: 0 | 1 | 2;
}

export interface AnsiParser {
  /** Feeds `chunk` through the parser, returning ordered text and erase-in-line segments. A partial
   *  escape sequence at the end of `chunk` is buffered internally and completed by a later `push()`
   *  call rather than emitted as literal text. An unterminated sequence longer than the bounded
   *  carry ceiling is dropped so later output resumes from a clean parser boundary. */
  push(chunk: string): AnsiSegment[];
  /** Clears style state and any buffered partial sequence — call alongside a full scrollback reset. */
  reset(): void;
}

const RESET_STYLES: AnsiStyles = {
  bold: false,
  dim: false,
  italic: false,
  underline: false,
  inverse: false,
};

const ANSI_16_VAR_NAMES = [
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'bright-black',
  'bright-red',
  'bright-green',
  'bright-yellow',
  'bright-blue',
  'bright-magenta',
  'bright-cyan',
  'bright-white',
] as const;

function ansiVar(index: number): string {
  return `var(--lr-terminal-color-${ANSI_16_VAR_NAMES[index]})`;
}

/** SGR 40-47/100-107 read a SEPARATE token set from SGR 30-37/90-97. The two roles are solved
 *  against opposite references — foregrounds against the terminal panel, backgrounds against the
 *  default text that lands on them — because one set cannot satisfy both: once the foregrounds were
 *  solved to be legible on a light panel they were all dark, and `ESC[41m` painted a near-black red
 *  behind near-black default text. See scripts/generate-terminal-palette.mjs. */
function ansiBgVar(index: number): string {
  return `var(--lr-terminal-bg-${ANSI_16_VAR_NAMES[index]})`;
}

const FG_VARS: Record<number, string> = {};
const BG_VARS: Record<number, string> = {};
for (let i = 0; i < 8; i++) {
  FG_VARS[30 + i] = ansiVar(i);
  FG_VARS[90 + i] = ansiVar(8 + i);
  BG_VARS[40 + i] = ansiBgVar(i);
  BG_VARS[100 + i] = ansiBgVar(8 + i);
}

const CUBE_LEVELS = [0, 95, 135, 175, 215, 255];

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(255, Math.max(0, Math.round(n)));
}

/** xterm 256-color palette: 0-15 resolve to the same 16 named/retheme-able vars as the base SGR
 *  codes (so an extended-color sequence picking "red" still retheme with the palette) — through the
 *  ROLE-matching set, so `ESC[48;5;1m` gets the background red rather than the foreground one;
 *  16-231 are the 6x6x6 color cube; 232-255 are the grayscale ramp. */
function ansi256ToColor(n: number, role: 'fg' | 'bg' = 'fg'): string {
  const named = role === 'bg' ? ansiBgVar : ansiVar;
  if (!Number.isInteger(n) || n < 0) return named(0);
  if (n < 16) return named(n);
  if (n <= 231) {
    const i = n - 16;
    const r = CUBE_LEVELS[Math.floor(i / 36) % 6];
    const g = CUBE_LEVELS[Math.floor(i / 6) % 6];
    const b = CUBE_LEVELS[i % 6];
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (n <= 255) {
    const v = 8 + (n - 232) * 10;
    return `rgb(${v}, ${v}, ${v})`;
  }
  return named(0);
}

const CAN = 0x18;
const SUB = 0x1a;

/** A control sequence's parameter (0x30-0x3F) and intermediate (0x20-0x2F) bytes. */
function isCsiBody(code: number): boolean {
  return code >= 0x20 && code <= 0x3f;
}

function isCsiFinal(code: number): boolean {
  return code >= 0x40 && code <= 0x7e;
}

/** ESC P (DCS), ESC X (SOS), ESC ] (OSC), ESC ^ (PM) and ESC _ (APC) open a string. */
function opensStringSequence(code: number): boolean {
  return code === 0x50 || code === 0x58 || code === 0x5d || code === 0x5e || code === 0x5f;
}

/** BEL ends a string and CAN or SUB aborts it, each consumed with the string. An ESC ends it as well
 *  but is never consumed with it: `ESC \` (ST) is stripped as a lone escape and any other ESC starts
 *  a new sequence. */
function endsStringSequence(code: number): boolean {
  return code === 0x07 || code === CAN || code === SUB;
}

/** ANSI control sequences are small; this generous ceiling prevents a truncated OSC/CSI from
 * retaining and repeatedly rescanning an unbounded streamed suffix, and prevents a terminated
 * sequence from allocating or interpreting an unbounded payload. */
const MAX_ANSI_SEQUENCE_LENGTH = 4_096;
/** SGR needs at most five adjacent parameters for one supported extended-color operation. A
 * generous total ceiling keeps parsing work and retained arrays constant without narrowing real
 * terminal styling. Sequences above the ceiling are ignored atomically. */
const MAX_SGR_PARAMETERS = 64;

function parseSgrParameters(input: string, start: number, end: number): number[] | null {
  if (start === end) return [0];

  const params: number[] = [];
  let value = 0;
  let hasTokenContent = false;
  let valid = true;

  for (let index = start; index <= end; index++) {
    const code = index === end ? 0x3b : input.charCodeAt(index);
    if (code >= 0x30 && code <= 0x39) {
      hasTokenContent = true;
      const digit = code - 0x30;
      if (valid && value <= Math.floor((Number.MAX_SAFE_INTEGER - digit) / 10)) value = value * 10 + digit;
      else valid = false;
      continue;
    }

    if (code !== 0x3b) {
      hasTokenContent = true;
      valid = false;
      continue;
    }

    if (params.length >= MAX_SGR_PARAMETERS) return null;
    params.push(hasTokenContent ? (valid ? value : Number.NaN) : 0);
    value = 0;
    hasTokenContent = false;
    valid = true;
  }

  return params;
}

export function createAnsiParser(): AnsiParser {
  let styles: AnsiStyles = { ...RESET_STYLES };
  /** A partial escape sequence (starting at its ESC byte) left over from a previous `push()` whose
   *  terminator hadn't arrived yet. */
  let carry = '';
  /** Once an incomplete sequence crosses the carry ceiling, retain only its grammar state and
   *  discard through its terminator. A fresh ESC resynchronizes parsing so a later independent
   *  sequence is not swallowed when the hostile sequence never terminates. */
  let discarding: 'csi' | 'string' | null = null;

  function applySgr(params: number[]): void {
    const list = params.length === 0 ? [0] : params;
    let i = 0;
    while (i < list.length) {
      const p = list[i]!; // safe: i < list.length (loop condition)
      if (p === 0) styles = { ...RESET_STYLES };
      else if (p === 1) styles = { ...styles, bold: true };
      else if (p === 2) styles = { ...styles, dim: true };
      else if (p === 3) styles = { ...styles, italic: true };
      else if (p === 4) styles = { ...styles, underline: true };
      else if (p === 7) styles = { ...styles, inverse: true };
      else if (p === 22) styles = { ...styles, bold: false, dim: false };
      else if (p === 23) styles = { ...styles, italic: false };
      else if (p === 24) styles = { ...styles, underline: false };
      else if (p === 27) styles = { ...styles, inverse: false };
      else if (p === 39) styles = { ...styles, fg: undefined };
      else if (p === 49) styles = { ...styles, bg: undefined };
      else if (FG_VARS[p] !== undefined) styles = { ...styles, fg: FG_VARS[p] };
      else if (BG_VARS[p] !== undefined) styles = { ...styles, bg: BG_VARS[p] };
      else if (p === 38 || p === 48) {
        const isFg = p === 38;
        const mode = list[i + 1];
        const idx = list[i + 2];
        if (mode === 5 && idx !== undefined) {
          const color = ansi256ToColor(idx, isFg ? 'fg' : 'bg');
          styles = isFg ? { ...styles, fg: color } : { ...styles, bg: color };
          i += 2;
        } else if (mode === 2) {
          const r = list[i + 2];
          const g = list[i + 3];
          const b = list[i + 4];
          if (r !== undefined && g !== undefined && b !== undefined) {
            const color = `rgb(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)})`;
            styles = isFg ? { ...styles, fg: color } : { ...styles, bg: color };
            i += 4;
          }
        }
        // An unrecognized extended-color mode (anything other than 5 or 2) is left unapplied and
        // simply falls through to the next param, same as any other unrecognized SGR code below.
      }
      // Any other numeric param (e.g. blink, unsupported codes) has no mapped style and is skipped.
      i++;
    }
  }

  function push(chunk: string): AnsiSegment[] {
    const input = carry + chunk;
    carry = '';
    const segments: AnsiSegment[] = [];
    let textStart = 0;
    let i = 0;

    if (discarding !== null) {
      while (i < input.length) {
        const code = input.charCodeAt(i);
        if (discarding === 'csi' && !isCsiBody(code)) {
          // The final byte (or a CAN/SUB cancel) ends the discarded sequence; any other byte outside
          // its grammar -- a fresh ESC, a control, text -- abandons it and is parsed afresh.
          discarding = null;
          if (isCsiFinal(code) || code === CAN || code === SUB) i++;
          break;
        }
        if (discarding === 'string' && endsStringSequence(code)) {
          discarding = null;
          i++;
          break;
        }
        if (code === 0x1b) {
          // An ESC ends a discarded string without belonging to it: it is parsed afresh, which
          // strips `ESC \` (ST) whole and starts a new sequence otherwise. This also lets a bare
          // trailing ESC become the normal one-byte carry, so an ST split across chunks still
          // resolves, rather than retaining hostile content.
          discarding = null;
          break;
        }
        i++;
      }
      if (discarding !== null) return segments;
      textStart = i;
    }

    while (i < input.length) {
      if (input.charCodeAt(i) !== 0x1b) {
        i++;
        continue;
      }
      if (i > textStart) segments.push({ text: input.slice(textStart, i), styles });

      if (i + 1 >= input.length) {
        // ESC is the last byte of this chunk -- which sequence (if any) it starts isn't knowable
        // until the next push(), so buffer it rather than dropping it as an unrecognized
        // sequence (matches the incomplete-sequence buffering below).
        carry = input.slice(i);
        return segments;
      }
      const next = input.charCodeAt(i + 1);
      if (next === 0x5b) {
        let j = i + 2;
        let overlong = false;
        while (j < input.length && isCsiBody(input.charCodeAt(j))) {
          j++;
          if (j - i + 1 > MAX_ANSI_SEQUENCE_LENGTH) overlong = true;
        }
        if (j >= input.length) {
          if (overlong || input.length - i > MAX_ANSI_SEQUENCE_LENGTH) discarding = 'csi';
          else carry = input.slice(i);
          return segments;
        }
        const final = input.charCodeAt(j);
        if (!isCsiFinal(final)) {
          // A byte outside the control-sequence grammar abandons it (ECMA-48): the partial
          // sequence is dropped -- with a CAN/SUB cancel -- and a new ESC, a control or text after
          // it is parsed normally instead of being swallowed up to some later letter.
          i = final === CAN || final === SUB ? j + 1 : j;
          textStart = i;
          continue;
        }
        overlong ||= j - i + 1 > MAX_ANSI_SEQUENCE_LENGTH;
        if (!overlong && (final === 0x6d || final === 0x4b)) {
          const params = parseSgrParameters(input, i + 2, j);
          if (params !== null) {
            if (final === 0x6d) applySgr(params);
            else {
              const mode = params[0];
              if (params.length === 1 && (mode === 0 || mode === 1 || mode === 2)) {
                segments.push({ text: '', styles, eraseLine: mode });
              }
            }
          }
        }
        // Other CSI final bytes (cursor move, scroll, ...) are stripped without being
        // interpreted -- the consuming component owns cursor/line-buffer control on its own.
        i = j + 1;
        textStart = i;
        continue;
      }

      if (opensStringSequence(next)) {
        // OSC, DCS, SOS, PM and APC payloads (titles, sixel or kitty graphics, multiplexer
        // passthrough) are never interpreted. BEL ends one and CAN or SUB aborts it. An ESC ends
        // it too but stays unconsumed, so it is parsed afresh below: `ESC \` (ST) is stripped whole
        // and any other ESC starts a new sequence instead of vanishing into the payload.
        let j = i + 2;
        let terminated = false;
        while (j < input.length) {
          const code = input.charCodeAt(j);
          if (code === 0x1b) {
            terminated = true;
            break;
          }
          j++;
          if (endsStringSequence(code)) {
            terminated = true;
            break;
          }
        }
        if (!terminated) {
          if (input.length - i > MAX_ANSI_SEQUENCE_LENGTH) discarding = 'string';
          else carry = input.slice(i);
          return segments;
        }
        i = j;
        textStart = i;
        continue;
      }

      if (next >= 0x20 && next <= 0x7e) {
        // Intermediate bytes (0x20-0x2F) then one final byte (0x30-0x7E): nF escapes such as the
        // charset selection `ESC ( B` in `tput sgr0`, and two-byte escapes such as `ESC 7`,
        // `ESC =`, `ESC M`, `ESC c` and a lone ST `ESC \`. All are stripped whole.
        let j = i + 1;
        while (j < input.length && input.charCodeAt(j) >= 0x20 && input.charCodeAt(j) <= 0x2f) j++;
        if (j >= input.length && input.length - i <= MAX_ANSI_SEQUENCE_LENGTH) {
          carry = input.slice(i);
          return segments;
        }
        const final = j < input.length ? input.charCodeAt(j) : 0;
        // Without a final byte the intermediates are dropped and the breaking byte parsed afresh.
        i = final >= 0x30 && final <= 0x7e ? j + 1 : j;
        textStart = i;
        continue;
      }

      // An ESC followed by a control, DEL or non-ASCII character starts no sequence -- drop just
      // the ESC byte and resume scanning plain text right after it.
      i += 1;
      textStart = i;
    }

    if (textStart < input.length) segments.push({ text: input.slice(textStart), styles });
    return segments;
  }

  function reset(): void {
    styles = { ...RESET_STYLES };
    carry = '';
    discarding = null;
  }

  return { push, reset };
}
