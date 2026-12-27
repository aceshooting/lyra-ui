import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { pageOverflow } from '../../../../test/scroll-lock-state.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-responsive-panel.js';
import type { LyraResponsivePanel } from '../../lr-responsive-panel.js';

describe('lr-responsive-panel interactions', () => {
  it('retints the docked panel through a public background token', async () => {
    const el = await fixture<LyraResponsivePanel>(html`<lr-responsive-panel
      mode="inline"
      open
      style="--lr-responsive-panel-bg: rgb(1, 2, 3)"
      >Body</lr-responsive-panel
    >`);
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    expect(getComputedStyle(panel).backgroundColor).to.equal('rgb(1, 2, 3)');
  });

  it('reflects the host aria-describedby onto the open overlay dialog', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div
      ><p id="note">Explains the panel</p
      ><lr-responsive-panel mode="overlay" open label="P" aria-describedby="note">Body</lr-responsive-panel></div
    >`);
    const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
    await el.updateComplete;
    const owner = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"][role="dialog"], [data-native-modal-carrier]')!;
    const described = owner.ariaDescribedByElements ?? [];
    expect(described.length === 1 && described[0] === wrapper.querySelector('#note')).to.equal(true);
  });

  it('keeps the dialog name following a slotted heading after the heading text changes', async () => {
    const el = await fixture<LyraResponsivePanel>(html`<lr-responsive-panel mode="overlay" open
      ><h2 slot="header">First</h2>Body</lr-responsive-panel
    >`);
    await el.updateComplete;
    const owner = (): HTMLElement =>
      el.shadowRoot!.querySelector<HTMLElement>('[part="panel"][role="dialog"], [data-native-modal-carrier]')!;
    await waitUntil(() => owner().getAttribute('aria-label') === 'First', 'initial heading name');
    el.querySelector('h2')!.textContent = 'Second';
    await waitUntil(() => owner().getAttribute('aria-label') === 'Second', 'the name follows the heading text');
    expect(owner().getAttribute('aria-label')).to.equal('Second');
  });
});

it('preserves an explicit open write by a request listener', async () => {
  const el = await fixture<LyraResponsivePanel>(html`<lr-responsive-panel mode="inline" open>Body</lr-responsive-panel>`);
  let commits = 0;
  el.addEventListener('lr-close-request', () => { el.open = true; });
  el.addEventListener('lr-close', () => commits++);
  el.close();
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(commits).to.equal(0);
});

it('inherits responsive-panel surface and spacing overrides', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="--lr-responsive-panel-docked-radius: 13px; --lr-responsive-panel-docked-border-color: rgb(4, 5, 6); --lr-responsive-panel-padding: 19px; --lr-responsive-panel-gap: 15px">
    <lr-responsive-panel open mode="inline"></lr-responsive-panel>
  </div>`);
  const el = wrapper.querySelector('lr-responsive-panel')!;
  await el.updateComplete;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="panel"]')!).borderTopLeftRadius).to.equal('13px');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="panel"]')!).borderTopColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="body"]')!).paddingTop).to.equal('19px');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="footer"]')!).columnGap).to.equal('15px');
});

it('classifies a scaled container by its layout width before observer delivery', async () => {
  const saved = window.ResizeObserver;
  Reflect.set(window, 'ResizeObserver', undefined);
  try {
    const wrapper = await fixture<HTMLElement>(html`<div style="transform: scale(0.5)">
      <lr-responsive-panel style="inline-size: 900px" open>Content</lr-responsive-panel>
    </div>`);
    const el = wrapper.querySelector('lr-responsive-panel')!;
    await el.updateComplete;
    expect(el.effectiveMode).to.equal('inline');
  } finally {
    Reflect.set(window, 'ResizeObserver', saved);
  }
});

it('accepts a programmatic accessibleLabel on the panel', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-responsive-panel']>(html`<lr-responsive-panel mode="overlay" open>Body</lr-responsive-panel>`);
  el.accessibleLabel = 'Quarterly results';
  await el.updateComplete;
  const owner = el.shadowRoot!.querySelector('[part~="panel"]')!;
  expect(owner.getAttribute('aria-label')).to.equal('Quarterly results');
});

