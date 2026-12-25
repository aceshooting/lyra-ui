import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-chat-composer.js';
import type { LyraChatComposer } from '../../lr-chat-composer.js';

const chip = (label: string): HTMLButtonElement => {
  const button = document.createElement('button');
  button.slot = 'chips';
  button.textContent = label;
  button.style.cssText = 'block-size: 40px; inline-size: 260px; margin: 0; box-sizing: border-box; flex: none';
  return button;
};
const trayOf = (el: LyraChatComposer): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="chips"]')!;
async function composer(count: number, limit = '100px'): Promise<LyraChatComposer> {
  const el = await fixture<LyraChatComposer>(html`<lr-chat-composer lang="en"
    style="inline-size: 320px; --lr-chat-composer-chips-max-block-size: ${limit}"></lr-chat-composer>`);
  el.append(...Array.from({ length: count }, (_, index) => chip(`file ${index}`)));
  return el;
}
/** Free space above and below the chip inside the tray; negative when it is cut off. */
const room = (el: LyraChatComposer, target: Element): number => {
  const [tray, box] = [trayOf(el).getBoundingClientRect(), target.getBoundingClientRect()];
  return Math.min(box.top - tray.top, tray.bottom - box.bottom);
};

describe('lr-chat-composer chips tray', () => {
  it('has no limit, no scrolling and no tab stop by default', async () => {
    const el = await composer(8, 'none');
    await waitUntil(() => trayOf(el).getBoundingClientRect().height >= 320);
    await aTimeout(50);
    const tray = trayOf(el);
    expect(getComputedStyle(tray).overflowY).to.equal('visible');
    expect([tray.hasAttribute('tabindex'), tray.hasAttribute('role')]).to.deep.equal([false, false]);
  });

  it('scrolls inside the limit as a named region, and stops when the chips fit again', async () => {
    const el = await composer(8);
    const tray = trayOf(el);
    await waitUntil(() => tray.tabIndex === 0, 'the tray can be reached');
    expect(tray.getBoundingClientRect().height).to.be.at.most(100.5);
    expect([getComputedStyle(tray).overflowY, tray.getAttribute('role'), tray.getAttribute('aria-label')])
      .to.deep.equal(['auto', 'region', 'Attachments']);
    await expect(el).to.be.accessible({ ignoredRules: ['color-contrast'] });
    for (const node of [...el.children].slice(1)) node.remove();
    await waitUntil(() => !tray.hasAttribute('tabindex'), 'the tab stop is gone');
    expect(getComputedStyle(tray).overflowY).to.equal('visible');
  });

  it('shows an added chip and a chip that gets keyboard focus completely, with room for its ring', async () => {
    const el = await composer(8);
    await waitUntil(() => trayOf(el).tabIndex === 0);
    const added = chip('new file');
    el.append(added);
    await waitUntil(() => room(el, added) >= 1, 'the added chip is in view');
    const first = el.firstElementChild as HTMLElement;
    expect(room(el, first)).to.be.lessThan(0);
    await focusByKeyboard(first);
    await waitUntil(() => room(el, first) >= 1, 'the focused chip is in view');
    const middle = el.children[4] as HTMLElement;
    await focusByKeyboard(middle);
    await waitUntil(() => room(el, middle) >= 1, 'the next focused chip is in view');
  });

  it('follows a chip that grows after it was added', async () => {
    const el = await composer(2);
    const tray = trayOf(el);
    await aTimeout(50);
    expect(tray.hasAttribute('tabindex')).to.equal(false);
    (el.firstElementChild as HTMLElement).style.blockSize = '90px';
    await waitUntil(() => tray.tabIndex === 0, 'the grown chip makes the tray scroll');
  });
});

it('shows the focused control, not its wrapper, when one wrapper holds every chip', async () => {
  const el = await composer(0);
  const wrapper = document.createElement('div');
  wrapper.slot = 'chips';
  wrapper.style.flex = 'none';
  wrapper.append(...Array.from({ length: 8 }, (_, index) => chip(`file ${index}`)));
  for (const node of wrapper.children) (node as HTMLElement).style.display = 'block';
  el.append(wrapper);
  await waitUntil(() => trayOf(el).tabIndex === 0);
  for (const index of [7, 0, 4]) {
    const target = wrapper.children[index] as HTMLElement;
    await focusByKeyboard(target);
    await waitUntil(() => room(el, target) >= 0, `chip ${index} is in view`);
  }
});
