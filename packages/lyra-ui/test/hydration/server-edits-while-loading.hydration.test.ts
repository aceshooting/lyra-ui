import { expect } from '@open-wc/testing';
import { html, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { inNewPage } from '../new-page.js';

const EDITS = 'internal/server-control-edits';
const PROBE = '../test/hydration/served-fields-probe.ts';
/** The steps a visitor puts every field into, before the component arrives and while its code loads. */
const visits: Record<string, [before: number[], during: number[]]> = {
  'before the load': [[1], []],
  'during the load': [[], [1]],
  'before and during the load': [[1], [2]],
  'twice during the load': [[], [1, 2]],
  'back to the served state during the load': [[1], [0]],
  'before and twice during the load': [[1], [0, 2]],
};
const state = (step: number) => ({ text: `${step}`, area: `${step}`, box: step % 2 === 1, radio: `radio${step}`, select: `${step}` });

describe('fields changed while the module that keeps edits loads', () => {
  for (const adopts of [true, false]) for (const outcome of ['loads', 'fails', 'was there before']) {
    for (const [when, [before, during]] of Object.entries(visits)) for (const application of [false, true]) {
      it(`keep ${application ? 'a newer application state' : 'the last edit'} when ${adopts ? 'adopted' : 'replaced'}, changed ${when}, and the module ${outcome}`, async () => {
        const result = await inNewPage<Record<string, unknown>>(`
          const probe = await load('${PROBE}');
          const serve = (name) => {
            const host = document.createElement('div');
            host.setHTMLUnsafe('<' + name + '><template shadowrootmode="open">' + probe.servedFields + '</template></' + name + '>');
            document.body.append(host);
            return host.firstElementChild;
          };
          const ready = ${outcome === 'was there before'};
          if (ready) {
            const first = serve('first-fields');
            probe.defineFields('first-fields', { adopts: true });
            await settle(first);
          }
          const host = serve('served-fields');
          const root = host.shadowRoot;
          for (const step of ${JSON.stringify(before)}) probe.visit(root, step);
          probe.defineFields('served-fields', { adopts: ${adopts}, wait: ready ? globalThis.heldChunk : undefined });
          await new Promise((resolve) => setTimeout(resolve, 60));
          const early = host.hasUpdated;
          for (const step of ${JSON.stringify(during)}) probe.visit(root, step);
          if (${application}) host.step = 3;
          releaseChunk();
          await settle(host);
          return { early, shown: probe.shownState(root), reported: host.reported };
        `, outcome === 'was there before' ? {} : { held: { path: EDITS, fails: outcome === 'fails' } });
        const last = [...before, ...during].at(-1)!;
        const reported = application || last === 0 ? {} : state(last);
        if (last === 2) delete (reported as Partial<ReturnType<typeof state>>).box;
        expect(result).to.deep.equal({ early: false, shown: state(application ? 3 : last), reported });
      });
    }
  }
});

describe('a radio chosen while the module that keeps edits loads', () => {
  for (const adopts of [true, false]) for (const fails of [false, true]) {
    it(`gives way when the component disables it, ${adopts ? 'adopted' : 'replaced'}, and the module ${fails ? 'fails' : 'loads'}`, async () => {
      const result = await inNewPage<Record<string, unknown>>(`
        const probe = await load('${PROBE}');
        const holder = document.createElement('div');
        holder.setHTMLUnsafe('<served-fields><template shadowrootmode="open">' + probe.servedFields + '</template></served-fields>');
        document.body.append(holder);
        const host = holder.firstElementChild;
        probe.defineFields('served-fields', { adopts: ${adopts} });
        await new Promise((resolve) => setTimeout(resolve, 60));
        probe.visit(host.shadowRoot, 2);
        host.disabledRadio = 2;
        releaseChunk();
        await settle(host);
        return { radio: probe.shownState(host.shadowRoot).radio, reported: host.reported };
      `, { held: { path: EDITS, fails } });
      expect(result).to.deep.equal({ radio: 'radio0', reported: { text: '2', area: '2', select: '2' } });
    });
  }
});

describe('a rate chosen while the module that keeps edits loads', () => {
  for (const fails of [false, true]) for (const [first, second] of [['', '2'], ['1.5', '2'], ['2', '1'], ['2', '0.5']]) {
    it(`is the last one, ${second} after ${first || 'nothing'}, when the module ${fails ? 'fails' : 'loads'}`, async () => {
      const served = await ssrStaticDocument(html`<lr-sequence-playback item-count="10" with-rate></lr-sequence-playback>`);
      const markup = served.body.getHTML({ serializableShadowRoots: true, shadowRoots: [served.querySelector('lr-sequence-playback')!.shadowRoot!] });
      const result = await inNewPage<unknown[]>(`
        const page = Document.parseHTMLUnsafe(${JSON.stringify(`<!doctype html><body>${markup}`)});
        const host = document.adoptNode(page.querySelector('lr-sequence-playback'));
        document.body.append(host);
        const rate = () => host.shadowRoot.querySelector('[part="rate"]');
        const choose = (value) => { rate().selectedIndex = [...rate().options].findIndex((option) => option.value === value); };
        if ('${first}') choose('${first}');
        await load('hydration.ts');
        await load('components/lr-sequence-playback.ts');
        await new Promise((resolve) => setTimeout(resolve, 60));
        const early = host.hasUpdated;
        choose('${second}');
        releaseChunk();
        await settle(host);
        return [early, host.playbackRate, rate().value];
      `, { held: { path: EDITS, fails } });
      expect(result).to.deep.equal([false, Number(second), second]);
    });
  }
});
