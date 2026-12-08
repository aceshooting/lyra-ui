import { isResourceLimitError, LyraUserFacingError } from './resource-loader.js';
import { ViewerSourceUrlNotAllowedError } from './viewer-source-controller.js';

/** Defers translation until display, preserving explicit messages supplied by callers. */
export function viewerFailureMessage(
  error: unknown,
  localize: (key: string) => string,
  fallback?: () => string,
): () => string {
  if (error instanceof LyraUserFacingError) {
    const { message, resolveMessage } = error;
    return resolveMessage ? () => resolveMessage(localize) : () => message;
  }
  if (isResourceLimitError(error)) return () => localize('documentPreviewResourceTooLarge');
  return fallback ?? (() => localize('documentPreviewFailedToLoad'));
}

/** Normalizes a `ViewerSourceController` transport failure into a render-error payload and deferred message. */
export function resolveViewerSourceError(
  error: unknown,
  localize: (key: string) => string,
  fallback?: () => string,
): { readonly failure: unknown; readonly message: () => string } {
  const failure = error instanceof ViewerSourceUrlNotAllowedError
    ? new LyraUserFacingError(localize('documentPreviewUrlNotAllowed'), (l) => l('documentPreviewUrlNotAllowed'))
    : error;
  return { failure, message: viewerFailureMessage(failure, localize, fallback) };
}
