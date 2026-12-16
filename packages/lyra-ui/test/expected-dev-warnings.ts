import { formatConsoleArg } from './console-args.js';

interface LitWarningGlobal {
  litIssuedWarnings?: Set<string>;
}

/**
 * Seeds one exact page-wide `devWarnOnce()` key for a fixture that deliberately exercises the
 * corresponding fallback. This narrows only that warning; every other strict-console diagnostic
 * remains active. Tests whose subject is the warning itself should capture and assert it instead.
 */
export function expectDevWarning(key: string): void {
  (globalThis as LitWarningGlobal).litIssuedWarnings?.add(key);
}

export interface ConsoleWarningCapture {
  /** `false` removes the diagnostics store, as in a production page. Default `true`: a store in which
   *  no library diagnostic has been issued yet. */
  readonly diagnostics?: boolean;
}

/**
 * Runs `run` with `console.warn` captured and returns the arguments of every call, in order. The
 * store is swapped for the duration and restored, with `console.warn`, even when `run` throws. Lit's
 * own `dev-mode` seed survives the swap, so a module that loads inside `run` does not add its notice.
 */
export async function captureConsoleWarnings(
  run: () => unknown,
  { diagnostics = true }: ConsoleWarningCapture = {},
): Promise<unknown[][]> {
  const runtime = globalThis as LitWarningGlobal;
  const issued = runtime.litIssuedWarnings;
  const warn = console.warn;
  const calls: unknown[][] = [];
  if (diagnostics) runtime.litIssuedWarnings = new Set(issued?.has('dev-mode') ? ['dev-mode'] : []);
  else delete runtime.litIssuedWarnings;
  console.warn = (...args: unknown[]) => void calls.push(args);
  try {
    await run();
  } finally {
    console.warn = warn;
    if (issued) runtime.litIssuedWarnings = issued;
    else delete runtime.litIssuedWarnings;
  }
  return calls;
}

/** Which page-wide warning keys a scoped capture owns. */
export interface KeyedWarningScope {
  /** The keys whose warnings are captured. */
  readonly captures: (key: string) => boolean;
  /** The keys that may warn again inside the run even if they already did. Default: `captures`. */
  readonly rearms?: (key: string) => boolean;
}

export interface KeyedWarning {
  readonly key: string;
  readonly args: readonly unknown[];
}

/**
 * Runs `run` and returns the arguments of every development warning whose key is in scope. All other
 * keys keep their state, so a seeded warning stays silent, and any other `console.warn` passes
 * through, where strict-console lanes still fail on it. Every key in scope or re-armed, and `console.warn`,
 * is put back afterwards, even when `run` throws. Without a store, one exists only for the run.
 */
export async function captureKeyedWarnings(
  { captures, rearms = captures }: KeyedWarningScope,
  run: () => unknown,
): Promise<KeyedWarning[]> {
  const runtime = globalThis as LitWarningGlobal;
  const created = runtime.litIssuedWarnings === undefined;
  const store = (runtime.litIssuedWarnings ??= new Set<string>());
  const owned = (key: string): boolean => captures(key) || rearms(key);
  const seeded = [...store].filter(owned);
  for (const key of [...store]) if (rearms(key)) store.delete(key);

  const captured: KeyedWarning[] = [];
  let known = new Set(store);
  const warn = console.warn;
  console.warn = (...args: unknown[]) => {
    // A library diagnostic records its key immediately before it warns, so a key that appeared since
    // the previous call identifies this one.
    const key = [...store].filter(entry => captures(entry) && !known.has(entry)).at(-1);
    known = new Set(store);
    if (key === undefined) warn.apply(console, args);
    else captured.push({ key, args });
  };
  try {
    await run();
    return captured;
  } finally {
    console.warn = warn;
    if (created) {
      delete runtime.litIssuedWarnings;
    } else {
      for (const key of [...store]) if (owned(key)) store.delete(key);
      for (const key of seeded) store.add(key);
    }
  }
}

/**
 * Returns the headline (first argument) of each warning `run` logs. For tests whose subject is the
 * warning itself.
 *
 * With `keys`, only the warnings whose `devWarnOnce()` key starts with one of them are captured; see
 * {@link captureKeyedWarnings}. Without, the run gets a fresh page-wide dedupe set and every
 * `console.warn` is captured, so assert on the whole result: one that is only searched hides the rest.
 */
export async function captureDevWarnings(run: () => unknown, keys?: readonly string[]): Promise<string[]> {
  const calls = keys
    ? (await captureKeyedWarnings({ captures: key => keys.some(prefix => key.startsWith(prefix)) }, run)).map(({ args }) => args)
    : await captureConsoleWarnings(run);
  return calls.map(([headline]) => formatConsoleArg(headline));
}

/** Forgets every page-wide `devWarnOnce()` key that starts with one of `prefixes`, so a test whose
 *  subject is that warning sees it again no matter which earlier test already triggered it. */
export function rearmDevWarnings(...prefixes: string[]): void {
  const issued = (globalThis as LitWarningGlobal).litIssuedWarnings;
  if (!issued) return;
  for (const key of [...issued]) if (prefixes.some(prefix => key.startsWith(prefix))) issued.delete(key);
}
