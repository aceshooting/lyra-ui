/**
 * One turn or deletion at a time for each stored conversation of a stateful handler. A turn loads the
 * transcript, asks the model and saves the longer transcript: two at once would each save their own
 * exchange over the other's.
 */
import type { LiveOwnerScope } from './history.js';
import { failure, isRecord, Refusal } from './server-http.js';
import { askStore } from './time-limit.js';

/** How long a request waits for the one before it: enough for a turn that its reader just stopped. */
const CLAIM_WAIT_MS = 2000;

/** The running claims of one handler by conversation; each settles when its claim ends. */
type ConversationClaims = Map<string, Promise<void>>;

/** The right to change one conversation. */
export interface ConversationClaim {
  /** Pass on a store call that the claim outlasts, also when its caller stops waiting for it. */
  during<T>(work: Promise<T>): Promise<T>;
  /** Give the claim back; more than once does nothing. */
  release(): void;
}

function hold(claims: ConversationClaims, key: string): ConversationClaim {
  let end!: () => void;
  claims.set(key, new Promise(resolve => { end = resolve; }));
  let users = 1;
  const leave = (): void => {
    users -= 1;
    if (users) return;
    claims.delete(key);
    end();
  };
  let released = false;
  return {
    during(work) {
      users += 1;
      void Promise.resolve(work).then(leave, leave);
      return work;
    },
    release() {
      if (released) return;
      released = true;
      leave();
    },
  };
}

/** Members in one order, so equal owners give equal keys. */
const sorted = (_key: string, value: unknown): unknown =>
  isRecord(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value;

/**
 * Claim a caller's conversation. Another caller's claim on the same id does not count, so it tells
 * nobody that the conversation exists. Refuses with 429 `rate-limited` while a turn still runs.
 */
export async function claimConversation(settings: { readonly claims: ConversationClaims }, id: string, scope: LiveOwnerScope | undefined): Promise<ConversationClaim> {
  const { claims } = settings;
  const key = JSON.stringify([id, scope?.owner ?? null], sorted);
  try {
    return await askStore(async signal => {
      for (let running = claims.get(key); running; running = claims.get(key)) {
        await running;
        signal.throwIfAborted();
      }
      return hold(claims, key);
    }, CLAIM_WAIT_MS);
  } catch {
    throw new Refusal(failure(429, 'rate-limited', { 'retry-after': '2' }));
  }
}
