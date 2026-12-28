import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { attributeOf, closestOf, getRootNodeOf, hasAttributeOf, matchesOf, memberOf, parentElementOf, querySelectorAllOf, querySelectorOf, scrollElementIntoView, textContentOf } from '../../../internal/safe-dom-read.js';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { trueDefaultBooleanConverter } from '../../../internal/converters.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { observeOverlayAnchorIdentity, resolveOverlayTriggerById } from '../../../internal/overlay-shared.js';
import { OwnedMutationObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { leaseTabIndex } from '../../../internal/tab-index-lease.js';
import { styles } from './section-nav.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_navigation } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


interface SectionLink { target: HTMLElement; id: string; label: string }
const headings = 'h1,h2,h3,h4,h5,h6,[role="heading"]';

/**
 * A sticky navigation landmark for sections in a same-root container. Its current link follows
 * scrolling, including inside the container. Plain activation reveals and focuses the destination
 * without changing the page URL; modified clicks retain native fragment-link behavior.
 * @customElement lr-section-nav
 * @csspart base - The navigation landmark and wrapping list of links.
 * @csspart link - A section's native fragment link.
 * @cssprop [--lr-section-nav-inset=0] - Sticky block-start offset. The current section is read below
 *   the stuck bar; a bar beside the container (in a sidebar) never shifts that reading line.
 * @status experimental
 * @since 35.0.0
 */
export class LyraSectionNav extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    navigation: LYRA_DEFAULT_navigation,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    openDetails: ['withoutOpenDetails', (value) => !value, (value) => !value],
  };

  /** ID of the element containing the sections, in the navigation element's document or shadow root. */
  @property({ useDefault: true }) for = '';
  /** CSS selector for descendant sections. Labels come from aria-label, a heading, or a details summary.
   *  Removing the attribute restores the default selector. */
  @property({ useDefault: true }) selector = 'section, details';
  /** Leave closed target and enclosing `<details>` elements closed when jumping to a section. */
  @property({ type: Boolean, attribute: 'without-open-details', reflect: true }) withoutOpenDetails = false;
  /**
   * Open the target details element and any enclosing details before moving focus.
   * @deprecated Use `without-open-details` (`withoutOpenDetails`), which has the opposite meaning.
   */
  @property({ attribute: 'open-details', converter: trueDefaultBooleanConverter }) openDetails = true;
  /** Accessible name of the navigation landmark. An explicit host aria-label takes precedence. */
  @property({ useDefault: true }) label = '';
  /** Explicit accessible name for the navigation landmark; overrides the label and localized default. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @state() private links: SectionLink[] = [];
  @state() private current?: HTMLElement;
  private container?: HTMLElement;
  private stopIdentity?: () => void;
  private listeners?: AbortController;
  /** Sections this element gave a generated id, so its own id writes do not re-collect. */
  private readonly generatedIds = new WeakMap<Element, string>();
  private readonly contentObserver = new OwnedMutationObserver(this, (records) => {
    if (records.some(record => !this.isOwnIdWrite(record))) this.collect();
  });
  /** An ancestor of the container can become hidden or inert, or stop being so. */
  private readonly visibilityObserver = new OwnedMutationObserver(this, () => this.syncVisibility());
  private containerHidden = false;
  private readonly resize = new OwnedResizeObserver(this, () => this.scheduleMeasure());
  private readonly frame = new OwnedFrame(this);
  private readonly focusLease = leaseTabIndex();

  private readonly startTracking = (): void => {
    if (!this.isConnected) return;
    this.stopIdentity?.();
    this.stopIdentity = observeOverlayAnchorIdentity(this, () => {
      // The same container can have moved into or out of a hidden subtree.
      if (!this.bindContainer()) this.syncVisibility();
    });
    if (!this.bindContainer()) this.collect();
  };

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.startTracking();
    else this.seedFirstRenderState(this.startTracking);
  }

  override disconnectedCallback(): void {
    this.stopIdentity?.();
    this.stopIdentity = undefined;
    this.unbindContainer();
    // A detached navigation keeps no references to the sections of the container it left; a
    // reconnect collects them again.
    this.links = [];
    this.current = undefined;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.stopIdentity?.();
    this.stopIdentity = undefined;
    this.unbindContainer();
    this.links = [];
    this.current = undefined;
    super.adoptedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.stopIdentity && (changed.has('for') || changed.has('selector')) && !this.bindContainer()) {
      // The same container: a new selector can match on attributes the observer is not watching.
      if (changed.has('selector')) this.observeContainerContent();
      this.collect();
    }
  }

  private unbindContainer(): void {
    this.listeners?.abort();
    this.listeners = undefined;
    this.contentObserver.clear();
    this.visibilityObserver.clear();
    this.resize.clear();
    this.frame.cancel();
    this.focusLease.release();
    this.container = undefined;
  }

  private bindContainer(): boolean {
    const next = resolveOverlayTriggerById(this, this.for);
    if (next === this.container) return false;
    this.unbindContainer();
    this.container = next;
    const view = this.ownerDocument.defaultView;
    if (next && view) {
      this.listeners = new view.AbortController();
      const options = { capture: true, passive: true, signal: this.listeners.signal };
      view.addEventListener('scroll', this.onScroll, options);
      view.addEventListener('resize', this.scheduleMeasure, options);
      // Read past the names of a form's controls, which can hide any of its own members.
      const root = getRootNodeOf(next);
      root.addEventListener('scroll', this.onScroll, options);
      this.visibilityObserver.observe(root, { subtree: true, attributes: true, attributeFilter: ['hidden', 'inert'] });
      this.resize.observe(next);
      this.observeContainerContent();
    }
    this.collect(true);
    return true;
  }

  /** The selector as a string: an untyped non-string write matches nothing instead of throwing. */
  private effectiveSelector(): string {
    return typeof this.selector === 'string' ? this.selector : '';
  }

  private syncVisibility(): void {
    if (this.container && !!closestOf(this.container, '[hidden],[inert]') !== this.containerHidden) this.collect();
  }

  /** Watches the container for the structure, labels and attributes the current selector reads. */
  private observeContainerContent(): void {
    const container = this.container;
    this.contentObserver.clear();
    if (!container) return;
    const attrs = new Set(['id', 'hidden', 'inert', 'aria-label', 'open', 'class', 'role']);
    // HTML attribute names are lowercase, and so is every name a mutation record reports.
    for (const match of this.effectiveSelector().matchAll(/\[\s*([a-zA-Z0-9_-]+)/g)) {
      if (match[1]) attrs.add(match[1].toLowerCase());
    }
    this.contentObserver.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [...attrs],
      characterData: true,
    });
  }

  private isOwnIdWrite(record: MutationRecord): boolean {
    return record.type === 'attributes' && record.attributeName === 'id' &&
      isElementNode(record.target) && this.generatedIds.get(record.target) === attributeOf(record.target, 'id');
  }

  /** Only a scroll that can move the sections -- the document, the container or one of its
   *  scrolling ancestors or descendants -- needs a measurement. */
  private readonly onScroll = (event: Event): void => {
    const scope = this.container;
    const target = event.target;
    if (scope && isElementNode(target) && !composedContains(target, scope) && !composedContains(scope, target)) return;
    this.scheduleMeasure();
  };

  private collect(rebind = false): void {
    const links: SectionLink[] = [];
    const scope = this.container;
    if (scope) {
      this.containerHidden = !!closestOf(scope, '[hidden],[inert]');
      let matches: NodeListOf<HTMLElement> | undefined;
      try { matches = querySelectorAllOf(scope, this.effectiveSelector()) as NodeListOf<HTMLElement>; } catch { /* Invalid selectors match nothing. */ }
      const root = getRootNodeOf(scope) as Document | ShadowRoot;
      for (const target of matches ?? []) {
        if (!isHtmlElement(target) || target === this || closestOf(target, '[hidden],[inert]')) continue;
        const summary = matchesOf(target, 'details') ? target.querySelector(':scope > summary') : null;
        const heading = matchesOf(target, headings) ? target : querySelectorOf(summary ?? target, headings) ?? summary;
        const label = attributeOf(target, 'aria-label')?.trim() || (heading && textContentOf(heading)?.trim());
        if (!label) continue;
        let id = attributeOf(target, 'id');
        if (!id) {
          id = nextId('section');
          while (root.getElementById(id)) id = nextId('section');
          this.generatedIds.set(target, id);
          Element.prototype.setAttribute.call(target, 'id', id);
        }
        if (root.getElementById(id) === target) links.push({ target, label, id });
      }
    }
    if (!this.isConnected) return;
    if (rebind || this.links.length !== links.length || links.some((item, index) => {
      const old = this.links[index]!;
      return old.target !== item.target || old.id !== item.id || old.label !== item.label;
    })) {
      for (const { target } of this.links) this.resize.unobserve(target);
      this.links = links;
      for (const { target } of links) this.resize.observe(target);
    }
    this.scheduleMeasure();
  }

  private readonly scheduleMeasure = (): void => {
    if (!this.frame.pending) this.frame.schedule(() => this.measure());
  };

  private measure(): void {
    const scope = this.container;
    let active: HTMLElement | undefined;
    if (scope) {
      const bounds = Element.prototype.getBoundingClientRect.call(scope);
      let top = Math.max(0, bounds.top);
      const bottom = Math.min(this.ownerDocument.documentElement.clientHeight, bounds.bottom);
      // Only a bar over the container occludes its sections: a sticky navigation beside it (in a
      // sidebar) never does. A stuck bar sits at its block-start inset, which may lie below the
      // container's own top when a fixed header occupies that inset.
      const bar = this.getBoundingClientRect();
      const overlapsInline = bar.right > bounds.left && bar.left < bounds.right;
      if (overlapsInline && bar.top <= top + this.stickyInset() + 1 && bar.bottom > top) top = bar.bottom;
      const readingLine = top + (bottom - top) / 4;
      for (const { target } of this.links) {
        const rect = Element.prototype.getBoundingClientRect.call(target);
        if (rect.height <= 0 || rect.bottom <= top || rect.top >= bottom || top >= bottom) continue;
        if (!active || rect.top <= readingLine) active = target;
      }
    }
    this.current = active;
  }

  /** The resolved sticky block-start inset in pixels; 0 when it is not a pixel length. */
  private stickyInset(): number {
    const value = this.ownerDocument.defaultView?.getComputedStyle(this).insetBlockStart ?? '';
    const pixels = value.endsWith('px') ? Number.parseFloat(value) : 0;
    return Number.isFinite(pixels) && pixels > 0 ? pixels : 0;
  }

  private jump(event: MouseEvent, target: HTMLElement): void {
    if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (!this.container || !composedContains(this.container, target)) return;
    if (!this.withoutOpenDetails) {
      for (let details = closestOf(target, 'details'); details;) {
        (details as HTMLDetailsElement).open = true;
        const parent = parentElementOf(details);
        details = parent && closestOf(parent, 'details');
      }
    }
    this.focusLease.release();
    if (!hasAttributeOf(target, 'tabindex') && memberOf(target, 'tabIndex') < 0) this.focusLease.set(target, -1);
    memberOf(target, 'focus').call(target, { preventScroll: true });
    scrollElementIntoView(target, { behavior: motionScrollBehavior(this), block: 'start' });
    this.scheduleMeasure();
  }

  override render(): TemplateResult {
    // An authored host aria-label wins over the property's empty opt-out, as it does over its text.
    const authored = hostAriaLabel(this);
    const name = authored === '' || (authored === null && this.accessibleLabel === '')
      ? ''
      : resolveAccessibleName(this, this.label, this.localize('navigation')) ?? '';
    return html`<nav part="base" ?hidden=${!this.links.length} aria-label=${name}>
      ${repeat(this.links, link => link.target, link => html`<a part="link"
        href=${'#' + encodeURIComponent(link.id)} aria-current=${this.current === link.target ? 'location' : nothing}
        @click=${(event: MouseEvent) => this.jump(event, link.target)}>${link.label}</a>`)}
    </nav>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-section-nav': LyraSectionNav; } }
