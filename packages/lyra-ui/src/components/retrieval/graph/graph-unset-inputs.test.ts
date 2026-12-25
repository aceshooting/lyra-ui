import { expect, waitUntil } from '@open-wc/testing';
import { zoomTransform } from 'd3-zoom';
import { announcementTexts, graphWork, mountGraphPair } from '../../../../test/graph-test-support.js';

type Inputs = Record<'hiddenTypes' | 'selectedNodeIds' | 'selectedEdgeIds', string[] | undefined>;

describe('graph inputs that start unset', () => {
  it('applies a type filter, and counts a selection, set after the property was undefined', async () => {
    const el = await mountGraphPair(7);
    el.nodes = [{ id: 'a', label: 'A', type: 'person' }, { id: 'b', label: 'B', type: 'place' }];
    await el.updateComplete;
    const inputs = el as unknown as Inputs;
    inputs.hiddenTypes = undefined; inputs.selectedNodeIds = undefined; inputs.selectedEdgeIds = undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(2);
    inputs.hiddenTypes = ['place'];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(1);
    inputs.hiddenTypes = [];
    inputs.selectedNodeIds = ['a']; inputs.selectedEdgeIds = ['a->b'];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(2);
    expect(announcementTexts().some(text => /selected/i.test(text))).to.equal(true);
  });

  it('treats every fully transparent notation of a link color as not interactive', async () => {
    const el = await mountGraphPair(7);
    const { scene } = graphWork(el);
    const link = el.simLinks[0]! as unknown as Parameters<typeof scene.isInteractiveLink>[0];
    const interactive = (paint: string) => scene.isInteractiveLink(link, () => paint, 'currentcolor');
    for (const paint of ['transparent', '#fff0', '#ffffff00', 'rgb(1 2 3 / 0%)', 'rgba(1, 2, 3, 0)', 'hsla(1, 2%, 3%, 0.0)']) expect(interactive(paint), paint).to.equal(false);
    for (const paint of ['#fff', '#fff1', '#ffffff01', 'rgb(1 2 3 / 10%)', 'rgba(1, 2, 3, 0.5)', '']) expect(interactive(paint), paint).to.equal(true);
  });

  it('fits the camera on nodes without a position as if they were at the origin, and stays put without nodes', async () => {
    const el = await mountGraphPair(7);
    const { viewport } = graphWork(el);
    const { safeWidth, safeHeight } = viewport;
    const scene = { simNodes: [{ id: 'unplaced' }], nodeRadius: () => 10, hullPadding: 0, visibleCommunityHulls: () => [] } as unknown as Parameters<typeof viewport.fitImmediate2d>[0];
    const transform = () => zoomTransform(viewport.zoomedEl as Element);
    expect(viewport.fitImmediate2d(scene)).to.equal(true);
    const fitted = transform();
    expect(fitted.x).to.be.closeTo(safeWidth / 2, 0.5);
    expect(fitted.y).to.be.closeTo(safeHeight / 2, 0.5);
    expect(viewport.fitImmediate2d({ ...scene, simNodes: [] })).to.equal(false);
    expect(viewport.fitImmediate2d({ ...scene, nodeRadius: () => Number.NaN })).to.equal(false);
    expect([transform().x, transform().y, transform().k]).to.deep.equal([fitted.x, fitted.y, fitted.k]);
  });

  it('fits the animated camera on unplaced nodes too', async () => {
    const el = await mountGraphPair(7);
    const { viewport } = graphWork(el);
    const scene = { simNodes: [{ id: 'unplaced' }], nodeRadius: () => 10, hullPadding: 0, visibleCommunityHulls: () => [] } as unknown as Parameters<typeof viewport.fitImmediate2d>[0];
    viewport.fit2d({ scene, loadFailed: false, retry: () => {} });
    await waitUntil(() => Math.abs(zoomTransform(viewport.zoomedEl as Element).x - viewport.safeWidth / 2) < 0.5, 'the camera did not arrive', { timeout: 5_000 });
    expect(zoomTransform(viewport.zoomedEl as Element).y).to.be.closeTo(viewport.safeHeight / 2, 0.5);
  });

  it('groups a community by its nodes alone when it lists no members', async () => {
    const el = await mountGraphPair(7);
    el.nodes = [{ id: 'a', label: 'A', communityId: 'c' }, { id: 'b', label: 'B' }];
    el.communities = [{ id: 'c', label: 'Only A' }] as unknown as typeof el.communities;
    await el.updateComplete;
    const { scene } = graphWork(el);
    expect(scene.visibleCommunities().map(entry => entry.members.map(node => node.id))).to.deep.equal([['a']]);
    expect(scene.graphItemIdentity(scene.graphItemCount())).to.equal(undefined);
    expect(scene.communityHull([{ id: 'unplaced' }] as unknown as Parameters<typeof scene.communityHull>[0]).every(point => point.x === 0 && point.y === 0)).to.equal(true);
  });

  it('loads the flat scene once for concurrent and later requests', async () => {
    const { scene } = graphWork(document.createElement('lr-graph'));
    const first = scene.ensure2dLoaded();
    expect(scene.ensure2dLoaded() === first).to.equal(true);
    await first;
    expect(scene.ensure2dLoaded() === first).to.equal(false);
    await scene.ensure2dLoaded();
  });
});
