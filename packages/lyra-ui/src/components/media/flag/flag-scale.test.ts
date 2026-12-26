import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-flag.js';
import type { LyraFlag } from '../../lr-flag.js';
import { setFlagUrlResolver } from './flag-url-resolver.js';
import { languageNativeName } from './language-map.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('reuses native locale names beyond the formatter cache capacity', () => {
  const tags=Array.from({length:1000},(_,index)=>`en-${String(index).padStart(3,'0')}`);
  for(const tag of tags) languageNativeName(tag);
  const original=Intl.DisplayNames.prototype.of;
  let names=0;
  // Keep the same method identity during warmup and measured lookups.
  Intl.DisplayNames.prototype.of=function(tag){names++;return original.call(this,tag);};
  try {for(const tag of tags) languageNativeName(tag);names=0;for(const tag of tags)languageNativeName(tag);expect(names).to.equal(0);recordScaleMeasurement('lr-flag','1000 native names second catalog pass',{displayNames:names});}
  finally {Intl.DisplayNames.prototype.of=original;}
});
it('shares concurrent identical resolver work while allowing later retries', async () => {
  let calls=0;
  let release: ((url: string)=>void)|undefined;
  setFlagUrlResolver(async()=>{calls++;return new Promise<string>(resolve=>{release=resolve;});});
  const wrapper=await fixture<HTMLElement>(html`<div>${Array.from({length:1000},()=>html`<lr-flag country="fr"></lr-flag>`)}</div>`);
  try {
    await waitUntil(()=>calls>0);
    expect(calls).to.equal(1);
    release!('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E');
    const first=wrapper.querySelector<LyraFlag>('lr-flag')!;
    await waitUntil(()=>!!first.shadowRoot!.querySelector('img'));
    recordScaleMeasurement('lr-flag','1000 flags shared pending resolver',{resolverCalls:calls});
    const retry = document.createElement('lr-flag'); retry.country = 'fr'; wrapper.append(retry);
    await waitUntil(() => calls === 2);
    release!('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E');
    await waitUntil(() => !!retry.shadowRoot!.querySelector('img'));
  } finally {wrapper.remove();setFlagUrlResolver(null);}
});

it('shares one IntersectionObserver across 200 pending flags and mounts zero lr-skeleton or assertive sinks', async () => {
  const OriginalObserver = window.IntersectionObserver;
  let constructed = 0;
  let disconnected = 0;
  class CountingIntersectionObserver extends OriginalObserver {
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      super(callback, options);
      constructed += 1;
    }
    override disconnect(): void {
      disconnected += 1;
      super.disconnect();
    }
  }
  window.IntersectionObserver = CountingIntersectionObserver;
  let wrapper: HTMLElement | undefined;
  try {
    wrapper = await fixture<HTMLElement>(html`<div>${Array.from(
      { length: 200 },
      (_, index) => html`<lr-flag src=${`/pending-scale-flag-${index}.svg`} label=${`Flag ${index}`}></lr-flag>`,
    )}</div>`);
    const flags = Array.from(wrapper.querySelectorAll<LyraFlag>('lr-flag'));
    await Promise.all(flags.map((flag) => flag.updateComplete));
    expect(constructed).to.equal(1);
    expect(flags.every((flag) => flag.shadowRoot!.querySelector('lr-skeleton') === null)).to.equal(true);
    expect(document.querySelector('[data-lr-live-region="assertive"]') === null).to.equal(true);
    recordScaleMeasurement('lr-flag', '200 pending flags shared observer', { intersectionObservers: constructed });
    for (const flag of flags) {
      flag.shadowRoot!.querySelector('img')!.dispatchEvent(new Event('load'));
    }
    await Promise.all(flags.map((flag) => flag.updateComplete));
    expect(disconnected).to.equal(1);
  } finally {
    wrapper?.remove();
    window.IntersectionObserver = OriginalObserver;
  }
});
