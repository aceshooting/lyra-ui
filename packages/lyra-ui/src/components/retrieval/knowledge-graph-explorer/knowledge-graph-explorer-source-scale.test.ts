import { sendKeys } from '@web/test-runner-commands';
import { graphWork } from '../../../../test/graph-test-support.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import '../../lr-knowledge-graph-explorer.js';
import type { LyraKnowledgeGraphExplorer } from '../../lr-knowledge-graph-explorer.js';
import type { LyraGraph, GraphSource } from '../graph/graph.class.js';
import type { LyraGraphSourceQuery } from '../../../data-sources.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraEntityCard } from '../entity-card/entity-card.class.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());
type Explorer = LyraKnowledgeGraphExplorer & { graphSource: GraphSource | undefined; sourcePageNumber: number; sourcePageSize: number; readonly sourceTotal: number | null; revealSourceKey(key: string): Promise<boolean> };
function provider(communityId?: string) {
 const ids = new Uint32Array(1_000_000); for(let i=0;i<ids.length;i++) ids[i]=i;
 const queries: {query: LyraGraphSourceQuery; pageNumber: number; pageSize: number}[] = []; const lookups: readonly string[][] = []; const locates: LyraGraphSourceQuery[] = []; let scenes = 0, read = 0;
 const row = (key: string) => key.startsWith('node:') ? {key,order:Number(key.slice(5)),value:{kind:'node' as const,value:{id:key.slice(5),label:`Node ${key.slice(5)}`,...(communityId ? {communityId} : {})}}} : {key,order:Number(key.slice(5)),value:{kind:'edge' as const,value:{id:key.slice(5),source:'0',target:'1'}}};
 const source: GraphSource = {revision:1,records:{revision:1,
 query:async request=>{queries.push(request); const total=request.query.search ? 777 : ids.length; const start=(request.pageNumber - 1) * request.pageSize; read+=Math.max(0,Math.min(total-start,request.pageSize)); return {rows:Array.from(ids.subarray(start,Math.min(total,start+request.pageSize)),i=>row(`${request.query.kind==='nodes'?'node':'edge'}:${i}`)),total,summary:{nodes:ids.length,edges:ids.length}};},
 lookup:async keys=>{(lookups as string[][]).push([...keys]);return keys.filter(key=>key!=='node:missing').map(row);},locate:async(key,query)=>{locates.push(query);const index=Number(key.slice(5));return (query.search&&index>=777)||(query.nodeTypes.length&&!query.nodeTypes.includes('place'))?null:index;}},
 scene:async request=>{scenes++; const keys=request.includeKeys.filter(key=>key.startsWith('node:')); return {nodes:keys.map(key=>({key,value:{id:key.slice(5),label:`Node ${key.slice(5)}`,position:{x:0,y:0,z:0}}})),edges:[],total:{nodes:ids.length,edges:ids.length},coverage:'neighborhood',worldBounds:null};}};
 return {source,queries,lookups,locates,get scenes(){return scenes;},get read(){return read;}};
}
function graph(el: Explorer){return el.shadowRoot!.querySelector<LyraGraph>('[part="graph"]')!;}
it('uses the current community name when opening details from a graph source', async () => {
  const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer
    view="list" .graphSource=${provider('c').source} .communities=${[{ id: 'c', label: 'Science', memberIds: ['9'] }]}
  ></lr-knowledge-graph-explorer>`);
  await ready(el);
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new CustomEvent('lr-entity-select', {
    detail: { entityId: '9' }, bubbles: true, composed: true,
  }));
  const card = () => el.shadowRoot!.querySelector<LyraEntityCard>('[part="detail-card"]');
  await waitUntil(() => card()?.entity?.id === '9');
  expect(card()?.communityLabel).to.equal('Science');
  el.communities = [{ id: 'c', label: 'Physics', memberIds: ['9'] }];
  await el.updateComplete;
  expect(card()?.communityLabel).to.equal('Physics');
});

for (const renderer of ['svg', 'canvas'] as const) {
  it(`opens source-backed graphical details and clears them on close (${renderer})`, async () => {
    const data = provider();
    const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer
      view="2d" renderer=${renderer} .graphSource=${data.source}
    ></lr-knowledge-graph-explorer>`);
    const child = graph(el);
    await child.updateComplete;
    expect(data.queries.some(request => request.query.centerKey !== null), 'closed details do not request neighbors').to.equal(false);
    const selections: unknown[] = [];
    el.addEventListener('lr-selection-change', event => selections.push(event.detail));
    const popover = el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!;
    const shown = oneEvent(popover, 'lr-after-show');
    el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new CustomEvent('lr-entity-select', {
      detail: { entityId: '9' }, bubbles: true, composed: true,
    }));
    await shown;
    await el.updateComplete;
    expect(popover.open).to.equal(true);
    await waitUntil(() => data.queries.some(request => request.query.centerKey === 'node:9'), 'neighbors requested for the open details');
    const card = el.shadowRoot!.querySelector<LyraEntityCard>('[part="detail-card"]')!;
    await card.updateComplete;
    expect(card.entity?.id).to.equal('9');
    expect(card.shadowRoot!.textContent).to.include('Node 9');
    expect(el.selectedNodeId).to.equal('9');
    expect(selections).to.deep.equal([{ selectedNodeId: '9', selectedNodeIds: ['9'], selectedEdgeIds: [] }]);
    const position = child.getNodeScreenPosition('9');
    expect(position !== undefined, 'the selected node belongs to the rendered scene').to.equal(true);
    expect(Number.isFinite(position?.x) && Number.isFinite(position?.y)).to.equal(true);
    expect(child.renderer).to.equal(renderer);

    popover.hide();
    await waitUntil(() => el.selectedNodeId === null);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="detail-neighbors"]').length).to.equal(0);
  });
}

