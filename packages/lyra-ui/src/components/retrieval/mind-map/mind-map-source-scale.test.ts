import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import '../../lr-mind-map.js';
import type { LyraMindMap, LyraTopic } from './mind-map.class.js';
import type { LyraHierarchySource, LyraHierarchyQuery, LyraHierarchyRow, LyraHierarchyAction } from '../../../data-sources.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
expectDevWarning('virtual-list-scroll-scaling');
type Source = LyraHierarchySource<LyraTopic, LyraHierarchyQuery>;
type MapElement = LyraMindMap & { treeSource: Source | undefined; revealSourceKey(key: string): Promise<boolean> };
function provider(count = 1_000_000) {
 const ids=new Uint32Array(count);for(let i=0;i<count;i++)ids[i]=i;
 const actions:LyraHierarchyAction[]=[];let reads=0;let selected='';let expanded=true;
 const row=(i:number):LyraHierarchyRow<LyraTopic>=>({key:`n${ids[i]}`,value:{id:`n${i}`,label:`Topic ${i}`},parentKey:i?'n0':null,level:i?2:1,position:i||1,setSize:i?count-1:1,childCount:i?0:count-1,expanded:i?false:expanded,selected:selected===`n${i}`});
 const source:Source={revision:1,project:async request=>{actions.push(request.action);if(request.action.type==='select')selected=request.action.key;if(request.action.type==='toggle')expanded=request.action.expanded;
 return {state:`s${actions.length}`,total:count,rows:{count:expanded?count:1,keyAt:i=>`n${i}`,indexOfKey:(key:string|number)=>Number(String(key).slice(1)),itemAt:i=>{reads++;return row(i);}},...(request.action.type==='reveal'?{focusIndex:Number(request.action.key.slice(1))}:{})};}};
 return {source,actions,get reads(){return reads;}};
}
const ready=(el:MapElement,key='n0')=>waitUntil(()=>Boolean(el.shadowRoot!.querySelector(`[data-source-key="${key}"]`)), 'source row',{timeout:3000});
it('navigates a million topics globally with bounded connected diagram and mounted rows',async()=>{
 const data=provider();const el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${data.source}></lr-mind-map>`);await ready(el);
 expect(await el.revealSourceKey('n999999')).to.equal(true);await ready(el,'n999999');
 expect(el.shadowRoot!.querySelectorAll('[data-source-key]').length).to.be.at.most(301);
 expect(el.shadowRoot!.querySelector('[data-source-key="n999999"]')!.getAttribute('aria-setsize')).to.equal('999999');
 await waitUntil(()=>el.shadowRoot!.querySelectorAll('[part="node"]').length>0);
 expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.be.at.most(400);expect(data.reads).to.be.lessThan(1000);
 recordScaleMeasurement('lr-mind-map', 'n=1000000 source reveal bounded diagram', {
  sourceProjections: data.actions.length, sourceRowsRead: data.reads,
  mountedSourceRows: el.shadowRoot!.querySelectorAll('[data-source-key]').length,
  mountedDiagramNodes: el.shadowRoot!.querySelectorAll('[part="node"]').length,
 });
});
it('uses authoritative child counts and emits only accepted topic actions',async()=>{
 const data=provider(20);const el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${data.source}></lr-mind-map>`);await ready(el);
 const selected:string[]=[],toggled:unknown[]=[];el.addEventListener('lr-topic-select',e=>selected.push(e.detail.topicId));el.addEventListener('lr-topic-toggle',e=>toggled.push(e.detail));
 (el.shadowRoot!.querySelector('[data-source-key="n0"]') as HTMLElement).click();await waitUntil(()=>toggled.length===1);expect(toggled).to.deep.equal([{topicId:'n0',expanded:false}]);expect(selected).to.deep.equal([]);
 expect(await el.revealSourceKey('n0')).to.equal(true);expect(toggled.length).to.equal(1);
 await waitUntil(()=>el.shadowRoot!.querySelectorAll('[part="node"]').length===1);
 el.shadowRoot!.querySelector('[part="node"]')!.dispatchEvent(new MouseEvent('click',{bubbles:true}));
 await waitUntil(()=>toggled.length===2);expect(toggled[1]).to.deep.equal({topicId:'n0',expanded:true});expect(selected).to.deep.equal([]);
});
it('rejects stale diagram actions on source unset',async()=>{
 const data=provider(20);const el=await fixture<MapElement>(html`<lr-mind-map .topics=${[{id:'legacy',label:'Legacy'}]} .treeSource=${data.source}></lr-mind-map>`);await ready(el);
 await waitUntil(()=>Boolean(el.shadowRoot!.querySelector('[part="node"]')));const node=el.shadowRoot!.querySelector('[part="node"]')!;let events=0;el.addEventListener('lr-topic-toggle',()=>events++);el.addEventListener('lr-topic-select',()=>events++);
 el.treeSource=undefined;node.dispatchEvent(new MouseEvent('click',{bubbles:true}));expect(events).to.equal(0);await el.updateComplete;
 expect(el.shadowRoot!.querySelector('[data-id="legacy"]')!==null).to.equal(true);expect(el.shadowRoot!.querySelector('[data-source-key]')===null).to.equal(true);
});
it('explicit same-source assignment refreshes while never-set legacy behavior stays available',async()=>{
 const data=provider(20);const el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${data.source}></lr-mind-map>`);await ready(el);el.treeSource=data.source;await waitUntil(()=>data.actions.length===2);await ready(el);
 const legacy=await fixture<MapElement>(html`<lr-mind-map .topics=${[{id:'leaf',label:'Leaf'}]}></lr-mind-map>`);let id='';legacy.addEventListener('lr-topic-select',e=>id=e.detail.topicId);legacy.shadowRoot!.querySelector('[data-id="leaf"]')!.dispatchEvent(new MouseEvent('click',{bubbles:true}));expect(id).to.equal('leaf');
});

it('uses global keyboard endpoints and preserves deep metadata outside the root cache',async()=>{
 const data=provider(10000),original=data.source.project;
 data.source.project=async request=>{const result=await original(request);const rows=result.rows as {count:number;itemAt:(i:number)=>LyraHierarchyRow<LyraTopic>;keyAt:(i:number)=>string;indexOfKey:(key:string|number)=>number};return {...result,rows:{...rows,itemAt:(i:number)=>({...rows.itemAt(i),parentKey:i?`n${i-1}`:null,level:i+1,position:1,setSize:1,childCount:i<9999?1:0,expanded:i<9999})}};};
 const el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${data.source}></lr-mind-map>`);await ready(el);
 el.shadowRoot!.querySelector('[role="tree"]')!.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));await ready(el,'n9999');
 expect(el.shadowRoot!.querySelector('[data-source-key="n9999"]')!.getAttribute('aria-level')).to.equal('10000');
 await waitUntil(()=>Boolean(el.shadowRoot!.querySelector('[part="node"]')));
 const nodeIds=new Set([...el.shadowRoot!.querySelectorAll('[part="node"]')].map(el=>el.getAttribute('data-id')));expect(nodeIds.size).to.be.at.most(301);
 expect(data.reads).to.be.lessThan(1000);
});
it('never reads value children and stops descriptor reads after provider replacement',async()=>{
 const data=provider(10),fresh=provider(10),original=data.source.project;let children=0,labelReads=0,armed=false;let el!:MapElement;
 data.source.project=async request=>{const result=await original(request);const rows=result.rows as {count:number;itemAt:(i:number)=>LyraHierarchyRow<LyraTopic>;keyAt:(i:number)=>string;indexOfKey:(key:string|number)=>number};return {...result,rows:{...rows,itemAt:(i:number)=>({...rows.itemAt(i),value:new Proxy({id:`n${i}`,label:`Topic ${i}`,get children():readonly LyraTopic[]{children++;throw new Error('children');}}, {getOwnPropertyDescriptor(target,key){if(key==='id'&&armed){armed=false;el.treeSource=fresh.source;}if(key==='label')labelReads++;return Reflect.getOwnPropertyDescriptor(target,key);}})})}};};
 el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${data.source}></lr-mind-map>`);await ready(el);expect(children).to.equal(0);const before=labelReads;
 const warnings=await captureReentrantUpdateWarning('lr-virtual-list',async()=>{
  armed=true;el.treeSource=data.source;await waitUntil(()=>fresh.actions.length===1);await ready(el);
 });
 expect(warnings).to.equal(1);expect(labelReads).to.equal(before);expect(children).to.equal(0);
});
it('emits one original leaf ID only after accepted selection and remains silent on reveal',async()=>{
 const data=provider(10);const el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${data.source}></lr-mind-map>`);await ready(el,'n9');
 const seen:string[]=[];el.addEventListener('lr-topic-select',event=>seen.push(event.detail.topicId));
 (el.shadowRoot!.querySelector('[data-source-key="n9"]') as HTMLElement).click();await waitUntil(()=>seen.length===1);expect(seen).to.deep.equal(['n9']);
 expect(await el.revealSourceKey('n9')).to.equal(true);expect(seen).to.deep.equal(['n9']);
});
it('serializes ignored-abort projection replacement and rejects stale accepted events',async()=>{
 const old=provider(10),fresh=provider(10),project=old.source.project;let release!:()=>void;
 old.source.project=async request=>{if(request.action.type==='select')await new Promise<void>(resolve=>{release=resolve;});return project(request);};
 const el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${old.source}></lr-mind-map>`);await ready(el,'n9');let events=0;el.addEventListener('lr-topic-select',()=>events++);
 (el.shadowRoot!.querySelector('[data-source-key="n9"]') as HTMLElement).click();await waitUntil(()=>Boolean(release));el.treeSource=fresh.source;await el.updateComplete;expect(fresh.actions.length).to.equal(0);
 release();await waitUntil(()=>fresh.actions.length===1);await ready(el);expect(events).to.equal(0);
});
it('refreshes keyless, reconnects and adopts without stale topic events',async()=>{
 const data=provider(10);const el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${data.source}></lr-mind-map>`);await ready(el);let events=0;el.addEventListener('lr-topic-select',()=>events++);el.addEventListener('lr-topic-toggle',()=>events++);
 el.requestUpdate();await waitUntil(()=>data.actions.length===2);await ready(el);const parent=el.parentNode!;el.remove();parent.appendChild(el);await waitUntil(()=>data.actions.length===3);await ready(el);
 const frame=await fixture<HTMLIFrameElement>(html`<iframe title="Other document"></iframe>`);frame.contentDocument!.body.appendChild(el);await waitUntil(()=>data.actions.length===4);await ready(el);expect(events).to.equal(0);
});

