import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import { submenuPanelController, type SubmenuPanel } from '../../../internal/menu-shared.js';
import type { LyraMenu } from '../../lr-menu.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';

function byId<T extends HTMLElement = HTMLElement>(root: ParentNode, id: string): T {
  return root.querySelector(`#${id}`) as T;
}

function submenuSurface(menu: LyraMenu): HTMLElement {
  return menu.shadowRoot!.querySelector('.submenu-surface') as HTMLElement;
}

it("keeps a closed-after-resize lr-menu submenu surface out of an ancestor's scrollable layout", async () => {
  // A plain overflow:auto ancestor establishes no containing block for the submenu surface's
  // default position:fixed, so the reachable shape needs `--lr-positioning-strategy: absolute`
  // (this library's own documented cascade -- see internal/positioning-strategy.ts, which lists
  // lr-menu's private submenu surface by name) to make the once-opened stale placement land
  // inside this container's own scrollable overflow, matching the shipped select/combobox repro.
  const container = await fixture<HTMLDivElement>(html`
    <div style="--lr-positioning-strategy: absolute; position: relative; width: 320px; height: 200px; overflow: auto;">
      <lr-menu label="Row actions" style="width: 120px">
        <lr-menu-item value="share" id="share">
          Share
          <lr-menu data-lr-theme-scope slot="submenu" id="share-menu" style="--lr-transition-fast: 0s">
            <lr-menu-item value="email" id="email">A long submenu label that exceeds the trigger width</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </lr-menu>
    </div>
  `);
  const share = byId<LyraMenuItem>(container, 'share');
  const child = byId<LyraMenu>(container, 'share-menu');
  const surface = submenuSurface(child);
  await share.openSubmenu('none');
  await waitUntil(() => surface.style.left !== '', 'submenu was never positioned');
  await share.closeSubmenu();
  container.style.width = '240px';
  await waitUntil(
    () => container.scrollWidth === container.clientWidth,
    "the settled-closed submenu surface keeps enlarging the ancestor's scrollable layout",
  );
});

it('preserves the submenu close transition while removing the settled-closed layout', async () => {
  const container = await fixture<HTMLDivElement>(html`
    <div>
      <lr-menu label="Row actions">
        <lr-menu-item value="share" id="share">
          Share
          <lr-menu data-lr-theme-scope slot="submenu" id="share-menu" style="--lr-transition-fast: 1s">
            <lr-menu-item value="email" id="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </lr-menu>
    </div>
  `);
  const share = byId<LyraMenuItem>(container, 'share');
  const child = byId<LyraMenu>(container, 'share-menu');
  const surface = submenuSurface(child);
  for (let cycle = 0; cycle < 2; cycle++) {
    await share.openSubmenu('none');
    await waitUntil(
      () => getComputedStyle(surface).visibility === 'visible',
      `opening transition never revealed the submenu on cycle ${cycle}`,
    );
    expect(surface.hidden, `submenu surface stayed hidden while open on cycle ${cycle}`).to.equal(false);
    await share.closeSubmenu();
    await waitUntil(() => surface.getAnimations().length > 0, 'closing transition never started');
    expect(surface.getBoundingClientRect().width, 'closing transition removed layout too early').to.be.greaterThan(0);
    surface.getAnimations().forEach((animation) => animation.finish());
    // An engine may deliver no transitionend after finish(); the bounded fallback then settles at
    // the 1s duration plus 50ms, past waitUntil's 1s default.
    await waitUntil(
      () => surface.hidden === true,
      'submenu surface never left layout once its close transition settled',
      { timeout: 3000 },
    );
  }
});

it('keeps a submenu shown that opens again during its close transition', async () => {
  const container = await fixture<HTMLDivElement>(html`
    <div><lr-menu label="Row actions"><lr-menu-item id="share">Share
      <lr-menu data-lr-theme-scope slot="submenu" id="share-menu" style="--lr-transition-fast: 0.2s">
        <lr-menu-item id="email">Email</lr-menu-item>
      </lr-menu>
    </lr-menu-item></lr-menu></div>
  `);
  const share = byId<LyraMenuItem>(container, 'share');
  const surface = submenuSurface(byId<LyraMenu>(container, 'share-menu'));
  const settled = (): Promise<unknown> => Promise.allSettled(surface.getAnimations().map((animation) => animation.finished));
  await share.openSubmenu('none');
  await waitUntil(() => getComputedStyle(surface).visibility === 'visible', 'the submenu never opened');
  await settled();
  const hidden: boolean[] = [];
  const observer = new MutationObserver(() => hidden.push(surface.hidden !== false));
  observer.observe(surface, { attributes: true, attributeFilter: ['hidden'] });
  await share.closeSubmenu();
  await waitUntil(() => surface.getAnimations().length > 0, 'closing transition never started');
  await share.openSubmenu('none');
  for (let frame = 0; frame < 3; frame++) await new Promise((resolve) => requestAnimationFrame(resolve));
  await settled();
  observer.disconnect();
  expect(hidden, 'the open submenu left the layout').to.deep.equal([]);
  expect(getComputedStyle(surface).visibility).to.equal('visible');
  await share.closeSubmenu();
  await waitUntil(() => surface.hidden, 'the submenu never left the layout after the last close');
});

it('tells its owner that the panel left the layout only once it did', async () => {
  const root = await fixture<HTMLElement>(html`
    <div><button id="anchor">File</button><lr-menu data-lr-theme-scope id="panel" style="--lr-transition-fast: 0.2s">
      <lr-menu-item>New</lr-menu-item></lr-menu></div>
  `);
  const panel = byId<LyraMenu & SubmenuPanel>(root, 'panel');
  const controller = panel[submenuPanelController];
  let told = 0;
  controller.attach(byId(root, 'anchor'), () => undefined, { menubar: true, onHidden: () => { told += 1; } });
  await panel.updateComplete;
  const surface = submenuSurface(panel);
  await controller.show('none');
  await waitUntil(() => getComputedStyle(surface).visibility === 'visible', 'the panel never opened');
  await controller.hide();
  await controller.show('none');
  for (let frame = 0; frame < 3; frame++) await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(told, 'told while the panel is open again').to.equal(0);
  await controller.hide();
  await waitUntil(() => told > 0, 'the owner was never told');
  expect([told, surface.hidden]).to.deep.equal([1, true]);
});
