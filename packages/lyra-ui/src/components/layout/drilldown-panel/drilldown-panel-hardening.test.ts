import { elementUpdated, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { collectFocusableElements } from '../../../internal/focus-traversal.js';
import '../../lr-drilldown-panel.js';
import '../../lr-document-preview.js';
import '../../lr-entity-card.js';
import '../../lr-source-card.js';
import type { LyraDrilldownNode, LyraDrilldownPanel } from '../../lr-drilldown-panel.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';

const evidence = [{ evidenceId: 'e1', title: 'report.pdf', excerpt: 'Excerpt' }];
const entities = [{ entityId: 'p1', label: 'Marie', type: 'person' }];
const documents = [{ documentId: 'd1', name: 'notes.txt', mimeType: 'text/plain' }];
const both: LyraDrilldownNode = { nodeId: 'root', label: 'Root', evidence, entities };

const tabGroupOf = (el: LyraDrilldownPanel): LyraTabGroup => el.shadowRoot!.querySelector('lr-tab-group') as LyraTabGroup;
const firstFocusableIn = (root: Element): HTMLElement => collectFocusableElements(root)[0]!;
const holdsFocus = (el: LyraDrilldownPanel): boolean => el.matches(':focus-within');

async function settle(el: LyraDrilldownPanel): Promise<void> {
  await elementUpdated(el);
  await nextFrame();
  await nextFrame();
}

describe('lr-drilldown-panel owned tab-group select request', () => {
  it('does not leak the raw select request, so an ancestor cannot veto a category request', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-drilldown-panel .path=${[both]}></lr-drilldown-panel></div>`);
    const el = wrapper.querySelector('lr-drilldown-panel') as LyraDrilldownPanel;
    await el.updateComplete;
    let leaked = 0;
    wrapper.addEventListener('lr-tab-group-select-request', (event) => { leaked += 1; event.preventDefault(); });
    const requests: string[] = [];
    el.addEventListener('lr-drilldown-category-change', (event) => requests.push(event.detail.category));
    const tab = el.shadowRoot!.querySelector<HTMLElement>('lr-tab[panel="entities"]')!;
    tab.click();
    await el.updateComplete;
    expect(leaked).to.equal(0);
    expect(requests).to.deep.equal(['entities']);
  });

  it('re-resolves the tab strip from the state a request listener committed', async () => {
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .path=${[both]}></lr-drilldown-panel>`);
    await el.updateComplete;
    const next: LyraDrilldownNode = { nodeId: 'next', label: 'Next', evidence, documents };
    el.addEventListener('lr-drilldown-category-change', () => {
      el.activeCategory = 'entities';
      el.path = [both, next];
    });
    el.shadowRoot!.querySelector<HTMLElement>('lr-tab[panel="entities"]')!.click();
    await settle(el);
    expect(tabGroupOf(el).active).to.equal('evidence');
  });
});

