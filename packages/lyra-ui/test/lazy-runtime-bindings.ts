import { activeElementIn } from '../src/internal/active-element.js';
import { assignedSlotOf, domParentElement, flattenedParentElement, ownerView } from '../src/internal/composed-tree.js';
import { requestContextUpdate } from '../src/internal/context-update.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../src/internal/dev-mode-attribute-warning.js';
import { nodeContainsSlot } from '../src/internal/dom-guards.js';
import { bindExternalLabelDom } from '../src/internal/external-label-association.js';
import { bindInheritedContextHelpers } from '../src/internal/inherited-context-observer.js';
import {
  invalidateLyraLocaleCache,
  peekLyraLocale,
  resolveLyraDirection,
  resolveLyraLocale,
  resolveLyraLocaleWithHostOverride,
  resolveLyraServerLocale,
} from '../src/internal/localization-runtime.js';
import { peekLyraDirection } from '../src/internal/localization-runtime-core.js';
import { discardServerMarkup, drainHydrationSeeds, hasHydratedLitAncestor } from '../src/internal/lyra-element-chunk-fallback.js';
import { bindHydrationHelpers } from '../src/internal/lyra-element-hydration.js';
import {
  attributeOf,
  closestOf,
  containsOf,
  firstChildOf,
  getRootNodeOf,
  hasAttributeOf,
  isConnectedOf,
  localNameOf,
  nextSiblingOf,
  ownerDocumentOf,
  parentElementOf,
  parentNodeOf,
  safeNodeType,
  shadowRootOf,
} from '../src/internal/safe-dom-read.js';

/**
 * Installs the runtime helper tuples that lazy internal chunks receive from their single callers
 * in production, for unit tests that import those chunks directly.
 */
export function bindExternalLabelForTest(): void {
  bindExternalLabelDom([
    attributeOf,
    closestOf,
    firstChildOf,
    hasAttributeOf,
    localNameOf,
    nextSiblingOf,
    parentElementOf,
    parentNodeOf,
    safeNodeType,
  ]);
}

export function bindHydrationForTest(): void {
  bindHydrationHelpers([
    activeElementIn,
    requestContextUpdate,
    DEV_DIAGNOSTICS,
    devWarnOnce,
    resolveLyraServerLocale,
    discardServerMarkup,
    drainHydrationSeeds,
    hasHydratedLitAncestor,
  ]);
}

export function bindInheritedContextForTest(): void {
  bindInheritedContextHelpers([
    invalidateLyraLocaleCache,
    peekLyraLocale,
    peekLyraDirection,
    resolveLyraDirection,
    resolveLyraLocale,
    resolveLyraLocaleWithHostOverride,
    assignedSlotOf,
    domParentElement,
    flattenedParentElement,
    ownerView,
    nodeContainsSlot,
    containsOf,
    attributeOf,
    getRootNodeOf,
    isConnectedOf,
    ownerDocumentOf,
    parentElementOf,
    safeNodeType,
    shadowRootOf,
    requestContextUpdate,
  ]);
}
