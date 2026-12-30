import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import { LyraKnowledgeGraphExplorer } from '../../lr-knowledge-graph-explorer.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
it('shares one dimming projection between node and edge bindings', async () => {
 const nodes=Array.from({length:1000},(_,i)=>({id:`n${i}`,label:`Node ${i}`}));
 const el=await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${nodes} query="Node 1"></lr-knowledge-graph-explorer>`);
 const seam=el as unknown as {graphModel:{nodes:unknown[]};computedDimmedNodeIds:unknown;computedDimmedLinkIds:unknown};
 el.query='Node 2';
 const source=seam.graphModel.nodes;const original=Array.prototype.filter;let scans=0;
 Array.prototype.filter=function(...args:Parameters<typeof original>){if(this===source)scans++;return Reflect.apply(original,this,args);};
 try {void seam.computedDimmedNodeIds;void seam.computedDimmedLinkIds;recordScaleMeasurement('lr-knowledge-graph-explorer','dimming@1000',{scans});expect(scans).to.be.at.most(2);}
 finally {Array.prototype.filter=original;}
});

it('releases retained index maps on confirmed disconnect and rebuilds cleanly on reconnect', async () => {
 const nodes = Array.from({ length: 40 }, (_, i) => ({ id: `k${i}`, label: `Entity ${i}`, communityId: 'c1' }));
 const edges = Array.from({ length: 39 }, (_, i) => ({ id: `e${i}`, source: `k${i}`, target: `k${i + 1}` }));
 const el = await fixture<LyraKnowledgeGraphExplorer>(
  html`<lr-knowledge-graph-explorer .nodes=${nodes} .edges=${edges} .communities=${[{ id: 'c1', label: 'Cluster 1', memberIds: ['k0'] }]}></lr-knowledge-graph-explorer>`,
 );
 const seam = el as unknown as {
  index: { nodeById: Map<string, unknown>; linksByNodeId: Map<string, unknown[]>; communityLabelById: Map<string, unknown> };
 };
 expect(seam.index.nodeById.size).to.equal(40);
 expect(seam.index.linksByNodeId.size).to.equal(40);
 el.remove();
 await aTimeout(15);
 expect(seam.index.nodeById.size).to.equal(0);
 expect(seam.index.linksByNodeId.size).to.equal(0);
 expect(seam.index.communityLabelById.size).to.equal(0);
 const host = document.createElement('div');
 document.body.append(host);
 try {
  host.append(el);
  await el.updateComplete;
  expect(seam.index.nodeById.size).to.equal(40);
  expect(seam.index.linksByNodeId.get('k1')?.length).to.equal(2);
  el.selectedNodeId = 'k1';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-entity-card')?.entity?.degree).to.equal(2);
 } finally {
  host.remove();
 }
});