async function ready(el: Explorer){await waitUntil(()=>el.sourceTotal!==undefined&&el.sourceTotal!==null,'source ready',{timeout:3000});await graph(el).updateComplete;}
it('composes one global navigator and forwards million-node and edge reveal',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`);await ready(el);
 expect(el.sourceTotal).to.equal(1_000_000);expect(data.queries.length).to.equal(1);expect(data.scenes).to.equal(0);
 expect(await el.revealSourceKey('node:999999')).to.equal(true);expect(el.sourcePageNumber).to.equal(10000);
 expect(await el.revealSourceKey('edge:999999')).to.equal(true);expect(el.sourceTotal).to.equal(1_000_000);
 expect(graph(el).shadowRoot!.querySelectorAll('[data-source-key]').length).to.equal(100);
 expect(graph(el).shadowRoot!.querySelectorAll('[part="source-search"]').length).to.equal(0);
 expect(data.read).to.equal(500);expect(data.queries.length).to.equal(5);
 recordScaleMeasurement('lr-knowledge-graph-explorer', 'n=1000000 source node and edge reveal', {
  sourceTotal: el.sourceTotal!, providerQueries: data.queries.length, providerRowsRead: data.read,
  sceneCalls: data.scenes, mountedRows: graph(el).shadowRoot!.querySelectorAll('[data-source-key]').length,
 });
});
it('emits authoritative global search count only for the user intent',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`);await ready(el);
 const events: unknown[]=[];el.addEventListener('lr-search-change',e=>events.push(e.detail));
 el.shadowRoot!.querySelector('[part="search"]')!.dispatchEvent(new CustomEvent('lr-input',{detail:{value:'match'},bubbles:true,composed:true}));
 await waitUntil(()=>events.length===1);expect(events[0]).to.deep.equal({query:'match',matchCount:777,matchCountExact:true,activeIndex:-1});expect(el.sourceTotal).to.equal(777);
 expect(el.shadowRoot!.querySelector('[part="search-results"]')===null).to.equal(true);
 el.query='controlled';await el.updateComplete;await ready(el);expect(events.length).to.equal(1);
});
it('preserves offscene controlled selection with bounded lookup and no hidden neighbor query',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source} .selectedNodeId=${'999999'}></lr-knowledge-graph-explorer>`);
 const events: unknown[]=[];el.addEventListener('lr-selection-change',e=>events.push(e.detail));await ready(el);
 await waitUntil(()=>data.lookups.length>0);expect(el.selectedNodeId).to.equal('999999');expect(events).to.deep.equal([]);
 expect(data.lookups.every(keys=>keys.length<=32)).to.equal(true);expect(data.queries.some(request=>request.query.centerKey!==null)).to.equal(false);
});
it('suppresses all-hidden source work and restores the global filter on clear',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source} .nodeTypes=${[{id:'person',label:'Person'}]} .hiddenTypes=${['person']}></lr-knowledge-graph-explorer>`);
 await el.updateComplete;await graph(el).updateComplete;expect(el.sourceTotal).to.equal(0);expect(data.queries.length).to.equal(0);expect(data.scenes).to.equal(0);
 el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-clear-types]')!.click();await ready(el);expect(el.sourceTotal).to.equal(1_000_000);expect(data.queries.length).to.equal(1);
});
it('asks before the button shows all types',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source} .nodeTypes=${[{id:'person',label:'Person'}]} .hiddenTypes=${['person']}></lr-knowledge-graph-explorer>`);
 await el.updateComplete;const log:unknown[]=[];
 el.addEventListener('lr-hidden-types-change-request',event=>{log.push(event.detail);event.preventDefault();});el.addEventListener('lr-hidden-types-change',()=>log.push('changed'));
 el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-clear-types]')!.click();await el.updateComplete;
 expect([...el.hiddenTypes]).to.deep.equal(['person']);expect(log).to.deep.equal([{hiddenTypes:[],previousHiddenTypes:['person']}]);
});
it('keeps the types of a source that a listener puts in while the button asks',async()=>{
 const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${provider().source} .nodeTypes=${[{id:'person',label:'Person'}]} .hiddenTypes=${['person']}></lr-knowledge-graph-explorer>`);
 await el.updateComplete;let changes=0;
 el.addEventListener('lr-hidden-types-change-request',()=>{el.graphSource=provider().source;});el.addEventListener('lr-hidden-types-change',()=>{changes++;});
 el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-clear-types]')!.click();await el.updateComplete;
 expect([[...el.hiddenTypes],changes]).to.deep.equal([['person'],0]);
});
const filterEvents=['lr-selection-change-request','lr-hidden-types-change-request','lr-selection-change','lr-hidden-types-change','lr-search-change'] as const;
/** A list filtered by search and type, where `listen` answers each event that opening an entity sends. */
async function openOutside(entityId:string,listen:(name:string,event:Event,el:Explorer)=>void=()=>{}){
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" query="match" .graphSource=${data.source} .nodeTypes=${[{id:'person',label:'Person'},{id:'place',label:'Place'}]} .hiddenTypes=${['place']}></lr-knowledge-graph-explorer>`);
 await waitUntil(()=>el.sourceTotal===777,'filtered source ready');const queries=data.queries.length,lookups=data.lookups.length;const log:string[]=[];
 for(const name of filterEvents) el.addEventListener(name,event=>{log.push(name);listen(name,event,el);});
 el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new CustomEvent('lr-entity-select',{detail:{entityId},bubbles:true,composed:true}));
 await waitUntil(()=>data.lookups.length>lookups,'entity looked up');for(let turn=0;turn<5;turn++) await new Promise(resolve=>setTimeout(resolve));await el.updateComplete;
 return {el,log,locates:data.locates,queries:data.queries.slice(queries),state:()=>[el.selectedNodeId,el.query,[...el.hiddenTypes]]};
}
for(const refused of ['lr-selection-change-request','lr-hidden-types-change-request',undefined] as const){
 it(`clears the filters for an entity outside the list only as far as allowed (refused: ${refused??'nothing'})`,async()=>{
  const {log,queries,state}=await openOutside('5000',(name,event)=>{if(name===refused) event.preventDefault();});
  const kept=refused==='lr-selection-change-request',locked=refused==='lr-hidden-types-change-request';
  if(!kept) await waitUntil(()=>log.includes('lr-search-change'),'search reported');
  expect(state()).to.deep.equal([kept?null:'5000',kept?'match':'',kept||locked?['place']:[]]);
  if(kept) expect(queries.length).to.equal(0);
  expect(log).to.deep.equal(kept?['lr-selection-change-request']:filterEvents.filter(name=>!locked||name!=='lr-hidden-types-change'));
 });
}
it('asks for nothing and clears nothing for an entity that the source does not have',async()=>{
 const {log,queries,state}=await openOutside('missing');expect(state()).to.deep.equal([null,'match',['place']]);expect(log).to.deep.equal([]);expect(queries.length).to.equal(0);
});
for(const [when,change,expected] of [
 ['lr-selection-change-request',(el:Explorer)=>{el.query='custom';},['5000','custom',[]]],
 ['lr-selection-change-request',(el:Explorer)=>{el.graphSource=provider().source;},[null,'match',['place']]],
 ['lr-selection-change-request',(el:Explorer)=>{el.hiddenTypes=['person'];},['5000','',['person']]],
 ['lr-selection-change-request',(el:Explorer)=>{el.hiddenTypes=el.hiddenTypes;},['5000','',['place']]],
 ['lr-selection-change-request',(el:Explorer)=>{el.nodeTypes=[{id:'place',label:'Place'},{id:'thing',label:'Thing'}];},['5000','',['place']]],
 ['lr-hidden-types-change-request',(el:Explorer)=>{el.selectedNodeId='7';},['7','match',['place']]],
 ['lr-hidden-types-change-request',(el:Explorer)=>{el.selectedNodeId=el.selectedNodeId;},[null,'match',['place']]],
 ['lr-hidden-types-change-request',(el:Explorer)=>{el.hiddenTypes=['person'];},['5000','',['person']]],
 ['lr-hidden-types-change',(el:Explorer)=>{el.selectedNodeId='7';},['7','',[]]],
] as const) it(`keeps what a listener of ${when} sets: ${String(change).replace(/\s+/g,' ')}`,async()=>{
 const {state}=await openOutside('5000',(name,_event,el)=>{if(name===when) change(el);});expect(state()).to.deep.equal(expected);
});
for(const types of [undefined,['person']]) it(`reports no types for a source that a listener of the selection puts in (with types: ${Boolean(types)})`,async()=>{
 const {log}=await openOutside('5000',(name,_event,el)=>{if(name!=='lr-selection-change') return;el.graphSource=provider().source;if(types) el.hiddenTypes=types;});
 expect(log).to.deep.equal(filterEvents.slice(0,3));
});
for(const [filter,listen,expected] of [
 ['the types when their change is refused',(name:string,event:Event)=>{if(name==='lr-hidden-types-change-request') event.preventDefault();},['',['person']]],
 ['a search that a listener sets',(name:string,_event:Event,el:Explorer)=>{if(name==='lr-selection-change-request') el.query='custom';},['custom',[]]],
] as const) it(`asks the source for no more than the filter allows, and opens no details of an entity that it leaves out: ${filter}`,async()=>{
 const {el,locates,queries}=await openOutside('5000',listen);
 await waitUntil(()=>locates.length>0,'entity located');for(let turn=0;turn<5;turn++) await new Promise(resolve=>setTimeout(resolve));await el.updateComplete;
 const last=queries.at(-1)!.query;
 expect([locates,[last]].map(asked=>asked.map(query=>[query.search,[...query.nodeTypes]]))).to.deep.equal([[expected],[expected]]);
 expect(queries.filter(({query})=>!query.search&&!query.nodeTypes.length).length,'unfiltered requests').to.equal(0);
 expect([el.selectedNodeId,el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')?.open??false]).to.deep.equal(['5000',false]);
});
it('keeps the filter in the list of the edges of one entity',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" query="match" .graphSource=${data.source} .nodeTypes=${[{id:'person',label:'Person'},{id:'place',label:'Place'}]} .hiddenTypes=${['place']}></lr-knowledge-graph-explorer>`);
 await waitUntil(()=>graph(el).shadowRoot!.querySelector('[data-source-incident="node:0"]'),'the edge action is shown');
 graph(el).shadowRoot!.querySelector<HTMLButtonElement>('[data-source-incident="node:0"]')!.click();
 await waitUntil(()=>data.queries.at(-1)!.query.kind==='edges','the edges are requested');
 const {centerKey,search,nodeTypes}=data.queries.at(-1)!.query;expect([centerKey,search,[...nodeTypes]]).to.deep.equal(['node:0','match',['person']]);
});
it('reports no search for a later assignment after a listener has cleared it',async()=>{
 const {el,log}=await openOutside('5000',(name,_event,explorer)=>{if(name==='lr-selection-change-request') explorer.query='';});
 el.query='later';await el.updateComplete;await waitUntil(()=>el.sourceTotal===777);expect(log).to.not.include('lr-search-change');
});
it('shows the filters unchanged while it asks, and opens the details when a listener writes the types back',async()=>{
 const seen:unknown[]=[];
 const {el}=await openOutside('5000',(name,event,explorer)=>{
  if(name.endsWith('-request')) seen.push([explorer.query,[...explorer.hiddenTypes],explorer.sourceTotal]);
  if(name==='lr-hidden-types-change') explorer.hiddenTypes=(event as CustomEvent<{hiddenTypes:string[]}>).detail.hiddenTypes;
 });
 expect(seen).to.deep.equal([['match',['place'],777],['match',['place'],777]]);
 await waitUntil(()=>el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!.open,'details open');
});
it('opens current user details only after scene acceptance and queries neighbors only while open',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`);await ready(el);
 const selected: unknown[]=[];el.addEventListener('lr-selection-change',event=>selected.push(event.detail));
 // Entity selection is handled by the explorer's composed base, as with neighbor/path controls.
 el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new CustomEvent('lr-entity-select',{detail:{entityId:'9'},bubbles:true,composed:true}));
 await waitUntil(()=>data.queries.some(request=>request.query.centerKey==='node:9'),'visible neighbor query',{timeout:3000});
 expect(data.scenes).to.equal(1);expect(selected).to.deep.equal([{selectedNodeId:'9',selectedNodeIds:['9'],selectedEdgeIds:[]}]);
 const popover=el.shadowRoot!.querySelector<HTMLElement & {open:boolean;hide():void}>('[part="detail-popover"]')!;
 expect(popover.open).to.equal(true);popover.hide();await waitUntil(()=>el.selectedNodeId===null);await el.updateComplete;
 expect(el.shadowRoot!.querySelector('lr-neighbor-list')===null).to.equal(true);
});
it('keeps user search authority latest and controlled replacement silent',async()=>{
 const data=provider();let release!:()=>void; const source:GraphSource={...data.source,records:{...data.source.records,query:async request=>{if(request.query.search==='slow')await new Promise<void>(resolve=>{release=resolve;});return data.source.records.query(request);}}};
 const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${source}></lr-knowledge-graph-explorer>`);await ready(el);
 const seen: unknown[]=[];el.addEventListener('lr-search-change',event=>seen.push(event.detail));
 el.shadowRoot!.querySelector('[part="search"]')!.dispatchEvent(new CustomEvent('lr-input',{detail:{value:'slow'},bubbles:true,composed:true}));await waitUntil(()=>Boolean(release));
 el.query='controlled';await el.updateComplete;release();await waitUntil(()=>data.queries.some(request=>request.query.search==='controlled'));await graph(el).updateComplete;
 expect(seen).to.deep.equal([]);
});
it('revokes ignored-abort work when all types hide and restores the latest visible filter',async()=>{
 const data=provider();let release!:()=>void;let calls=0;
 const source:GraphSource={...data.source,records:{...data.source.records,query:async request=>{calls++;if(calls===1)await new Promise<void>(resolve=>{release=resolve;});return data.source.records.query(request);}}};
 const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${source} .nodeTypes=${[{id:'a'},{id:'b'}]}></lr-knowledge-graph-explorer>`);await waitUntil(()=>Boolean(release));
 el.hiddenTypes=['a','b'];await el.updateComplete;expect(el.sourceTotal).to.equal(0);expect(calls).to.equal(1);
 el.hiddenTypes=['a'];await el.updateComplete;expect(calls).to.equal(1);release();await ready(el);
 expect(calls).to.equal(2);expect(data.queries.at(-1)!.query.nodeTypes).to.deep.equal(['b']);
});
it('revokes old activation at a selection callback before fetching a scene on the replacement source',async()=>{
 const old=provider(),fresh=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${old.source}></lr-knowledge-graph-explorer>`);await ready(el);
 el.addEventListener('lr-selection-change',()=>{el.graphSource=fresh.source;});
 el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new CustomEvent('lr-entity-select',{detail:{entityId:'8'},bubbles:true,composed:true}));
 await waitUntil(()=>el.graphSource===fresh.source);await ready(el);
 expect(old.scenes).to.equal(0);expect(fresh.scenes).to.equal(0);expect(fresh.queries.some(request=>request.query.centerKey!==null)).to.equal(false);
});
it('keeps provider replacement and same-source refresh silent and restores latest legacy inputs',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .nodes=${[{id:'legacy',label:'Legacy'}]} .graphSource=${data.source} .selectedNodeId=${'42'}></lr-knowledge-graph-explorer>`);await ready(el);await waitUntil(()=>data.lookups.length>0);
 const events:unknown[]=[];el.addEventListener('lr-selection-change',e=>events.push(e.detail));
 el.graphSource=data.source;await waitUntil(()=>data.queries.length===2);await ready(el);expect(el.selectedNodeId).to.equal('42');expect(events).to.deep.equal([]);
 el.nodes=[{id:'new',label:'Newest legacy'}];el.selectedNodeId=null;el.graphSource=undefined;await el.updateComplete;await graph(el).updateComplete;
 expect(graph(el).graphSource).to.equal(undefined);expect(graph(el).nodes.map(node=>node.id)).to.deep.equal(['new']);
});
it('does not forward a reveal started on a replaced provider',async()=>{
 const old=provider(),fresh=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${old.source}></lr-knowledge-graph-explorer>`);await ready(el);
 const reveal=el.revealSourceKey('node:999999');el.graphSource=fresh.source;
 expect(await reveal).to.equal(false);await ready(el);expect(el.sourcePageNumber).to.equal(1);
});
it('exposes English and overridden filter status with an accessible populated source navigator',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" style="width:320px" dir="rtl" .graphSource=${data.source} .nodeTypes=${[{id:'person',label:'Person'}]} .hiddenTypes=${['person']}></lr-knowledge-graph-explorer>`);
 await el.updateComplete;expect(el.shadowRoot!.textContent).to.contain('All configured node types are hidden.');
 expect(el.shadowRoot!.querySelector('[data-source-clear-types]')!.textContent).to.equal('Show all node types');
 el.strings={graphExplorerAllTypesHidden:'Hidden types',graphExplorerClearTypes:'Clear types'};await el.updateComplete;
 expect(el.shadowRoot!.querySelector('[data-source-clear-types]')!.textContent).to.equal('Clear types');
 el.hiddenTypes=[];await ready(el);expect(graph(el).shadowRoot!.querySelectorAll('[data-source-key]').length).to.equal(100);await expect(el).to.be.accessible();
});
it('reconnects and adopts with only current source authority and silent controlled selection',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source} .selectedNodeId=${'42'}></lr-knowledge-graph-explorer>`);await ready(el);await waitUntil(()=>data.lookups.length>0);
 const events:unknown[]=[];el.addEventListener('lr-selection-change',e=>events.push(e.detail));const parent=el.parentNode!;el.remove();parent.appendChild(el);
 await waitUntil(()=>data.queries.length===2);await ready(el);expect(events).to.deep.equal([]);expect(el.selectedNodeId).to.equal('42');
 const frame=await fixture<HTMLIFrameElement>(html`<iframe title="Alternate document"></iframe>`);frame.contentDocument!.body.appendChild(el);await waitUntil(()=>data.queries.length===3);await ready(el);expect(events).to.deep.equal([]);
});
it('does not invoke an obsolete underlying query after a capability getter replaces the explorer source',async()=>{
 const old=provider(),fresh=provider();let el!:Explorer,armed=false,calls=0;
 const source:GraphSource={...old.source,records:{...old.source.records,get query(){if(armed){armed=false;el.graphSource=fresh.source;}return async (...args:Parameters<GraphSource['records']['query']>)=>{calls++;return old.source.records.query(...args);};}}};
 el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${source}></lr-knowledge-graph-explorer>`);await ready(el);const before=calls;
 const warnings=await captureReentrantUpdateWarning('lr-knowledge-graph-explorer',async()=>{
  armed=true;el.requestUpdate();await waitUntil(()=>fresh.queries.length===1);await ready(el);
 });
 expect(warnings).to.equal(1);expect(calls).to.equal(before);
});

