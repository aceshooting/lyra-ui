import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-breadcrumb.js';
import '../../lr-breadcrumb-item.js';
import type { LyraBreadcrumbItem } from '../../lr-breadcrumb-item.js';

describe('<lr-breadcrumb-item> coarse-pointer touch floor and forced colors', () => {
  it('enforces a 44px touch target on interactive link and button breadcrumb items under coarse pointers', async () => {
    const el = await fixture<HTMLElement>(html`
      <lr-breadcrumb>
        <lr-breadcrumb-item href="/">A</lr-breadcrumb-item>
        <lr-breadcrumb-item>B</lr-breadcrumb-item>
        <lr-breadcrumb-item current>C</lr-breadcrumb-item>
      </lr-breadcrumb>
    `);
    const items = [...el.querySelectorAll<LyraBreadcrumbItem>('lr-breadcrumb-item')];
    for (const item of items) await item.updateComplete;

    const linkItem = items[0]!;
    const buttonItem = items[1]!;
    const linkBase = linkItem.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const buttonBase = buttonItem.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

    expect(linkBase.getBoundingClientRect().height).to.be.at.least(24);
    expect(buttonBase.getBoundingClientRect().height).to.be.at.least(24);

    const restore = forceCoarsePointer(linkItem);
    try {
      const linkRect = linkBase.getBoundingClientRect();
      const buttonRect = buttonBase.getBoundingClientRect();
      expect(linkRect.width).to.be.at.least(44);
      expect(linkRect.height).to.be.at.least(44);
      expect(buttonRect.width).to.be.at.least(44);
      expect(buttonRect.height).to.be.at.least(44);
    } finally {
      restore();
    }
  });

  it('paints forced-colors hover, active, and aria-current="page" cues', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const root = await fixture<HTMLDivElement>(html`<div>
        <span id="hl" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText;"></span>
        <lr-breadcrumb style="--lr-transition-interactive: none">
          <lr-breadcrumb-item href="#home">Home</lr-breadcrumb-item>
          <lr-breadcrumb-item>Section</lr-breadcrumb-item>
          <lr-breadcrumb-item current>Current</lr-breadcrumb-item>
        </lr-breadcrumb>
      </div>`);
      const hl = getComputedStyle(root.querySelector('#hl')!);
      const items = [...root.querySelectorAll<LyraBreadcrumbItem>('lr-breadcrumb-item')];
      for (const item of items) await item.updateComplete;

      const buttonBase = items[1]!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const currentBase = items[2]!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

      expect(getComputedStyle(currentBase).backgroundColor).to.equal(hl.backgroundColor);
      expect(getComputedStyle(currentBase).color).to.equal(hl.color);
      expect(getComputedStyle(currentBase).outlineStyle).to.equal('solid');

      await hoverUntilMatched(buttonBase, 'breadcrumb button never hovered');
      await waitUntil(() => getComputedStyle(buttonBase).outlineStyle === 'solid', 'breadcrumb hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(buttonBase).outlineStyle === 'double', 'breadcrumb active outline missing');
      await sendMouse({ type: 'up' });
      await settlePointer();
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

it('keeps the 24px minimum target when a theme makes icon buttons smaller', async () => {
  const el = await fixture<HTMLElement>(html`<lr-breadcrumb style="--lr-icon-button-size: 12px; font-size: 8px">
    <lr-breadcrumb-item href="/">A</lr-breadcrumb-item><lr-breadcrumb-item>B</lr-breadcrumb-item></lr-breadcrumb>`);
  for (const item of el.querySelectorAll<LyraBreadcrumbItem>('lr-breadcrumb-item')) {
    await item.updateComplete;
    const box = item.shadowRoot!.querySelector('[part="base"]')!.getBoundingClientRect();
    expect(Math.min(box.width, box.height)).to.be.at.least(24);
  }
});