describe('lr-drilldown-panel focus repair', () => {
  it('keeps focus in the panel when a pushed path replaces the focused category content', async () => {
    const one: LyraDrilldownNode = { nodeId: 'root', label: 'Root', entities };
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .path=${[one]}></lr-drilldown-panel>`);
    await settle(el);
    const card = el.shadowRoot!.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>('lr-entity-card')!;
    await card.updateComplete;
    await focusByKeyboard(firstFocusableIn(card));
    el.path = [one, { nodeId: 'child', label: 'Child', entities: [{ entityId: 'p2', label: 'Pierre' }] }];
    await settle(el);
    await waitUntil(() => holdsFocus(el), 'focus stays inside the panel');
    expect(document.activeElement === document.body).to.equal(false);
  });

  it('keeps focus in the panel when the active category changes under focused content', async () => {
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .path=${[both]}></lr-drilldown-panel>`);
    await settle(el);
    const card = el.shadowRoot!.querySelector('lr-source-card')!;
    await focusByKeyboard(firstFocusableIn(card));
    el.activeCategory = 'entities';
    await settle(el);
    await waitUntil(() => holdsFocus(el), 'focus stays inside the panel');
  });

  it('keeps focus in the panel when shrinking data removes the focused pager', async () => {
    const many: LyraDrilldownNode = {
      nodeId: 'root', label: 'Root',
      evidence: Array.from({ length: 9 }, (_, index) => ({ evidenceId: `e${index}`, title: `Report ${index}` })),
    };
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .path=${[many]}></lr-drilldown-panel>`);
    await settle(el);
    await focusByKeyboard(firstFocusableIn(el.shadowRoot!.querySelector('[part="next-button"]')!));
    el.path = [{ ...many, evidence: evidence }];
    await settle(el);
    await waitUntil(() => holdsFocus(el), 'focus stays inside the panel');
  });
});

describe('lr-drilldown-panel hostile collections', () => {
  it('treats revoked proxies as empty collections instead of throwing', async () => {
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel></lr-drilldown-panel>`);
    const revoked = Proxy.revocable([] as LyraDrilldownNode[], {});
    revoked.revoke();
    expect(() => { el.path = revoked.proxy; }).not.to.throw();
    const nested = Proxy.revocable([] as never[], {});
    nested.revoke();
    expect(() => { el.path = [{ nodeId: 'n', label: 'N', evidence: nested.proxy }]; }).not.to.throw();
    const types = Proxy.revocable([] as never[], {});
    types.revoke();
    expect(() => { el.types = types.proxy; }).not.to.throw();
    await el.updateComplete;
    expect(el.path.map((node) => node.nodeId)).to.deep.equal(['n']);
  });

  it('announces no path limit when the bounded tail holds no valid node', async () => {
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel></lr-drilldown-panel>`);
    el.path = Array.from({ length: 300 }, (_, index) =>
      (index < 44 ? { nodeId: `n${index}`, label: 'N' } : { nodeId: '', label: 'invalid' }) as LyraDrilldownNode);
    await el.updateComplete;
    expect(el.path.length).to.equal(0);
    const limits = (el as unknown as { currentLimitAnnouncements(): readonly unknown[] }).currentLimitAnnouncements();
    expect(limits.length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
  });
});

describe('lr-drilldown-panel reflection and naming', () => {
  it('repairs an unknown active-category attribute to the empty value', async () => {
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel active-category="bogus" .path=${[both]}></lr-drilldown-panel>`);
    await el.updateComplete;
    expect(el.activeCategory).to.equal('');
    expect(el.getAttribute('active-category')).to.equal('');
    el.setAttribute('active-category', 'junk');
    await el.updateComplete;
    expect(el.getAttribute('active-category')).to.equal('');
  });

  it('lets a non-empty host aria-label win over an empty accessibleLabel property', async () => {
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel aria-label="Findings" .path=${[both]}></lr-drilldown-panel>`);
    el.accessibleLabel = '';
    await el.updateComplete;
    expect(tabGroupOf(el).getAttribute('aria-label')).to.equal('Findings');
  });

  it('keeps the explicit empty opt-out from the property when no attribute names the host', async () => {
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .path=${[both]}></lr-drilldown-panel>`);
    el.accessibleLabel = '';
    await el.updateComplete;
    expect(tabGroupOf(el).getAttribute('aria-label')).to.equal('');
  });
});

