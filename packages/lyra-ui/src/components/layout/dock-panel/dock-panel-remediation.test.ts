import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { LitElement, css, type TemplateResult } from 'lit';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-dock-panel.js';
import type { LyraDockPanel } from '../../lr-dock-panel.js';

class DockShellHost extends LitElement {
  static override styles = css`:host { display: block; inline-size: 300px; block-size: 200px; }`;
  protected override render(): TemplateResult {
    return html`<lr-dock-panel placement="start" extent="500px" max-extent="100%">panel</lr-dock-panel>`;
  }
}
customElements.define('dock-shell-host', DockShellHost);

async function docked(attributes = ''): Promise<LyraDockPanel> {
  const wrapper = await fixture<HTMLDivElement>(`<div style="display: flex; block-size: 20rem;">
    <div style="flex: 1">main</div><lr-dock-panel placement="end" ${attributes}></lr-dock-panel></div>`);
  const panel = wrapper.querySelector('lr-dock-panel') as LyraDockPanel;
  await panel.updateComplete;
  return panel;
}

const handleOf = (panel: LyraDockPanel): HTMLElement => panel.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
const toggleOf = (panel: LyraDockPanel): HTMLElement => panel.shadowRoot!.querySelector<HTMLElement>('[part="collapse-toggle"]')!;
const keydown = (key: string, init: KeyboardEventInit = {}): KeyboardEvent =>
  new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });

describe('dock-panel at the top of a shadow root', () => {
  it('bounds itself by the shadow host and re-clamps when the host resizes', async () => {
    const host = await fixture<DockShellHost>(html`<dock-shell-host></dock-shell-host>`);
    const panel = host.shadowRoot!.querySelector('lr-dock-panel') as LyraDockPanel;
    await panel.updateComplete;
    expect(panel.getBoundingClientRect().width).to.be.at.most(300);
    host.style.inlineSize = '200px';
    await waitUntil(() => panel.getBoundingClientRect().width <= 200, 'the panel follows its container');
  });
});

describe('dock-panel focus', () => {
  it('moves focus to the collapse toggle when collapsing around focused content', async () => {
    const panel = await docked('collapsible');
    const inside = document.createElement('button');
    inside.textContent = 'inside';
    panel.append(inside);
    await focusByKeyboard(inside);
    panel.collapsed = true;
    await panel.updateComplete;
    expect(panel.shadowRoot!.activeElement === toggleOf(panel)).to.equal(true);
  });

  it('moves focus to the collapse toggle when the focused handle goes away', async () => {
    const panel = await docked('collapsible');
    await focusByKeyboard(handleOf(panel));
    panel.withoutResize = true;
    await panel.updateComplete;
    expect(panel.shadowRoot!.activeElement === toggleOf(panel)).to.equal(true);
  });
});

describe('dock-panel focus without a collapse toggle', () => {
  it('keeps focus on the panel when content collapses it', async () => {
    const panel = await docked();
    const close = document.createElement('button');
    close.textContent = 'close';
    panel.append(close);
    await focusByKeyboard(close);
    panel.collapsed = true;
    await panel.updateComplete;
    expect(document.activeElement === panel).to.equal(true);
  });
});

describe('dock-panel handle keyboard', () => {
  it('leaves modified arrows to the browser', async () => {
    const panel = await docked('extent="300px" min-extent="100px" max-extent="500px"');
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      const event = keydown('ArrowLeft', init);
      handleOf(panel).dispatchEvent(event);
      expect(event.defaultPrevented, JSON.stringify(init)).to.equal(false);
    }
    expect(panel.extent).to.equal('300px');
  });

  it('jumps to the minimum and maximum extent with Home and End', async () => {
    const panel = await docked('extent="300px" min-extent="100px" max-extent="500px"');
    const requested: string[] = [];
    panel.addEventListener('lr-resize-request', (event) => requested.push((event as CustomEvent<{ extent: string }>).detail.extent));
    handleOf(panel).dispatchEvent(keydown('Home'));
    expect(panel.extent).to.equal('100px');
    handleOf(panel).dispatchEvent(keydown('End'));
    expect(panel.extent).to.equal('500px');
    expect(requested).to.deep.equal(['100px', '500px']);
  });
});

