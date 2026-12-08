import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { trueDefaultBooleanConverter } from '../../../internal/converters.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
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
 * @cssprop [--lr-section-nav-inset=0] - Sticky block-start offset.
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

  /** ID of the element containing the sections, in the navigation element's document or shadow root. */
  @property() for = '';
  /** CSS selector for descendant sections. Labels come from aria-label, a heading, or a details summary. */
  @property() selector = 'section, details';
  /** Open the target details element and any enclosing details before moving focus. */
  @property({ attribute: 'open-details', converter: trueDefaultBooleanConverter }) openDetails = true;
  /** Accessible name of the navigation landmark. An explicit host aria-label takes precedence. */
  @property() label = '';
  /** Explicit accessible name for the navigation landmark; overrides the label and localized default. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @state() private links: SectionLink[] = [];
  @state() private current?: HTMLElement;
  private container?: HTMLElement;
  private stopIdentity?: () => void;
  private listeners?: AbortController;
  private readonly contentObserver = new OwnedMutationObserver(this, () => this.collect());
  private readonly resize = new OwnedResizeObserver(this, () => this.scheduleMeasure());
  private readonly frame = new OwnedFrame(this);
  private readonly focusLease = leaseTabIndex();

  private readonly startTracking = (): void => {
    if (!this.isConnected) return;
    this.stopIdentity?.();
    this.stopIdentity = observeOverlayAnchorIdentity(this, () => this.bindContainer());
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
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.stopIdentity && (changed.has('for') || changed.has('selector'))) {
      if (!this.bindContainer()) this.collect();
    }
  }

  private unbindContainer(): void {
    this.listeners?.abort();
    this.contentObserver.clear();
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
      view.addEventListener('scroll', this.scheduleMeasure, options);
      view.addEventListener('resize', this.scheduleMeasure, options);
      next.getRootNode().addEventListener('scroll', this.scheduleMeasure, options);
      this.resize.observe(next);
      const attrs = new Set(['id', 'hidden', 'inert', 'aria-label', 'open', 'class', 'role']);
      for (const match of this.selector.matchAll(/\[([a-zA-Z0-9_-]+)/g)) {
        if (match[1]) attrs.add(match[1]);
      }
      this.contentObserver.observe(next, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [...attrs],
        characterData: true,
      });
    }
    this.collect(true);
    return true;
  }

  private collect(rebind = false): void {
    const links: SectionLink[] = [];
    const scope = this.container;
    if (scope) {
      let matches: NodeListOf<HTMLElement> | undefined;
      try { matches = scope.querySelectorAll<HTMLElement>(this.selector); } catch { /* Invalid selectors match nothing. */ }
      const root = scope.getRootNode() as Document | ShadowRoot;
      for (const target of matches ?? []) {
        if (!isHtmlElement(target) || target === this || target.closest('[hidden],[inert]')) continue;
        const summary = target.matches('details') ? target.querySelector(':scope > summary') : null;
        const heading = target.matches(headings) ? target : (summary ?? target).querySelector(headings) ?? summary;
        const label = target.getAttribute('aria-label')?.trim() || heading?.textContent?.trim();
        if (!label) continue;
        if (!target.id) {
          let id = nextId('section');
          while (root.getElementById(id)) id = nextId('section');
          target.id = id;
        }
        if (root.getElementById(target.id) === target) links.push({ target, label, id: target.id });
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
      const bounds = scope.getBoundingClientRect();
      let top = Math.max(0, bounds.top);
      const bottom = Math.min(this.ownerDocument.documentElement.clientHeight, bounds.bottom);
      const bar = this.getBoundingClientRect();
      if (bar.top <= top && bar.bottom > top) top = bar.bottom;
      const readingLine = top + (bottom - top) / 4;
      for (const { target } of this.links) {
        const rect = target.getBoundingClientRect();
        if (rect.height <= 0 || rect.bottom <= top || rect.top >= bottom || top >= bottom) continue;
        if (!active || rect.top <= readingLine) active = target;
      }
    }
    this.current = active;
  }

  private jump(event: MouseEvent, target: HTMLElement): void {
    if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (!this.container?.contains(target)) return;
    if (this.openDetails) {
      for (let details = target.closest('details'); details; details = details.parentElement?.closest('details') ?? null) {
        details.open = true;
      }
    }
    this.focusLease.release();
    if (!target.hasAttribute('tabindex') && target.tabIndex < 0) this.focusLease.set(target, -1);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: motionScrollBehavior(this), block: 'start' });
    this.scheduleMeasure();
  }

  override render(): TemplateResult {
    return html`<nav part="base" ?hidden=${!this.links.length}
      aria-label=${hostAriaLabel(this) ?? (this.label || this.localize('navigation'))}>
      ${repeat(this.links, link => link.target, link => html`<a part="link"
        href=${'#' + encodeURIComponent(link.id)} aria-current=${this.current === link.target ? 'location' : nothing}
        @click=${(event: MouseEvent) => this.jump(event, link.target)}>${link.label}</a>`)}
    </nav>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-section-nav': LyraSectionNav; } }