describe('lr-drilldown-panel strings forwarding', () => {
  it('forwards host strings overrides to every composed child', async () => {
    const strings = { breadcrumb: 'Trail', scrollNext: 'Onward', untitledSource: 'Nameless', untitledEntity: 'Someone', loadingDocument: 'Fetching' };
    const node: LyraDrilldownNode = { nodeId: 'root', label: 'Root', evidence, entities, documents };
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .strings=${strings} .path=${[node]}></lr-drilldown-panel>`);
    await settle(el);
    const read = (selector: string, key: string): unknown =>
      (el.shadowRoot!.querySelector(selector) as unknown as { strings: Record<string, unknown> } | null)?.strings[key];
    expect(read('lr-breadcrumb', 'breadcrumb')).to.equal('Trail');
    expect(read('lr-tab-group', 'scrollNext')).to.equal('Onward');
    expect(read('lr-source-card', 'untitledSource')).to.equal('Nameless');
    const nav = el.shadowRoot!.querySelector('lr-breadcrumb')!.shadowRoot!.querySelector('nav');
    expect(nav?.getAttribute('aria-label')).to.equal('Trail');
    el.activeCategory = 'entities';
    await settle(el);
    expect(read('lr-entity-card', 'untitledEntity')).to.equal('Someone');
    el.activeCategory = 'documents';
    await settle(el);
    expect(read('lr-document-preview', 'loadingDocument')).to.equal('Fetching');
  });
});

describe('lr-drilldown-panel entity property limit', () => {
  it('says so under an entity with more than 128 properties only', async () => {
    const entity = (entityId: string, count: number) => ({
      entityId, label: entityId, properties: Object.fromEntries(Array.from({ length: count }, (_, index) => [`p${index}`, index])),
    });
    const path: LyraDrilldownNode[] = [{ nodeId: 'root', label: 'Root', entities: [entity('full', 128), entity('cut', 129)] }];
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel active-category="entities" .path=${path}></lr-drilldown-panel>`);
    await settle(el);
    const notes = Array.from(el.shadowRoot!.querySelectorAll('[part="limit"]'));
    expect(notes.map((note) => note.previousElementSibling?.getAttribute('part'))).to.deep.equal(['entity-item']);
    expect(notes[0]!.textContent).to.contain('128');
    expect(Object.keys(el.path[0]!.entities![1]!.properties!).length).to.equal(128);
  });

  it('says so when none of the first 128 properties is usable', async () => {
    const properties = Object.fromEntries(Array.from({ length: 128 }, (_, index) => [`${index}`.padStart(257, 'k'), 'long']));
    const path: LyraDrilldownNode[] = [{ nodeId: 'root', label: 'Root', entities: [
      { entityId: 'e', label: 'Entity', properties: { ...properties, status: 'pending' } },
    ] }];
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel active-category="entities" .path=${path}></lr-drilldown-panel>`);
    await settle(el);
    expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(1);
  });
});

describe('lr-drilldown-panel template whitespace', () => {
  it('renders no template whitespace of its own under a preserving white-space', async () => {
    const limited: LyraDrilldownNode = {
      nodeId: 'root', label: 'Root', entities,
      evidence: Array.from({ length: 1_001 }, (_, index) => ({ evidenceId: `e${index}`, title: `Report ${index}`, excerpt: 'Excerpt' })),
    };
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"><lr-drilldown-panel .path=${[limited]}></lr-drilldown-panel></div>`);
    const el = wrapper.querySelector('lr-drilldown-panel') as LyraDrilldownPanel;
    await settle(el);
    expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(1);
    const own = { allow: (text: Text) => text.getRootNode() !== el.shadowRoot };
    expect(renderedTemplateWhitespace(wrapper, own)).to.deep.equal([]);
    el.path = [{ nodeId: 'solo', label: 'Solo', evidence }];
    await settle(el);
    expect(renderedTemplateWhitespace(wrapper, own)).to.deep.equal([]);
  });
});

