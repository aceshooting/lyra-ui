export interface LyraDiffOp {
  type: 'equal' | 'add' | 'remove';
  text: string;
}

export interface LyraInlineDiffSegment {
  readonly changed: boolean;
  readonly text: string;
}

interface MyersWork {
  steps: number;
  readonly limit: number;
  exceeded: boolean;
}

interface MiddleSnake {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** @internal Lengths of the identical leading and trailing line runs; they never overlap. */
export function commonAffix(oldLines: readonly string[], newLines: readonly string[]): [head: number, tail: number] {
  const shortest = Math.min(oldLines.length, newLines.length);
  let head = 0;
  while (head < shortest && oldLines[head] === newLines[head]) head += 1;
  let tail = 0;
  while (
    tail < shortest - head &&
    oldLines[oldLines.length - 1 - tail] === newLines[newLines.length - 1 - tail]
  ) tail += 1;
  return [head, tail];
}

/**
 * Finds the middle snake for `oldLines[a0..a0+aLen)` vs `newLines[b0..b0+bLen)` using Myers'
 * linear-space bidirectional algorithm (1986, Section 4b). Reverse diagonals are tracked in
 * mirrored `(u, v) = (aLen - x, bLen - y)` coordinates so forward and backward steps are symmetric.
 */
function findMiddleSnake(
  oldLines: readonly string[],
  a0: number,
  aLen: number,
  newLines: readonly string[],
  b0: number,
  bLen: number,
  vf: Int32Array,
  vr: Int32Array,
  work: MyersWork,
): MiddleSnake | null {
  const delta = aLen - bLen;
  const odd = (delta & 1) !== 0;
  const maxD = Math.ceil((aLen + bLen) / 2);
  const offset = maxD + 1;
  vf[offset + 1] = 0;
  vr[offset + 1] = 0;

  // Myers: the two passes always meet by d = maxD, so only a snake or the work limit ends the search.
  for (let d = 0; ; d += 1) {
    work.steps += 2 * d + 1;
    if (work.steps > work.limit) {
      work.exceeded = true;
      return null;
    }

    // Forward pass: maximize x on diagonal k = x - y.
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && vf[offset + k - 1]! < vf[offset + k + 1]!)) {
        x = vf[offset + k + 1]!;
      } else {
        x = vf[offset + k - 1]! + 1;
      }
      let y = x - k;
      const x0 = x;
      const y0 = y;
      while (x < aLen && y < bLen && oldLines[a0 + x] === newLines[b0 + y]) {
        x += 1;
        y += 1;
      }
      vf[offset + k] = x;
      if (odd && x <= aLen && y <= bLen && k >= delta - (d - 1) && k <= delta + (d - 1)) {
        const r = delta - k;
        if (x + vr[offset + r]! >= aLen) {
          return { x0, y0, x1: x, y1: y };
        }
      }
    }

    // Reverse pass: maximize u = aLen - x on reverse diagonal r = u - v = delta - k.
    work.steps += 2 * d + 1;
    if (work.steps > work.limit) {
      work.exceeded = true;
      return null;
    }
    for (let r = -d; r <= d; r += 2) {
      let u: number;
      if (r === -d || (r !== d && vr[offset + r - 1]! < vr[offset + r + 1]!)) {
        u = vr[offset + r + 1]!;
      } else {
        u = vr[offset + r - 1]! + 1;
      }
      let v = u - r;
      const u0 = u;
      const v0 = v;
      while (u < aLen && v < bLen && oldLines[a0 + aLen - 1 - u] === newLines[b0 + bLen - 1 - v]) {
        u += 1;
        v += 1;
      }
      vr[offset + r] = u;
      if (!odd && u <= aLen && v <= bLen && r >= delta - d && r <= delta + d) {
        const k = delta - r;
        if (vf[offset + k]! + u >= aLen) {
          return { x0: aLen - u, y0: bLen - v, x1: aLen - u0, y1: bLen - v0 };
        }
      }
    }
  }
}