it('keeps the toolbar coherent when an off-page entity activation clears the global scope',async()=>{
 const data=provider();const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source} .query=${'match'}></lr-knowledge-graph-explorer>`);await ready(el);
 el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new CustomEvent('lr-entity-select',{detail:{entityId:'999999'},bubbles:true,composed:true}));
 await waitUntil(()=>Boolean(el.shadowRoot!.querySelector<HTMLElement & {open:boolean}>('[part="detail-popover"]')?.open),'off-page details',{timeout:3000});
 expect(el.query).to.equal('');expect(el.sourcePageNumber).to.equal(10000);expect(el.sourceTotal).to.equal(1_000_000);
});

for (const transition of ['unset', 'replace'] as const) it(`rejects retained source pin, path and detail actions after source ${transition}`, async () => {
 const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${provider().source} .pinnedNodeIds=${['0','1']}></lr-knowledge-graph-explorer>`);await ready(el);
 el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new CustomEvent('lr-entity-select',{detail:{entityId:'9'},bubbles:true,composed:true}));
 await waitUntil(()=>Boolean(el.shadowRoot!.querySelector<HTMLElement & {open:boolean}>('[part="detail-popover"]')?.open));await el.updateComplete;
 const chip=el.shadowRoot!.querySelector('[part="pinned"] lr-chip')!;
 const path=el.shadowRoot!.querySelector<HTMLElement>('[part="pinned"] lr-button')!;
 const detail=el.shadowRoot!.querySelector<HTMLElement>('lr-entity-card lr-button[slot="actions"]')!;
 let pins=0,paths=0;el.addEventListener('lr-pin-change',()=>pins++);el.addEventListener('lr-path-request',()=>paths++);
 el.graphSource=transition==='unset'?undefined:provider().source;
 path.click();chip.dispatchEvent(new CustomEvent('lr-remove',{bubbles:true,composed:true}));detail.click();
 expect(pins).to.equal(0);expect(paths).to.equal(0);expect(el.pinnedNodeIds).to.deep.equal(['0','1']);
});
for (const source of [false,true]) it(`preserves current ${source?'source':'legacy'} pin and path actions`,async()=>{
 const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .nodes=${[{id:'0'},{id:'1'}]} .graphSource=${source?provider().source:undefined} .pinnedNodeIds=${['0','1']}></lr-knowledge-graph-explorer>`);
 if(source)await ready(el);else await el.updateComplete;
 let pins=0,paths=0;el.addEventListener('lr-pin-change',()=>pins++);el.addEventListener('lr-path-request',()=>paths++);
 el.shadowRoot!.querySelector<HTMLElement>('[part="pinned"] lr-button')!.click();expect(paths).to.equal(1);
 el.shadowRoot!.querySelector('[part="pinned"] lr-chip')!.dispatchEvent(new CustomEvent('lr-remove',{bubbles:true,composed:true}));expect(pins).to.equal(1);expect(el.pinnedNodeIds).to.deep.equal(['1']);
});

it('rejects a retained legacy pin control when source mode begins',async()=>{
 const el=await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .nodes=${[{id:'0'}]} .pinnedNodeIds=${['0']}></lr-knowledge-graph-explorer>`);await el.updateComplete;
 const chip=el.shadowRoot!.querySelector('[part="pinned"] lr-chip')!;let pins=0;el.addEventListener('lr-pin-change',()=>pins++);
 el.graphSource=provider().source;chip.dispatchEvent(new CustomEvent('lr-remove',{bubbles:true,composed:true}));expect(pins).to.equal(0);expect(el.pinnedNodeIds).to.deep.equal(['0']);
});

