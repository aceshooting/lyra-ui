import { finiteCount } from '../../../internal/numbers.js';

/** Smallest height of a tick, in CSS pixels. More turns than fit share ticks. */
const MIN_TICK_PITCH = 8;
/** Keeps the number of elements bounded however tall the minimap is: a mark for every place up to 4,000 pixels. */
const MAX_TICKS = 500;

export function tickCount(turns: number, height: number): number {
  return Math.min(turns, MAX_TICKS, finiteCount(Math.floor(height / MIN_TICK_PITCH)));
}

/** First turn of `tick`; for `tick === ticks` the number of turns. */
export function firstTurnOf(tick: number, ticks: number, turns: number): number {
  return Math.floor((tick * turns) / ticks);
}

/** The tick that stands for `turn`: the inverse of {@link firstTurnOf}. */
export function tickOfTurn(turn: number, ticks: number, turns: number): number {
  return Math.ceil(((turn + 1) * ticks) / turns) - 1;
}

/** First and last turn with a row between `start` and `end`. `rows` holds each turn's first row, ascending. */
export function turnsInView(rows: readonly number[], start: number, end: number): { first: number; last: number } | null {
  const lastStartedBy = (row: number): number => {
    let low = 0;
    let high = rows.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (rows[middle]! <= row) low = middle + 1;
      else high = middle;
    }
    return low - 1;
  };
  const last = lastStartedBy(end);
  return last < 0 ? null : { first: Math.max(0, lastStartedBy(start)), last };
}
