import { expect } from '@open-wc/testing';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import type { LyraMenu } from '../../lr-menu.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('folds a 1000-item typeahead corpus once while reading changed labels live', () => {
  const el = document.createElement('lr-menu') as LyraMenu;
  const items = Array.from({ length: 1000 }, (_, index) => ({ getTextLabel: () => `Entry ${index}` })) as unknown as LyraMenuItem[];
  const probe = el as unknown as { items: LyraMenuItem[]; isNavigable(item: LyraMenuItem): boolean; canTakeStop(item: LyraMenuItem): boolean; setActiveItem(item: LyraMenuItem): void; typeAhead(key: string): void; typeBuffer: { clear(): void } };
  probe.items = items; probe.isNavigable = probe.canTakeStop = () => true; probe.setActiveItem = () => {};
  probe.typeAhead('z'); probe.typeBuffer.clear();
  const originalLocaleLower = String.prototype.toLocaleLowerCase;
  const originalLower = String.prototype.toLowerCase;
  let folds = 0;
  String.prototype.toLocaleLowerCase = function (...args) { folds++; return originalLocaleLower.apply(this, args); };
  String.prototype.toLowerCase = function () { folds++; return originalLower.call(this); };
  try { probe.typeAhead('q'); expect(folds).to.equal(1); recordScaleMeasurement('lr-menu','1000 items second typeahead query',{folds}); }
  finally { String.prototype.toLocaleLowerCase = originalLocaleLower; String.prototype.toLowerCase = originalLower; probe.typeBuffer.clear(); }
});
it('refreshes folded labels after raw label or locale changes', () => {
  const el = document.createElement('lr-menu') as LyraMenu;
  let label = 'Alpha';
  const item = {getTextLabel:()=>label} as LyraMenuItem;
  const probe = el as unknown as {items: LyraMenuItem[];isNavigable(item:LyraMenuItem):boolean;canTakeStop(item:LyraMenuItem):boolean;setActiveItem(item:LyraMenuItem):void;typeAhead(key:string):void;typeBuffer:{clear():void}};
  probe.items=[item];probe.isNavigable=probe.canTakeStop=()=>true;
  let matches=0;probe.setActiveItem=()=>{matches++;};
  try {
    probe.typeAhead('a');expect(matches).to.equal(1);probe.typeBuffer.clear();
    label='Beta';probe.typeAhead('b');expect(matches).to.equal(2);probe.typeBuffer.clear();
    label='Istanbul';el.locale='tr';probe.typeAhead('i');expect(matches).to.equal(2);probe.typeBuffer.clear();
    el.locale='en';probe.typeAhead('i');expect(matches).to.equal(3);
  } finally {probe.typeBuffer.clear();}
});
