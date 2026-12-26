import { expect, fixture, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import '../../lr-button.js';
import '../../lr-icon.js';

const base = (el: Element): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

describe('lr-button --lr-button-min-inline-size', () => {
  it('enforces a 24px fine-pointer and 44px coarse-pointer inline floor on non-link buttons while preserving links and icon-only buttons', async () => {
    const compact = await fixture<HTMLElement>(html`<lr-button size="2xs">X</lr-button>`);
    expect(getComputedStyle(base(compact)).minInlineSize).to.equal('24px');
    expect(base(compact).getBoundingClientRect().width).to.be.at.least(24);
    expect(compact.getBoundingClientRect().width).to.be.lessThan(120);

    const link = await fixture<HTMLElement>(html`<lr-button appearance="link">X</lr-button>`);
    expect(getComputedStyle(base(link)).minInlineSize).to.equal('0px');

    const iconOnly = await fixture<HTMLElement>(html`<lr-button aria-label="Close" style="--lr-icon-button-size: 36px"><lr-icon name="x"></lr-icon></lr-button>`);
    expect(getComputedStyle(base(iconOnly)).minInlineSize).to.equal('36px');

    const circle = await fixture<HTMLElement>(html`<lr-button circle aria-label="Close" style="--lr-icon-button-size: 36px">X</lr-button>`);
    expect(getComputedStyle(base(circle)).minInlineSize).to.equal('36px');

    const restore = forceCoarsePointer(compact);
    try {
      expect(getComputedStyle(base(compact)).minInlineSize).to.equal('44px');
      expect(base(compact).getBoundingClientRect().width).to.be.at.least(44);
      expect(getComputedStyle(base(link)).minInlineSize).to.equal('0px');
      expect(getComputedStyle(base(iconOnly)).minInlineSize).to.equal('36px');
      expect(getComputedStyle(base(circle)).minInlineSize).to.equal('36px');
    } finally {
      restore();
    }
  });

  it('a short and a long label end equal width when the token is set, and the host grows', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="--lr-button-min-inline-size: 400px">
      <lr-button>No</lr-button><lr-button>Save changes</lr-button>
    </div>`);
    const [a, b] = Array.from(wrap.querySelectorAll('lr-button'));
    expect(getComputedStyle(base(a!)).minInlineSize).to.equal('400px');
    expect(a!.getBoundingClientRect().width).to.be.at.least(399.5);
    expect(Math.abs(a!.getBoundingClientRect().width - b!.getBoundingClientRect().width)).to.be.lessThan(1);
    expect(Math.abs(base(a!).getBoundingClientRect().width - a!.getBoundingClientRect().width)).to.be.lessThan(1);
  });
});
