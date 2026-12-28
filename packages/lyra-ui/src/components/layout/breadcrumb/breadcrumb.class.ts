import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { tag } from '../../../internal/prefix.js';
import { styles } from './breadcrumb.styles.js';
import { optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_breadcrumb } from '../../../internal/default-strings/layout.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** The trail that last claimed each item as its first item. */
const firstItemOwners = new WeakMap<Element, LyraBreadcrumb>();

const DECORATIVE_SEPARATOR_CLONE_ATTRIBUTE =
  /^(?:aria-|form(?:action|enctype|method|novalidate|target)?$|(?:for|headers|id|list|name|required)$)/;

function sanitizeDecorativeSeparatorClone(clone: Element): void {
  for (const element of [clone, ...clone.querySelectorAll('*')]) {
    for (const attribute of element.getAttributeNames()) {
      if (DECORATIVE_SEPARATOR_CLONE_ATTRIBUTE.test(attribute)) {
        element.removeAttribute(attribute);
      }
    }
  }
}

function decorativeSeparatorClone(source: Element): Element {
  const clone = source.cloneNode(true) as Element;
  sanitizeDecorativeSeparatorClone(clone);
  clone.setAttribute('slot', 'separator');
  return clone;
}

/** Patch a generated decorative tree toward `desired` (a sanitized copy that is only read, never
 *  moved, so one copy serves every item) without replacing identity-compatible custom elements. */
function patchDecorativeSeparator(desired: Element, clone: Element): void {
  const patch = (next: Node, current: Node): void => {
    if (next.nodeType === 3 && current.nodeType === 3) {
      if (current.textContent !== next.textContent) current.textContent = next.textContent;
      return;
    }
    if (next.nodeType !== 1 || current.nodeType !== 1) return;
    const nextElement = next as Element;
    const currentElement = current as Element;
    for (const name of currentElement.getAttributeNames()) {
      if (!nextElement.hasAttribute(name)) currentElement.removeAttribute(name);
    }
    for (const name of nextElement.getAttributeNames()) {
      const value = nextElement.getAttribute(name)!;
      if (currentElement.getAttribute(name) !== value) currentElement.setAttribute(name, value);
    }
    const nextChildren = [...nextElement.childNodes];
    for (const [index, nextChild] of nextChildren.entries()) {
      const currentChild = currentElement.childNodes[index];
      if (!currentChild) {
        currentElement.append(nextChild.cloneNode(true));
        continue;
      }
      const compatible = nextChild.nodeType === currentChild.nodeType &&
        (nextChild.nodeType !== 1 ||
          (currentChild.nodeType === 1 &&
            (nextChild as Element).localName === (currentChild as Element).localName &&
            (nextChild as Element).namespaceURI === (currentChild as Element).namespaceURI));
      if (compatible) patch(nextChild, currentChild);
      else currentChild.replaceWith(nextChild.cloneNode(true));
    }
    while (currentElement.childNodes.length > nextChildren.length) {
      currentElement.lastChild?.remove();
    }
  };
  patch(desired, clone);
}

/**
 * `<lr-breadcrumb>` — a responsive navigation trail. A host `aria-describedby` is projected onto
 * the inner `<nav>` landmark.
 *
 * @customElement lr-breadcrumb
 * @slot - `<lr-breadcrumb-item>` children, including items forwarded through a composite's own slot.
 * @slot separator - Decorative visual separator copied into each assigned item that has no
 *   item-level separator. Adding or removing an override updates the projection. Generated
 *   copies are inert and aria-hidden, with identifiers, ID references, form
 *   associations, and submission attributes removed. Source mutations patch identity-compatible
 *   copies in place; do not use this slot for interactive content or form controls.
 * @csspart base - Compatibility name for the navigation wrapper; use `breadcrumb`.
 * @csspart breadcrumb - The navigation wrapper. It is the same node as `base`.
 * @csspart list - The `role="list"` flex row wrapping the slotted items.
 * @cssprop [--lr-breadcrumb-gap=var(--lr-space-xs)] - Gap between items.
 * @status stable
 * @since 4.0.0
 */
