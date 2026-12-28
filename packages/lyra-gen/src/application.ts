import { DashboardError } from './persistence.js';
import type { DashboardContext, DashboardResolved, DashboardStore, DashboardUpdatePolicy } from './persistence.js';

export interface DashboardRoute {
  readonly documentId: string;
  readonly policy?: DashboardUpdatePolicy;
}
export interface DashboardMountContext {
  readonly dashboard: DashboardResolved;
  readonly context: DashboardContext;
  readonly signal: AbortSignal;
}
export interface DashboardApplicationOptions {
  readonly store: DashboardStore;
  /** Resolve a fresh authenticated viewer for every navigation and refresh. */
  readonly context: () => DashboardContext | Promise<DashboardContext>;
  /** Host code owns DOM, route mapping and renderer construction. Return its cleanup hook. */
  readonly mount: (context: DashboardMountContext) => (() => void) | Promise<() => void>;
  /** Share tokens resolve through host policy; they never bypass store authorization. */
  readonly resolveLink?: (link: string, context: DashboardContext) => DashboardRoute | undefined | Promise<DashboardRoute | undefined>;
  readonly beforeLeave?: () => boolean | Promise<boolean>;
  readonly onChange?: (dashboard: DashboardResolved | undefined) => void;
}
export type DashboardNavigationResult = 'mounted' | 'cancelled' | 'superseded';

/**
 * Lifecycle controller for host-owned routes; persisted content cannot choose application URLs.
 *
 * The latest request wins, but a request only supersedes earlier ones once it is committed: after
 * `beforeLeave` approves it and, for `openLink`, after its route resolves. A navigation the leave
 * guard cancels, or a share link that does not resolve, leaves an earlier navigation still loading
 * untouched. `refresh()` reports `'superseded'` while another navigation is loading or after the
 * route changed during its leave prompt, so it never re-mounts a route the viewer already left.
 */
export class DashboardApplication {
  readonly #options: DashboardApplicationOptions;
  /** Every navigate/openLink/refresh/revoke call takes the next ticket. */
  #ticket = 0;
  /** Ticket of the latest committed request; any earlier ticket is superseded. */
  #committed = 0;
  /** Ticket of the committed navigation still loading, if any. */
  #loading: number | undefined;
  #controller: AbortController | undefined;
  #cleanup: (() => void) | undefined;
  #route: DashboardRoute | undefined;
  #current: DashboardResolved | undefined;
  #disposed = false;
  constructor(options: DashboardApplicationOptions) { this.#options = options; }
  get current(): DashboardResolved | undefined { return this.#current; }

  async navigate(route: DashboardRoute): Promise<DashboardNavigationResult> {
    if (this.#disposed) throw new DashboardError('invalid', 'The dashboard application has been disposed.');
    return this.#navigate(route, ++this.#ticket);
  }
  #superseded(ticket: number): boolean { return this.#disposed || this.#committed > ticket; }
  async #navigate(route: DashboardRoute, ticket: number, confirmed = false): Promise<DashboardNavigationResult> {
    const selected = { documentId: route.documentId, ...(route.policy ? { policy: { ...route.policy } } : {}) };
    const superseded = (): boolean => this.#superseded(ticket);
    try {
      if (superseded()) return 'superseded';
      if (!confirmed && this.#options.beforeLeave && !await this.#options.beforeLeave()) return superseded() ? 'superseded' : 'cancelled';
      if (superseded()) return 'superseded';
      // Committing supersedes every earlier request; its #clear() aborts their controller.
      this.#committed = ticket;
      this.#loading = ticket;
      this.#clear();
      if (superseded()) return 'superseded';
      const controller = new AbortController();
      this.#controller = controller;
      const context = await this.#options.context();
      if (superseded()) return 'superseded';
      const dashboard = await this.#options.store.resolve(context, selected.documentId, selected.policy);
      if (superseded()) return 'superseded';
      const cleanup = await this.#options.mount({ dashboard, context, signal: controller.signal });
      if (superseded()) { cleanup(); return 'superseded'; }
      this.#cleanup = cleanup;
      this.#route = selected;
      this.#current = dashboard;
      if (this.#loading === ticket) this.#loading = undefined;
      this.#options.onChange?.(dashboard);
      return superseded() ? 'superseded' : 'mounted';
    } catch (error) {
      if (superseded()) return 'superseded';
      this.#clear();
      throw error;
    } finally {
      if (this.#loading === ticket) this.#loading = undefined;
    }
  }
  /** Gallery metadata is filtered by the same current-viewer permissions as direct reads. */
  async gallery(cursor?: string): ReturnType<DashboardStore['list']> {
    if (this.#disposed) throw new DashboardError('invalid', 'The dashboard application has been disposed.');
    return this.#options.store.list(await this.#options.context(), cursor);
  }
  async openLink(link: string): Promise<DashboardNavigationResult> {
    if (this.#disposed) throw new DashboardError('invalid', 'The dashboard application has been disposed.');
    if (!this.#options.resolveLink) throw new DashboardError('invalid', 'The host has not configured share-link resolution.');
    const ticket = ++this.#ticket;
    const superseded = (): boolean => this.#superseded(ticket);
    try {
      const context = await this.#options.context();
      if (superseded()) return 'superseded';
      const route = await this.#options.resolveLink(link, context);
      if (superseded()) return 'superseded';
      if (!route) throw new DashboardError('missing', 'The dashboard link is unavailable.');
      return this.#navigate(route, ticket);
    } catch (error) {
      if (superseded()) return 'superseded';
      throw error;
    }
  }
  /** Reauthorizes and resolves the current follow/pin policy, including revoked access. */
  async refresh(): Promise<DashboardNavigationResult> {
    if (!this.#route) return 'cancelled';
    const route = this.#route;
    const ticket = ++this.#ticket;
    // Another committed navigation is loading: it replaces the route this refresh would reload.
    const stale = (): boolean => this.#superseded(ticket) || this.#route !== route || this.#loading !== undefined;
    if (stale()) return 'superseded';
    // Leaving is confirmed before anything is revoked, so a "stay" answer keeps the screen and route intact.
    if (this.#options.beforeLeave && !await this.#options.beforeLeave()) return stale() ? 'superseded' : 'cancelled';
    if (stale()) return 'superseded';
    // One ticket for the whole refresh: a navigation that a cleanup hook or `onChange` starts is newer and wins.
    this.#route = undefined;
    try {
      return await this.#navigate(route, ticket, true);
    } catch (error) {
      if (!this.#superseded(ticket) && !this.#route) this.#route = route;
      throw error;
    }
  }
  /** Invoke on session, tenant, or grant changes to remove already-mounted private content. */
  revoke(): void { this.#committed = ++this.#ticket; this.#loading = undefined; this.#route = undefined; this.#clear(); }
  dispose(): void { this.#disposed = true; this.revoke(); }
  #clear(): void {
    // Detached before any host code runs: an abort listener may already start the next navigation.
    const controller = this.#controller;
    const cleanup = this.#cleanup;
    this.#controller = undefined;
    this.#cleanup = undefined;
    this.#current = undefined;
    controller?.abort();
    try { cleanup?.(); } finally { this.#options.onChange?.(undefined); }
  }
}
