import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraTodoList } from './todo-list.class.js';
import '../../lr-todo-list.js';

describe('lr-todo-list', () => {
  it('starts collapsed, sorts priorities stably with completed items last, and opens by keyboard', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list dir="rtl" .items=${[
      { text: 'Read', severity: 'info' }, { text: 'Review', severity: 'urgent', icon: 'calendar', count: 0, href: '/review' },
      { text: 'Draft' }, { text: 'Filed', severity: 'urgent', done: true }, { text: 'Send', severity: 'urgent' },
    ]}></lr-todo-list>`);
    const root = el.shadowRoot!;
    const summary = root.querySelector('summary')!;
    expect(summary.textContent?.trim()).to.equal('4 remaining · 5 in all');
    expect(root.querySelector('details')!.open).to.equal(false);
    await focusByKeyboard(summary);
    await sendKeys({ press: 'Enter' });
    expect(root.querySelector('details')!.open).to.equal(true);
    expect([...root.querySelectorAll('[part="text"]')].map(node => node.textContent)).to.deep.equal(['Review', 'Send', 'Draft', 'Read', 'Filed']);
    const icon = root.querySelector('lr-icon')!;
    expect(icon.getAttribute('aria-hidden')).to.equal('true');
    expect(icon.shadowRoot?.querySelectorAll('svg path').length).to.be.greaterThan(0);
    expect(root.querySelector('a')?.getAttribute('href')).to.equal('/review');
    expect(root.querySelector('[part="count"]')?.textContent).to.equal('0');
    expect(root.querySelector('ol')!.textContent).to.include('Completed');
    el.style.inlineSize = '320px';
    expect(getComputedStyle(root.querySelector('a')!).direction).to.equal('rtl');
    expect(root.querySelector('a')!.getBoundingClientRect().height).to.be.at.least(24);
    expect(root.querySelector('details')!.scrollWidth).to.be.at.most(320);
    await expect(el).to.be.accessible();
  });

  it('emits the selected command and renders unsafe destinations as text', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${[
      { text: 'Choose', action: 'choose' }, { text: 'Unsafe', href: 'javascript:void(0)', action: 'unsafe' },
    ]}></lr-todo-list>`);
    const selected = oneEvent(el, 'lr-action');
    const button = el.shadowRoot!.querySelector('button')!;
    await focusByKeyboard(button);
    await sendKeys({ press: 'Space' });
    expect((await selected).detail).to.deep.equal({ action: 'choose', item: { text: 'Choose', action: 'choose' } });
    expect(el.shadowRoot!.querySelectorAll('a,button').length).to.equal(1);
  });

  it('renders caller overrides and the empty slot for invalid data', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${[null, {text: ' '}, {}]}
      .strings=${{ todoListEmpty: 'Nothing pending', todoListSummary: '{remaining}/{total}' }}>
      <span slot="empty">Everything filed</span></lr-todo-list>`);
    const root = el.shadowRoot!;
    expect(root.querySelectorAll('summary').length).to.equal(0);
    const slot = root.querySelector('slot')!;
    expect(slot.textContent).to.equal('Nothing pending');
    expect(slot.assignedElements()[0]?.textContent).to.equal('Everything filed');
    expect(root.querySelectorAll('li').length).to.equal(0);
    await expect(el).to.be.accessible();
    el.items = [{ text: 'Filed', done: true }];
    await el.updateComplete;
    expect(root.querySelector('summary')?.textContent?.trim()).to.equal('0/1');
  });

  it('renders caller path data and respects the reduced-motion preference', async () => {
    await setReducedMotion('no-preference');
    try {
      const path = 'M3 12h18';
      const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${[
        { text: 'Review', iconPath: path, action: 'review' },
      ]}></lr-todo-list>`);
      const root = el.shadowRoot!;
      expect(root.querySelector('lr-icon')?.shadowRoot?.querySelector('path')?.getAttribute('d')).to.equal(path);
      const button = root.querySelector('button')!;
      expect(getComputedStyle(button).transitionProperty).to.include('background-color');
      await setReducedMotion('reduce');
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      expect(getComputedStyle(button).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('exposes the localized empty message when mounted without items', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list></lr-todo-list>`);
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]')!;
    expect(empty.textContent).to.equal('All up to date');
    expect(empty.getBoundingClientRect().height).to.be.greaterThan(0);
    await expect(el).to.be.accessible();
  });
});