it('starts overlay focus management when opened while detached and then reinserted', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div><lr-responsive-panel mode="overlay" label="Reports"><button>Report action</button></lr-responsive-panel></div>
  `);
  const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
  const action = el.querySelector('button')!;
  el.remove();
  el.open = true;
  wrapper.append(el);
  await waitUntil(() => document.activeElement === action);
  expect(el.open).to.equal(true);
  el.close();
  await waitUntil(() => !el.open);
});

describe('lr-responsive-panel overlay lifecycle', () => {
  const frames = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

  for (const route of ['opened while detached', 'moved into a narrow container'] as const) {
    it(`releases the overlay registration after closing a panel ${route}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <div class="wide" style="inline-size: 900px"></div><div class="narrow" style="inline-size: 300px"></div>
      </div>`);
      const wide = wrapper.querySelector<HTMLElement>('.wide')!;
      const narrow = wrapper.querySelector<HTMLElement>('.narrow')!;
      const el = document.createElement('lr-responsive-panel') as LyraResponsivePanel;
      el.label = 'Reports';
      el.innerHTML = '<button>Report action</button>';
      if (route === 'opened while detached') {
        el.mode = 'overlay';
        wide.append(el);
        await el.updateComplete;
        el.remove();
        el.open = true;
        wide.append(el);
      } else {
        el.open = true;
        wide.append(el);
        await el.updateComplete;
        expect(el.effectiveMode).to.equal('inline');
        narrow.append(el);
      }
      await waitUntil(() => el.effectiveMode === 'overlay' && pageOverflow() === 'hidden');
      el.close();
      await el.updateComplete;
      await frames();
      expect([el.open, pageOverflow(), wide.inert || narrow.inert]).to.deep.equal([false, '', false]);
    });
  }

  it('keeps a server-rendered panel on the server presentation for its hydrating first render', async () => {
    const container = await fixture<HTMLDivElement & { setHTMLUnsafe(value: string): void }>(html`<div style="inline-size: 320px"></div>`);
    container.setHTMLUnsafe('<lr-responsive-panel label="Filters"><template shadowrootmode="open"></template>Body</lr-responsive-panel>');
    const el = container.firstElementChild as LyraResponsivePanel;
    // The hydration code loads late, so the observer and its animation frame run before the first render.
    const host = el as unknown as { scheduleUpdate: () => void | Promise<void> };
    const inherited = host.scheduleUpdate;
    host.scheduleUpdate = async () => {
      host.scheduleUpdate = inherited;
      for (let index = 0; index < 6; index += 1) await nextFrame();
      await inherited.call(el);
    };
    let first: string | undefined;
    // Read before the first render: the measurement right after it may finish before a promise does.
    el.addController({ hostUpdate: () => { first ??= el.effectiveMode; } });
    await waitUntil(() => el.effectiveMode === 'overlay', 'the browser allocation applies after hydration');
    expect(first).to.equal('inline');
  });

  it('names the dialog from a heading nested in a slotted header wrapper', async () => {
    const el = await fixture<LyraResponsivePanel>(html`<lr-responsive-panel mode="overlay" open
      ><div slot="header"><h2>Settings</h2><button>Close</button></div>Body</lr-responsive-panel
    >`);
    const owner = (): HTMLElement =>
      el.shadowRoot!.querySelector<HTMLElement>('[part="panel"][role="dialog"], [data-native-modal-carrier]')!;
    await el.updateComplete;
    expect(owner().getAttribute('aria-label')).to.equal('Settings');
  });

  it('pads only the viewport edges each overlay shape touches and outlines partial sheets under forced colors', async () => {
    const el = await fixture<LyraResponsivePanel>(html`<lr-responsive-panel mode="overlay" open label="Sheet"
      style="--lr-safe-area-top: 11px; --lr-safe-area-bottom: 12px; --lr-safe-area-inline-start: 13px; --lr-safe-area-inline-end: 14px"
      >Body</lr-responsive-panel>`);
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    const padding = (): string => {
      const style = getComputedStyle(panel);
      return [style.paddingTop, style.paddingBottom, style.paddingLeft, style.paddingRight].join(' ');
    };
    const edges: Record<string, string> = {};
    for (const shape of ['fullscreen', 'bottom-sheet', 'start', 'end'] as const) {
      el.shape = shape;
      await el.updateComplete;
      edges[shape] = padding();
    }
    expect(edges).to.deep.equal({
      fullscreen: '11px 12px 13px 14px',
      'bottom-sheet': '0px 12px 13px 14px',
      start: '11px 12px 13px 0px',
      end: '11px 12px 0px 14px',
    });
    await setForcedColors('active');
    try {
      expect(matchMedia('(forced-colors: active)').matches).to.equal(true);
      const borders: Record<string, string> = {};
      for (const shape of ['fullscreen', 'bottom-sheet', 'start', 'end'] as const) {
        el.shape = shape;
        await el.updateComplete;
        const style = getComputedStyle(panel);
        borders[shape] = [style.borderTopStyle, style.borderRightStyle, style.borderBottomStyle, style.borderLeftStyle].join(' ');
      }
      expect(borders).to.deep.equal({
        fullscreen: 'none none none none',
        'bottom-sheet': 'solid none none none',
        start: 'none solid none none',
        end: 'none none none solid',
      });
    } finally {
      await setForcedColors('none');
    }
  });
});

it('re-resolves its native modal surface when an open overlay leaves a native modal dialog', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><dialog><lr-responsive-panel mode="overlay" label="Tools"
    ><button>Apply</button></lr-responsive-panel></dialog></div>`);
  const native = wrapper.querySelector('dialog')!;
  const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
  try {
    native.showModal();
    el.open = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-native-modal-carrier]') === null).to.equal(true);
    wrapper.append(el);
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[data-native-modal-carrier]') !== null,
      'outside the modal dialog the panel needs its own native modal surface', { timeout: 500 });
  } finally {
    el.open = false;
    native.close();
  }
});