it('resets source navigation when page size changes and renders the normalized record count', async () => {
 const data = provider();
 const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`);
 await ready(el);
 const child = graph(el);
 const rows = () => [...child.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-source-key]')];
 expect(child.sourcePageSize).to.equal(100);
 expect(rows().length).to.equal(100);
 let currentSize = 100;
 for (const [requested, expected] of [[0, 1], [501, 500], [12.75, 12], [NaN, 100]] as const) {
  el.sourcePageNumber = 3;
  await waitUntil(() => rows()[0]?.dataset['sourceKey'] === `node:${2 * currentSize}`);
  expect(el.sourcePageNumber).to.equal(3);
  expect(child.sourcePageNumber).to.equal(3);

  el.sourcePageSize = requested;
  expect(el.sourcePageNumber).to.equal(1);
  expect(child.sourcePageNumber).to.equal(1);
  expect(child.sourcePageSize).to.equal(expected);
  await waitUntil(() => rows().length === expected && rows()[0]?.dataset['sourceKey'] === 'node:0');
  expect(rows().at(-1)?.dataset['sourceKey']).to.equal(`node:${expected - 1}`);
  expect(data.queries.at(-1)!.pageNumber).to.equal(1);
  expect(data.queries.at(-1)!.pageSize).to.equal(expected);
  currentSize = expected;
 }
});

it('preserves strictly accepted source curvature through the wrapper child scene', async () => {
  const data = provider();
  const source: GraphSource = { ...data.source, scene: async () => ({
    nodes: [{ key: 'node:0', value: { id: '0', position: { x: -40, y: 0, z: 0 } } }, { key: 'node:1', value: { id: '1', position: { x: 40, y: 0, z: 0 } } }],
    edges: [{ key: 'edge:0', source: 'node:0', target: 'node:1', value: { id: '0', source: '0', target: '1', curvature: -4 } }],
    total: { nodes: 1_000_000, edges: 1_000_000 }, coverage: 'neighborhood', worldBounds: null,
  }) };
  const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="3d" .graphSource=${source} selected-node-id="0"></lr-knowledge-graph-explorer>`);
  const child = graph(el);
  const { sourceScene } = graphWork(child).catalog;
  await waitUntil(() => sourceScene.state.scene !== undefined, 'accepted wrapper source scene');
  expect(child.graphSource === source).to.equal(true);
  expect(sourceScene.state.scene!.edges[0]!.value.curvature).to.equal(-1);
  expect(child.engine).to.equal('builtin');
});