function myersRange(
  oldLines: readonly string[],
  a0: number,
  aLen: number,
  newLines: readonly string[],
  b0: number,
  bLen: number,
  vf: Int32Array,
  vr: Int32Array,
  work: MyersWork,
  ops: LyraDiffOp[],
): void {
  if (work.exceeded) return;
  let head = 0;
  const shortest = Math.min(aLen, bLen);
  while (head < shortest && oldLines[a0 + head] === newLines[b0 + head]) head += 1;
  let tail = 0;
  while (
    tail < shortest - head &&
    oldLines[a0 + aLen - 1 - tail] === newLines[b0 + bLen - 1 - tail]
  ) tail += 1;

  for (let i = 0; i < head; i += 1) ops.push({ type: 'equal', text: oldLines[a0 + i]! });

  const midA0 = a0 + head;
  const midB0 = b0 + head;
  const midALen = aLen - head - tail;
  const midBLen = bLen - head - tail;

  if (midALen === 0) {
    for (let i = 0; i < midBLen; i += 1) ops.push({ type: 'add', text: newLines[midB0 + i]! });
  } else if (midBLen === 0) {
    for (let i = 0; i < midALen; i += 1) ops.push({ type: 'remove', text: oldLines[midA0 + i]! });
  } else {
    const snake = findMiddleSnake(oldLines, midA0, midALen, newLines, midB0, midBLen, vf, vr, work);
    if (!snake || work.exceeded) return;
    myersRange(oldLines, midA0, snake.x0, newLines, midB0, snake.y0, vf, vr, work, ops);
    for (let x = snake.x0; x < snake.x1; x += 1) {
      ops.push({ type: 'equal', text: oldLines[midA0 + x]! });
    }
    myersRange(
      oldLines,
      midA0 + snake.x1,
      midALen - snake.x1,
      newLines,
      midB0 + snake.y1,
      midBLen - snake.y1,
      vf,
      vr,
      work,
      ops,
    );
  }

  for (let i = tail; i > 0; i -= 1) ops.push({ type: 'equal', text: oldLines[a0 + aLen - i]! });
}

/** Canonicalizes each contiguous non-equal hunk so all removes precede all adds in relative order. */
function normalizeChangeBlocks(ops: LyraDiffOp[]): void {
  let i = 0;
  while (i < ops.length) {
    if (ops[i]!.type === 'equal') {
      i += 1;
      continue;
    }
    const start = i;
    let sawAdd = false;
    let outOfOrder = false;
    while (i < ops.length && ops[i]!.type !== 'equal') {
      if (ops[i]!.type === 'add') sawAdd = true;
      else if (sawAdd) outOfOrder = true;
      i += 1;
    }
    if (!outOfOrder) continue;
    const removes: LyraDiffOp[] = [];
    const adds: LyraDiffOp[] = [];
    for (let j = start; j < i; j += 1) {
      const op = ops[j]!;
      if (op.type === 'remove') removes.push(op);
      else adds.push(op);
    }
    let write = start;
    for (const op of removes) ops[write++] = op;
    for (const op of adds) ops[write++] = op;
  }
}

/** Threshold above which `computeLineDiffBounded` interns lines to integer IDs and strips unshared lines. */
const INTERN_DIFF_THRESHOLD = 64;

/**
 * Bidirectional Myers middle snake over interned `Int32Array` line IDs (exact same recurrence as
 * `findMiddleSnake`, avoiding JS string equality checks in the inner diagonal loop).
 */
function findMiddleSnakeInt(
  oldIds: Int32Array,
  a0: number,
  aLen: number,
  newIds: Int32Array,
  b0: number,
  bLen: number,
  vf: Int32Array,
  vr: Int32Array,
  work: MyersWork,
): MiddleSnake | null {
  const delta = aLen - bLen;
  const odd = (delta & 1) !== 0;
  const maxD = Math.ceil((aLen + bLen) / 2);
  const offset = maxD + 1;
  vf[offset + 1] = 0;
  vr[offset + 1] = 0;

  // Myers: the two passes always meet by d = maxD, so only a snake or the work limit ends the search.
  for (let d = 0; ; d += 1) {
    work.steps += 2 * d + 1;
    if (work.steps > work.limit) {
      work.exceeded = true;
      return null;
    }

    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && vf[offset + k - 1]! < vf[offset + k + 1]!)) {
        x = vf[offset + k + 1]!;
      } else {
        x = vf[offset + k - 1]! + 1;
      }
      let y = x - k;
      const x0 = x;
      const y0 = y;
      while (x < aLen && y < bLen && oldIds[a0 + x] === newIds[b0 + y]) {
        x += 1;
        y += 1;
      }
      vf[offset + k] = x;
      if (odd && x <= aLen && y <= bLen && k >= delta - (d - 1) && k <= delta + (d - 1)) {
        const r = delta - k;
        if (x + vr[offset + r]! >= aLen) {
          return { x0, y0, x1: x, y1: y };
        }
      }
    }

    work.steps += 2 * d + 1;
    if (work.steps > work.limit) {
      work.exceeded = true;
      return null;
    }
    for (let r = -d; r <= d; r += 2) {
      let u: number;
      if (r === -d || (r !== d && vr[offset + r - 1]! < vr[offset + r + 1]!)) {
        u = vr[offset + r + 1]!;
      } else {
        u = vr[offset + r - 1]! + 1;
      }
      let v = u - r;
      const u0 = u;
      const v0 = v;
      while (u < aLen && v < bLen && oldIds[a0 + aLen - 1 - u] === newIds[b0 + bLen - 1 - v]) {
        u += 1;
        v += 1;
      }
      vr[offset + r] = u;
      if (!odd && u <= aLen && v <= bLen && r >= delta - d && r <= delta + d) {
        const k = delta - r;
        if (vf[offset + k]! + u >= aLen) {
          return { x0: aLen - u, y0: bLen - v, x1: aLen - u0, y1: bLen - v0 };
        }
      }
    }
  }
}

