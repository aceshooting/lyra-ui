import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import type { LyraMenu } from '../../lr-menu.js';

const list = (menu: LyraMenu) => menu.shadowRoot!.querySelector('[role="menu"]')!;

describe('<lr-menu> host aria-label', () => {
  it('treats a whitespace-only host aria-label as absent, and keeps an empty one', async () => {
    const blank = await fixture<LyraMenu>(html`<lr-menu aria-label="   " label="Row actions"><lr-menu-item>Edit</lr-menu-item></lr-menu>`);
    expect(list(blank).getAttribute('aria-label')).to.equal('Row actions');
    const fallback = await fixture<LyraMenu>(html`<lr-menu aria-label="  "><lr-menu-item>Edit</lr-menu-item></lr-menu>`);
    expect(list(fallback).getAttribute('aria-label')).to.equal('Menu');
    const named = await fixture<LyraMenu>(html`<lr-menu aria-label="File" label="Row actions"><lr-menu-item>Edit</lr-menu-item></lr-menu>`);
    expect(list(named).getAttribute('aria-label')).to.equal('File');
  });
});
