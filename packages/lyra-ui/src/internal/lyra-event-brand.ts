/** Marks what the per-event classes in `event-classes.ts` recognise. Kept apart from the event class,
 *  so a module without components can brand its events without carrying that class. */
export const LYRA_EVENT_BRAND = Symbol.for('lyra-ui.event');

/** Brands an event of any window, so `event instanceof Lyra<Name>Event` is true for it. */
export function brandLyraEvent<E extends Event>(event: E): E {
  return Object.defineProperty(event, LYRA_EVENT_BRAND, { value: true });
}