/** Collects exact LCS match runs `[faStart, fbStart, length]` in strict left-to-right order. */
function myersMatchesInt(
  oldIds: Int32Array,
  a0: number,
  aLen: number,
  newIds: Int32Array,
  b0: number,
  bLen: number,
  vf: Int32Array,
  vr: Int32Array,
  work: MyersWork,
  matches: number[],
): void {
  if (work.exceeded || aLen === 0 || bLen === 0) return;
  let head = 0;
  const shortest = Math.min(aLen, bLen);
  while (head < shortest && oldIds[a0 + head] === newIds[b0 + head]) head += 1;
  let tail = 0;
  while (
    tail < shortest - head &&
    oldIds[a0 + aLen - 1 - tail] === newIds[b0 + bLen - 1 - tail]
  ) tail += 1;

  if (head > 0) matches.push(a0, b0, head);

  const midALen = aLen - head - tail;
  const midBLen = bLen - head - tail;
  if (midALen > 0 && midBLen > 0) {
    const midA0 = a0 + head;
    const midB0 = b0 + head;
    const snake = findMiddleSnakeInt(oldIds, midA0, midALen, newIds, midB0, midBLen, vf, vr, work);
    if (!snake || work.exceeded) return;
    myersMatchesInt(oldIds, midA0, snake.x0, newIds, midB0, snake.y0, vf, vr, work, matches);
    if (snake.x1 > snake.x0) matches.push(midA0 + snake.x0, midB0 + snake.y0, snake.x1 - snake.x0);
    myersMatchesInt(
      oldIds,
      midA0 + snake.x1,
      midALen - snake.x1,
      newIds,
      midB0 + snake.y1,
      midBLen - snake.y1,
      vf,
      vr,
      work,
      matches,
    );
  }

  if (tail > 0) matches.push(a0 + aLen - tail, b0 + bLen - tail, tail);
}

/**
 * Exact-LCS-preserving fast path for large ranges: lines that never appear in the opposite
 * sequence cannot belong to any common subsequence, so filtering them out before Myers collapses
 * scattered single-line edits across 10k+ files to near-zero edit distance while preserving the
 * exact minimum LCS edit script and `maxSteps` resource bound.
 */
