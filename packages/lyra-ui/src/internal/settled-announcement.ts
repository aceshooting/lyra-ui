/**
 * Speaks a change once, after its event has returned. A listener can change the same thing again:
 * only the outermost event of a key speaks, from the state it finds then.
 */
export class SettledAnnouncements {
  private readonly running = new Set<string>();

  constructor(private readonly announce: (message: string) => unknown) {}

  /** Runs `emit`, then speaks `message()` unless this key's event is already running. An
   *  `undefined` message means that nothing changed in the end. */
  after(key: string, emit: () => unknown, message: () => string | undefined): void {
    if (this.running.has(key)) {
      emit();
      return;
    }
    this.running.add(key);
    try {
      emit();
    } finally {
      this.running.delete(key);
    }
    const text = message();
    if (text !== undefined) this.announce(text);
  }
}
