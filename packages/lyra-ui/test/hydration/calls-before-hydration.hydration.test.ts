import { html, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import { inNewPage } from '../new-page.js';

const HYDRATION = 'internal/lyra-element-hydration';

/** Page code that puts the served markup of `template` into the page and returns its first element. */
async function serve(template: unknown): Promise<string> {
  const served = await ssrStaticDocument(template as Parameters<typeof ssrStaticDocument>[0]);
  const markup = served.body.getHTML({
    serializableShadowRoots: true,
    shadowRoots: [...served.querySelectorAll('*')].flatMap((node) => node.shadowRoot ?? []),
  });
  return `(() => {
    const page = Document.parseHTMLUnsafe(${JSON.stringify(`<!doctype html><body>${markup}`)});
    const element = document.adoptNode(page.body.firstElementChild);
    document.body.append(element);
    return element;
  })()`;
}

for (const support of [true, false]) for (const fails of [false, true]) {
  const when = `${support ? 'with' : 'without'} hydration support when its code ${fails ? 'fails to load' : 'loads'}`;

  for (const name of ['lr-video', 'lr-audio-player', 'lr-audio-waveform']) {
    it(`a play request on a served ${name} ends when its source is replaced ${when}`, async () => {
      const player = await serve(name === 'lr-video'
        ? html`<lr-video label="Clip" preload="none" src="/a.mp4"></lr-video>`
        : name === 'lr-audio-player'
          ? html`<lr-audio-player preload="none" src="/a.mp3"></lr-audio-player>`
          : html`<lr-audio-waveform preload="none" src="/a.mp3"></lr-audio-waveform>`);
      const plays = await inNewPage<string[]>(`
        const plays = [];
        HTMLMediaElement.prototype.play = async function () { plays.push(this.getRootNode().host.id); };
        const players = ['play', 'toggle', 'again', 'track'].map((id) => Object.assign(${player}, { id }));
        if (${support}) await load('hydration.js');
        await load('components/${name}.js');
        const [play, toggle, again, track] = players;
        const requests = [play.play(), toggle.toggle(), again.play(), track.play()];
        for (const player of [play, toggle, again]) player.src = '/b.mp4';
        // A request for the new source is a request of its own, not a second toggle of the old one.
        requests.push(again.toggle());
        track.append(document.createElement('track'));
        releaseChunk();
        await Promise.all(requests);
        for (const player of players) await settle(player);
        return plays.sort();
      `, { built: true, held: { path: HYDRATION, fails } });
      expect(plays).to.deep.equal(['again', 'track']);
    });
  }

  it(`play() on a served video waits for the first update ${when}`, async () => {
    const player = await serve(html`<lr-video label="Clip" preload="none" src="/clip.mp4"></lr-video>`);
    const result = await inNewPage<Record<string, unknown>>(`
      const plays = [];
      HTMLMediaElement.prototype.play = async function () { plays.push(this.getRootNode().host.id); };
      const players = ['start', 'pause', 'toggle', 'twice', 'deferred'].map((id) => Object.assign(${player}, { id }));
      const [start, paused, toggled, twice, deferred] = players;
      if (${support}) {
        deferred.setAttribute('defer-hydration', '');
        await load('hydration.js');
      } else deferred.remove();
      await load('components/lr-video.js');
      const requests = [start.play(), paused.play()];
      paused.pause();
      toggled.togglePlay();
      twice.togglePlay();
      twice.togglePlay();
      if (${support}) requests.push(deferred.play());
      const early = [plays.length, players.some((player) => player.hasUpdated)];
      releaseChunk();
      await Promise.all(requests);
      const live = players.slice(0, 4);
      for (const player of live) await settle(player);
      const waited = [...plays];
      const whole = live.every((player) => {
        const root = player.shadowRoot;
        return root.querySelectorAll('video').length === 1 && root.querySelectorAll('[data-control="play"]').length === 1 &&
          player.getVideoElement() === root.querySelector('video');
      });
      let sameTask;
      if (${!fails}) {
        // Nothing is left to wait for, so a later player starts in the task of the call.
        plays.length = 0;
        const later = Object.assign(${player}, { id: 'later' });
        void later.play();
        sameTask = [...plays];
      }
      return { early, waited, whole, deferred: deferred.hasUpdated ?? false, sameTask };
    `, { built: true, held: { path: HYDRATION, fails } });
    expect(result).to.deep.equal({
      early: [0, false], waited: ['start', 'toggle'], whole: true, deferred: false, sameTask: fails ? undefined : ['later'],
    });
  });

  it(`expandAll() and collapseAll() on served items follow the mode of their tree ${when}`, async () => {
    const tree = await serve(html`<lr-tree label="Outline">
      <lr-tree-item id="a" label="A"><lr-tree-item id="b" label="B"></lr-tree-item></lr-tree-item>
      <lr-tree-item id="c" label="C" expanded><lr-tree-item id="d" label="D"></lr-tree-item></lr-tree-item>
    </lr-tree>`);
    const open = await inNewPage<string[]>(`
      const source = { revision: 1, project: async () => ({ state: 'initial', total: 0, rows: { count: 0, keyAt: () => '', indexOfKey: () => -1, itemAt: () => undefined } }) };
      const cases = [
        // The call belongs to the source mode, in which it does nothing.
        (tree, method) => { tree.treeSource = source; const call = tree[method](); tree.treeSource = undefined; return call; },
        // Source mode begins, or the tree is removed, while the call waits.
        (tree, method) => { const call = tree[method](); tree.treeSource = source; return call; },
        (tree, method) => { const call = tree[method](); tree.remove(); return call; },
      ];
      const runs = cases.flatMap((run) => ['expandAll', 'collapseAll'].map((method) => ({ run, method, tree: ${tree} })));
      if (${support}) await load('hydration.js');
      await load('components/lr-tree.js');
      const calls = runs.map(({ run, method, tree }) => run(tree, method));
      releaseChunk();
      await Promise.all(calls);
      return runs.map(({ tree }) => [...tree.querySelectorAll('lr-tree-item')].filter((item) => item.expanded).map((item) => item.id).join(''));
    `, { built: true, held: { path: HYDRATION, fails } });
    expect(open).to.deep.equal(['c', 'c', 'c', 'c', 'c', 'c']);
  });

  it(`expandAll() and collapseAll() on a served tree act after its first update ${when}`, async () => {
    const tree = await serve(html`<lr-tree label="Outline">
      <lr-tree-item id="a" label="A"><lr-tree-item id="b" label="B"><lr-tree-item id="c" label="C"></lr-tree-item></lr-tree-item></lr-tree-item>
      <lr-tree-item id="d" label="D" expanded><lr-tree-item id="e" label="E"></lr-tree-item></lr-tree-item>
    </lr-tree>`);
    const result = await inNewPage<Record<string, unknown>>(`
      const trees = [${tree}, ${tree}, ${tree}];
      if (${support}) await load('hydration.js');
      await load('components/lr-tree.js');
      const [opened, closed, last] = trees;
      const items = (tree) => [...tree.querySelectorAll('lr-tree-item')];
      const rows = () => trees.flatMap(items).map((item) => item.shadowRoot.querySelector('[part~="row"]'));
      const served = rows();
      const calls = [opened.expandAll(), closed.collapseAll(), last.expandAll(), last.collapseAll()];
      const early = trees.flatMap(items).filter((item) => item.hasUpdated).map((item) => item.id);
      releaseChunk();
      await Promise.all(calls);
      for (const element of trees.flatMap((tree) => [tree, ...items(tree)])) await settle(element);
      return {
        early,
        kept: rows().every((row, index) => row === served[index]),
        open: trees.map((tree) => items(tree).filter((item) => item.expanded).map((item) => item.id).join(' ')),
        shown: trees.map((tree) => items(tree).filter((item) => item.getClientRects().length > 0).map((item) => item.id).join('')),
        whole: trees.every((tree) => tree.shadowRoot.querySelectorAll('[role="tree"], [part="base"]').length <= 1 &&
          items(tree).every((item) => item.shadowRoot.querySelectorAll('[part~="row"]').length === 1)),
      };
    `, { built: true, held: { path: HYDRATION, fails } });
    expect(result).to.deep.equal({ early: [], kept: support && !fails, open: ['a b d', '', ''], shown: ['abcde', 'ad', 'ad'], whole: true });
  });
}