function diffLargeMiddleInterned(
  oldLines: readonly string[],
  newLines: readonly string[],
  head: number,
  midALen: number,
  midBLen: number,
  maxSteps: number,
  ops: LyraDiffOp[],
): boolean {
  const newIdByLine = new Map<string, number>();
  let nextId = 1;
  for (let j = 0; j < midBLen; j += 1) {
    const line = newLines[head + j]!;
    if (!newIdByLine.has(line)) newIdByLine.set(line, nextId++);
  }

  const seenInOld = new Uint8Array(nextId);
  const filteredOldIds: number[] = [];
  const filteredOldPos: number[] = [];
  for (let i = 0; i < midALen; i += 1) {
    const id = newIdByLine.get(oldLines[head + i]!);
    if (id !== undefined) {
      seenInOld[id] = 1;
      filteredOldIds.push(id);
      filteredOldPos.push(i);
    }
  }

  const filteredNewIds: number[] = [];
  const filteredNewPos: number[] = [];
  for (let j = 0; j < midBLen; j += 1) {
    const id = newIdByLine.get(newLines[head + j]!)!;
    if (seenInOld[id] === 1) {
      filteredNewIds.push(id);
      filteredNewPos.push(j);
    }
  }

  const unsharedOld = midALen - filteredOldIds.length;
  const unsharedNew = midBLen - filteredNewIds.length;
  const unsharedWork = unsharedOld * unsharedNew;
  if (unsharedWork > maxSteps) return false;

  const matches: number[] = [];
  const fALen = filteredOldIds.length;
  const fBLen = filteredNewIds.length;
  if (fALen > 0 && fBLen > 0) {
    const oldIdBuf = Int32Array.from(filteredOldIds);
    const newIdBuf = Int32Array.from(filteredNewIds);
    const maxD = Math.ceil((fALen + fBLen) / 2);
    const bufSize = 2 * (maxD + 2);
    const vf = new Int32Array(bufSize);
    const vr = new Int32Array(bufSize);
    const work: MyersWork = { steps: unsharedWork, limit: maxSteps, exceeded: false };
    myersMatchesInt(oldIdBuf, 0, fALen, newIdBuf, 0, fBLen, vf, vr, work, matches);
    if (work.exceeded) return false;
  }

  let oi = 0;
  let ni = 0;
  for (let m = 0; m < matches.length; m += 3) {
    const faStart = matches[m]!;
    const fbStart = matches[m + 1]!;
    const len = matches[m + 2]!;
    for (let k = 0; k < len; k += 1) {
      const oa = filteredOldPos[faStart + k]!;
      const nb = filteredNewPos[fbStart + k]!;
      while (oi < oa) ops.push({ type: 'remove', text: oldLines[head + oi++]! });
      while (ni < nb) ops.push({ type: 'add', text: newLines[head + ni++]! });
      ops.push({ type: 'equal', text: oldLines[head + oa]! });
      oi = oa + 1;
      ni = nb + 1;
    }
  }
  while (oi < midALen) ops.push({ type: 'remove', text: oldLines[head + oi++]! });
  while (ni < midBLen) ops.push({ type: 'add', text: newLines[head + ni++]! });
  return true;
}

/**
 * Bounded Myers `O((N+M)D)` linear-space line diff. Returns `null` when edit-script search work
 * exceeds `maxSteps`, allowing callers to enforce hard resource ceilings on highly divergent
 * documents while diffing large sparse-change files in a few milliseconds.
 */
export function computeLineDiffBounded(
  oldLines: readonly string[],
  newLines: readonly string[],
  maxSteps: number,
): LyraDiffOp[] | null {
  const [head, tail] = commonAffix(oldLines, newLines);
  const midALen = oldLines.length - head - tail;
  const midBLen = newLines.length - head - tail;
  const ops: LyraDiffOp[] = [];
  for (let i = 0; i < head; i += 1) ops.push({ type: 'equal', text: oldLines[i]! });
  if (midALen === 0) {
    for (let i = 0; i < midBLen; i += 1) ops.push({ type: 'add', text: newLines[head + i]! });
  } else if (midBLen === 0) {
    for (let i = 0; i < midALen; i += 1) ops.push({ type: 'remove', text: oldLines[head + i]! });
  } else if (midALen + midBLen > INTERN_DIFF_THRESHOLD) {
    if (!diffLargeMiddleInterned(oldLines, newLines, head, midALen, midBLen, maxSteps, ops)) {
      return null;
    }
  } else {
    const maxD = Math.ceil((midALen + midBLen) / 2);
    const bufSize = 2 * (maxD + 2);
    const vf = new Int32Array(bufSize);
    const vr = new Int32Array(bufSize);
    const work: MyersWork = { steps: 0, limit: maxSteps, exceeded: false };
    myersRange(oldLines, head, midALen, newLines, head, midBLen, vf, vr, work, ops);
    if (work.exceeded) return null;
    normalizeChangeBlocks(ops);
  }
  for (let i = tail; i > 0; i -= 1) ops.push({ type: 'equal', text: oldLines[oldLines.length - i]! });
  return ops;
}

/**
 * Line-level diff using Myers' `O((N+M)D)` linear-space algorithm with common prefix/suffix
 * trimming. Produces minimal interleaved `equal`/`remove`/`add` operations.
 */
export function computeLineDiff(oldLines: string[], newLines: string[]): LyraDiffOp[] {
  return computeLineDiffBounded(oldLines, newLines, Number.POSITIVE_INFINITY) ?? [];
}

export interface LyraDiffSplitRow {
  left: LyraDiffOp | null;
  right: LyraDiffOp | null;
}

/**
 * Regroups an already-computed `LyraDiffOp[]` (never re-diffs) into side-by-side rows: consecutive
 * `remove`s buffer on the left, consecutive `add`s buffer on the right, and an `equal` op (or the
 * end of the stream) flushes both buffers paired index-wise -- the k-th removed line beside the
 * k-th added line, with the longer run's tail paired against `null` (rendered as an empty
 * placeholder cell, never carrying a `+`/`-` prefix). An `equal` op renders identically on both
 * sides.
 */
