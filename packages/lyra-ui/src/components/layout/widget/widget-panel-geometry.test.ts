import { fixture, expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import { setViewport } from '@web/test-runner-commands';
import '../../lr-widget.js';
import '../../lr-lite-chart.js';
import '../../lr-table.js';
import '../../lr-treemap.js';
import '../../lr-gauge.js';
import type { LyraWidget } from '../../lr-widget.js';

const part = (el: LyraWidget, name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
const box = (node: Element) => {
  const r = node.getBoundingClientRect();
  return { width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
};
const settle = async () => {
  for (let i = 0; i < 4; i += 1) await nextFrame();
};

/** The rendered glyph's centre against its button's centre, in CSS pixels. */
function glyphOffset(button: Element): [number, number] {
  const glyph = button.querySelector('svg') ?? button.querySelector('slot')?.assignedElements({ flatten: true })[0];
  if (!glyph) throw new Error('no glyph');
  const b = box(button);
  const g = box(glyph);
  return [Math.abs(g.cx - b.cx), Math.abs(g.cy - b.cy)];
}

const visuals = {
  'lr-lite-chart': html`<lr-lite-chart label="Orders" .labels=${['Mon', 'Tue', 'Wed']} .datasets=${[{ label: 'Online', data: [4, 8, 6] }]}></lr-lite-chart>`,
  'lr-table': html`<lr-table caption="Accounts"
    .columns=${[
      { key: 'a', label: 'Account', cell: (r: { a: string }) => r.a },
      { key: 'b', label: 'Seats', cell: (r: { b: number }) => r.b },
    ]}
    .rows=${Array.from({ length: 80 }, (_, i) => ({ a: `Account ${i}`, b: i }))}
  ></lr-table>`,
  'lr-treemap': html`<lr-treemap label="Storage" .nodes=${[{ id: 'a', label: 'A', value: 3 }, { id: 'b', label: 'B', value: 2 }]}></lr-treemap>`,
  'lr-gauge': html`<lr-gauge label="Disk" value="86"></lr-gauge>`,
} as const;

describe('lr-widget dashboard panel geometry', () => {
  const restoreViewport = { width: window.innerWidth, height: window.innerHeight };
  after(async () => setViewport(restoreViewport));

  for (const [tag, visual] of Object.entries(visuals)) {
    it(`maximizes ${tag} to the panel's width and height and restores its exact size`, async () => {
      await setViewport({ width: 1440, height: 900 });
      const wrap = await fixture<HTMLElement>(html`<div style="inline-size: 430px; --lr-duration-base: 0ms; --lr-duration-fast: 0ms">
        <lr-widget label="Panel" expandable>${visual}</lr-widget>
      </div>`);
      const el = wrap.querySelector<LyraWidget>('lr-widget')!;
      const content = el.querySelector(tag)!;
      await el.updateComplete;
      await settle();
      const before = box(content);

      part(el, 'fullscreen-button').click();
      await waitUntil(() => el.fullscreen, 'maximized');
      await settle();
      const header = box(part(el, 'header'));
      const body = part(el, 'body');
      const bodyStyle = getComputedStyle(body);
      const innerWidth = body.clientWidth - parseFloat(bodyStyle.paddingLeft) - parseFloat(bodyStyle.paddingRight);
      const innerHeight = body.clientHeight - parseFloat(bodyStyle.paddingTop) - parseFloat(bodyStyle.paddingBottom);
      const during = box(content);
      expect(header.height, 'header height').to.be.at.most(53);
      expect(during.height, 'maximized height').to.be.at.least(0.8 * (900 - header.height));
      expect(during.height, 'stays inside the body').to.be.at.most(innerHeight + 0.5);
      if (tag === 'lr-gauge') {
        expect(during.width, 'round gauge stays square').to.be.closeTo(during.height, 1);
      } else {
        expect(during.width, 'maximized width').to.be.closeTo(innerWidth, 1);
      }
      if (tag === 'lr-table') {
        const scroller = content.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
        expect(scroller.scrollHeight, 'rows scroll inside the table').to.be.greaterThan(scroller.clientHeight);
      }

      part(el, 'fullscreen-button').click();
      await waitUntil(() => !el.fullscreen, 'restored');
      await settle();
      const after = box(content);
      expect([after.width, after.height]).to.deep.equal([before.width, before.height]);
    });
  }

  it('keeps one header row with an ellipsized title at 320px', async () => {
    await setViewport({ width: 320, height: 640 });
    const title = 'Orders by day and channel across every storefront and partner marketplace this week';
    const el = await fixture<LyraWidget>(html`<lr-widget label=${title} expandable collapsible>Body</lr-widget>`);
    await el.updateComplete;
    await settle();
    const header = part(el, 'header');
    const label = part(el, 'label');
    const button = part(el, 'fullscreen-button');
    expect(box(header).height, 'header height').to.be.at.most(53);
    expect(Math.abs(box(button).cy - box(label).cy), 'button shares the title row').to.be.below(1);
    expect(box(button).width, 'button keeps its square size').to.be.closeTo(box(button).height, 0.5);
    expect(button.getBoundingClientRect().right, 'button stays inside the header').to.be.at.most(header.getBoundingClientRect().right + 0.5);
    expect(label.scrollWidth, 'title is ellipsized').to.be.greaterThan(label.clientWidth);
    expect(label.title).to.equal(title);
    expect(label.textContent!.trim()).to.equal(title);
  });

  it('centres the maximize, restore and collapse glyphs in their buttons', async () => {
    await setViewport({ width: 1440, height: 900 });
    const el = await fixture<LyraWidget>(html`<lr-widget label="Panel" expandable collapsible style="--lr-duration-base: 0ms">Body</lr-widget>`);
    await el.updateComplete;
    await settle();
    const offsets: Record<string, [number, number]> = {
      maximize: glyphOffset(part(el, 'fullscreen-button')),
      collapse: glyphOffset(part(el, 'collapse-button')),
    };
    el.fullscreen = true;
    await el.updateComplete;
    await settle();
    offsets['restore'] = glyphOffset(part(el, 'fullscreen-button'));
    el.fullscreen = false;
    await el.updateComplete;
    for (const [name, [dx, dy]] of Object.entries(offsets)) {
      expect(dx, `${name} x`).to.be.at.most(0.5);
      expect(dy, `${name} y`).to.be.at.most(0.5);
    }
  });
});