export class LyraBreadcrumb extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    breadcrumb: LYRA_DEFAULT_breadcrumb,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part~="base"]'),
  );
  /** Accessible-name override for the trail, mapped to the host's `aria-label` attribute the same
   *  way every other Lyra component spells this member. The `<nav>` landmark that owns the role
   *  lives in the shadow root and never inherits a host attribute automatically, so the value is
   *  copied onto it. Both spellings work: an `aria-label` attribute on `<lr-breadcrumb>` (which the
   *  attribute mapping also surfaces here) and a plain property assignment
   *  (`el.accessibleLabel = 'Docs trail'`). Wins over `label` and over the localized default
   *  ("Breadcrumb"); an explicitly empty `aria-label` attribute or `accessibleLabel` assignment stays empty
   *  rather than falling through, while a blank or whitespace-only `label` is treated as unset. A
   *  non-empty host attribute still wins over an empty property assignment. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Accessible name matching both pinned upstream breadcrumb contracts. A host `aria-label`
   * remains the highest-priority override. A blank or whitespace-only string is treated as
   * unset and falls back to the localized default. */
  @property({ converter: optionalStringConverter }) label?: string;

  private generatedSeparators = new Map<Element, Array<{ source: Element; clone: Element }>>();
  private readonly separatorObserver = new OwnedMutationObserver(this, () => this.syncSeparators());
  private firstItem?: Element;

  override connectedCallback(): void {
    super.connectedCallback();
    // A reconnect keeps its rendered slots but may have missed light-DOM changes while detached.
    // The first connection syncs from firstUpdated() instead, once the slots exist.
    if (this.hasUpdated) this.scheduleAfterUpdate(this.syncSeparators);
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Environments that never fire slotchange for an initial assignment still get one pass.
    this.syncSeparators();
  }

  override disconnectedCallback(): void {
    this.clearGeneratedSeparators();
    this.separatorObserver.clear();
    this.setFirstItem(undefined);
    super.disconnectedCallback();
  }

  private clearGeneratedSeparators(): void {
    for (const records of this.generatedSeparators.values()) {
      records.forEach(({ clone }) => clone.remove());
    }
    this.generatedSeparators.clear();
  }

  /** Marks `item` as this trail's first item. The marker is removed only from an item this trail
   *  still owns: an item that moved to another trail may already carry that trail's marker before
   *  this one re-syncs or disconnects. */
  private setFirstItem(item: Element | undefined): void {
    const previous = this.firstItem;
    if (previous && previous !== item && firstItemOwners.get(previous) === this) {
      firstItemOwners.delete(previous);
      previous.removeAttribute('data-lr-breadcrumb-first');
    }
    this.firstItem = item;
    if (!item) return;
    firstItemOwners.set(item, this);
    if (!item.hasAttribute('data-lr-breadcrumb-first')) item.setAttribute('data-lr-breadcrumb-first', '');
  }

  private observeSeparatorSources(sources: Element[]): void {
    this.separatorObserver.clear();
    for (const source of sources) {
      this.separatorObserver.observe(source, {
        attributes: true,
        characterData: true,
        childList: true,
        subtree: true,
      });
    }
  }

  private syncSeparators = (): void => {
    if (!this.isConnected) return;
    // Every caller runs after the first render, which created both unconditional slots.
    const separatorSlot = this.renderRoot.querySelector<HTMLSlotElement>('slot[name="separator"]')!;
    const sources = separatorSlot.assignedElements({ flatten: true });
    this.observeSeparatorSources(sources);
    const slot = this.renderRoot.querySelector<HTMLSlotElement>('slot:not([name])')!;
    // Flattened, so items forwarded through a composite's own slot still form this trail.
    const items = slot.assignedElements({ flatten: true })
      .filter((item) => item.localName === tag('breadcrumb-item'));
    this.setFirstItem(items.find((item) => !item.hasAttribute('hidden')));
    const owned = new Set(items);

    for (const [item, records] of this.generatedSeparators) {
      if (owned.has(item)) continue;
      records.forEach(({ clone }) => clone.remove());
      this.generatedSeparators.delete(item);
    }

    // One sanitized template per source, shared read-only by every item this pass patches.
    let templates: Element[] | undefined;
    const templateFor = (index: number): Element =>
      (templates ??= sources.map(decorativeSeparatorClone))[index]!;
    for (const item of items) {
      const existing = this.generatedSeparators.get(item) ?? [];
      const generated = new Set(existing.map(({ clone }) => clone));
      const hasAuthoredSeparator = [...item.children].some(
        (child) => attributeOf(child, 'slot') === 'separator' && !generated.has(child),
      );
      if (hasAuthoredSeparator || sources.length === 0) {
        existing.forEach(({ clone }) => clone.remove());
        this.generatedSeparators.delete(item);
        continue;
      }
      const next = sources.map((source, index) => {
        const record = existing[index];
        if (record?.source === source) {
          patchDecorativeSeparator(templateFor(index), record.clone);
          // A copy something else detached from its item is put back rather than patched in limbo.
          if (record.clone.parentNode !== item) item.append(record.clone);
          return record;
        }
        record?.clone.remove();
        const clone = templateFor(index).cloneNode(true) as Element;
        item.append(clone);
        return { source, clone };
      });
      for (const record of existing.slice(sources.length)) record.clone.remove();
      this.generatedSeparators.set(item, next);
    }
    // Observe after distributing copies so the trail does not process its own writes again.
    for (const item of items) {
      this.separatorObserver.observe(item, {
        childList: true, subtree: true, attributeFilter: ['slot', 'hidden'],
      });
    }
  };

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
  }

  override render(): TemplateResult {
    // Attribute presence first, so an explicitly empty `aria-label=""` stays empty. When the
    // attribute is absent the property is still consulted: a JS-only assignment never writes an
    // attribute back (this property does not reflect), so reading the attribute alone would make
    // `el.accessibleLabel = 'Docs trail'` silently inert.
    // A non-empty host attribute outranks an empty property, matching the other labelled groups.
    const authored = hostAriaLabel(this);
    const label =
      authored === '' || (authored === null && this.accessibleLabel === '')
        ? ''
        : resolveAccessibleName(this, this.label, this.localize('breadcrumb')) ?? '';
    return html`<nav part="base breadcrumb" aria-label=${label}
      ><div part="list" role="list"><slot @slotchange=${this.syncSeparators}></slot></div
      ><slot class="separator-source" name="separator" @slotchange=${this.syncSeparators}></slot
    ></nav>`;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-breadcrumb': LyraBreadcrumb; } }