export function pairOpsForSplit(ops: readonly LyraDiffOp[]): LyraDiffSplitRow[] {
  const rows: LyraDiffSplitRow[] = [];
  let removeBuffer: LyraDiffOp[] = [];
  let addBuffer: LyraDiffOp[] = [];
  const flush = (): void => {
    const max = Math.max(removeBuffer.length, addBuffer.length);
    for (let i = 0; i < max; i++) {
      rows.push({ left: removeBuffer[i] ?? null, right: addBuffer[i] ?? null });
    }
    removeBuffer = [];
    addBuffer = [];
  };
  for (const op of ops) {
    if (op.type === 'remove') removeBuffer.push(op);
    else if (op.type === 'add') addBuffer.push(op);
    else {
      flush();
      rows.push({ left: op, right: op });
    }
  }
  flush();
  return rows;
}

/** Maps each paired `remove` and `add` op in consecutive hunks to its counterpart for lazy
 *  intra-line word diffing without re-scanning the full op array per row. */
export function buildPairedOpMap(ops: readonly LyraDiffOp[]): Map<LyraDiffOp, LyraDiffOp> {
  const pairs = new Map<LyraDiffOp, LyraDiffOp>();
  let removes: LyraDiffOp[] = [];
  let adds: LyraDiffOp[] = [];
  const flush = (): void => {
    const count = Math.min(removes.length, adds.length);
    for (let index = 0; index < count; index += 1) {
      const left = removes[index]!;
      const right = adds[index]!;
      pairs.set(left, right);
      pairs.set(right, left);
    }
    removes = [];
    adds = [];
  };
  for (const op of ops) {
    if (op.type === 'remove') removes.push(op);
    else if (op.type === 'add') adds.push(op);
    else flush();
  }
  flush();
  return pairs;
}

const MAX_INLINE_LINE_LENGTH = 512;
const MAX_INLINE_TOKENS = 256;
const MAX_INLINE_DIFF_STEPS = 4_096;
const WORD_TOKEN_RE = /\s+|[A-Za-z0-9_$]+|[^\sA-Za-z0-9_$]+/gu;

function tokenizeLine(line: string): string[] | null {
  const tokens: string[] = [];
  WORD_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = WORD_TOKEN_RE.exec(line)) !== null) {
    tokens.push(match[0]);
    if (tokens.length > MAX_INLINE_TOKENS) return null;
  }
  return tokens;
}

function appendInlineSegment(target: LyraInlineDiffSegment[], changed: boolean, text: string): void {
  const last = target[target.length - 1];
  if (last && last.changed === changed) {
    target[target.length - 1] = { changed, text: last.text + text };
  } else {
    target.push({ changed, text });
  }
}

/**
 * Bounded intra-line word-level diff between a paired removed line and added line. Returns `null`
 * when lines exceed the per-line length/token ceilings or share no non-whitespace anchor token.
 */
export function computeInlineWordDiff(
  oldLine: string,
  newLine: string,
): { readonly oldSegments: readonly LyraInlineDiffSegment[]; readonly newSegments: readonly LyraInlineDiffSegment[] } | null {
  if (
    oldLine === newLine ||
    !oldLine ||
    !newLine ||
    oldLine.length > MAX_INLINE_LINE_LENGTH ||
    newLine.length > MAX_INLINE_LINE_LENGTH
  ) {
    return null;
  }
  const oldTokens = tokenizeLine(oldLine);
  const newTokens = tokenizeLine(newLine);
  if (!oldTokens || !newTokens) return null;
  const tokenOps = computeLineDiffBounded(oldTokens, newTokens, MAX_INLINE_DIFF_STEPS);
  if (!tokenOps) return null;

  let sharedContent = false;
  let hasChanges = false;
  for (const op of tokenOps) {
    if (op.type === 'equal') {
      if (op.text.trim() !== '') sharedContent = true;
    } else {
      hasChanges = true;
    }
  }
  if (!sharedContent || !hasChanges) return null;

  const oldSegments: LyraInlineDiffSegment[] = [];
  const newSegments: LyraInlineDiffSegment[] = [];
  for (const op of tokenOps) {
    if (op.type === 'equal') {
      appendInlineSegment(oldSegments, false, op.text);
      appendInlineSegment(newSegments, false, op.text);
    } else if (op.type === 'remove') {
      appendInlineSegment(oldSegments, true, op.text);
    } else {
      appendInlineSegment(newSegments, true, op.text);
    }
  }
  return { oldSegments, newSegments };
}
