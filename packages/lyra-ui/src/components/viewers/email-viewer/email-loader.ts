import { loadDompurify } from '../../../internal/dompurify-loader.js';
import {
  createOptionalPeerLoader,
  hasPeerMethods,
  type HtmlSanitizer,
} from '../../../internal/optional-peer-capabilities.js';

export interface PostalAddressApi {
  name?: string;
  address?: string;
  group?: PostalAddressApi[];
}

export interface PostalAttachmentApi {
  filename?: string | null;
  mimeType?: string;
  content: ArrayBuffer | Uint8Array | string;
}

export interface PostalMessageApi {
  html?: string;
  text?: string;
  from?: PostalAddressApi;
  to?: PostalAddressApi[];
  cc?: PostalAddressApi[];
  subject?: string;
  date?: string;
  attachments?: PostalAttachmentApi[];
}

export interface PostalMimeApi {
  parse(input: ArrayBuffer): Promise<PostalMessageApi>;
}

function isPostalMimeApi(value: unknown): value is PostalMimeApi {
  return hasPeerMethods(value, 'parse');
}

export interface EmailDeps {
  PostalMime: PostalMimeApi | undefined;
  DOMPurify: HtmlSanitizer | undefined;
}

/** @internal */
export const postalMime = /* @__PURE__ */ createOptionalPeerLoader<PostalMimeApi>({
  load: () => import('postal-mime'),
  isCapability: isPostalMimeApi,
  warningKey: 'lyra-email-viewer-postal-mime-unavailable',
  warning: '<lr-email-viewer> could not load its optional postal-mime peer.',
});

let depsPromise: Promise<EmailDeps> | undefined;
let resolvedDeps: EmailDeps | undefined;

/** @internal Loads both peers in parallel; a missing one resolves `undefined`. */
export async function loadEmailAndSanitizer(
  importPostalMime?: () => Promise<unknown>,
  importDompurify?: () => Promise<unknown>,
): Promise<EmailDeps> {
  const [PostalMime, DOMPurify] = await Promise.all([
    importPostalMime ? postalMime.loadWith(importPostalMime) : postalMime.get(),
    loadDompurify(importDompurify),
  ]);
  return { PostalMime: PostalMime ?? undefined, DOMPurify: DOMPurify ?? undefined };
}

/** Shared load; only a complete result is kept, so a missing peer is retried by the next call. */
export function loadEmailDeps(): Promise<EmailDeps> {
  if (depsPromise) return depsPromise;
  // A clear while this load is in flight replaces `depsPromise`; the superseded load then leaves
  // the cache to the newer one.
  const pending: Promise<EmailDeps> = loadEmailAndSanitizer().then((result) => {
    if (depsPromise !== pending) return result;
    if (!result.PostalMime || !result.DOMPurify) {
      depsPromise = undefined;
    } else {
      resolvedDeps = result;
    }
    return result;
  }, (error: unknown) => {
    if (depsPromise === pending) depsPromise = undefined;
    throw error;
  });
  depsPromise = pending;
  return pending;
}

/** Loads only the optional DOMPurify sanitizer (used by the built-in `.msg` parser without requiring `postal-mime`). */
export async function loadEmailSanitizer(): Promise<HtmlSanitizer | undefined> {
  if (resolvedDeps?.DOMPurify) return resolvedDeps.DOMPurify;
  return (await loadDompurify()) ?? undefined;
}

/** @internal */
export function getEmailDepsIfLoaded(): EmailDeps | undefined {
  return resolvedDeps;
}

/** @internal */
export function clearEmailDepsCache(): void {
  depsPromise = undefined;
  resolvedDeps = undefined;
  postalMime.clear();
}