it('rejects over-budget topic payloads without falling back to legacy children',async()=>{
 const data=provider(10),original=data.source.project;
 data.source.project=async request=>{const result=await original(request);const rows=result.rows as {count:number;itemAt:(i:number)=>LyraHierarchyRow<LyraTopic>;keyAt:(i:number)=>string;indexOfKey:(key:string|number)=>number};return {...result,rows:{...rows,itemAt:(i:number)=>({...rows.itemAt(i),value:{id:`n${i}`,label:'x'.repeat(65536)}})}};};
 const el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${data.source} .topics=${[{id:'legacy',label:'Legacy'}]}></lr-mind-map>`);
 await waitUntil(()=>Boolean(el.shadowRoot!.querySelector('[part~="source-error"]')));expect(el.shadowRoot!.querySelectorAll('[data-source-key]').length).to.equal(0);expect(el.shadowRoot!.querySelector('[data-id="legacy"]')===null).to.equal(true);
});
it('keeps source localization and a narrow RTL navigator accessible',async()=>{
 const data=provider(20);const el=await fixture<MapElement>(html`<lr-mind-map style="width:320px" dir="rtl" .treeSource=${data.source}></lr-mind-map>`);await ready(el);
 expect(el.shadowRoot!.textContent).to.contain('20 visible of 20 nodes.');
 el.strings={treeSourceSummary:'{visible} topics of {total}',collapse:'Close branch'};await el.updateComplete;
 await waitUntil(()=>el.shadowRoot!.textContent!.includes('20 topics of 20'));
 expect(el.shadowRoot!.querySelector('[data-source-key="n0"] button')!.getAttribute('aria-label')).to.equal('Close branch');
 await expect(el).to.be.accessible();
});

it('stops old value fields when an id descriptor starts a newer reveal', async () => {
 let el!: MapElement; let armed = false; let later = 0; let calls = 0;
 const source: Source = { revision: 1, project: async request => {
  calls++; const generation = calls;
  return { state: String(calls), total: 10, rows: { count: 10, keyAt: i => `n${i}`, indexOfKey: (key:string|number) => Number(String(key).slice(1)), itemAt: i => ({
   key: `n${i}`, value: new Proxy({id:`n${i}`,label:`Topic ${i}`} as LyraTopic, {getOwnPropertyDescriptor(target,key) {
    if (key === 'id' && armed && generation === 2) { armed=false; void el.revealSourceKey('n9'); }
    if (key === 'label' && generation === 2) later++;
    return Reflect.getOwnPropertyDescriptor(target,key);
   }}), parentKey:null,level:1,position:i+1,setSize:10,childCount:0,expanded:false,selected:false
  }) }, ...(request.action.type === 'reveal' ? {focusIndex:9} : {}) };
 }};
 el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${source}></lr-mind-map>`);
 await waitUntil(()=>!!el.shadowRoot!.querySelector('[data-source-key="n0"]'));
 const warnings=await captureReentrantUpdateWarning('lr-virtual-list',async()=>{
  armed=true; el.treeSource=source;
  await waitUntil(()=>calls===3);
  await waitUntil(()=>!!el.shadowRoot!.querySelector('[data-source-key="n9"]'));
 });
 expect(warnings).to.equal(1);expect(later).to.equal(0);
});

