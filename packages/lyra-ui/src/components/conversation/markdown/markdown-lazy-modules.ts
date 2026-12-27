// Loads the optional parts of the Markdown runtime once per page; a failed load is asked for again.

export type MarkdownProgressiveRuntime = typeof import('./markdown-progressive-runtime.js');
export type MarkdownQuoteRuntime = typeof import('./markdown-quote-runtime.js');
export type MarkdownCodeHeaderModule = typeof import('./markdown-code-header.js');
export type MarkdownFenceControllerModule = typeof import('./markdown-fence-controller.js');

const defaultRuntimeLoaders = {
  progressive: (): Promise<MarkdownProgressiveRuntime> => import('./markdown-progressive-runtime.js'),
  quote: (): Promise<MarkdownQuoteRuntime> => import('./markdown-quote-runtime.js'),
  codeHeader: (): Promise<MarkdownCodeHeaderModule> => import('./markdown-code-header.js'),
  fenceController: (): Promise<MarkdownFenceControllerModule> => import('./markdown-fence-controller.js'),
};
let runtimeLoaders = defaultRuntimeLoaders;
export let progressiveRuntime: MarkdownProgressiveRuntime | undefined;
let progressiveRuntimeLoad: Promise<MarkdownProgressiveRuntime> | undefined;
export let quoteRuntime: MarkdownQuoteRuntime | undefined;
let quoteRuntimeLoad: Promise<MarkdownQuoteRuntime> | undefined;
export let codeHeaderModule: MarkdownCodeHeaderModule | undefined;
let codeHeaderModuleLoad: Promise<MarkdownCodeHeaderModule> | undefined;
export let fenceControllerModule: MarkdownFenceControllerModule | undefined;
let fenceControllerModuleLoad: Promise<MarkdownFenceControllerModule> | undefined;

/** @internal Resets cached lazy runtime modules and optionally overrides dynamic loaders for tests. */
export function setMarkdownRuntimeLoadersForTest(overrides?: Partial<typeof defaultRuntimeLoaders>): void {
  progressiveRuntime = undefined;
  progressiveRuntimeLoad = undefined;
  quoteRuntime = undefined;
  quoteRuntimeLoad = undefined;
  codeHeaderModule = undefined;
  codeHeaderModuleLoad = undefined;
  fenceControllerModule = undefined;
  fenceControllerModuleLoad = undefined;
  runtimeLoaders = overrides ? { ...defaultRuntimeLoaders, ...overrides } : defaultRuntimeLoaders;
}

export function loadProgressiveRuntime(): Promise<MarkdownProgressiveRuntime> {
  progressiveRuntimeLoad ??= runtimeLoaders.progressive().then(
    (module) => (progressiveRuntime = module),
    (error: unknown) => { progressiveRuntimeLoad = undefined; throw error; },
  );
  return progressiveRuntimeLoad;
}

export function loadQuoteRuntime(): Promise<MarkdownQuoteRuntime> {
  quoteRuntimeLoad ??= runtimeLoaders.quote().then(
    (module) => (quoteRuntime = module),
    (error: unknown) => { quoteRuntimeLoad = undefined; throw error; },
  );
  return quoteRuntimeLoad;
}

export function loadCodeHeaderModule(): Promise<MarkdownCodeHeaderModule> {
  codeHeaderModuleLoad ??= runtimeLoaders.codeHeader().then(
    (module) => (codeHeaderModule = module),
    (error: unknown) => { codeHeaderModuleLoad = undefined; throw error; },
  );
  return codeHeaderModuleLoad;
}

export function loadFenceControllerModule(): Promise<MarkdownFenceControllerModule> {
  fenceControllerModuleLoad ??= runtimeLoaders.fenceController().then(
    (module) => (fenceControllerModule = module),
    (error: unknown) => { fenceControllerModuleLoad = undefined; throw error; },
  );
  return fenceControllerModuleLoad;
}
