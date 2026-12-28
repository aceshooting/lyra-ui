/** One request to move a viewer: a page, a jump, a search match, or the reader's own scrolling. */
export interface NavigationRequest {
  /** The document this request started with is still the shown one. */
  readonly owned: boolean;
  /** Owned, and no newer request has moved the viewer since. */
  readonly current: boolean;
  /** Owned, and no newer request has even started; an older one's failure is not worth reporting. */
  readonly newest: boolean;
  /** Called off: a newer request of the same kind replaced it, or it was cancelled. */
  readonly withdrawn: boolean;
  /** Calls the request off for good, whether or not the newer one ever moves the viewer. */
  withdraw(): void;
  /** Takes the viewer over, right before it moves; false when the request may no longer move it. */
  claim(): boolean;
}

/**
 * Orders everything that can move a viewer. Requests rank by when they *start*, however long their
 * module, text or renderer takes. A request retires older ones only once it moves the viewer, so a
 * search without a match does not cancel the page requested before it. A caller withdraws a request
 * that a newer one of its own kind replaces: a new search ends the one before it, match or not.
 */
export class NavigationIntent<D extends object> {
  #started = 0;
  #moved = 0;
  #waiting?: { readonly rank: number; readonly retire: () => void };

  /** `takeIn` counts a page assigned since the last look, so that it ranks before what follows. */
  constructor(
    private readonly document: () => D | undefined,
    private readonly takeIn: () => void = () => {},
  ) {}

  /** `retire` runs once when a newer request moves the viewer; only the latest one is kept. */
  begin(retire?: () => void): NavigationRequest {
    this.takeIn();
    const rank = ++this.#started;
    // A request made before anything is loaded belongs to the first document that arrives.
    // Weakly, because a viewer keeps its latest request after the document is replaced.
    const shownNow = this.document();
    let document = shownNow && new WeakRef(shownNow);
    let withdrawn = false;
    if (retire) this.#waiting = { rank, retire };
    const owned = (): boolean => {
      const shown = this.document();
      document ??= shown && new WeakRef(shown);
      return shown !== undefined && document?.deref() === shown;
    };
    const started = (): number => this.#started;
    const current = (): boolean => {
      this.takeIn();
      return !withdrawn && rank >= this.#moved && owned();
    };
    return {
      get owned() { return owned(); },
      get current() { return current(); },
      get newest() { return current() && rank === started(); },
      get withdrawn() { return withdrawn; },
      withdraw: () => {
        withdrawn = true;
        if (this.#waiting?.rank === rank) this.#waiting = undefined;
      },
      claim: () => {
        if (!current()) return false;
        this.#moved = rank;
        const waiting = this.#waiting;
        if (waiting && waiting.rank < rank) {
          this.#waiting = undefined;
          waiting.retire();
        }
        return true;
      },
    };
  }
}

/** Ranks the jumps of a viewer among its other requests; an assigned `anchor` counts from its assignment. */
export class AnchorIntent<A> {
  /** The latest jump, where an `anchor` set to `null` counts as one too. */
  request?: NavigationRequest;
  #noted: A | null = null;
  #assigned = false;
  #busy = false;

  constructor(
    private readonly navigation: () => NavigationIntent<object>,
    private readonly anchor: () => A | null,
    private readonly retire: () => void,
  ) {}

  /** Runs `first`, which takes in the other assigned properties, then ranks a new `anchor`; true for one. */
  takeIn(first: () => void): boolean {
    if (this.#busy) return false; // `first` begins requests, which look here again
    this.#busy = true;
    try {
      first();
      const anchor = this.anchor();
      if (anchor === this.#noted) return false;
      this.#noted = anchor;
      this.begin();
      return (this.#assigned = true);
    } finally {
      this.#busy = false;
    }
  }

  /** Starts a jump, which ends the one before it whether or not it finds its target. */
  begin(): NavigationRequest {
    const request = this.navigation().begin(this.retire);
    this.request?.withdraw();
    return (this.request = request);
  }

  /** The jump of an `anchor` that its update applies now, else a new one. */
  jump(applying: boolean): NavigationRequest {
    const request = applying && this.#assigned && this.request ? this.request : this.begin();
    this.#assigned = false;
    return request;
  }

  /** Ends the latest jump, also an assigned one. */
  end(): void {
    this.request?.withdraw();
    this.#assigned = false;
  }

  /** The update is over, and with it every assignment it applied. */
  settle(): void { this.#assigned = false; }
}
