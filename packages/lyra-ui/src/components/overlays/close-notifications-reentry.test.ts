import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import { setReducedMotion } from '../../../test/wtr-media.js';
import '../lr-action-bar.js';
import '../lr-alert.js';
import '../lr-command-palette.js';
import '../lr-dialog.js';
import '../lr-drawer.js';
import '../lr-lightbox.js';
import '../lr-sheet.js';

interface Overlay extends HTMLElement {
  open: boolean;
  updateComplete: Promise<unknown>;
  show(): unknown;
  close?(reason?: string): unknown;
  hide(): unknown;
}

const make: Record<string, () => Overlay> = {};
for (const name of ['lr-dialog', 'lr-drawer', 'lr-sheet', 'lr-lightbox', 'lr-command-palette', 'lr-action-bar', 'lr-alert']) {
  make[name] = () => {
    const el = document.createElement(name) as Overlay & { label?: string; images?: unknown };
    if (name === 'lr-lightbox') el.images = [{ src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', alt: 'Dot' }];
    else el.label = 'Item';
    return el;
  };
}

async function mount(name: string): Promise<{ page: HTMLElement; el: Overlay; log: string[] }> {
  const page = await fixture<HTMLElement>(html`<div></div>`);
  const el = make[name]!();
  page.append(el);
  await el.updateComplete;
  const log: string[] = [];
  for (const type of ['lr-show', 'lr-hide', 'lr-close', 'lr-after-hide'])
    el.addEventListener(type, () => { log.push(type); });
  return { page, el, log };
}

describe('close notifications of an overlay that a listener opens again', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  for (const name of Object.keys(make)) {
    it(`${name} reports one lr-close when an lr-hide listener opens it and closes it again`, async () => {
      const { el, log } = await mount(name);
      void el.show();
      await el.updateComplete;
      log.length = 0;
      el.addEventListener('lr-hide', () => { void el.show(); void el.hide(); }, { once: true });
      void el.hide();
      await el.updateComplete;
      await aTimeout(20);
      expect(el.open).to.equal(false);
      expect(log.filter((type) => type !== 'lr-after-hide')).to.deep.equal(['lr-hide', 'lr-show', 'lr-hide', 'lr-close']);
      el.remove();
    });
  }

  for (const name of ['lr-dialog', 'lr-drawer', 'lr-sheet', 'lr-lightbox', 'lr-command-palette', 'lr-action-bar']) {
    it(`${name} does not report a close to the place where an lr-hide listener opened it again`, async () => {
      const { page, el, log } = await mount(name);
      void el.show();
      await el.updateComplete;
      const next = document.createElement('div');
      page.append(next);
      log.length = 0;
      el.addEventListener('lr-hide', () => { next.append(el); void el.show(); }, { once: true });
      el.remove();
      await aTimeout(20);
      expect(el.open).to.equal(true);
      expect(log).to.deep.equal(['lr-hide', 'lr-show']);
      log.length = 0;
      el.remove();
      await aTimeout(20);
      expect(log, 'an ordinary removal reports everything').to.deep.equal(['lr-hide', 'lr-close', 'lr-after-hide']);
    });

    it(`${name} stays closed when an lr-show listener removes it`, async () => {
      const { page, el, log } = await mount(name);
      el.addEventListener('lr-show', () => { el.remove(); }, { once: true });
      void el.show();
      await aTimeout(20);
      expect(el.open).to.equal(false);
      page.append(el);
      await el.updateComplete;
      expect(el.open, 'after it returned to the page').to.equal(false);
      expect(el.hasAttribute('open')).to.equal(false);
      expect(log).to.deep.equal(['lr-show']);
    });
  }
});