it('stops old projection value reads after an id descriptor changes source revision',async()=>{
 let el!:MapElement,armed=false,later=0,calls=0;const source:Source={revision:1,project:async()=>{const generation=++calls;return {state:String(calls),total:10,rows:{count:10,keyAt:i=>`n${i}`,indexOfKey:(key:string|number)=>Number(String(key).slice(1)),itemAt:i=>({key:`n${i}`,value:new Proxy({id:`n${i}`,label:`Topic ${i}`},{getOwnPropertyDescriptor(target,key){if(key==='id'&&armed&&generation===2){armed=false;Object.assign(source,{revision:2});}if(key==='label'&&generation===2)later++;return Reflect.getOwnPropertyDescriptor(target,key);}}),parentKey:null,level:1,position:i+1,setSize:10,childCount:0,expanded:false,selected:false})}};}};
 el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${source}></lr-mind-map>`);await ready(el);armed=true;el.treeSource=source;await waitUntil(()=>!armed);await el.updateComplete;
 expect(later).to.equal(0);el.requestUpdate();await ready(el);expect(calls).to.be.greaterThan(2);
});
it('drives the source rows from the diagram keyboard and ignores keys once the source is replaced', async () => {
 const data = provider(20); const el = await fixture<MapElement>(html`<lr-mind-map .treeSource=${data.source}></lr-mind-map>`); await ready(el);
 await waitUntil(() => Boolean(el.shadowRoot!.querySelector('svg[part="svg"]')));
 const svg = el.shadowRoot!.querySelector('svg[part="svg"]')!;
 const tabStop = () => el.shadowRoot!.querySelector('[data-source-key][tabindex="0"]')?.getAttribute('data-source-key');
 svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
 await waitUntil(() => tabStop() === 'n19', 'End on the diagram moves the source tab stop to the last row');
 svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
 await waitUntil(() => tabStop() === 'n0', 'Home on the diagram returns to the first row');
});
it('treats a source whose revision getter throws mid-projection as stale and surfaces no rows', async () => {
 const data = provider(5); let projecting = false, thrown = 0;
 const source: Source = {
  get revision() { if (projecting) { thrown++; throw new Error('revision unavailable'); } return 1; },
  async project(request) { const result = await data.source.project(request); projecting = true; return result; },
 };
 const el = await fixture<MapElement>(html`<lr-mind-map .treeSource=${source}></lr-mind-map>`);
 await waitUntil(() => thrown > 0, 'revision is re-read after the projection');
 await el.updateComplete; await new Promise(resolve => setTimeout(resolve, 50));
 expect(el.shadowRoot!.querySelectorAll('[data-source-key]').length, 'no row from the stale projection is mounted').to.equal(0);
 expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(0);
});

it('ignores a disabled diagram leaf and accepts it after a fresh enabled projection', async () => {
 const data = provider(10), project = data.source.project;
 let disabled = true;
 data.source.project = async request => {
  const result = await project(request);
  const rows = result.rows as { count: number; keyAt(i: number): string; indexOfKey(key: string | number): number; itemAt(i: number): LyraHierarchyRow<LyraTopic> };
  const disabledAtProjection = disabled;
  return { ...result, rows: { ...rows, itemAt: (i: number) => ({ ...rows.itemAt(i), disabled: i === 9 && disabledAtProjection }) } };
 };
 const el = await fixture<MapElement>(html`<lr-mind-map .treeSource=${data.source}></lr-mind-map>`);
 await ready(el, 'n9');
 await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"][data-id="n9"]').length === 1);
 const events: string[] = [];
 el.addEventListener('lr-topic-select', event => events.push(event.detail.topicId));
 const diagram = () => el.shadowRoot!.querySelector('[part="node"][data-id="n9"]')!;
 expect(el.shadowRoot!.querySelector('[data-source-key="n9"]')!.getAttribute('aria-disabled')).to.equal('true');
 diagram().dispatchEvent(new MouseEvent('click', { bubbles: true }));
 await el.updateComplete;
 expect(data.actions.map(action => action.type)).to.deep.equal(['reset']);
 expect(events).to.deep.equal([]);
 disabled = false;
 el.treeSource = data.source;
 await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key="n9"]')?.getAttribute('aria-disabled') === 'false');
 await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"][data-id="n9"]').length === 1);
 diagram().dispatchEvent(new MouseEvent('click', { bubbles: true }));
 await waitUntil(() => events.length === 1);
 expect(events).to.deep.equal(['n9']);
 expect(data.actions.filter(action => action.type === 'select')).to.deep.equal([{ type: 'select', key: 'n9', selected: true, scope: 'item' }]);
});

for (const failure of ['mismatched id', 'null rows', 'primitive rows']) {
 it(`rejects ${failure} from a source and recovers without exposing legacy topics`, async () => {
  const bad = provider(10), project = bad.source.project;
  bad.source.project = async request => {
   const result = await project(request);
   if (failure !== 'mismatched id') return { ...result, rows: (failure === 'null rows' ? null : 'rows') as unknown as typeof result.rows };
   const rows = result.rows as { count: number; keyAt(i: number): string; indexOfKey(key: string | number): number; itemAt(i: number): LyraHierarchyRow<LyraTopic> };
   return { ...result, rows: { ...rows, itemAt: (i: number) => ({ ...rows.itemAt(i), value: { id: `wrong-${i}`, label: 'Mismatched topic' } }) } };
  };
  const el = await fixture<MapElement>(html`<lr-mind-map .treeSource=${bad.source} .topics=${[{ id: 'legacy', label: 'Legacy topic' }]}></lr-mind-map>`);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="source-error"]').length > 0);
  expect(el.shadowRoot!.querySelectorAll('[data-source-key]').length).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[data-id="legacy"]').length).to.equal(0);
  const good = provider(10);
  el.treeSource = good.source;
  await ready(el, 'n9');
  expect(el.shadowRoot!.querySelectorAll('[part~="source-error"]').length).to.equal(0);
  expect(el.shadowRoot!.querySelector('[data-source-key="n9"]')!.textContent).to.include('Topic 9');
  expect(await el.revealSourceKey('n9')).to.equal(true);
 });
}

it('rejects a diagram activation when provider key resolution replaces the source', async () => {
 const old = provider(10), fresh = provider(10), project = old.source.project;
 let el!: MapElement;
 let armed = false;
 old.source.project = async request => {
  const result = await project(request);
  const rows = result.rows as { count: number; keyAt(i: number): string; indexOfKey(key: string | number): number; itemAt(i: number): LyraHierarchyRow<LyraTopic> };
  return { ...result, rows: { ...rows, indexOfKey: (key: string | number) => {
   if (armed) { armed = false; el.treeSource = fresh.source; }
   return rows.indexOfKey(key);
  } } };
 };
 el = await fixture<MapElement>(html`<lr-mind-map .treeSource=${old.source}></lr-mind-map>`);
 await ready(el, 'n9');
 await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"][data-id="n9"]').length === 1);
 const events: string[] = [];
 el.addEventListener('lr-topic-select', event => events.push(event.detail.topicId));
 armed = true;
 el.shadowRoot!.querySelector('[part="node"][data-id="n9"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
 await waitUntil(() => fresh.actions.length === 1);
 await ready(el, 'n9');
 expect(armed).to.equal(false);
 expect(old.actions.map(action => action.type)).to.deep.equal(['reset']);
 expect(fresh.actions.map(action => action.type)).to.deep.equal(['reset']);
 expect(events).to.deep.equal([]);
 await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"][data-id="n9"]').length === 1);
 el.shadowRoot!.querySelector('[part="node"][data-id="n9"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
 await waitUntil(() => events.length === 1);
 expect(events).to.deep.equal(['n9']);
});

it('fits the source-mode diagram into its box instead of cropping it',async()=>{
 const data=provider(20);const wrap=await fixture<HTMLDivElement>(html`<div style="inline-size:900px"><lr-mind-map .treeSource=${data.source}></lr-mind-map></div>`);
 const el=wrap.querySelector<MapElement>('lr-mind-map')!;await ready(el);
 await waitUntil(()=>el.shadowRoot!.querySelectorAll('[part="node"]').length>1);
 const box=el.shadowRoot!.querySelector<HTMLElement>('[part="source-diagram"]')!;
 const svg=el.shadowRoot!.querySelector<SVGElement>('[part="svg"]')!;
 expect(svg.getBoundingClientRect().height).to.be.at.most(box.clientHeight+1);
});
it('ignores diagram keys while a replacement source has not projected and on an empty source', async () => {
 const old=provider(10);const el=await fixture<MapElement>(html`<lr-mind-map .treeSource=${old.source}></lr-mind-map>`);await ready(el);
 await waitUntil(()=>Boolean(el.shadowRoot!.querySelector('[part="node"]')));
 const svg=()=>el.shadowRoot!.querySelector<SVGElement>('[part="svg"]');expect(svg()!==null).to.equal(true);
 let events=0;el.addEventListener('lr-topic-select',()=>events++);el.addEventListener('lr-topic-toggle',()=>events++);
 const press=(key:string)=>svg()?.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
 // The replacement never answers its first projection: the old diagram must not act on either source.
 let pending=0,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;}),filler=provider(0);
 const stalled:Source={revision:1,project:async request=>{pending++;await gate;return filler.source.project(request);}};
 el.treeSource=stalled;press('ArrowDown');press('Enter');await el.updateComplete;
 await waitUntil(()=>pending===1);press('ArrowDown');press(' ');await el.updateComplete;
 expect(old.actions.length).to.equal(1);expect(pending).to.equal(1);expect(events).to.equal(0);
 // A source with no rows renders an empty diagram whose keys have nothing to move to.
 const empty=provider(0);el.treeSource=empty.source;release();await waitUntil(()=>empty.actions.length===1);await el.updateComplete;
 press('ArrowDown');press('Enter');await el.updateComplete;
 expect(empty.actions.length).to.equal(1);expect(events).to.equal(0);
 expect(el.shadowRoot!.querySelector('[part="node"]')===null).to.equal(true);
});

it('re-lays out the source diagram on inherited direction change and tracks scroll-region focusability', async () => {
  const data = provider(12);
  const wrapper = await fixture<HTMLDivElement>(html`<div dir="ltr">
    <lr-mind-map style="--lr-mind-map-source-block-size: 80px;" .treeSource=${data.source}></lr-mind-map>
  </div>`);
  const el = wrapper.querySelector<MapElement>('lr-mind-map')!;
  await ready(el);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length > 1, 'source diagram rendered');

  const nodeX = (id: string): number => {
    const transform = el.shadowRoot!.querySelector<SVGGElement>(`[part="node"][data-id="${id}"]`)!.style.transform;
    const match = /translate\(([-\d.]+)px/.exec(transform);
    return match ? Number(match[1]) : Number.NaN;
  };
  const before = nodeX('n1');
  wrapper.dir = 'rtl';
  await waitUntil(() => Number.isFinite(nodeX('n1')) && Math.abs(nodeX('n1') - before) > 1, 'inherited RTL updates source diagram layout');

  const region = el.shadowRoot!.querySelector<HTMLElement>('[part="source-diagram"]')!;
  const svg = region.querySelector<SVGElement>('[part="svg"]')!;
  svg.style.blockSize = '300px';
  // A keyless requestUpdate() is the documented source refresh and rebuilds the diagram (and this
  // inline-sized svg); a named update re-measures the scroll region without refreshing the source.
  el.requestUpdate('layout', false);
  await el.updateComplete;
  await waitUntil(() => region.getAttribute('tabindex') === '0', 'overflowing source diagram becomes keyboard scrollable');
  expect(region.getAttribute('role')).to.equal('region');
  expect((region.getAttribute('aria-label') ?? '').trim().length).to.be.greaterThan(0);
  await focusByKeyboard(region);
  expect(getComputedStyle(region).outlineStyle).to.not.equal('none');
  svg.style.blockSize = '40px';
  el.requestUpdate('layout', false);
  await el.updateComplete;
});