describe('source entity activation boundaries', () => {
  const select = (el: Explorer, entityId: string) => el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
    new CustomEvent('lr-entity-select', { detail: { entityId }, bubbles: true, composed: true }));
  function deferredLookups(data: ReturnType<typeof provider>) {
    const pending: (() => void)[] = [];
    const lookup = data.source.records.lookup;
    data.source.records.lookup = (keys, context) => new Promise(resolve => { pending.push(() => resolve(lookup(keys, context))); });
    return pending;
  }

  it('ignores blank, oversized and all-hidden activations without touching the provider', async () => {
    const data = provider();
    const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source} .nodeTypes=${[{ id: 'person', label: 'Person' }]}></lr-knowledge-graph-explorer>`);
    await ready(el);
    for (const id of ['   ', 'x'.repeat(65_532)]) select(el, id);
    await el.updateComplete;
    expect(data.lookups.length).to.equal(0);
    el.hiddenTypes = ['person']; await el.updateComplete;
    select(el, '9'); await el.updateComplete;
    expect(data.lookups.length).to.equal(0);
    expect(el.selectedNodeId === null).to.equal(true);
  });

  it('leaves selection unset when the provider no longer knows the activated entity', async () => {
    const data = provider();
    const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`);
    await ready(el);
    const selections: unknown[] = [];
    el.addEventListener('lr-selection-change', event => selections.push(event.detail));
    select(el, 'missing');
    await waitUntil(() => data.lookups.some(keys => keys.includes('node:missing')), 'missing entity looked up');
    await el.updateComplete;
    expect(el.selectedNodeId === null).to.equal(true);
    expect(selections).to.deep.equal([]);
  });

  it('clears a controlled selection the provider cannot resolve', async () => {
    const data = provider();
    const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`);
    await ready(el);
    el.selectedNodeId = 'missing';
    await waitUntil(() => el.selectedNodeId === null, 'unresolvable controlled selection cleared');
  });

  for (const transition of ['replace', 'disconnect'] as const) {
    it(`drops an activation whose lookup resolves after the source was ${transition === 'replace' ? 'replaced' : 'disconnected'}`, async () => {
      const data = provider(), fresh = provider();
      const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`);
      await ready(el);
      const pending = deferredLookups(data);
      const selections: unknown[] = [];
      el.addEventListener('lr-selection-change', event => selections.push(event.detail));
      select(el, '9');
      await waitUntil(() => pending.length === 1, 'activation lookup pending');
      if (transition === 'replace') el.graphSource = fresh.source; else el.remove();
      for (const release of pending.splice(0)) release();
      await el.updateComplete;
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(el.selectedNodeId === null).to.equal(true);
      expect(selections).to.deep.equal([]);
      expect(el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')?.open ?? false).to.equal(false);
    });
  }

  it('drops an activation when the source is replaced before the first update settles', async () => {
    const data = provider(), fresh = provider();
    const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`);
    await ready(el);
    select(el, '9');
    el.graphSource = fresh.source;
    await ready(el);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(data.lookups.length).to.equal(0);
    expect(el.selectedNodeId === null).to.equal(true);
  });

  it('resolves revealSourceKey() to false once the source is removed', async () => {
    const data = provider();
    const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`);
    await ready(el);
    el.graphSource = undefined; await el.updateComplete;
    expect(await el.revealSourceKey('node:9')).to.equal(false);
  });
});

