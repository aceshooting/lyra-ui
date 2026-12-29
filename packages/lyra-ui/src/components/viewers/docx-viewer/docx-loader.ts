import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { createOptionalPeerLoader, hasPeerMethods, type HtmlSanitizer } from '../../../internal/optional-peer-capabilities.js';
import type { MammothImages, MammothOptions } from './docx-conversion-limits.js';

export interface MammothApi {
  readonly images?: MammothImages;
  convertToHtml(input: { arrayBuffer: ArrayBuffer }, options?: MammothOptions): Promise<{
    value: string;
    messages: unknown[];
  }>;
}

export interface DocxDeps {
  mammoth: MammothApi | undefined;
  DOMPurify: HtmlSanitizer | undefined;
}

let resolvedDeps: DocxDeps | undefined;
/** Bumped by `clearDocxDepsCache()` so a load that started before the clear cannot repopulate it. */
let cacheGeneration = 0;

function isMammothApi(value: unknown): value is MammothApi {
  return hasPeerMethods(value, 'convertToHtml');
}

const mammothLoader = /* @__PURE__ */ createOptionalPeerLoader<MammothApi>({
  load: () => import('mammoth/mammoth.browser.js'),
  isCapability: isMammothApi,
  warningKey: 'lyra-docx-viewer-mammoth-unavailable',
  warning: '<lr-docx-viewer> could not load its optional mammoth peer.',
});

/** @internal */
export async function loadMammothAndSanitizer(
  importMammoth?: () => Promise<unknown>,
  importDompurify?: () => Promise<unknown>,
): Promise<DocxDeps> {
  const [mammoth, DOMPurify] = await Promise.all([
    importMammoth ? mammothLoader.loadWith(importMammoth) : mammothLoader.get(),
    loadDompurify(importDompurify),
  ]);
  return { mammoth: mammoth ?? undefined, DOMPurify: DOMPurify ?? undefined };
}

/** Both peers come from shared loaders that cache a success and retry a failure, so only the complete pair is memoized here. */
export async function loadDocxDeps(): Promise<DocxDeps> {
  if (resolvedDeps) return resolvedDeps;
  const generation = cacheGeneration;
  const deps = await loadMammothAndSanitizer();
  if (generation !== cacheGeneration) return deps;
  if (deps.mammoth && deps.DOMPurify) resolvedDeps ??= deps;
  return resolvedDeps ?? deps;
}

/** @internal */
export function getDocxDepsIfLoaded(): DocxDeps | undefined {
  return resolvedDeps;
}

/** @internal */
export function clearDocxDepsCache(): void {
  cacheGeneration++;
  resolvedDeps = undefined;
  mammothLoader.clear();
}
