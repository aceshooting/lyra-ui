/** Supply required accessible names and avoid optional peer loads in default fixtures. */
export function prepareDefaultElement(tag: string, el: Element, tableLabel = 'Records'): void {
  if (tag === 'lr-table') el.setAttribute('aria-label', tableLabel);
  if (tag === 'lr-emoji-picker') Reflect.set(el, 'loadGroups', () => Promise.resolve(null));
  if (tag === 'lr-locale-picker') Reflect.set(el, 'withoutFlags', true);
}

const BATCH_SIZE = 48;
const SCENARIO_TIMEOUT_MS = 6000;

type Scenario = string | { title: string };
export type Outcome<T> = { value: T } | { error: unknown };

function label(key: Scenario): string {
  return typeof key === 'string' ? `<${key}>` : key.title;
}

/** Share frames only across independent fixtures. Global listener and observer probes stay serial. */
export async function runInBatches<K extends Scenario, T>(
  keys: readonly K[],
  scenario: (key: K, signal: AbortSignal) => Promise<T>,
  timeoutMs = SCENARIO_TIMEOUT_MS,
): Promise<Map<K, Outcome<T>>> {
  const outcomes = new Map<K, Outcome<T>>();
  for (let start = 0; start < keys.length; start += BATCH_SIZE) {
    await Promise.all(
      keys.slice(start, start + BATCH_SIZE).map(async (key) => {
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        const deadline = new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            const error = new Error(`${label(key)} lifecycle scenario timed out after ${timeoutMs}ms`);
            controller.abort(error);
            reject(error);
          }, timeoutMs);
        });
        try {
          outcomes.set(key, { value: await Promise.race([scenario(key, controller.signal), deadline]) });
        } catch (error) {
          outcomes.set(key, { error });
        } finally {
          clearTimeout(timer);
        }
      }),
    );
  }
  return outcomes;
}

export function outcomeOf<K extends Scenario, T>(outcomes: Map<K, Outcome<T>>, key: K): T {
  const outcome = outcomes.get(key);
  if (!outcome) throw new Error(`${label(key)} was not exercised by its contract batch`);
  if ('error' in outcome) throw outcome.error;
  return outcome.value;
}
