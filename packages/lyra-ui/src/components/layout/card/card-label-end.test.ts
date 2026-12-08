import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-card.js';
import type { LyraCard } from '../../lr-card.js';

const part = (el: LyraCard, name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;

describe('lr-card label-end slot', () => {
  it('sits right after the header content, before the actions', async () => {
    const el = await fixture<LyraCard>(html`<lr-card style="inline-size: 30rem">
      <span slot="header">Title</span><button slot="label-end" type="button">?</button>
      <button slot="header-actions" type="button">Act</button>B</lr-card>`);
    const title = el.querySelector('[slot="header"]')!.getBoundingClientRect();
    const end = part(el, 'label-end').getBoundingClientRect();
    const actions = part(el, 'actions').getBoundingClientRect();
    expect(part(el, 'header').hidden).to.equal(false);
    expect(end.left - title.right).to.be.lessThan(24);
    expect(end.left).to.be.at.least(title.right - 1);
    expect(end.right).to.be.at.most(actions.left + 1);
  });

  it('is hidden while empty and mirrors under rtl', async () => {
    const empty = await fixture<LyraCard>(html`<lr-card><span slot="header">T</span>B</lr-card>`);
    expect(part(empty, 'label-end').hidden).to.equal(true);
    const el = await fixture<LyraCard>(html`<lr-card dir="rtl" style="inline-size: 30rem">
      <span slot="header">Title</span><button slot="label-end" type="button">?</button>B</lr-card>`);
    const title = el.querySelector('[slot="header"]')!.getBoundingClientRect();
    expect(part(el, 'label-end').getBoundingClientRect().right).to.be.at.most(title.left + 1);
  });

  it('opens the header on its own', async () => {
    const el = await fixture<LyraCard>(html`<lr-card><button slot="label-end" type="button">?</button>B</lr-card>`);
    expect(part(el, 'header').hidden).to.equal(false);
  });
});

describe('lr-card label-end alignment', () => {
  const contentStart = (el: LyraCard): number => {
    const header = part(el, 'header');
    return header.getBoundingClientRect().left + parseFloat(getComputedStyle(header).paddingLeft);
  };

  it('starts a solo label-end at the header padding edge', async () => {
    const el = await fixture<LyraCard>(html`<lr-card style="inline-size: 20rem"><button slot="label-end" type="button">?</button>B</lr-card>`);
    expect(Math.abs(part(el, 'label-end').getBoundingClientRect().left - contentStart(el))).to.be.below(1);
  });

  it('starts a wrapped label-end at the header padding edge', async () => {
    const el = await fixture<LyraCard>(html`<lr-card style="inline-size: 12rem">
      <span slot="header">AnIntentionallyLongUnbrokenHeaderTitle</span><button slot="label-end" type="button">?</button>B</lr-card>`);
    const title = el.querySelector('[slot="header"]')!.getBoundingClientRect();
    const end = part(el, 'label-end').getBoundingClientRect();
    expect(end.top).to.be.at.least(title.bottom - 1);
    expect(Math.abs(end.left - contentStart(el))).to.be.below(1);
  });
});
