import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraKnowledgeGraphExplorer } from './knowledge-graph-explorer.class.js';
import '../../lr-knowledge-graph-explorer.js';
describe('optional explorer children', function () {
 this.retries(0);
 it('loads no detail components for a blank or unknown selection', async () => {
  const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${[{id:'a',label:'Alpha'}]}></lr-knowledge-graph-explorer>`);
  for (const id of ['   ', 'missing']) {
   el.selectedNodeId = id;
   await el.updateComplete;
   expect(customElements.get('lr-entity-card') === undefined, JSON.stringify(id)).to.equal(true);
   expect(customElements.get('lr-neighbor-list') === undefined, JSON.stringify(id)).to.equal(true);
  }
 });
 it('registers detail components when the first selected entity appears', async () => {
  const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${[{id:'a',label:'Alpha'}]}></lr-knowledge-graph-explorer>`);
  expect(customElements.get('lr-entity-card') === undefined).to.equal(true);
  expect(customElements.get('lr-neighbor-list') === undefined).to.equal(true);
  el.selectedNodeId = 'a';
  await el.updateComplete;
  const card = el.shadowRoot!.querySelector('lr-entity-card')!;
  expect(card.matches(':defined')).to.equal(true);
  expect(card.entity?.label).to.equal('Alpha');
  // lr-entity-card documents the entity's label as its `title` part.
  expect(card.shadowRoot!.querySelector('[part="title"]')?.textContent?.trim()).to.equal('Alpha');
  const neighbors = el.shadowRoot!.querySelector('lr-neighbor-list')!;
  expect(neighbors.matches(':defined')).to.equal(true);
  expect(neighbors.shadowRoot!.querySelector('[part="base"]') !== null).to.equal(true);
});

it('loads the path child only when its data is present', async () => {
  expect(customElements.get('lr-path-strip')===undefined).to.equal(true);
  const el=await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${[{id:'a',label:'A'}]}></lr-knowledge-graph-explorer>`);
  el.pinnedNodeIds=['a'];await el.updateComplete;
  expect(typeof customElements.get('lr-chip')).to.equal('function');
  expect(customElements.get('lr-path-strip')===undefined).to.equal(true);
  el.path=[{kind:'node',node:{id:'a',label:'A'}}];await el.updateComplete;
  expect(typeof customElements.get('lr-path-strip')).to.equal('function');
  const strip = el.shadowRoot!.querySelector('lr-path-strip')!;
  expect(strip !== null).to.equal(true);
  expect(strip.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(1);
 });

const path = [{kind:'node' as const,node:{id:'a',label:'A'}}];
type PathLoader = {loadOptionalPath():Promise<void>};
it('awaits initially supplied path registration before mounting dependent DOM', async () => {
 const host=await fixture<HTMLDivElement>(html`<div></div>`);
 const el=document.createElement('lr-knowledge-graph-explorer') as LyraKnowledgeGraphExplorer;
 el.path=path;
 const seam=el as unknown as PathLoader;const original=seam.loadOptionalPath;
 let release!:()=>void;const held=new Promise<void>(resolve=>release=resolve);let started=false;
 seam.loadOptionalPath=async()=>{started=true;await held;await original.call(el);};
 host.append(el);await waitUntil(()=>started);
 let settled=false;const done=el.updateComplete.then(()=>settled=true);await Promise.resolve();
 expect(settled).to.equal(false);expect(el.shadowRoot!.querySelector('lr-path-strip')===null).to.equal(true);
 release();await done;
 expect(el.shadowRoot!.querySelector('lr-path-strip')!==null).to.equal(true);
});
it('ignores cleared and disconnected pending paths, then reloads on reconnect', async () => {
 const host=await fixture<HTMLDivElement>(html`<div></div>`);
 const el=document.createElement('lr-knowledge-graph-explorer') as LyraKnowledgeGraphExplorer;host.append(el);await el.updateComplete;
 const seam=el as unknown as PathLoader;const original=seam.loadOptionalPath;
 let release!:()=>void;const held=new Promise<void>(resolve=>release=resolve);let loads=0;
 seam.loadOptionalPath=async()=>{loads++;await held;await original.call(el);};
 el.path=path;await waitUntil(()=>loads===1);
 el.path=[];await el.updateComplete;
 el.path=path;await waitUntil(()=>loads===2);el.remove();
 release();await new Promise(resolve=>setTimeout(resolve,0));
 expect(el.shadowRoot!.querySelector('lr-path-strip')===null).to.equal(true);
 host.append(el);await el.updateComplete;
 expect(loads).to.equal(3);expect(el.shadowRoot!.querySelector('lr-path-strip')!==null).to.equal(true);
});
it('shows a localized failed-import fallback and recovers after clearing the path', async () => {
 const host=await fixture<HTMLDivElement>(html`<div></div>`);
 const el=document.createElement('lr-knowledge-graph-explorer') as LyraKnowledgeGraphExplorer;
 const seam=el as unknown as PathLoader;const original=seam.loadOptionalPath;
 seam.loadOptionalPath=async()=>{throw new Error('Internal loader detail');};
 el.strings={statusError:'Path unavailable'};el.path=path;host.append(el);await el.updateComplete;
 expect(el.shadowRoot!.querySelector('[part="path"]')?.textContent).to.equal('Path unavailable');
 expect(el.shadowRoot!.querySelector('lr-path-strip')===null).to.equal(true);
 el.path=[];await el.updateComplete;seam.loadOptionalPath=original;
 el.path=path;await el.updateComplete;
 expect(el.shadowRoot!.querySelector('lr-path-strip')!==null).to.equal(true);
});

it('asks again for a failed path or details part with the next path or node', async () => {
 const el=await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${[{id:'a',label:'A'},{id:'b',label:'B'}]}></lr-knowledge-graph-explorer>`);
 const seam=el as unknown as PathLoader&{loadOptionalDetails():Promise<void>};
 const loadPath=seam.loadOptionalPath;const loadDetails=seam.loadOptionalDetails;let loads=0;
 seam.loadOptionalPath=async()=>{loads++;throw new Error('offline');};
 seam.loadOptionalDetails=async()=>{loads++;throw new Error('offline');};
 el.path=path;await el.updateComplete;el.requestUpdate();await el.updateComplete;
 expect(loads).to.equal(1);
 seam.loadOptionalPath=loadPath;
 el.path=[{kind:'node',node:{id:'b',label:'B'}}];await el.updateComplete;
 expect(el.shadowRoot!.querySelector('lr-path-strip')!==null).to.equal(true);
 el.strings={statusError:'Details unavailable'};el.selectedNodeId='a';await el.updateComplete;
 expect(el.shadowRoot!.querySelector('p[part="detail-card"]')?.textContent).to.equal('Details unavailable');
 expect(el.shadowRoot!.querySelector('lr-entity-card')===null).to.equal(true);
 seam.loadOptionalDetails=loadDetails;
 el.selectedNodeId='b';await el.updateComplete;
 expect(el.shadowRoot!.querySelector('lr-entity-card')?.entity?.label).to.equal('B');
 expect(el.shadowRoot!.querySelector('p[part="detail-card"]')===null).to.equal(true);
});

