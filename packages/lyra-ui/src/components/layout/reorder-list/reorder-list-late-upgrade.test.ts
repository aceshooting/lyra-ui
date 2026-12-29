import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-reorder-list.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { LyraIconButton } from '../../forms/icon-button/icon-button.class.js';
import { LyraReorderItem } from './reorder-item.class.js';

describe('<lr-reorder-list> upgraded before its items', () => {
  it('waits for the items to upgrade, then resolves their boundaries', async () => {
    // Nodes parsed in an inert document upgrade in tree order when connected: the list connects
    // (and syncs) while its items are still un-upgraded elements.
    const parsed = document.implementation.createHTMLDocument('');
    parsed.body.innerHTML = `<lr-reorder-list label="Priorities">
      <lr-reorder-item value="a">Alpha</lr-reorder-item>
      <lr-reorder-item value="b">Beta</lr-reorder-item>
    </lr-reorder-list>`;
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.append(...parsed.body.childNodes);
    const items = [...host.querySelectorAll<LyraReorderItem>('lr-reorder-item')];
    await Promise.resolve();
    await Promise.all(items.map((item) => item.updateComplete));
    expect(items.map((item) => [item.atStart, item.atEnd])).to.deep.equal([[true, false], [false, true]]);
  });
});

it('tracks item upgrades from two registries independently', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const list = await fixture<HTMLElement>(html`<lr-reorder-list label="Priorities"></lr-reorder-list>`);
  const scopes = ['a', 'b'].map(value => {
    const scope = createScopedRegistry({ 'lr-icon-button': LyraIconButton });
    const root = scope.attachShadow(document.createElement('div'));
    root.innerHTML = `<lr-reorder-item value="${value}">${value}</lr-reorder-item>`;
    list.append(root.firstElementChild!);
    return scope;
  });
  const items = [...list.querySelectorAll<LyraReorderItem>('lr-reorder-item')];
  await nextFrame();
  scopes[1]!.define('lr-reorder-item', LyraReorderItem);
  await waitUntil(() => items[1]!.atStart && items[1]!.atEnd, 'the second item is ready first');
  scopes[0]!.define('lr-reorder-item', LyraReorderItem);
  await waitUntil(() => items[0]!.atStart, 'the first item is now ready');
  expect(items.map(item => [item.atStart, item.atEnd])).to.deep.equal([[true, false], [false, true]]);
});
