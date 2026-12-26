import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-data-grid.js';
import '../components/lr-file-input.js';
import '../components/lr-filter-bar.js';
import '../components/lr-knowledge-graph-explorer.js';
import '../components/lr-prompt-studio.js';
import '../components/lr-tool-param-form.js';
import '../components/lr-video-playlist.js';
import type { LyraDataGrid } from '../components/lr-data-grid.js';
import type { LyraFileInput } from '../components/lr-file-input.js';
import type { LyraFilterBar } from '../components/lr-filter-bar.js';
import type { LyraKnowledgeGraphExplorer } from '../components/lr-knowledge-graph-explorer.js';
import type { LyraPromptStudio } from '../components/lr-prompt-studio.js';
import type { LyraToolParamForm } from '../components/lr-tool-param-form.js';
import type { LyraVideoPlaylist } from '../components/lr-video-playlist.js';

/** A row inserted before the focused one must not move focus to another row's control. */
describe('focus in a list whose rows change', () => {
  const active = (host: Element): HTMLElement | null => host.shadowRoot!.activeElement as HTMLElement | null;
  const all = <T extends HTMLElement = HTMLElement>(host: Element, selector: string): T[] => [...host.shadowRoot!.querySelectorAll<T>(selector)];

  it('stays on the filter and on the filter chip of lr-filter-bar', async () => {
    const search = { filterId: 'search', label: 'Search', type: 'text' as const };
    const owner = { filterId: 'owner', label: 'Owner', type: 'text' as const };
    const bar = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${[search]} .value=${{ search: 'a', owner: 'b' }}></lr-filter-bar>`);
    await waitUntil(() => bar.shadowRoot!.querySelector('[data-filter-id="search"]')?.shadowRoot?.querySelector('input'));
    const control = all(bar, '[data-filter-id="search"]')[0]!;
    control.focus();
    bar.filters = [owner, search];
    await bar.updateComplete;
    expect(active(bar)?.getAttribute('data-filter-id')).to.equal('search');
    expect(active(bar) === control).to.equal(true);

    bar.filters = [search];
    await bar.updateComplete;
    await waitUntil(() => all(bar, '[part="chip"]')[0]?.shadowRoot?.querySelector('button'));
    all(bar, '[part="chip"]')[0]!.shadowRoot!.querySelector('button')!.focus();
    bar.filters = [owner, search];
    await bar.updateComplete;
    expect((active(bar) as HTMLElement & { value?: string }).value).to.equal('search');
  });

  it('stays on the version and on the variable of lr-prompt-studio', async () => {
    const studio = await fixture<LyraPromptStudio>(html`<lr-prompt-studio
      .messages=${[{ id: 'm', role: 'user', content: 'Hi {{b}}' }]}
      .variables=${[{ name: 'b', value: '2' }, { name: 'b', value: '3' }]}
      .versions=${[{ id: 'v1', label: 'One', messages: [] }]}></lr-prompt-studio>`);
    all(studio, '[part="version"]')[0]!.focus();
    studio.versions = [{ id: 'v2', label: 'Two', messages: [] }, ...studio.versions];
    await studio.updateComplete;
    expect(active(studio)?.dataset['versionId']).to.equal('v1');

    const inputs = () => all<HTMLInputElement>(studio, '[part="variable"] input');
    const second = inputs()[3]!;
    second.focus();
    studio.variables = [{ name: 'a', value: '1' }, { name: 'b', value: '2' }, { name: 'b', value: '3' }];
    await studio.updateComplete;
    expect(active(studio) === second).to.equal(true);
    expect(second.value).to.equal('3');
    expect(inputs().map((input) => input.value)).to.deep.equal(['a', '1', 'b', '2', 'b', '3']);

    // Typing a new name keeps the field that is being edited.
    const name = inputs()[2]!;
    name.focus();
    name.value = 'bc';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await studio.updateComplete;
    expect(active(studio) === name).to.equal(true);
    expect(studio.variables.map((variable) => variable.name)).to.deep.equal(['a', 'bc', 'b']);
  });

  it('stays on the field of lr-tool-param-form', async () => {
    const field = { type: 'string' as const };
    const form = await fixture<LyraToolParamForm>(html`<lr-tool-param-form .schema=${{
      type: 'object', properties: { city: field, place: { type: 'object', properties: { street: field } } },
    }}></lr-tool-param-form>`);
    const input = (key: string) => all<HTMLInputElement>(form, `[data-key="${key}"] input`)[0]!;
    await waitUntil(() => input('city'));
    for (const key of ['city', 'street']) {
      const control = all<HTMLInputElement>(form, 'input')[key === 'city' ? 0 : 1]!;
      control.focus();
      form.schema = {
        type: 'object',
        properties: key === 'city'
          ? { country: field, city: field, place: { type: 'object', properties: { street: field } } }
          : { city: field, place: { type: 'object', properties: { zip: field, street: field } } },
      };
      await form.updateComplete;
      expect(active(form) === control, key).to.equal(true);
      expect(control.closest('[data-key]')!.getAttribute('data-key'), key).to.contain(key);
      form.schema = { type: 'object', properties: { city: field, place: { type: 'object', properties: { street: field } } } };
      await form.updateComplete;
    }
  });

  it('stays on the file of lr-file-input, also when a file is listed twice', async () => {
    const [a, b] = ['a.txt', 'b.txt'].map((name) => new File(['x'], name)) as [File, File];
    const input = await fixture<LyraFileInput>(html`<lr-file-input label="Files" multiple .files=${[b]}></lr-file-input>`);
    all(input, '[part~="remove-button"]')[0]!.focus();
    input.files = [a, b, a];
    await input.updateComplete;
    expect(active(input)?.getAttribute('aria-label')).to.contain('b.txt');
    expect(all(input, '[part="file-name"]').map((name) => name.textContent)).to.deep.equal(['a.txt', 'b.txt', 'a.txt']);
  });

  it('stays on the video of lr-video-playlist', async () => {
    const list = await fixture<LyraVideoPlaylist>(html`<lr-video-playlist><lr-video title="B"></lr-video></lr-video-playlist>`);
    const rows = () => all(list, 'button[part~="playlist-item"]');
    await waitUntil(() => rows()[0]?.textContent?.includes('B') && !(rows()[0] as HTMLButtonElement).disabled);
    rows()[0]!.focus();
    const video = document.createElement('lr-video');
    video.title = 'A';
    list.prepend(video);
    await waitUntil(() => rows().length === 2);
    expect(active(list)?.textContent).to.contain('B');
  });

  it('stays on the column of the lr-data-grid columns menu', async () => {
    const grid = await fixture<LyraDataGrid<{ a: number; b: number }>>(html`<lr-data-grid label="Grid" with-columns-menu
      .columns=${[{ id: 'b', label: 'B' }]} .data=${[{ a: 1, b: 2 }]}></lr-data-grid>`);
    const items = () => all<HTMLElement & { value: string }>(grid, 'lr-dropdown-item');
    await waitUntil(() => items().length === 1);
    const item = items()[0]!;
    grid.columns = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] as typeof grid.columns;
    await grid.updateComplete;
    expect(items()[1] === item).to.equal(true);
    expect(item.value).to.equal('b');
  });

  it('stays on the result and the pin of lr-knowledge-graph-explorer, and moves to a neighbour after a removal', async () => {
    const node = (id: string) => ({ id, label: `Node ${id}` });
    const explorer = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer query="node"
      .nodes=${[node('b'), node('c')]} .pinnedNodeIds=${['b', 'c']}></lr-knowledge-graph-explorer>`);
    const results = () => all<HTMLButtonElement>(explorer, '[part="search-result"] button');
    results()[0]!.focus();
    explorer.nodes = [node('a'), node('b'), node('c')];
    await explorer.updateComplete;
    expect(active(explorer)?.dataset['entityId']).to.equal('b');
    expect(results().map((button) => button.tabIndex)).to.deep.equal([-1, 0, -1]);
    explorer.nodes = [node('a'), node('c')];
    await explorer.updateComplete;
    expect(active(explorer)?.dataset['entityId']).to.equal('c');

    const chips = () => all(explorer, '[part="pinned"] lr-chip');
    const remove = (chip: HTMLElement | undefined) => chip?.shadowRoot?.querySelector<HTMLButtonElement>('button');
    await waitUntil(() => remove(chips()[1]));
    const last = chips()[1]!;
    remove(last)!.focus();
    explorer.pinnedNodeIds = ['a', 'b', 'c'];
    await explorer.updateComplete;
    expect(active(explorer) === last && chips()[2] === last).to.equal(true);
    remove(last)!.click();
    await waitUntil(() => chips().length === 2);
    await waitUntil(() => active(explorer) === chips()[1]);
  });
});