describe('dock-panel pointer capture', () => {
  it('survives a pointerdown whose pointer cannot be captured', async () => {
    const panel = await docked('extent="300px" min-extent="100px" max-extent="500px"');
    const down = (pointerId: number): void => {
      handleOf(panel).dispatchEvent(new PointerEvent('pointerdown', { pointerId, isPrimary: true, button: 0, clientX: 200, bubbles: true }));
    };
    down(99);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 99 }));
    let inputs = 0;
    panel.addEventListener('lr-resize-input', () => { inputs += 1; });
    down(100);
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 100, clientX: 150 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 100 }));
    expect(inputs, 'a later drag still starts').to.equal(1);
  });
});

describe('dock-panel handle hit area', () => {
  for (const [placement, property] of [['end', 'width'], ['start', 'width'], ['top', 'height'], ['bottom', 'height']] as const) {
    it(`sizes the ${placement} handle target for the active pointer`, async () => {
      const coarse = window.matchMedia('(hover: none), (pointer: coarse)').matches;
      const measure = async (hitArea: string): Promise<number> => {
        const wrapper = await fixture<HTMLDivElement>(`<div style="display: flex; flex-direction: ${placement === 'top' || placement === 'bottom' ? 'column' : 'row'}; block-size: 20rem; inline-size: 30rem; --lr-theme-icon-button-size: 44px${hitArea}">
          <lr-dock-panel placement="${placement}" extent="200px"></lr-dock-panel></div>`);
        const panel = wrapper.querySelector('lr-dock-panel') as LyraDockPanel;
        await panel.updateComplete;
        return parseFloat(getComputedStyle(handleOf(panel), '::before').getPropertyValue(property));
      };
      const fallback = await measure('');
      const shrunk = await measure('; --lr-dock-panel-handle-hit-area: 3px');
      const enlarged = await measure('; --lr-dock-panel-handle-hit-area: 60px');
      if (coarse) {
        expect(fallback).to.be.at.least(44);
        expect(shrunk).to.be.at.least(44);
      } else {
        const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
        expect(fallback).to.equal(0.75 * remPx);
        expect(shrunk).to.equal(3);
      }
      expect(enlarged).to.equal(60);
    });
  }
});

