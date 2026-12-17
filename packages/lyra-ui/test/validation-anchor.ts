const retainedAnchors: Element[] = [];

/**
 * Keeps a validation anchor alive after a re-render detaches it, for the rest of the page.
 *
 * Linux WebKit (WPE, the engine Playwright drives) crashes the page when a form-associated
 * element's validation anchor is destroyed after `reportValidity()` or a submit attempt has
 * shown its validation message: that message keeps only a weak reference to the anchor and later
 * dereferences it unchecked -- when it hides its bubble, and when the host itself is destroyed.
 * Garbage collection decides when the anchor dies, so the crash lands at a random later point
 * in the file, usually in an unrelated test.
 *
 * Call it with the current anchor before a step that replaces it (a catalog picker's trigger
 * before `allowCustom` turns on). The test still exercises the replacement; only the collection
 * of the detached node is deferred.
 */
export function retainValidationAnchor(anchor: Element): void {
  retainedAnchors.push(anchor);
}
