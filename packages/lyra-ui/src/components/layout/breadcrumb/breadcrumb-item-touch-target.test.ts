import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-breadcrumb.js';
import '../../lr-breadcrumb-item.js';
import type { LyraBreadcrumbItem } from '../../lr-breadcrumb-item.js';

describe('<lr-breadcrumb-item> coarse-pointer touch floor', () => {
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
});
