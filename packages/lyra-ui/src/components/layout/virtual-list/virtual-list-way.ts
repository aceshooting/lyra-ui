export interface JumpRows {
  readonly offsetAt: (index: number) => number;
  readonly rowBottomAt: (index: number) => number;
  readonly findIndexAtOrAfter: (offset: number) => number;
}

interface WayStart {
  /** The scroller, in its own pixels from the start of the list: now, and at the end of its scroll. */
  readonly at: number;
  readonly goal: number;
  /** The offset of the rows that is at the top of the view now. */
  readonly logical: number;
  /** The one that belongs there at the end, with the heights known by then. */
  readonly target: () => number;
  /** The largest one. */
  readonly end: () => number;
  /** How many pixels of the rows one pixel of the scroller is outside a jump. */
  readonly scale: number;
}

/**
 * The way of a smooth jump over rows whose heights are still estimates. The list keeps its height until
 * the scroll has ended, so the scroller runs over the estimated distance while the measured rows are
 * shorter or longer. This spreads what is left of the rows over what is left of the scroll: the view shows
 * rows all the way, and the target is in its place when the scroller stops.
 */
export class JumpWay {
  /** Where the scroller was at the last look. */
  at: number;
  /** A row in view and where a fixed line of the view crosses it, so that rows measured above it move nothing. */
  #row = 0;
  #part = 0;
  #height = 0;

  constructor(private readonly rows: JumpRows, private readonly start: WayStart, private viewport: number) {
    this.at = start.at;
    this.#hold(start.logical);
  }

  get #up(): boolean {
    return this.start.target() < this.start.logical;
  }

  /** Rows get their measured heights after they are drawn, so the line is at the edge that the rows leave. */
  get #line(): number {
    return this.#up ? this.viewport : 0;
  }

  #hold(logical: number): void {
    const line = logical + this.#line;
    this.#row = this.rows.findIndexAtOrAfter(line);
    const top = this.rows.offsetAt(this.#row);
    this.#part = line - top;
    this.#height = this.rows.rowBottomAt(this.#row) - top;
  }

  /** The offset of the rows at the top of the view. */
  get logical(): number {
    if (Math.abs(this.start.goal - this.at) < 1.5) return this.start.target();
    const top = this.rows.offsetAt(this.#row);
    const height = this.rows.rowBottomAt(this.#row) - top;
    const inside = this.#part > 0 && this.#part <= this.#height;
    const part = inside ? this.#part * (height / this.#height) : this.#part + (this.#part > 0 ? height - this.#height : 0);
    const logical = top + part - this.#line;
    // Rows that turn out shorter near the end of the way must not leave the view empty behind them.
    return this.#up ? Math.max(Math.min(0, this.at), logical) : Math.min(Math.max(this.start.end(), this.start.target()), logical);
  }

  /** Follows the scroller. */
  move(at: number, viewport: number): number {
    const { logical } = this;
    if (at === this.at && viewport === this.viewport) return logical;
    const step = at - this.at;
    const share = step / (this.start.goal - this.at);
    this.at = at;
    this.viewport = viewport;
    // A step back is none of the jump. An outer scroller also moves with the content before the list.
    if (share > 0) this.#hold(logical + (this.start.target() - logical) * Math.min(1, share));
    else if (at <= 0) this.#hold(at);
    else this.#hold(Math.max(0, Math.min(logical + step * this.start.scale, this.start.end())));
    return this.logical;
  }
}
