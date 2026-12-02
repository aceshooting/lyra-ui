import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-app-rail-item.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';

const part = (item: LyraAppRailItem, name: string) =>
  item.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;

describe('lr-app-rail-item overlay-meta', () => {
  it('overlays the count within the original icon tile footprint at logical inline-end', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div style="width: 120px">
        <lr-app-rail-item icon-only><span slot="start">I</span>Inbox</lr-app-rail-item>
        <lr-app-rail-item icon-only overlay-meta><span slot="start">I</span>Inbox
          <span slot="meta">12</span>
        </lr-app-rail-item>
      </div>
    `);
    const [plain, item] = [...wrap.querySelectorAll<LyraAppRailItem>('lr-app-rail-item')];
    await waitUntil(() => !part(item!, 'meta').hidden);
    const plainBase = part(plain!, 'base').getBoundingClientRect();
    const base = part(item!, 'base');
    const meta = part(item!, 'meta');
    for (const dir of ['ltr', 'rtl']) {
      item!.dir = dir;
      const tile = base.getBoundingClientRect();
      const badge = meta.getBoundingClientRect();
      expect(tile.width).to.equal(plainBase.width);
      expect(tile.left).to.be.closeTo(plainBase.left, 1);
      expect(badge.width).to.be.greaterThan(1);
      expect(badge.top).to.be.closeTo(tile.top, 1);
      expect(dir === 'ltr' ? badge.right - tile.right : badge.left - tile.left).to.be.closeTo(0, 1);
      expect(getComputedStyle(meta).pointerEvents).to.equal('none');
      expect(item!.shadowRoot!.elementFromPoint(badge.left + badge.width / 2, badge.top + badge.height / 2)
        ?.closest('[part="base"]')?.getAttribute('part')).to.equal('base');
    }
  });

  it('describes the native link in both modes and keeps the expanded end action independent', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item href="#inbox" overlay-meta icon-only>
      Inbox<span slot="meta">12 unread</span><button slot="end">More</button>
    </lr-app-rail-item>`);
    const base = part(item, 'base');
    const meta = part(item, 'meta');
    const end = part(item, 'end');
    const count = item.querySelector('[slot="meta"]')!;
    await waitUntil(() => !meta.hidden && !end.hidden);
    expect(base.localName).to.equal('a');
    expect(base.getAttribute('aria-describedby')).to.equal(meta.id);
    expect(meta.id).not.to.equal('');
    if ('ariaDescribedByElements' in base) {
      expect(base.ariaDescribedByElements?.map((node) => node.id)).to.deep.equal([meta.id]);
    }
    const tile = base.getBoundingClientRect();
    expect(meta.getBoundingClientRect().right).to.be.closeTo(tile.right, 1);
    expect(end.getBoundingClientRect().left).to.be.greaterThan(tile.right);
    expect(meta.querySelector('slot')!.assignedElements()[0]?.textContent).to.equal('12 unread');
    expect(base.contains(meta)).to.be.false;
    expect(base.contains(end)).to.be.false;

    item.removeAttribute('icon-only');
    await item.updateComplete;
    expect(getComputedStyle(meta).position).to.equal('static');
    expect(end.getBoundingClientRect().left).to.be.greaterThan(meta.getBoundingClientRect().left);
    expect(base.getAttribute('aria-describedby')).to.equal(meta.id);
    count.remove();
    await waitUntil(() => !base.hasAttribute('aria-describedby'));
  });

  it('keeps unswitched meta clipped without modifying the item description', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item icon-only>
      Inbox<span slot="meta">12 unread</span>
    </lr-app-rail-item>`);
    const meta = part(item, 'meta');
    await waitUntil(() => !meta.hidden);
    expect(meta.getBoundingClientRect().width).to.equal(1);
    expect(part(item, 'base').hasAttribute('aria-describedby')).to.be.false;
  });
});