it('reports a zero match count for a whitespace-only source search intent', async () => {
  const data = provider(); const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`); await ready(el);
  const events: unknown[] = []; el.addEventListener('lr-search-change', e => events.push(e.detail));
  el.shadowRoot!.querySelector('[part="search"]')!.dispatchEvent(new CustomEvent('lr-input', { detail: { value: '   ' }, bubbles: true, composed: true }));
  await waitUntil(() => events.length === 1, 'whitespace search accepted');
  expect(events[0]).to.deep.equal({ query: '   ', matchCount: 0, matchCountExact: true, activeIndex: -1 });
});

it('paints the configured hover fill on its source-clear', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-knowledge-graph-explorer']>(html`<lr-knowledge-graph-explorer data-lr-theme-scope view="list" .graphSource=${provider().source} .nodeTypes=${[{id:'person',label:'Person'}]} .hiddenTypes=${['person']} style="--lr-knowledge-graph-explorer-source-action-hover-bg:rgb(32,74,96);--lr-transition-fast:0s"></lr-knowledge-graph-explorer>`);
  const button = el.shadowRoot!.querySelector('[part="source-clear"]')!;
  await hoverUntilMatched(button, 'hover the control');
  await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(32, 74, 96)', 'configured control hover fill');
});

it('preserves the open source dossier when a neighbor selection is vetoed', async () => {
  const data = provider();
  const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list"
    .graphSource=${data.source}></lr-knowledge-graph-explorer>`);
  await ready(el);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  const popover = el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!;
  const shown = oneEvent(popover, 'lr-after-show');
  base.dispatchEvent(new CustomEvent('lr-entity-select', {
    detail: { entityId: '9' }, bubbles: true, composed: true,
  }));
  await shown;
  await el.updateComplete;
  const card = el.shadowRoot!.querySelector<LyraEntityCard>('[part="detail-card"]')!;
  expect(card.entity?.id).to.equal('9');

  const selections: unknown[] = [];
  el.addEventListener('lr-selection-change', event => selections.push(event.detail));
  el.addEventListener('lr-selection-change-request', event => event.preventDefault(), { once: true });
  const requested = oneEvent(el, 'lr-selection-change-request');
  card.dispatchEvent(new CustomEvent('lr-entity-select', {
    detail: { entityId: '8' }, bubbles: true, composed: true,
  }));
  expect((await requested).detail).to.deep.equal({ selectedNodeId: '8', previousSelectedNodeId: '9' });
  // Re-render the card after the proposal has resolved so its entity is read from the current source selection.
  el.entityDetails = { '9': { description: 'Updated dossier' } };
  await el.updateComplete;
  await card.updateComplete;

  expect(popover.open).to.equal(true);
  expect(el.selectedNodeId).to.equal('9');
  expect(card.entity).to.include({ id: '9', description: 'Updated dossier' });
  expect(selections).to.deep.equal([]);
  expect(data.scenes).to.equal(1);
  expect(data.queries.some(request => request.query.centerKey === 'node:8')).to.equal(false);
});

