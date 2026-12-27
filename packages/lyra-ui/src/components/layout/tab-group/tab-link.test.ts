import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';
import type { LyraTab } from '../../lr-tab.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';

describe('link tabs', () => {
  it('paints native link and button tabs alike across interaction states', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group activation="manual">
      <lr-tab panel="start">Start</lr-tab>
      <lr-tab panel="button">Action</lr-tab>
      <lr-tab panel="link" href="#link">Action</lr-tab>
    </lr-tab-group>`);
    group.style.setProperty('--lr-tab-group-tab-font-size', '21px');
    // The tabs animate through this token; an unfinished border fade would differ between samples.
    group.style.setProperty('--lr-transition-interactive', 'none');
    group.style.setProperty('--lr-tab-group-hover-color', 'rgb(7, 8, 9)');
    group.style.setProperty('--lr-tab-group-active-color', 'rgb(4, 5, 6)');
    group.style.setProperty('--lr-tab-group-active-bg', 'rgb(1, 2, 3)');
    group.style.setProperty('--lr-tab-group-selected-color', 'rgb(10, 11, 12)');
    group.style.setProperty('--lr-tab-group-indicator-color', 'rgb(13, 14, 15)');
    group.addEventListener('lr-tab-group-select-request', event => event.preventDefault());

    const control = (name: string) => group.shadowRoot!.querySelector<HTMLElement>(`[part="tab"][data-slot="${name}"]`)!;
    const paint = (tab: HTMLElement) => {
      const style = getComputedStyle(tab);
      return {
        decoration: style.textDecorationLine,
        font: style.font,
        color: style.color,
        background: style.backgroundColor,
        indicator: style.borderBlockEndColor,
        outline: style.outline,
        opacity: style.opacity,
      };
    };
    const button = control('button');
    const link = control('link');
    expect(button.localName).to.equal('button');
    expect(link.localName).to.equal('a');
    expect(link.getAttribute('href')).to.equal('#link');
    expect(getComputedStyle(link).fontSize).to.equal('21px');
    expect(paint(link).decoration).to.equal('none');
    expect(paint(link)).to.deep.equal(paint(button));

    const restingColor = paint(button).color;
    const interaction = async (tab: HTMLElement) => {
      try {
        await hoverUntilMatched(tab, 'The tab never received pointer hover');
        await waitUntil(() => getComputedStyle(tab).color === 'rgb(7, 8, 9)');
        const hovered = paint(tab);
        await sendMouse({ type: 'down' });
        await waitUntil(() => getComputedStyle(tab).backgroundColor === 'rgb(1, 2, 3)');
        await waitUntil(() => getComputedStyle(tab).color === 'rgb(4, 5, 6)');
        const pressed = paint(tab);
        await resetMouse();
        await focusByKeyboard(tab);
        expect(tab.matches(':focus-visible')).to.equal(true);
        await waitUntil(() => getComputedStyle(tab).color === restingColor
          && getComputedStyle(tab).backgroundColor === 'rgba(0, 0, 0, 0)');
        const focused = paint(tab);
        expect(focused.outline).to.include('solid');
        tab.blur();
        return { hovered, pressed, focused };
      } finally {
        await resetMouse();
      }
    };
    expect(await interaction(link)).to.deep.equal(await interaction(button));

    const selected = async (tab: HTMLElement, panel: string) => {
      group.show(panel);
      await group.updateComplete;
      expect(tab.getAttribute('aria-selected')).to.equal('true');
      await waitUntil(() => getComputedStyle(tab).color === 'rgb(10, 11, 12)');
      expect(tab.querySelector('[part="active-tab-indicator"]') !== null).to.equal(true);
      await waitUntil(() => getComputedStyle(tab).borderBlockEndColor === 'rgb(13, 14, 15)');
      return paint(tab);
    };
    expect(await selected(link, 'link')).to.deep.equal(await selected(button, 'button'));

    for (const tab of group.querySelectorAll('lr-tab[panel="button"], lr-tab[panel="link"]')) {
      tab.setAttribute('disabled', '');
    }
    await waitUntil(() => control('link').getAttribute('aria-disabled') === 'true'
      && control('button').getAttribute('aria-disabled') === 'true');
    expect(control('link').hasAttribute('href')).to.equal(false);
    expect(getComputedStyle(control('link')).pointerEvents).to.equal('none');
    await waitUntil(() => getComputedStyle(control('button')).color === restingColor);
    expect(paint(control('link'))).to.deep.equal(paint(control('button')));
  });

  it('localizes the close affordance and keeps closing a link separate from activation', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="a">Local</lr-tab><lr-tab panel="b" href="#b" closable>Linked</lr-tab>
    </lr-tab-group>`);
    const tab = group.querySelectorAll('lr-tab')[1]!;
    const close = tab.shadowRoot!.querySelector<HTMLElement>('[part~="close-button"]')!;
    expect(close.title).to.equal('Close');
    tab.strings = { close: 'Fermer' };
    await tab.updateComplete;
    expect(close.title).to.equal('Fermer');
    let closed = false;
    tab.addEventListener('lr-close', () => { closed = true; });
    const click = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    close.dispatchEvent(click);
    expect(closed).to.equal(true);
    expect(click.defaultPrevented).to.equal(true);
    expect(group.active).to.equal('a');
  });

  it('projects safe destinations onto the roving control and updates them', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="a">Local</lr-tab><lr-tab panel="b" href="#b">Linked</lr-tab>
    </lr-tab-group>`);
    const control = () => group.shadowRoot!.querySelector<HTMLElement>('[data-slot="b"][role="tab"]')!;
    expect(group.shadowRoot!.querySelector('[data-slot="a"][role="tab"]')?.localName).to.equal('button');
    expect(control().getAttribute('href')).to.equal('#b');
    expect(control().localName).to.equal('a');
    const descriptor = group.querySelectorAll('lr-tab')[1]!;
    descriptor.disabled = true;
    await waitUntil(() => !control().hasAttribute('href'));
    descriptor.disabled = false;
    descriptor.setAttribute('href', 'javascript:void(0)');
    await waitUntil(() => control().getAttribute('aria-disabled') === 'false');
    expect(control().hasAttribute('href')).to.equal(false);
    descriptor.setAttribute('href', '/changed');
    await waitUntil(() => control().getAttribute('href') === '/changed');
  });

  it('leaves modified clicks to the browser and lets a selection veto cancel navigation', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group activation="manual">
      <lr-tab panel="a">Local</lr-tab><lr-tab panel="b" href="#b">Linked</lr-tab>
    </lr-tab-group>`);
    const control = group.shadowRoot!.querySelector<HTMLElement>('[data-slot="b"][role="tab"]')!;
    const canceled: boolean[] = [];
    group.addEventListener('click', event => {
      canceled.push(event.defaultPrevented);
      event.preventDefault();
    });
    control.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, ctrlKey: true }));
    expect(group.active).to.equal('a');
    group.addEventListener('lr-tab-group-select-request', event => event.preventDefault(), { once: true });
    control.click();
    expect(group.active).to.equal('a');
    await focusByKeyboard(control);
    await sendKeys({ press: 'Space' });
    expect(group.active).to.equal('b');
    expect(canceled).to.deep.equal([false, true, false]);
  });
});