describe('lr-drilldown-panel tab focus repair, unknown categories, single-category naming, and un-upgraded children', () => {
  it('repairs focus when replacing the focused tab strip with new categories or collapsing to a single category', async () => {
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .path=${[both]}></lr-drilldown-panel>`);
    await settle(el);
    const tabs = tabGroupOf(el);
    await tabs.updateComplete;
    await focusByKeyboard(firstFocusableIn(tabs));

    // Replace active node with two different categories (tabs still present).
    el.path = [{ nodeId: 'next', label: 'Next', entities, documents }];
    await settle(el);
    await waitUntil(() => holdsFocus(el), 'focus repairs into the updated tab strip');
    expect(document.activeElement === document.body).to.equal(false);

    // Focus tab again, then collapse to a single-category node (removing [part="tabs"]).
    await focusByKeyboard(firstFocusableIn(tabGroupOf(el)));
    el.path = [{ nodeId: 'solo', label: 'Solo', documents }];
    await settle(el);
    await waitUntil(() => holdsFocus(el) && el.shadowRoot!.querySelector('[part="tabs"]') === null,
      'focus repairs into content when tabs unmount');
    expect(document.activeElement === document.body).to.equal(false);
  });

  it('resets tab-group active category when an unknown category lr-tab-show fires', async () => {
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .path=${[both]}></lr-drilldown-panel>`);
    await settle(el);
    const tabs = tabGroupOf(el);
    const changes: string[] = [];
    el.addEventListener('lr-drilldown-category-change', (event) => changes.push(event.detail.category));
    tabs.active = 'unknown';
    tabs.dispatchEvent(new CustomEvent('lr-tab-show', { detail: { name: 'unknown' } }));
    await el.updateComplete;
    expect(tabs.active).to.equal('evidence');
    expect(changes).to.deep.equal([]);

    // If categories clear before an in-flight lr-tab-show is handled, tabGroup.active resets to ''.
    el.path = [{ nodeId: 'empty', label: 'Empty' }];
    tabs.dispatchEvent(new CustomEvent('lr-tab-show', { detail: { name: 'evidence' } }));
    expect(tabs.active).to.equal('');
    await el.updateComplete;
    expect(changes).to.deep.equal([]);
  });

  it('omits single-category aria-label when localized label is blank and honors explicit empty opt-out', async () => {
    const solo: LyraDrilldownNode = { nodeId: 'solo', label: 'Solo', evidence };
    const el = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel
      .path=${[solo]}
      .strings=${{ sourceListDefaultLabel: '   ' }}
    ></lr-drilldown-panel>`);
    await settle(el);
    const region = () => el.shadowRoot!.querySelector<HTMLElement>('[part="category"]')!;
    expect(region().hasAttribute('aria-label')).to.equal(false);

    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(region().getAttribute('aria-label')).to.equal('');
  });

  it('handles focus repair when lazy children are not defined in the owner document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Undefined children" srcdoc="<!doctype html><body></body>"></iframe>`);
    await waitUntil(() => frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL === 'about:srcdoc');
    const doc = frame.contentDocument!;
    const el = document.createElement('lr-drilldown-panel') as LyraDrilldownPanel;
    const runBtn = doc.createElement('button');
    runBtn.slot = 'runs';
    runBtn.textContent = 'Inspect run';
    el.path = [both];
    el.activeCategory = 'runs';
    try {
      doc.adoptNode(el);
      el.append(runBtn);
      doc.body.append(el);
      await el.updateComplete;
      // Focus a slotted native button inside the iframe where lazy child tags remain :not(:defined).
      runBtn.focus();
      expect(el.matches(':focus-within')).to.equal(true);
      // Updating path triggers repairFocus while children lack updateComplete; letting it finish
      // exercises the undefined-child fallback.
      el.path = [{ nodeId: 'second', label: 'Second', entities }];
      await el.updateComplete;
      await nextFrame();
      expect(el.path[0]!.nodeId).to.equal('second');

      // Disconnecting during a subsequent repairFocus aborts cleanly after updateComplete.
      runBtn.focus();
      el.path = [{ nodeId: 'third', label: 'Third', documents }];
      const pending = el.updateComplete;
      void pending.then(() => { el.remove(); });
      await pending;
      await nextFrame();
      expect(el.isConnected).to.equal(false);
    } finally {
      el.remove();
    }
  });
});