it('opens details from the source navigator with Enter and restores legacy navigation when the provider is unset', async () => {
  const data = provider();
  const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list"
    .graphSource=${data.source} .nodes=${[{ id: 'legacy', label: 'Legacy entity' }]}
  ></lr-knowledge-graph-explorer>`);
  await ready(el);
  const child = graph(el);
  const root = child.shadowRoot!;
  const row = root.querySelector<HTMLButtonElement>('[data-source-key="node:9"]')!;
  const popover = el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!;
  await focusByKeyboard(row);
  const shown = oneEvent(popover, 'lr-after-show');
  await sendKeys({ press: 'Enter' });
  await shown;
  const card = () => el.shadowRoot!.querySelector<LyraEntityCard>('[part="detail-card"]');
  expect(card()?.entity?.id).to.equal('9');
  expect(el.selectedNodeId).to.equal('9');

  el.graphSource = undefined;
  await el.updateComplete;
  await waitUntil(() => child.graphSource === undefined
    && root.querySelector('[data-node-id="legacy"]') !== null);
  const legacy = root.querySelector<HTMLButtonElement>('[data-node-id="legacy"]')!;
  expect(root.querySelector('[data-source-key="node:9"]') === null).to.equal(true);
  await focusByKeyboard(legacy);
  const activated = oneEvent(el, 'lr-node-activate');
  await sendKeys({ press: 'Enter' });
  expect((await activated).detail.nodeId).to.equal('legacy');
  await waitUntil(() => card()?.entity?.id === 'legacy');
});

for (const search of [true, false]) {
  it(`${search ? 'does not open' : 'opens'} details whose popover code arrives ${search ? 'after a search replaced the record' : 'late'}`, async () => {
    const data = provider();
    const el = await fixture<Explorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${data.source}></lr-knowledge-graph-explorer>`);
    await ready(el);
    const popover = el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!;
    const showAt = popover.showAt;
    let release!: () => void, asked = false, shown = 0;
    const held = new Promise<boolean>(resolve => { release = () => { resolve(true); }; });
    // The popover element is not upgraded yet: it has no methods until its code arrives.
    Object.defineProperty(popover, 'showAt', { value: undefined, configurable: true });
    const { detailController } = el as unknown as { detailController: { hooks: { ensurePopover: () => Promise<boolean> } } };
    detailController.hooks.ensurePopover = () => { asked = true; return held; };
    const row = graph(el).shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:9"]')!;
    await focusByKeyboard(row);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => asked, 'the popover code is requested');
    if (search) {
      el.query = 'other';
      await el.updateComplete;
      await waitUntil(() => data.queries.some(request => request.query.search === 'other'));
    }
    Object.defineProperty(popover, 'showAt', { value: (...args: Parameters<typeof showAt>) => { shown++; showAt.apply(popover, args); }, configurable: true });
    release();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(shown).to.equal(search ? 0 : 1);
  });
}