it('does not follow the link of a tab that a listener removed during the selection', async () => {
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
    <lr-tab panel="a">A</lr-tab><lr-tab panel="b" href="#removed-tab">B</lr-tab>
    <div slot="a">A</div><div slot="b">B</div></lr-tab-group>`);
  const control = (): HTMLElement => group.shadowRoot!.querySelector<HTMLElement>('[part~="tab"][data-slot="b"]')!;
  const click = (): MouseEvent => {
    const event = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    control().dispatchEvent(event);
    return event;
  };
  const activated: string[] = [];
  group.addEventListener('lr-activate', (event) => activated.push((event as CustomEvent<{ value: string }>).detail.value));
  group.addEventListener('lr-tab-hide', () => group.querySelector('lr-tab[panel="b"]')!.remove(), { once: true });
  expect(click().defaultPrevented).to.equal(true);
  expect(activated).to.deep.equal([]);
});

describe('an lr-activate listener that takes the link tab away', () => {
  const mountLinks = (): Promise<LyraTabGroup> => fixture<LyraTabGroup>(html`<lr-tab-group>
    <lr-tab panel="a">A</lr-tab><lr-tab panel="b" href="#taken-tab">B</lr-tab>
    <div slot="a">A</div><div slot="b">B</div></lr-tab-group>`);
  const control = (group: LyraTabGroup, slot: string): HTMLElement =>
    group.shadowRoot!.querySelector<HTMLElement>(`[part~="tab"][data-slot="${slot}"]`)!;
  const changes: Record<string, (group: LyraTabGroup, tab: LyraTab) => void> = {
    removes: (_group, tab) => tab.remove(),
    hides: (_group, tab) => { tab.hidden = true; },
    disables: (_group, tab) => { tab.disabled = true; },
    deselects: (group) => { group.active = 'a'; },
  };
  for (const [name, change] of Object.entries(changes)) {
    it(`does not follow or focus a tab it ${name}`, async () => {
      for (const selected of [false, true]) {
        const group = await mountLinks();
        if (selected) group.show('b');
        await group.updateComplete;
        group.addEventListener('lr-activate', () => change(group, group.querySelector<LyraTab>('lr-tab[panel="b"]')!), { once: true });
        const click = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
        control(group, 'b').dispatchEvent(click);
        expect(click.defaultPrevented, `selected before: ${selected}`).to.equal(true);
      }
      const group = await mountLinks();
      control(group, 'a').focus();
      group.addEventListener('lr-activate', () => change(group, group.querySelector<LyraTab>('lr-tab[panel="b"]')!), { once: true });
      control(group, 'a').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
      expect((group.shadowRoot!.activeElement as HTMLElement | null)?.dataset['slot']).to.equal('a');
    });
  }
});
