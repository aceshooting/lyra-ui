import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { MapLayersControl, projectMapLayers, type LyraMapLayerChangeDetail } from './map-layers-control.js';

const path = 'M0 0L24 24';
const project = (value: unknown) => projectMapLayers(value, 'Layers', 'Basemap', false);

describe('map layers control input and lifecycle', () => {
  it('skips malformed choices, duplicate ids and revoked lists', () => {
    const revoked = Proxy.revocable<unknown[]>([], {});
    revoked.revoke();
    expect(project({ basemaps: revoked.proxy })).to.equal(undefined);
    expect(project({ basemaps: [null, 'streets', 7, { id: 'a' }] })).to.equal(undefined);
    const layers = project({
      basemaps: [null, { id: 'a', label: 'A' }, { id: 'a', label: 'Again' }],
      groups: [{ id: 'g', label: 'G', overlays: [{ id: 'o', label: 'O', visible: true,
        picker: { multiple: true, values: ['x', 'gone', 3], choices: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }] } }] }],
    })!;
    expect(layers.basemaps.map((choice) => choice.id)).to.deep.equal(['a']);
    expect(layers.groups[0]!.overlays[0]!.picker!.values).to.deep.equal(['x']);
  });

  it('paints each icon mode and stops reporting once removed or disabled', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const changes: LyraMapLayerChangeDetail[] = [];
    const control = new MapLayersControl(host, (change) => { changes.push(change); });
    const basemaps = ['fill', 'stroke', 'fill-stroke'].map((mode) => ({ id: mode, label: mode, icon: { path, mode } }));
    const root = control.onAdd();
    host.append(root);
    control.update(project({ basemaps })!);
    const paints = [...root.querySelectorAll('svg path')].map((icon) => [icon.getAttribute('fill'), icon.getAttribute('stroke')]);
    expect(paints).to.deep.equal([['currentColor', 'none'], ['none', 'currentColor'], ['currentColor', 'currentColor']]);

    const details = root.querySelector('details')!;
    details.open = true;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const [first, second] = [...root.querySelectorAll('input')];
    first!.click();
    expect(changes).to.deep.equal([{ kind: 'basemap', id: 'fill' }]);
    root.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    expect(details.open).to.equal(true);
    await waitUntil(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      return !details.open;
    }, 'a press outside closes the control');

    control.onRemove();
    expect(root.isConnected).to.equal(false);
    second!.click();
    second!.dispatchEvent(new Event('change'));
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    expect(changes.length).to.equal(1);
  });
});

it('offers nothing from a choice list whose length cannot be read and keeps a picker without readable values', () => {
  const unreadable = <T>(rows: T[]): T[] => new Proxy(rows, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') throw new Error('hostile length');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  expect(project({ basemaps: unreadable([{ id: 'a', label: 'A' }]) })).to.equal(undefined);
  const layers = project({ groups: [{ id: 'g', label: 'G', overlays: [{ id: 'o', label: 'O', visible: true,
    picker: { multiple: true, values: unreadable(['x']), choices: [{ id: 'x', label: 'X' }] } }] }] })!;
  const picker = layers.groups[0]!.overlays[0]!.picker!;
  expect([picker.choices.map((choice) => choice.id), picker.values]).to.deep.equal([['x'], []]);
});
