import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import { activeFill } from '../../internal/interactive-control.styles.js';
import '../lr-alert.js';
import '../lr-navigation-menu-item.js';
import '../lr-toast-item.js';

const RED = 'rgb(255, 0, 0)';
const GREEN = 'rgb(0, 128, 0)';

afterEach(() => resetMouse());

for (const [name, markup, part, tokens, color] of [
  ['lr-toast-item', '<lr-toast-item duration="0">Saved</lr-toast-item>', 'close-button',
    `--lr-icon-button-hover-bg: ${RED}; --lr-icon-button-hover-color: ${GREEN}`, GREEN],
  ['lr-alert', '<lr-alert open closable>Saved</lr-alert>', 'close-button', `--lr-icon-button-hover-bg: ${RED}`, undefined],
  ['an open lr-navigation-menu-item', '<lr-navigation-menu-item open>Products<div slot="panel">Panel</div></lr-navigation-menu-item>', 'base-open',
    `--lr-navigation-menu-item-hover-bg: ${RED}; --lr-navigation-menu-item-open-bg: rgb(0, 0, 255)`, undefined],
] as const) {
  it(`mixes the press of ${name} from the hover colour that is set`, async () => {
    const root = await fixture<HTMLElement>(html`<div data-lr-theme-scope style="padding: 60px; inline-size: 400px; --lr-transition-interactive: none; --lr-transition-fast: 0s"></div>`);
    root.innerHTML = markup;
    const el = root.firstElementChild as HTMLElement & { updateComplete: Promise<unknown> };
    el.style.cssText = tokens;
    await el.updateComplete;
    const probe = document.createElement('span');
    probe.style.background = activeFill(RED).cssText;
    root.append(probe);
    const expected = getComputedStyle(probe).backgroundColor;
    let button!: HTMLElement;
    await waitUntil(() => (button = el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!), 'the control renders');
    await hoverUntilMatched(button, 'the pointer reaches the control');
    await sendMouse({ type: 'down' });
    try {
      await waitUntil(() => button.matches(':active') && getComputedStyle(button).backgroundColor === expected,
        `the press paints ${expected}`);
      if (color) await waitUntil(() => getComputedStyle(button).color === color, 'the press keeps the hover text colour');
    } finally {
      await sendMouse({ type: 'up' });
    }
  });
}