describe('dock-panel hidden and collapsed states', () => {
  it('keeps the authored extent while an ancestor hides it', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display: none">
      <div style="display: flex; block-size: 20rem; inline-size: 40rem;">
        <div style="flex: 1">main</div><lr-dock-panel placement="end" extent="300px"></lr-dock-panel>
      </div>
    </div>`);
    const panel = wrapper.querySelector('lr-dock-panel') as LyraDockPanel;
    await panel.updateComplete;
    expect(panel.extent).to.equal('300px');
    wrapper.style.display = 'block';
    await waitUntil(() => Math.round(panel.getBoundingClientRect().width) === 300, 'the panel renders its authored extent');
    wrapper.style.display = 'none';
    await nextFrame();
    await nextFrame();
    expect(panel.extent).to.equal('300px');
  });

  it('lays a declaratively collapsed rail out on its first render', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display: flex; block-size: 20rem;"><div style="flex: 1">main</div></div>`);
    const panel = document.createElement('lr-dock-panel') as LyraDockPanel;
    panel.collapsed = true;
    const item = document.createElement('button');
    item.slot = 'rail';
    item.textContent = 'A';
    panel.append(item);
    const rendered: boolean[] = [];
    const proto = Object.getPrototypeOf(panel) as { updated(changed: Map<PropertyKey, unknown>): void };
    (panel as unknown as { updated(changed: Map<PropertyKey, unknown>): void }).updated = (changed) => {
      proto.updated.call(panel, changed);
      rendered.push(panel.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-rail'));
    };
    wrapper.append(panel);
    await panel.updateComplete;
    await nextFrame();
    expect(rendered[0]).to.equal(true);
    expect(getComputedStyle(panel).minInlineSize).to.equal('max-content');
  });

  it('drops the temporary host tab stop when the host does not take focus', async () => {
    const panel = await docked();
    const close = document.createElement('button');
    close.textContent = 'close';
    panel.append(close);
    await focusByKeyboard(close);
    (panel as unknown as { focus(): void }).focus = () => {};
    panel.collapsed = true;
    await panel.updateComplete;
    expect(panel.hasAttribute('tabindex')).to.equal(false);
  });

  it('gives overflowing expanded content a named tab stop', async () => {
    const panel = await docked('aria-label="Notes"');
    const prose = document.createElement('p');
    prose.style.blockSize = '60rem';
    prose.textContent = 'long';
    panel.append(prose);
    const content = panel.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    await waitUntil(() => content.getAttribute('tabindex') === '0', 'overflowing content takes a tab stop');
    expect([content.getAttribute('role'), content.getAttribute('aria-label')]).to.deep.equal(['region', 'Notes']);
    panel.collapsed = true;
    await panel.updateComplete;
    expect(content.hasAttribute('tabindex')).to.equal(false);
  });

  it('paints the hovered collapse toggle with a system colour under forced colors', async () => {
    const panel = await docked('collapsible');
    const toggle = toggleOf(panel);
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const rest = getComputedStyle(toggle).backgroundColor;
      await hoverUntilMatched(toggle, 'pointer did not reach the toggle');
      await waitUntil(() => getComputedStyle(toggle).backgroundColor !== rest, 'hover kept the forced resting fill');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('keeps [part="base"] on border-box sizing so borders do not overflow the host extent', async () => {
    const panel = await docked('extent="200px"');
    const base = panel.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(getComputedStyle(base).boxSizing).to.equal('border-box');
    expect(Math.round(base.getBoundingClientRect().width)).to.equal(Math.round(panel.getBoundingClientRect().width));
  });

  it('paints an inset focus ring on overflowing [part="content"] when focused by keyboard', async () => {
    const panel = await docked('aria-label="Notes" style="--lr-focus-ring-color: rgb(7, 8, 9)"');
    const prose = document.createElement('p');
    prose.style.blockSize = '60rem';
    prose.textContent = 'long';
    panel.append(prose);
    const content = panel.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    await waitUntil(() => content.getAttribute('tabindex') === '0', 'overflowing content takes a tab stop');
    await focusByKeyboard(content);
    const style = getComputedStyle(content);
    expect([style.outlineStyle, style.outlineColor]).to.deep.equal(['solid', 'rgb(7, 8, 9)']);
    expect(parseFloat(style.outlineOffset)).to.be.lessThan(0);
  });

  it('clears pending rail focus across disconnect and adoption so a later reconnect does not steal focus', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display: flex; block-size: 20rem;">
      <button id="outside">Outside</button>
      <lr-dock-panel placement="end" collapsible>
        <button id="inside">Inside</button>
        <button slot="rail" id="rail-btn">Rail</button>
      </lr-dock-panel>
    </div>`);
    const panel = wrapper.querySelector<LyraDockPanel>('lr-dock-panel')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    const inside = wrapper.querySelector<HTMLButtonElement>('#inside')!;
    await panel.updateComplete;
    await focusByKeyboard(inside);
    panel.collapsed = true;
    panel.remove();
    await focusByKeyboard(outside);
    wrapper.append(panel);
    await panel.updateComplete;
    await nextFrame();
    expect(document.activeElement === outside, 'stale rail focus did not steal focus after reconnect').to.equal(true);
  });
});
