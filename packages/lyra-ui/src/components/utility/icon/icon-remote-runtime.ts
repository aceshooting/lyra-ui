import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import { safeFetchUrl } from '../../../internal/safe-url.js';
import { resolveOwnerFetchTarget } from '../../../internal/resource-loader.js';
import type { ResourceCacheLease } from '../../../internal/safe-resource-cache.js';
import {
  getDefaultIconFamily,
  getDefaultIconVariant,
  type LyraIconLibrary,
  type LyraIconLibraryMutator,
} from './icon-library.js';
import { resolveSpriteSheetHref } from './icon-sprite.js';
import {
  acquireSanitizedIconResource,
  acquireSanitizedInlineIconResource,
  IconResourceError,
  type IconResourceErrorReason,
} from './icon-resource.js';

/** Minimal lifecycle handle retained by `LyraIcon` for its lazily constructed announcement sink. */
export interface IconErrorSinkHandle {
  adopted(): void;
}

/** Narrow host contract passed by `LyraIcon` so remote/library loading stays off the built-in path. */
export interface IconRemoteHost {
  readonly element: HTMLElement;
  readonly src: string;
  readonly family: string;
  readonly variant: string;
  isCurrentLoad(generation: number): boolean;
  ensureErrorSink(create: () => AnnouncementSinkController): AnnouncementSinkController;
  setResourceLease(lease: ResourceCacheLease<SVGSVGElement | null>): void;
  releaseResourceLease(expected?: ResourceCacheLease<SVGSVGElement | null>): void;
  clearToIdle(generation: number): void;
  publishSanitizedIcon(
    canonical: SVGSVGElement | null,
    generation: number,
    src: string,
    mutator: LyraIconLibraryMutator | undefined,
  ): Promise<void>;
  publishSpriteIcon(href: string, generation: number): Promise<void>;
  applyErrorState(reason: IconResourceErrorReason, generation: number): Promise<void>;
  readAccessibleLabel(): string;
  formatErrorMessage(reason: IconResourceErrorReason): string;
  emitError(src: string, error: unknown): void;
}

async function reportRemoteFailure(
  host: IconRemoteHost,
  sink: AnnouncementSinkController,
  reason: IconResourceErrorReason,
  generation: number,
  src: string,
  error: unknown,
): Promise<void> {
  if (!host.isCurrentLoad(generation)) return;
  await host.applyErrorState(reason, generation);
  if (!host.isCurrentLoad(generation)) return;
  if (isAccessibilityVisible(host.element) && host.readAccessibleLabel() !== '') {
    sink.announceAssertive(host.formatErrorMessage(reason));
  }
  host.emitError(src, error);
}

/** Executes one remote, library, inline-SVG, or sprite-sheet icon load for `host`. */
export async function runIconRemoteLoad(
  host: IconRemoteHost,
  generation: number,
  name: string,
  library: LyraIconLibrary | undefined,
): Promise<void> {
  if (!host.isCurrentLoad(generation)) return;
  const element = host.element;
  // Mount the assertive region before any resource failure text can arrive.
  const sink = host.ensureErrorSink(() => {
    const controller = new AnnouncementSinkController(element);
    controller.connect();
    return controller;
  });
  sink.current('assertive');

  let source = host.src;
  try {
    if (library) {
      source = await library.resolver(
        name,
        host.family || getDefaultIconFamily(),
        host.variant || getDefaultIconVariant(),
      );
      if (!host.isCurrentLoad(generation)) return;
      if (typeof source !== 'string') throw new TypeError('icon resolver did not return a string');
    }
  } catch (error) {
    await reportRemoteFailure(host, sink, 'load', generation, name, error);
    return;
  }

  if (!source) {
    host.clearToIdle(generation);
    return;
  }

  if (library?.inlineSvg) {
    let lease: ResourceCacheLease<SVGSVGElement | null> | undefined;
    try {
      if (library.spriteSheet) throw new TypeError('inline SVG and sprite sheet modes cannot be combined');
      lease = acquireSanitizedInlineIconResource(source, element.ownerDocument);
      host.setResourceLease(lease);
      const canonical = await lease.promise;
      await host.publishSanitizedIcon(canonical, generation, name, library.mutator);
    } catch (error) {
      const reason = error instanceof IconResourceError ? error.reason : 'load';
      await reportRemoteFailure(host, sink, reason, generation, name, error);
    } finally {
      host.releaseResourceLease(lease);
      lease?.release();
    }
    return;
  }

  if (library?.spriteSheet) {
    const href = resolveSpriteSheetHref(
      source,
      element.ownerDocument.baseURI,
      element.ownerDocument.defaultView?.location ?? null,
    );
    if (!href) {
      await reportRemoteFailure(host, sink, 'load', generation, source, new Error('icon sprite URL is not allowed'));
      return;
    }
    await host.publishSpriteIcon(href, generation);
    return;
  }

  const view = element.ownerDocument.defaultView;
  const safeSource = safeFetchUrl(source, view?.URL, view?.location ?? null);
  if (!safeSource) {
    await reportRemoteFailure(host, sink, 'load', generation, source, new Error('icon URL is not allowed'));
    return;
  }
  const fetchTarget = resolveOwnerFetchTarget(element, safeSource);
  if (!fetchTarget) {
    await reportRemoteFailure(host, sink, 'load', generation, safeSource, new Error('icon URL is not available'));
    return;
  }

  let lease: ResourceCacheLease<SVGSVGElement | null> | undefined;
  try {
    lease = acquireSanitizedIconResource(fetchTarget);
    host.setResourceLease(lease);
    const canonical = await lease.promise;
    await host.publishSanitizedIcon(canonical, generation, safeSource, library?.mutator);
  } catch (error) {
    const reason = error instanceof IconResourceError ? error.reason : 'load';
    await reportRemoteFailure(host, sink, reason, generation, safeSource, error);
  } finally {
    host.releaseResourceLease(lease);
    lease?.release();
  }
}
