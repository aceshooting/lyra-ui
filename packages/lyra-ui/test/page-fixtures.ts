import type { LyraPage } from '../src/components/lr-page.js';

export const loopErrors: string[] = [];

export interface PageTestAccess {
  applyMeasuredInlineSize(width: number): void;
}

export const access = (page: LyraPage): PageTestAccess =>
  page as unknown as PageTestAccess;

export const byPart = (page: LyraPage, part: string): HTMLElement =>
  page.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!;

export const composedPageToggleTag = 'test-composed-page-toggle';

export function populatedPage(extra = ''): string {
  return `
    <div slot="banner">System notice</div>
    <strong slot="header">Lyra</strong>
    <span slot="subheader">Workspace</span>
    <button slot="menu">Actions</button>
    <h2 slot="navigation-header">Sections</h2>
    <a slot="navigation" href="#overview">Overview</a>
    <button slot="navigation-footer">Sign out</button>
    <h1 slot="main-header">Dashboard</h1>
    <p id="overview">Main content</p>
    <button slot="main-footer">Save</button>
    <p slot="aside">Related information</p>
    <small slot="footer">Copyright</small>
    ${extra}
  `;
}
