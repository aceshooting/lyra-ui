export interface DataGridLazyPartOptions<Module> {
  readonly load: () => Promise<Module>;
  readonly connected: () => boolean;
  /** One entry for each feature that needs the code: whether it is on. */
  readonly features: () => readonly boolean[];
  /** Whether an open panel needs the code although its feature is off. */
  readonly inUse?: () => boolean;
  readonly arrived: (module: Module) => void;
  /** `retrying` is `true` when another request is already on its way. */
  readonly missing?: (retrying: boolean) => void;
}

/**
 * The on-demand code of one optional part of a grid. After a failure the part asks for its code again
 * when one of its features is switched on or off, when the grid is connected again, and when somebody
 * uses its control, but not on any other update. A failure that arrives after a switch or a reconnect
 * belongs to the time before it, so it does not count: the part asks once more.
 */
export class DataGridLazyPart<Module> {
  pending?: Promise<void>;
  #loaded = false;
  #failed = false;
  #epoch = 0;
  #features = '';

  constructor(private readonly options: DataGridLazyPartOptions<Module>) {}

  /** Forgets a failure, also one that is still on its way. */
  renew(): void {
    this.#epoch += 1;
    this.#failed = false;
  }

  /** `requested` marks the use of a control. */
  ensure(requested = false): void {
    const { load, connected, features, inUse, arrived, missing } = this.options;
    const state = features().map(Number).join('');
    if (state !== this.#features) {
      this.#features = state;
      this.renew();
    }
    if (requested) this.#failed = false;
    if (this.#loaded || this.#failed || this.pending || !connected() || !(state.includes('1') || inUse?.())) return;
    const epoch = this.#epoch;
    const settled = (): void => { this.pending = undefined; };
    this.pending = load().then(
      (module) => {
        settled();
        this.#loaded = true;
        arrived(module);
      },
      () => {
        settled();
        if (epoch === this.#epoch) this.#failed = true;
        else this.ensure();
        missing?.(this.pending !== undefined);
      },
    );
  }
}