it('settles an update while detached and loads the path after a reconnect', async () => {
 const el=await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${[{id:'a',label:'A'}]}></lr-knowledge-graph-explorer>`);
 const parent=el.parentNode!;el.remove();
 el.path=[{kind:'node',node:{id:'a',label:'A'}}];await el.updateComplete;
 await new Promise(resolve=>setTimeout(resolve,0));
 parent.append(el);await el.updateComplete;
 expect(el.shadowRoot!.querySelector('lr-path-strip')!==null).to.equal(true);
});

it('settles an update while detached when the path and details code is already loaded', async () => {
 const el=await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer .nodes=${[{id:'a',label:'A'}]}></lr-knowledge-graph-explorer>`);
 el.path=path;el.selectedNodeId='a';await el.updateComplete;
 el.path=[];el.selectedNodeId=null;await el.updateComplete;
 const parent=el.parentNode!;el.remove();
 el.path=path;el.selectedNodeId='a';
 // wait-reason: only a hung update waits this long; the check needs an end to report it.
 const settled=await Promise.race([el.updateComplete.then(()=>true),new Promise<boolean>(resolve=>setTimeout(resolve,1000,false))]);
 expect(settled).to.equal(true);
 parent.append(el);await el.updateComplete;
 expect(el.shadowRoot!.querySelector('lr-path-strip')!.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(1);
});
});
